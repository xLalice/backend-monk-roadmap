/**
 * Physical-Modeling Foley & 2-Phase Boss Combat Audio Engine
 *
 * Pure Web Audio API procedural synthesizer + pre-baked PCM AudioBuffer foley
 * routed through a synthetic stone-cavern ConvolverNode and master DynamicsCompressorNode.
 *
 * Safe in SSR, Node, and Vitest jsdom environments where AudioContext is absent.
 */

export type BossMusicPhase = 1 | 2;

export interface SoundEngineStatus {
  supported: boolean;
  initialized: boolean;
  sfxMuted: boolean;
  musicMuted: boolean;
  musicPlaying: boolean;
  musicPhase: BossMusicPhase;
}

type WindowWithWebAudio = Window & {
  AudioContext?: typeof AudioContext;
  webkitAudioContext?: typeof AudioContext;
};

interface BakedFoleyBuffers {
  cavernIR: AudioBuffer;
  stoneRumble: AudioBuffer;
  anvilStrike: AudioBuffer;
  bronzeClink: AudioBuffer;
  bladeSlashCrunch: AudioBuffer;
  hullTremorCrack: AudioBuffer;
  emberTail: AudioBuffer;
  taikoDrum: AudioBuffer;
  snareClack: AudioBuffer;
  hiHatTick: AudioBuffer;
}

const PHASE_1_BPM = 108;
const PHASE_2_BPM = 136;
const STEPS_PER_BAR = 16;
const PATTERN_BARS = 4;
const TOTAL_PATTERN_STEPS = STEPS_PER_BAR * PATTERN_BARS; // 64 steps (4 bars of 16ths)
const SCHEDULER_INTERVAL_MS = 25;
const LOOKAHEAD_SEC = 0.12;
const HOVER_COOLDOWN_MS = 40;

// D-Phrygian pitch frequencies (Hz)
const NOTE = {
  D1: 36.71,
  Eb1: 38.89,
  F1: 43.65,
  G1: 49.0,
  A1: 55.0,
  Bb1: 58.27,
  C2: 65.41,
  D2: 73.42,
  Eb2: 77.78,
  F2: 87.31,
  FSharp2: 92.5,
  G2: 98.0,
  A2: 110.0,
  Bb2: 116.54,
  C3: 130.81,
  D3: 146.83,
  Eb3: 155.56,
  F3: 174.61,
  FSharp3: 185.0,
  G3: 196.0,
  A3: 220.0,
  Bb3: 233.08,
  C4: 261.63,
  D4: 293.66,
  Eb4: 311.13,
  F4: 349.23,
  FSharp4: 369.99,
  G4: 392.0,
  A4: 440.0,
  Bb4: 466.16,
  C5: 523.25,
  D5: 587.33,
} as const;

const STRIKE_COMBO_SCALE = [
  NOTE.D3,
  NOTE.F3,
  NOTE.G3,
  NOTE.A3,
  NOTE.Bb3,
  NOTE.C4,
  NOTE.D4,
  NOTE.F4,
  NOTE.A4,
  NOTE.D5,
] as const;

// 64-step Phase 2 darksynth D-Phrygian arpeggio sequence (0 = rest)
const PHASE2_ARP_PATTERN: readonly number[] = [
  // Bar 1 (D Phrygian drive)
  NOTE.D3, NOTE.A3, NOTE.D4, NOTE.Eb4,
  NOTE.D4, NOTE.A3, NOTE.F3, NOTE.Eb3,
  NOTE.D3, NOTE.A3, NOTE.Bb3, NOTE.D4,
  NOTE.A3, NOTE.F3, NOTE.Eb3, NOTE.D3,
  // Bar 2 (Eb tension)
  NOTE.Eb3, NOTE.Bb3, NOTE.Eb4, NOTE.F4,
  NOTE.Eb4, NOTE.Bb3, NOTE.G3, NOTE.F3,
  NOTE.Eb3, NOTE.Bb3, NOTE.D4, NOTE.Eb4,
  NOTE.Bb3, NOTE.G3, NOTE.F3, NOTE.Eb3,
  // Bar 3 (C minor / A Phrygian climb)
  NOTE.C3, NOTE.G3, NOTE.C4, NOTE.Eb4,
  NOTE.D4, NOTE.A3, NOTE.F3, NOTE.D3,
  NOTE.D3, NOTE.A3, NOTE.D4, NOTE.F4,
  NOTE.Eb4, NOTE.D4, NOTE.Bb3, NOTE.A3,
  // Bar 4 (Climax turnaround)
  NOTE.Bb2, NOTE.F3, NOTE.Bb3, NOTE.D4,
  NOTE.Eb4, NOTE.D4, NOTE.Bb3, NOTE.A3,
  NOTE.G3, NOTE.A3, NOTE.Bb3, NOTE.Eb4,
  NOTE.D4, NOTE.A3, NOTE.F3, NOTE.Eb3,
];

function createRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function getAudioContextConstructor(): typeof AudioContext | null {
  if (typeof window === 'undefined') {
    return null;
  }
  const win = window as WindowWithWebAudio;
  return win.AudioContext ?? win.webkitAudioContext ?? null;
}

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private masterGain: GainNode | null = null;
  private sfxMasterGain: GainNode | null = null;
  private cavernConvolver: ConvolverNode | null = null;
  private cavernReturnGain: GainNode | null = null;
  private musicMasterGain: GainNode | null = null;
  private musicBusGain: GainNode | null = null;
  private musicReverbSend: GainNode | null = null;

  private buffers: BakedFoleyBuffers | null = null;
  private sfxMuted = false;
  private musicMuted = false;

  private musicPlaying = false;
  private musicPhase: BossMusicPhase = 1;
  private schedulerTimer: ReturnType<typeof setInterval> | null = null;
  private nextStepTime = 0;
  private currentStep = 0;
  private lastHoverAtMs = 0;
  private activeNodes = new Set<AudioScheduledSourceNode>();

  public isSupported(): boolean {
    return getAudioContextConstructor() !== null;
  }

  public getStatus(): SoundEngineStatus {
    return {
      supported: this.isSupported(),
      initialized: this.ctx !== null,
      sfxMuted: this.sfxMuted,
      musicMuted: this.musicMuted,
      musicPlaying: this.musicPlaying,
      musicPhase: this.musicPhase,
    };
  }

  public isSfxMuted(): boolean {
    return this.sfxMuted;
  }

  public isMusicMuted(): boolean {
    return this.musicMuted;
  }

  public getMusicPhase(): BossMusicPhase {
    return this.musicPhase;
  }

  public isMusicPlaying(): boolean {
    return this.musicPlaying;
  }

  public setSfxMuted(muted: boolean): void {
    this.sfxMuted = muted;
    if (!this.ctx || !this.sfxMasterGain) {
      return;
    }
    const now = this.ctx.currentTime;
    this.sfxMasterGain.gain.cancelScheduledValues(now);
    this.sfxMasterGain.gain.setTargetAtTime(muted ? 0 : 0.9, now, 0.015);
  }

  public setMusicMuted(muted: boolean): void {
    this.musicMuted = muted;
    if (!this.ctx || !this.musicMasterGain) {
      return;
    }
    const now = this.ctx.currentTime;
    this.musicMasterGain.gain.cancelScheduledValues(now);
    this.musicMasterGain.gain.setTargetAtTime(muted ? 0 : 0.52, now, 0.03);
    if (!muted && this.musicPlaying) {
      this.nextStepTime = Math.max(this.nextStepTime, now + 0.03);
    }
  }

  /** Explicitly unlocks/resumes the AudioContext on a user gesture. Safe no-op in SSR/jsdom. */
  public unlock(): boolean {
    const ctx = this.ensureReady();
    return ctx !== null;
  }

  // =========================================================================
  // 1. TACTILE PHYSICAL-MODELING FOLEY SFX
  // =========================================================================

  /** Deep carved-basalt slab rumble when panning across the Yggdrasil realm canvas. */
  public playStonePan(): void {
    if (this.sfxMuted) return;
    const ctx = this.ensureReady();
    if (!ctx || !this.buffers) return;

    const now = ctx.currentTime;
    const rate = 0.88 + Math.random() * 0.14;
    this.triggerBuffer(this.buffers.stoneRumble, {
      when: now,
      gain: 0.42,
      playbackRate: rate,
      wetMix: 0.45,
      filterType: 'lowpass',
      filterFreq: 360,
      filterFreqEnd: 140,
      filterDuration: 0.55,
    });
  }

  /** Deep carved-basalt slab rumble + resonant low bronze chime on Realm transitions. */
  public playRealmSwitch(): void {
    if (this.sfxMuted) return;
    const ctx = this.ensureReady();
    if (!ctx || !this.buffers) return;

    const now = ctx.currentTime;

    // Basalt slab slide
    this.triggerBuffer(this.buffers.stoneRumble, {
      when: now,
      gain: 0.52,
      playbackRate: 0.82,
      wetMix: 0.55,
      filterType: 'lowpass',
      filterFreq: 420,
      filterFreqEnd: 120,
      filterDuration: 0.65,
    });

    // Low resonant bronze chime (D2 + A2 + inharmonic overtone)
    this.triggerModalChime(now + 0.03, NOTE.D2 * 2, [1.0, 1.5, 2.38, 3.17], 1.35, 0.22, 0.68);
  }

  /** Subtle metallic bronze medallion clink when hovering over a skill node. */
  public playNodeHover(): void {
    if (this.sfxMuted) return;
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (nowMs - this.lastHoverAtMs < HOVER_COOLDOWN_MS) return;
    this.lastHoverAtMs = nowMs;

    const ctx = this.ensureReady();
    if (!ctx || !this.buffers) return;

    const now = ctx.currentTime;
    const rate = 0.96 + Math.random() * 0.1;
    this.triggerBuffer(this.buffers.bronzeClink, {
      when: now,
      gain: 0.19,
      playbackRate: rate,
      wetMix: 0.25,
    });
  }

  /** Heavy dwarven anvil hammer strike + rising runic fifth chord + ember crackle noise tail. */
  public playBronzeUnlock(): void {
    if (this.sfxMuted) return;
    const ctx = this.ensureReady();
    if (!ctx || !this.buffers) return;

    const now = ctx.currentTime;

    // 1. Heavy dwarven anvil impact
    this.triggerBuffer(this.buffers.anvilStrike, {
      when: now,
      gain: 0.72,
      playbackRate: 0.98,
      wetMix: 0.52,
    });

    // 2. Ember crackle tail blooming from the strike
    this.triggerBuffer(this.buffers.emberTail, {
      when: now + 0.05,
      gain: 0.26,
      playbackRate: 1.0,
      wetMix: 0.45,
      filterType: 'bandpass',
      filterFreq: 2100,
    });

    // 3. Rising runic fifth chord (D3 -> A3 -> D4 -> A4)
    const chord = [NOTE.D3, NOTE.A3, NOTE.D4, NOTE.A4];
    chord.forEach((freq, idx) => {
      const start = now + 0.04 + idx * 0.055;
      this.triggerBrassOrChoirVoice({
        when: start,
        freq,
        duration: 1.1 - idx * 0.08,
        gain: 0.11,
        waveform: idx % 2 === 0 ? 'sawtooth' : 'triangle',
        filterStart: 320,
        filterPeak: 1450 + idx * 240,
        filterEnd: 460,
        attack: 0.04,
        wetMix: 0.62,
      });
    });
  }

  /** Double molten-gold anvil impact + majestic Norse horn/choir-pad triad resonance. */
  public playGoldSealForge(): void {
    if (this.sfxMuted) return;
    const ctx = this.ensureReady();
    if (!ctx || !this.buffers) return;

    const now = ctx.currentTime;

    // Double molten-gold anvil impacts
    this.triggerBuffer(this.buffers.anvilStrike, {
      when: now,
      gain: 0.76,
      playbackRate: 0.94,
      wetMix: 0.55,
    });
    this.triggerBuffer(this.buffers.anvilStrike, {
      when: now + 0.19,
      gain: 0.85,
      playbackRate: 1.08,
      wetMix: 0.62,
    });

    // Golden metallic shimmer chime over second strike
    this.triggerModalChime(now + 0.19, NOTE.D4, [1.0, 1.5, 2.0, 2.756], 1.6, 0.18, 0.7);

    // Ember forge tail
    this.triggerBuffer(this.buffers.emberTail, {
      when: now + 0.22,
      gain: 0.32,
      playbackRate: 0.92,
      wetMix: 0.5,
    });

    // Majestic Norse horn + choir-pad triad resonance (D2 + A2 + D3 + F#3 + A3 + D4)
    const triad = [
      { freq: NOTE.D2, gain: 0.16, wave: 'sawtooth' as OscillatorType, peak: 920 },
      { freq: NOTE.A2, gain: 0.14, wave: 'sawtooth' as OscillatorType, peak: 1180 },
      { freq: NOTE.D3, gain: 0.12, wave: 'sawtooth' as OscillatorType, peak: 1550 },
      { freq: NOTE.FSharp3, gain: 0.1, wave: 'triangle' as OscillatorType, peak: 1700 },
      { freq: NOTE.A3, gain: 0.11, wave: 'sawtooth' as OscillatorType, peak: 1950 },
      { freq: NOTE.D4, gain: 0.09, wave: 'triangle' as OscillatorType, peak: 2200 },
    ];

    triad.forEach((voice, i) => {
      this.triggerBrassOrChoirVoice({
        when: now + 0.16 + i * 0.025,
        freq: voice.freq,
        duration: 2.1,
        gain: voice.gain,
        waveform: voice.wave,
        detuneCents: (i % 2 === 0 ? -1 : 1) * 7,
        filterStart: 240,
        filterPeak: voice.peak,
        filterEnd: 420,
        attack: 0.14,
        wetMix: 0.72,
      });
    });
  }

  /** Visceral blade/hammer slash impact + armor crunch + rising harmonic pitch accent. */
  public playTestStrikeHit(comboIndex = 0): void {
    if (this.sfxMuted) return;
    const ctx = this.ensureReady();
    if (!ctx || !this.buffers) return;

    const now = ctx.currentTime;
    const safeCombo = Math.max(0, Math.floor(comboIndex));
    const scaleIdx = Math.min(safeCombo, STRIKE_COMBO_SCALE.length - 1);
    const accentFreq = STRIKE_COMBO_SCALE[scaleIdx];
    const rate = 0.94 + Math.min(safeCombo, 8) * 0.022;

    // 1. Blade slash + armor crunch sample
    this.triggerBuffer(this.buffers.bladeSlashCrunch, {
      when: now,
      gain: 0.75,
      playbackRate: rate,
      wetMix: 0.42,
    });

    // 2. Heavy war-drum sub punch
    this.triggerBuffer(this.buffers.taikoDrum, {
      when: now + 0.04,
      gain: 0.48,
      playbackRate: 0.95,
      wetMix: 0.35,
    });

    // 3. Rising harmonic pitch accent ringing out on Boss HP chunk
    this.triggerModalChime(
      now + 0.045,
      accentFreq,
      [1.0, 1.5, 2.0, 3.01],
      0.52,
      0.19,
      0.58
    );
  }

  /** Sub-bass hull tremor + sharp dissonant metallic crack when Player SLA HP takes a hit. */
  public playSlaDamage(): void {
    if (this.sfxMuted) return;
    const ctx = this.ensureReady();
    if (!ctx || !this.buffers) return;

    const now = ctx.currentTime;

    // 1. Hull tremor & crack PCM buffer
    this.triggerBuffer(this.buffers.hullTremorCrack, {
      when: now,
      gain: 0.8,
      playbackRate: 0.96,
      wetMix: 0.48,
    });

    // 2. Dissonant tritone/minor-2nd metallic sting
    this.triggerModalChime(
      now,
      NOTE.Eb3,
      [1.0, 1.06, 1.414, 2.13],
      0.62,
      0.2,
      0.55
    );
  }

  /** Deep ominous brazen war-horn swell (D2 -> D2+A2 brass sawtooth stack through lowpass sweep). */
  public playBossIntro(): void {
    if (this.sfxMuted) return;
    const ctx = this.ensureReady();
    if (!ctx || !this.buffers) return;

    const now = ctx.currentTime;

    // Deep stone-cavern war-drum impact
    this.triggerBuffer(this.buffers.taikoDrum, {
      when: now,
      gain: 0.72,
      playbackRate: 0.72,
      wetMix: 0.65,
    });
    this.triggerBuffer(this.buffers.stoneRumble, {
      when: now + 0.05,
      gain: 0.52,
      playbackRate: 0.75,
      wetMix: 0.65,
    });

    // Primary D2 war-horn stack
    const d2Detunes = [-11, -3, 4, 12];
    d2Detunes.forEach((detune) => {
      this.triggerBrassOrChoirVoice({
        when: now + 0.08,
        freq: NOTE.D2,
        duration: 2.85,
        gain: 0.13,
        waveform: 'sawtooth',
        detuneCents: detune,
        filterStart: 130,
        filterPeak: 1250,
        filterEnd: 260,
        attack: 0.45,
        wetMix: 0.74,
      });
    });

    // Fifth A2 horn harmony entering mid-swell (D2 -> D2+A2)
    [-8, 7].forEach((detune) => {
      this.triggerBrassOrChoirVoice({
        when: now + 0.72,
        freq: NOTE.A2,
        duration: 2.25,
        gain: 0.12,
        waveform: 'sawtooth',
        detuneCents: detune,
        filterStart: 180,
        filterPeak: 1480,
        filterEnd: 320,
        attack: 0.35,
        wetMix: 0.76,
      });
    });
  }

  /** Triumphant 4-bar mythic brass/choral cadence upon slaying a Realm Boss. */
  public playBossVictory(): void {
    if (this.sfxMuted) return;
    const ctx = this.ensureReady();
    if (!ctx || !this.buffers) return;

    const now = ctx.currentTime;
    const barDur = 2.2; // ~109 BPM 4/4 bar duration

    // 4-bar mythic cadence: Dm -> Bb -> C -> D5/Dmaj Picardy triumph!
    const bars: Array<{
      beat: number;
      chords: number[];
      melody: Array<{ offset: number; freq: number; dur: number }>;
    }> = [
      {
        beat: 0,
        chords: [NOTE.D2, NOTE.A2, NOTE.D3, NOTE.F3],
        melody: [
          { offset: 0, freq: NOTE.D4, dur: 0.9 },
          { offset: 1.1, freq: NOTE.A4, dur: 0.95 },
        ],
      },
      {
        beat: 1,
        chords: [NOTE.Bb1, NOTE.F2, NOTE.Bb2, NOTE.D3],
        melody: [
          { offset: 0, freq: NOTE.Bb4, dur: 1.0 },
          { offset: 1.1, freq: NOTE.A4, dur: 0.95 },
        ],
      },
      {
        beat: 2,
        chords: [NOTE.C2, NOTE.G2, NOTE.C3, NOTE.G3],
        melody: [
          { offset: 0, freq: NOTE.G4, dur: 0.95 },
          { offset: 1.1, freq: NOTE.A4, dur: 1.0 },
        ],
      },
      {
        beat: 3,
        chords: [NOTE.D2, NOTE.A2, NOTE.D3, NOTE.FSharp3, NOTE.A3, NOTE.D4],
        melody: [{ offset: 0, freq: NOTE.D5, dur: 2.5 }],
      },
    ];

    bars.forEach((bar, barIdx) => {
      const t = now + bar.beat * barDur;
      const isFinal = barIdx === bars.length - 1;
      const chordDur = isFinal ? 3.2 : barDur * 0.96;

      // Ceremonial taiko + anvil downbeat
      this.triggerBuffer(this.buffers!.taikoDrum, {
        when: t,
        gain: isFinal ? 0.65 : 0.45,
        playbackRate: isFinal ? 0.85 : 0.95,
        wetMix: 0.58,
      });
      if (isFinal || barIdx === 0) {
        this.triggerBuffer(this.buffers!.anvilStrike, {
          when: t,
          gain: isFinal ? 0.6 : 0.4,
          playbackRate: isFinal ? 1.05 : 0.95,
          wetMix: 0.6,
        });
      }

      // Choir/brass chord pad
      bar.chords.forEach((freq, i) => {
        this.triggerBrassOrChoirVoice({
          when: t,
          freq,
          duration: chordDur,
          gain: isFinal ? 0.1 : 0.085,
          waveform: i < 2 ? 'sawtooth' : 'triangle',
          detuneCents: (i % 2 === 0 ? -1 : 1) * 6,
          filterStart: 280,
          filterPeak: isFinal ? 2100 : 1550,
          filterEnd: 460,
          attack: 0.16,
          wetMix: 0.72,
        });
      });

      // Heroic brass fanfare melody
      bar.melody.forEach((note) => {
        this.triggerBrassOrChoirVoice({
          when: t + note.offset,
          freq: note.freq,
          duration: note.dur,
          gain: 0.11,
          waveform: 'sawtooth',
          detuneCents: 4,
          filterStart: 420,
          filterPeak: 2600,
          filterEnd: 780,
          attack: 0.06,
          wetMix: 0.66,
        });
      });
    });
  }

  // =========================================================================
  // 2. DYNAMIC 2-PHASE BOSS COMBAT MUSIC DIRECTOR
  // =========================================================================

  /** Starts the procedural Boss combat soundtrack in Phase 1 (108 BPM) or Phase 2 (136 BPM). */
  public startBossMusic(phase: BossMusicPhase = 1): void {
    this.musicPhase = phase;
    this.musicPlaying = true;

    const ctx = this.ensureReady();
    if (!ctx) {
      return;
    }

    const now = ctx.currentTime;
    if (this.musicBusGain) {
      this.musicBusGain.gain.cancelScheduledValues(now);
      this.musicBusGain.gain.setValueAtTime(Math.max(0.0001, this.musicBusGain.gain.value), now);
      this.musicBusGain.gain.linearRampToValueAtTime(1.0, now + 0.22);
    }

    if (this.schedulerTimer === null) {
      this.currentStep = 0;
      this.nextStepTime = now + 0.04;
      this.schedulerTimer = setInterval(() => this.tickScheduler(), SCHEDULER_INTERVAL_MS);
      this.tickScheduler();
    }
  }

  /** Seamlessly transitions between Phase 1 (>40% Boss HP) and Phase 2 (<=40% SRE Chaos Overdrive). */
  public setBossMusicPhase(phase: BossMusicPhase): void {
    const previous = this.musicPhase;
    this.musicPhase = phase;

    if (!this.musicPlaying) {
      return;
    }

    const ctx = this.ensureReady();
    if (!ctx) {
      return;
    }

    if (previous === 1 && phase === 2 && !this.musicMuted) {
      this.triggerPhase2TransitionSting(ctx.currentTime);
    }
  }

  /** Stops the Boss combat soundtrack with a clean fadeout and clears scheduler timers. */
  public stopBossMusic(): void {
    this.musicPlaying = false;
    if (this.schedulerTimer !== null) {
      clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }

    if (!this.ctx || !this.musicBusGain) {
      return;
    }

    const now = this.ctx.currentTime;
    this.musicBusGain.gain.cancelScheduledValues(now);
    this.musicBusGain.gain.setValueAtTime(this.musicBusGain.gain.value, now);
    this.musicBusGain.gain.linearRampToValueAtTime(0.0001, now + 0.18);
  }

  /** Stops all active scheduled sources and tears down the AudioContext. */
  public dispose(): void {
    this.stopBossMusic();
    for (const node of this.activeNodes) {
      try {
        node.stop();
        node.disconnect();
      } catch {
        // Ignore already-stopped AudioScheduledSourceNode errors
      }
    }
    this.activeNodes.clear();

    if (this.ctx) {
      try {
        void this.ctx.close();
      } catch {
        // Ignore close errors in mock/suspended contexts
      }
    }

    this.ctx = null;
    this.buffers = null;
    this.compressor = null;
    this.masterGain = null;
    this.sfxMasterGain = null;
    this.cavernConvolver = null;
    this.cavernReturnGain = null;
    this.musicMasterGain = null;
    this.musicBusGain = null;
    this.musicReverbSend = null;
  }

  // =========================================================================
  // SCHEDULER & 2-PHASE MUSIC SEQUENCING
  // =========================================================================

  private tickScheduler(): void {
    if (!this.musicPlaying || !this.ctx) {
      return;
    }

    const now = this.ctx.currentTime;
    // Recover gracefully if tab was backgrounded and nextStepTime fell far behind
    if (this.nextStepTime < now - 0.5) {
      this.nextStepTime = now + 0.02;
    }

    while (this.nextStepTime < now + LOOKAHEAD_SEC) {
      if (!this.musicMuted) {
        this.scheduleMusicStep(this.currentStep, this.nextStepTime);
      }
      const bpm = this.musicPhase === 2 ? PHASE_2_BPM : PHASE_1_BPM;
      const stepDurationSec = 60 / bpm / 4; // 16th-note duration
      this.nextStepTime += stepDurationSec;
      this.currentStep = (this.currentStep + 1) % TOTAL_PATTERN_STEPS;
    }
  }

  private scheduleMusicStep(step: number, when: number): void {
    if (this.musicPhase === 1) {
      this.schedulePhase1Step(step, when);
    } else {
      this.schedulePhase2Step(step, when);
    }
  }

  /**
   * Phase 1 (~108 BPM): Brooding dark-fantasy ritual war-drums, pulsing D-Phrygian
   * low bass drone, and sparse ominous brass stabs.
   */
  private schedulePhase1Step(step: number, when: number): void {
    if (!this.buffers) return;
    const stepInBar = step % STEPS_PER_BAR;
    const barIndex = Math.floor(step / STEPS_PER_BAR);

    // 1. Ritual Taiko War-Drums
    if (stepInBar === 0 || stepInBar === 6 || stepInBar === 10) {
      const accent = stepInBar === 0 ? 0.62 : 0.44;
      this.triggerMusicBuffer(this.buffers.taikoDrum, when, accent, stepInBar === 0 ? 0.85 : 0.94, 0.55);
    } else if (stepInBar === 12 || (barIndex % 2 === 1 && stepInBar === 14)) {
      this.triggerMusicBuffer(this.buffers.taikoDrum, when, 0.36, 1.06, 0.45);
    }

    // Subtle wooden/metallic frame-drum pulse
    if (stepInBar === 4 || stepInBar === 12) {
      this.triggerMusicBuffer(this.buffers.snareClack, when, 0.16, 0.72, 0.4);
    }

    // 2. Pulsing D-Phrygian Low Bass Drone (8th-note dark pulse)
    if (stepInBar % 2 === 0) {
      let bassFreq: number = NOTE.D1;
      if (barIndex === 1 && stepInBar >= 12) bassFreq = NOTE.Eb1;
      if (barIndex === 2 && stepInBar >= 8) bassFreq = NOTE.C2 * 0.5;
      if (barIndex === 3 && stepInBar >= 12) bassFreq = NOTE.Eb1;

      const isDownbeat = stepInBar === 0 || stepInBar === 8;
      this.triggerMusicSynth({
        when,
        freq: bassFreq,
        duration: 0.28,
        gain: isDownbeat ? 0.24 : 0.16,
        waveform: 'sawtooth',
        subOctave: true,
        filterStart: isDownbeat ? 280 : 190,
        filterEnd: 75,
        attack: 0.015,
        reverbSend: 0.22,
      });
    }

    // 3. Sparse Ominous Brass Stabs (Bar 0 beat 1, Bar 2 beat 1, Bar 3 beat 3.5)
    if (step === 0) {
      this.triggerMusicBrassStab(when, [NOTE.D2, NOTE.A2], 1.75, 0.12);
    } else if (step === 32) {
      this.triggerMusicBrassStab(when, [NOTE.D2, NOTE.Eb3], 1.55, 0.11);
    } else if (step === 56) {
      this.triggerMusicBrassStab(when, [NOTE.C2, NOTE.G2], 1.15, 0.1);
    }
  }

  /**
   * Phase 2 (~136 BPM Overdrive): Aggressive industrial darksynth arpeggios,
   * driving 16th-note percussion pulse, and urgent high-tension lead motifs.
   */
  private schedulePhase2Step(step: number, when: number): void {
    if (!this.buffers) return;
    const stepInBar = step % STEPS_PER_BAR;
    const barIndex = Math.floor(step / STEPS_PER_BAR);

    // 1. Driving 16th-note Industrial Percussion
    if (stepInBar === 0 || stepInBar === 4 || stepInBar === 8 || stepInBar === 12) {
      this.triggerMusicBuffer(this.buffers.taikoDrum, when, 0.68, 0.96, 0.35);
    } else if (stepInBar === 14) {
      this.triggerMusicBuffer(this.buffers.taikoDrum, when, 0.48, 1.08, 0.3);
    }

    // Industrial snare backbeat + ghost hits
    if (stepInBar === 4 || stepInBar === 12) {
      this.triggerMusicBuffer(this.buffers.snareClack, when, 0.48, 1.02, 0.42);
    } else if (stepInBar === 7 || stepInBar === 15) {
      this.triggerMusicBuffer(this.buffers.snareClack, when, 0.18, 1.18, 0.3);
    }

    // Tight 16th-note darksynth hi-hat pulse
    const hatGain = stepInBar % 4 === 2 ? 0.22 : stepInBar % 2 === 1 ? 0.14 : 0.08;
    this.triggerMusicBuffer(this.buffers.hiHatTick, when, hatGain, 0.95 + (stepInBar % 3) * 0.07, 0.12);

    // 2. Overdriven 16th-note Bass Ostinato
    const bassFreq = barIndex === 1 ? NOTE.Eb1 : barIndex === 3 && stepInBar >= 8 ? NOTE.Bb1 : NOTE.D1;
    const isAccent = stepInBar % 4 === 0 || stepInBar === 10;
    this.triggerMusicSynth({
      when,
      freq: bassFreq,
      duration: 0.1,
      gain: isAccent ? 0.26 : 0.17,
      waveform: 'sawtooth',
      subOctave: true,
      filterStart: isAccent ? 560 : 320,
      filterEnd: 110,
      attack: 0.005,
      reverbSend: 0.14,
    });

    // 3. Aggressive Industrial Darksynth 16th-note Arpeggio
    const arpFreq = PHASE2_ARP_PATTERN[step % PHASE2_ARP_PATTERN.length];
    if (arpFreq > 0) {
      const cutoffBoost = (step % 8) * 95;
      this.triggerMusicSynth({
        when,
        freq: arpFreq,
        duration: 0.095,
        gain: 0.105,
        waveform: step % 2 === 0 ? 'sawtooth' : 'square',
        filterStart: 1350 + cutoffBoost,
        filterEnd: 340,
        attack: 0.004,
        reverbSend: 0.36,
      });
    }

    // 4. Urgent High-Tension Lead Motif
    const leadMap: Record<number, { freq: number; dur: number }> = {
      0: { freq: NOTE.D4, dur: 0.28 },
      3: { freq: NOTE.Eb4, dur: 0.24 },
      6: { freq: NOTE.F4, dur: 0.28 },
      12: { freq: NOTE.Eb4, dur: 0.26 },
      16: { freq: NOTE.D4, dur: 0.3 },
      20: { freq: NOTE.Bb3, dur: 0.26 },
      24: { freq: NOTE.A3, dur: 0.42 },
      32: { freq: NOTE.F4, dur: 0.28 },
      35: { freq: NOTE.Eb4, dur: 0.22 },
      38: { freq: NOTE.D4, dur: 0.28 },
      44: { freq: NOTE.A4, dur: 0.34 },
      48: { freq: NOTE.Bb4, dur: 0.28 },
      52: { freq: NOTE.A4, dur: 0.26 },
      56: { freq: NOTE.Eb4, dur: 0.36 },
      60: { freq: NOTE.D4, dur: 0.32 },
    };
    const lead = leadMap[step];
    if (lead) {
      this.triggerMusicBrassStab(when, [lead.freq, lead.freq * 1.004], lead.dur, 0.095);
    }
  }

  private triggerPhase2TransitionSting(when: number): void {
    if (!this.buffers) return;
    this.triggerMusicBuffer(this.buffers.anvilStrike, when, 0.62, 0.9, 0.65);
    this.triggerMusicBuffer(this.buffers.taikoDrum, when, 0.72, 0.75, 0.5);
    this.triggerMusicBrassStab(when + 0.02, [NOTE.D2, NOTE.Eb3, NOTE.A3], 0.9, 0.14);
  }

  // =========================================================================
  // WEB AUDIO INITIALIZATION & ROUTING GRAPH
  // =========================================================================

  private ensureReady(): AudioContext | null {
    const AudioCtx = getAudioContextConstructor();
    if (!AudioCtx) {
      return null;
    }

    if (!this.ctx) {
      try {
        const ctx = new AudioCtx();
        this.ctx = ctx;
        this.buildAudioGraph(ctx);
        this.buffers = this.bakeAllFoleyBuffers(ctx);
      } catch {
        this.ctx = null;
        return null;
      }
    }

    if (this.ctx.state === 'suspended' && typeof this.ctx.resume === 'function') {
      try {
        const maybePromise = this.ctx.resume();
        if (maybePromise && typeof maybePromise.catch === 'function') {
          maybePromise.catch(() => {
            // Ignore autoplay-policy resume rejection until next user gesture
          });
        }
      } catch {
        // Ignore resume errors in restricted contexts
      }
    }

    return this.ctx;
  }

  private buildAudioGraph(ctx: AudioContext): void {
    // Master Limiter / Dynamics Compressor
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -14;
    compressor.knee.value = 18;
    compressor.ratio.value = 6;
    compressor.attack.value = 0.003;
    compressor.release.value = 0.18;

    const masterGain = ctx.createGain();
    masterGain.gain.value = 0.92;

    compressor.connect(masterGain);
    masterGain.connect(ctx.destination);

    // SFX Bus
    const sfxMasterGain = ctx.createGain();
    sfxMasterGain.gain.value = this.sfxMuted ? 0 : 0.9;
    sfxMasterGain.connect(compressor);

    // Synthetic Stone-Cavern Convolution Reverb Bus
    const cavernIR = this.bakeCavernImpulseResponse(ctx);
    const convolver = ctx.createConvolver();
    convolver.buffer = cavernIR;

    const cavernHighpass = ctx.createBiquadFilter();
    cavernHighpass.type = 'highpass';
    cavernHighpass.frequency.value = 85;

    const cavernLowpass = ctx.createBiquadFilter();
    cavernLowpass.type = 'lowpass';
    cavernLowpass.frequency.value = 2850;

    const cavernReturnGain = ctx.createGain();
    cavernReturnGain.gain.value = 0.62;

    convolver.connect(cavernHighpass);
    cavernHighpass.connect(cavernLowpass);
    cavernLowpass.connect(cavernReturnGain);
    cavernReturnGain.connect(sfxMasterGain);

    // Music Bus (independent mute + fade bus + subtle cavern send)
    const musicMasterGain = ctx.createGain();
    musicMasterGain.gain.value = this.musicMuted ? 0 : 0.52;
    musicMasterGain.connect(compressor);

    const musicBusGain = ctx.createGain();
    musicBusGain.gain.value = 1.0;
    musicBusGain.connect(musicMasterGain);

    const musicReverbSend = ctx.createGain();
    musicReverbSend.gain.value = 0.34;
    musicReverbSend.connect(convolver);

    this.compressor = compressor;
    this.masterGain = masterGain;
    this.sfxMasterGain = sfxMasterGain;
    this.cavernConvolver = convolver;
    this.cavernReturnGain = cavernReturnGain;
    this.musicMasterGain = musicMasterGain;
    this.musicBusGain = musicBusGain;
    this.musicReverbSend = musicReverbSend;
  }

  // =========================================================================
  // PRE-BAKED PROCEDURAL PCM AUDIOBUFFERS
  // =========================================================================

  private bakeAllFoleyBuffers(ctx: AudioContext): BakedFoleyBuffers {
    // Reuse cavern IR already created on convolver if present
    const cavernIR = this.cavernConvolver?.buffer ?? this.bakeCavernImpulseResponse(ctx);
    return {
      cavernIR,
      stoneRumble: this.bakeStoneRumble(ctx),
      anvilStrike: this.bakeAnvilStrike(ctx),
      bronzeClink: this.bakeBronzeClink(ctx),
      bladeSlashCrunch: this.bakeBladeSlashCrunch(ctx),
      hullTremorCrack: this.bakeHullTremorCrack(ctx),
      emberTail: this.bakeEmberTail(ctx),
      taikoDrum: this.bakeTaikoDrum(ctx),
      snareClack: this.bakeSnareClack(ctx),
      hiHatTick: this.bakeHiHatTick(ctx),
    };
  }

  /** Stereo 2.4s carved-stone cavern impulse response with early reflections + damped diffuse tail. */
  private bakeCavernImpulseResponse(ctx: AudioContext): AudioBuffer {
    const sr = ctx.sampleRate;
    const duration = 2.4;
    const length = Math.max(1, Math.floor(sr * duration));
    const buffer = ctx.createBuffer(2, length, sr);
    const rng = createRng(0x474f5752);

    const earlyReflections: Array<{ timeSec: number; left: number; right: number }> = [
      { timeSec: 0.014, left: 0.65, right: 0.25 },
      { timeSec: 0.023, left: 0.22, right: 0.62 },
      { timeSec: 0.037, left: 0.48, right: 0.31 },
      { timeSec: 0.052, left: 0.24, right: 0.46 },
      { timeSec: 0.071, left: 0.34, right: 0.29 },
      { timeSec: 0.094, left: 0.19, right: 0.31 },
      { timeSec: 0.122, left: 0.22, right: 0.18 },
    ];

    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch);
      let lp = 0;
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;

      for (const tap of earlyReflections) {
        const idx = Math.floor(tap.timeSec * sr);
        if (idx < length) {
          data[idx] += ch === 0 ? tap.left : tap.right;
        }
      }

      for (let i = 0; i < length; i++) {
        const t = i / sr;
        const white = rng() * 2 - 1;
        // Pink-tilted stone diffuse noise
        b0 = 0.997 * b0 + white * 0.029;
        b1 = 0.985 * b1 + white * 0.032;
        b2 = 0.95 * b2 + white * 0.048;
        const pink = b0 + b1 + b2 + white * 0.18;

        // Progressive high-frequency absorption over time
        const damping = Math.max(0.08, 0.42 * Math.exp(-t * 1.1));
        lp += damping * (pink - lp);

        const fadeIn = Math.min(1, t / 0.018);
        const decay = 0.62 * Math.exp(-t / 0.52) + 0.38 * Math.exp(-t / 1.15);
        data[i] += lp * fadeIn * decay * 0.45;
      }
    }
    return buffer;
  }

  /** Heavy carved-basalt slab friction & sub-bass stone rumble (0.72s). */
  private bakeStoneRumble(ctx: AudioContext): AudioBuffer {
    const sr = ctx.sampleRate;
    const duration = 0.72;
    const length = Math.floor(sr * duration);
    const buffer = ctx.createBuffer(1, length, sr);
    const data = buffer.getChannelData(0);
    const rng = createRng(0x53544f4e);

    let brown = 0;
    let grainLp = 0;

    for (let i = 0; i < length; i++) {
      const t = i / sr;
      const white = rng() * 2 - 1;
      brown = Math.max(-1, Math.min(1, (brown + 0.038 * white) / 1.02));

      // Granular stone friction modulation (slow scraping texture)
      const scrapeMod = 0.6 + 0.4 * Math.sin(2 * Math.PI * 19 * t + Math.sin(2 * Math.PI * 6 * t));
      const grit = white * (rng() > 0.92 ? 0.45 : 0.08);
      grainLp += 0.14 * (grit - grainLp);

      const subBody = Math.sin(2 * Math.PI * (52 - 18 * (t / duration)) * t) * 0.32;
      const env = Math.min(1, t / 0.045) * Math.exp(-t * 3.8);

      data[i] = Math.tanh((brown * 1.45 * scrapeMod + grainLp + subBody) * env * 1.4);
    }
    return buffer;
  }

  /** Physical-modeled dwarven hammer-on-anvil strike (0.58s). */
  private bakeAnvilStrike(ctx: AudioContext): AudioBuffer {
    const sr = ctx.sampleRate;
    const duration = 0.58;
    const length = Math.floor(sr * duration);
    const buffer = ctx.createBuffer(1, length, sr);
    const data = buffer.getChannelData(0);
    const rng = createRng(0x414e564c);

    // Inharmonic forged-steel modal ratios
    const f0 = 590;
    const modes = [
      { ratio: 1.0, amp: 0.42, decay: 6.2 },
      { ratio: 1.508, amp: 0.34, decay: 7.5 },
      { ratio: 2.756, amp: 0.28, decay: 11.0 },
      { ratio: 4.12, amp: 0.2, decay: 15.5 },
      { ratio: 5.404, amp: 0.16, decay: 21.0 },
      { ratio: 8.93, amp: 0.11, decay: 32.0 },
    ];

    for (let i = 0; i < length; i++) {
      const t = i / sr;
      // Sharp hammer-contact transient (first 7ms)
      const contactBurst = (rng() * 2 - 1) * Math.exp(-t * 320) * 0.95;

      // Dense anvil sub-thump (88Hz -> 42Hz)
      const subFreq = 42 + 46 * Math.exp(-t * 38);
      const subThud = Math.sin(2 * Math.PI * subFreq * t) * Math.exp(-t * 14) * 0.72;

      // Metallic modal ring
      let metal = 0;
      for (const m of modes) {
        metal += Math.sin(2 * Math.PI * f0 * m.ratio * t) * m.amp * Math.exp(-t * m.decay);
      }

      const raw = contactBurst + subThud + metal * 0.78;
      data[i] = Math.tanh(raw * 1.15);
    }
    return buffer;
  }

  /** Subtle bronze medallion clink (0.24s) for tactile skill-node hover. */
  private bakeBronzeClink(ctx: AudioContext): AudioBuffer {
    const sr = ctx.sampleRate;
    const duration = 0.24;
    const length = Math.floor(sr * duration);
    const buffer = ctx.createBuffer(1, length, sr);
    const data = buffer.getChannelData(0);
    const rng = createRng(0x42524f4e);

    const f0 = 940;
    const modes = [
      { ratio: 1.0, amp: 0.45, decay: 16 },
      { ratio: 1.52, amp: 0.3, decay: 22 },
      { ratio: 2.38, amp: 0.18, decay: 30 },
      { ratio: 3.17, amp: 0.1, decay: 44 },
    ];

    for (let i = 0; i < length; i++) {
      const t = i / sr;
      const tick = (rng() * 2 - 1) * Math.exp(-t * 520) * 0.35;
      let bell = 0;
      for (const m of modes) {
        bell += Math.sin(2 * Math.PI * f0 * m.ratio * t) * m.amp * Math.exp(-t * m.decay);
      }
      data[i] = (tick + bell) * 0.65;
    }
    return buffer;
  }

  /** Visceral blade/hammer slash whoosh colliding into armor crunch (0.44s). */
  private bakeBladeSlashCrunch(ctx: AudioContext): AudioBuffer {
    const sr = ctx.sampleRate;
    const duration = 0.44;
    const length = Math.floor(sr * duration);
    const buffer = ctx.createBuffer(1, length, sr);
    const data = buffer.getChannelData(0);
    const rng = createRng(0x534c4153);

    let lp = 0;
    for (let i = 0; i < length; i++) {
      const t = i / sr;
      const noise = rng() * 2 - 1;

      // 0..55ms: High-velocity air slash whoosh
      const whooshEnv = t < 0.06 ? Math.sin((t / 0.06) * Math.PI) : 0;
      lp += 0.28 * (noise - lp);
      const whoosh = (noise - lp * 0.6) * whooshEnv * 0.75;

      // >= 42ms: Heavy armor crunch + metallic blade ring + punchy low thump
      const dt = t - 0.042;
      let impact = 0;
      if (dt >= 0) {
        const thumpFreq = 42 + 78 * Math.exp(-dt * 42);
        const thump = Math.sin(2 * Math.PI * thumpFreq * dt) * Math.exp(-dt * 16) * 0.78;
        const crunch =
          (rng() * 2 - 1) *
          Math.exp(-dt * 24) *
          (0.65 + 0.35 * Math.sin(2 * Math.PI * 145 * dt));
        const bladeRing =
          (Math.sin(2 * Math.PI * 1120 * dt) * 0.22 +
            Math.sin(2 * Math.PI * 1890 * dt) * 0.14) *
          Math.exp(-dt * 18);
        impact = thump + crunch * 0.72 + bladeRing;
      }

      data[i] = Math.tanh((whoosh + impact) * 1.25);
    }
    return buffer;
  }

  /** Sub-bass SLA hull tremor + sharp dissonant metallic crack (0.65s). */
  private bakeHullTremorCrack(ctx: AudioContext): AudioBuffer {
    const sr = ctx.sampleRate;
    const duration = 0.65;
    const length = Math.floor(sr * duration);
    const buffer = ctx.createBuffer(1, length, sr);
    const data = buffer.getChannelData(0);
    const rng = createRng(0x48554c4c);

    let brown = 0;
    for (let i = 0; i < length; i++) {
      const t = i / sr;
      const white = rng() * 2 - 1;
      brown = Math.max(-1, Math.min(1, (brown + 0.045 * white) / 1.02));

      // Sharp metallic fracture snap
      const crack = white * Math.exp(-t * 48) * 0.85;
      const dissonantMetal =
        (Math.sin(2 * Math.PI * 412 * t) +
          Math.sin(2 * Math.PI * 438 * t) +
          Math.sin(2 * Math.PI * 583 * t)) *
        0.16 *
        Math.exp(-t * 11);

      // Deep hull groan (64Hz dropping to 32Hz)
      const hullFreq = 32 + 32 * Math.exp(-t * 6);
      const tremor =
        (Math.sin(2 * Math.PI * hullFreq * t) * 0.65 + brown * 0.6) *
        Math.min(1, t / 0.02) *
        Math.exp(-t * 4.2);

      data[i] = Math.tanh((crack + dissonantMetal + tremor) * 1.3);
    }
    return buffer;
  }

  /** Warm forge ember crackle noise tail (0.95s). */
  private bakeEmberTail(ctx: AudioContext): AudioBuffer {
    const sr = ctx.sampleRate;
    const duration = 0.95;
    const length = Math.floor(sr * duration);
    const buffer = ctx.createBuffer(1, length, sr);
    const data = buffer.getChannelData(0);
    const rng = createRng(0x454d4252);

    let sizzle = 0;
    let popEnv = 0;
    for (let i = 0; i < length; i++) {
      const t = i / sr;
      const white = rng() * 2 - 1;
      sizzle += 0.12 * (white - sizzle);

      if (rng() > 0.9965) {
        popEnv = 0.65 + rng() * 0.35;
      } else {
        popEnv *= 0.975;
      }

      const env = Math.min(1, t / 0.04) * Math.exp(-t * 2.4);
      data[i] = (sizzle * 0.25 + white * popEnv * 0.55) * env;
    }
    return buffer;
  }

  /** Ritual taiko / war-drum membrane thud + rim click (0.48s). */
  private bakeTaikoDrum(ctx: AudioContext): AudioBuffer {
    const sr = ctx.sampleRate;
    const duration = 0.48;
    const length = Math.floor(sr * duration);
    const buffer = ctx.createBuffer(1, length, sr);
    const data = buffer.getChannelData(0);
    const rng = createRng(0x5441494b);

    let skinLp = 0;
    for (let i = 0; i < length; i++) {
      const t = i / sr;
      const pitch = 46 + 74 * Math.exp(-t * 26);
      const membrane = Math.sin(2 * Math.PI * pitch * t) * Math.exp(-t * 6.8) * 0.85;
      const overtone = Math.sin(2 * Math.PI * pitch * 1.58 * t) * Math.exp(-t * 16) * 0.26;

      const white = rng() * 2 - 1;
      skinLp += 0.22 * (white - skinLp);
      const beater = skinLp * Math.exp(-t * 65) * 0.72;

      data[i] = Math.tanh((membrane + overtone + beater) * 1.18);
    }
    return buffer;
  }

  /** Tight industrial / frame-drum rim snare clack (0.18s). */
  private bakeSnareClack(ctx: AudioContext): AudioBuffer {
    const sr = ctx.sampleRate;
    const duration = 0.18;
    const length = Math.floor(sr * duration);
    const buffer = ctx.createBuffer(1, length, sr);
    const data = buffer.getChannelData(0);
    const rng = createRng(0x534e4152);

    let hpPrev = 0;
    for (let i = 0; i < length; i++) {
      const t = i / sr;
      const white = rng() * 2 - 1;
      const hp = white - hpPrev * 0.75;
      hpPrev = white;

      const body = Math.sin(2 * Math.PI * (195 + 140 * Math.exp(-t * 55)) * t) * Math.exp(-t * 24) * 0.55;
      const snap = hp * Math.exp(-t * 22) * 0.65;
      data[i] = Math.tanh((body + snap) * 1.2);
    }
    return buffer;
  }

  /** Crisp metallic 16th-note darksynth hi-hat tick (0.07s). */
  private bakeHiHatTick(ctx: AudioContext): AudioBuffer {
    const sr = ctx.sampleRate;
    const duration = 0.07;
    const length = Math.floor(sr * duration);
    const buffer = ctx.createBuffer(1, length, sr);
    const data = buffer.getChannelData(0);
    const rng = createRng(0x48494854);

    let prev = 0;
    for (let i = 0; i < length; i++) {
      const t = i / sr;
      const white = rng() * 2 - 1;
      const hp = white - prev;
      prev = white * 0.85;
      const metallic =
        (Math.sin(2 * Math.PI * 3420 * t) + Math.sin(2 * Math.PI * 5180 * t)) * 0.2;
      data[i] = (hp * 0.55 + metallic) * Math.exp(-t * 68);
    }
    return buffer;
  }

  // =========================================================================
  // LOW-LEVEL VOICE HELPERS
  // =========================================================================

  private trackSource(node: AudioScheduledSourceNode): void {
    this.activeNodes.add(node);
    node.onended = () => {
      this.activeNodes.delete(node);
    };
  }

  private triggerBuffer(
    buffer: AudioBuffer,
    opts: {
      when: number;
      gain: number;
      playbackRate?: number;
      wetMix?: number;
      filterType?: BiquadFilterType;
      filterFreq?: number;
      filterFreqEnd?: number;
      filterDuration?: number;
    }
  ): void {
    if (!this.ctx || !this.sfxMasterGain) return;

    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.setValueAtTime(opts.playbackRate ?? 1, opts.when);

    const amp = this.ctx.createGain();
    amp.gain.setValueAtTime(opts.gain, opts.when);

    let tailNode: AudioNode = src;

    if (opts.filterType && opts.filterFreq) {
      const filter = this.ctx.createBiquadFilter();
      filter.type = opts.filterType;
      filter.frequency.setValueAtTime(opts.filterFreq, opts.when);
      if (opts.filterFreqEnd && opts.filterDuration) {
        filter.frequency.exponentialRampToValueAtTime(
          Math.max(20, opts.filterFreqEnd),
          opts.when + opts.filterDuration
        );
      }
      tailNode.connect(filter);
      tailNode = filter;
    }

    tailNode.connect(amp);
    amp.connect(this.sfxMasterGain);

    if (this.cavernConvolver && (opts.wetMix ?? 0) > 0) {
      const wet = this.ctx.createGain();
      wet.gain.setValueAtTime(opts.wetMix ?? 0.35, opts.when);
      amp.connect(wet);
      wet.connect(this.cavernConvolver);
    }

    this.trackSource(src);
    src.start(opts.when);
  }

  private triggerModalChime(
    when: number,
    baseFreq: number,
    ratios: number[],
    duration: number,
    gain: number,
    wetMix: number
  ): void {
    if (!this.ctx || !this.sfxMasterGain) return;

    const sumGain = this.ctx.createGain();
    sumGain.gain.setValueAtTime(0.0001, when);
    sumGain.gain.linearRampToValueAtTime(gain, when + 0.008);
    sumGain.gain.exponentialRampToValueAtTime(0.0001, when + duration);

    sumGain.connect(this.sfxMasterGain);
    if (this.cavernConvolver && wetMix > 0) {
      const wet = this.ctx.createGain();
      wet.gain.setValueAtTime(wetMix, when);
      sumGain.connect(wet);
      wet.connect(this.cavernConvolver);
    }

    ratios.forEach((ratio, idx) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      osc.type = idx === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(baseFreq * ratio, when);

      const partialGain = this.ctx.createGain();
      const partialDecay = duration / (1 + idx * 0.45);
      partialGain.gain.setValueAtTime(1 / (idx + 1), when);
      partialGain.gain.exponentialRampToValueAtTime(0.001, when + partialDecay);

      osc.connect(partialGain);
      partialGain.connect(sumGain);

      this.trackSource(osc);
      osc.start(when);
      osc.stop(when + duration + 0.05);
    });
  }

  private triggerBrassOrChoirVoice(opts: {
    when: number;
    freq: number;
    duration: number;
    gain: number;
    waveform: OscillatorType;
    detuneCents?: number;
    filterStart: number;
    filterPeak: number;
    filterEnd: number;
    attack: number;
    wetMix: number;
  }): void {
    if (!this.ctx || !this.sfxMasterGain) return;

    const osc = this.ctx.createOscillator();
    osc.type = opts.waveform;
    osc.frequency.setValueAtTime(opts.freq, opts.when);
    if (opts.detuneCents) {
      osc.detune.setValueAtTime(opts.detuneCents, opts.when);
    }

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 1.8;
    filter.frequency.setValueAtTime(opts.filterStart, opts.when);
    filter.frequency.exponentialRampToValueAtTime(
      Math.max(40, opts.filterPeak),
      opts.when + Math.min(opts.duration * 0.45, opts.attack + 0.25)
    );
    filter.frequency.exponentialRampToValueAtTime(
      Math.max(40, opts.filterEnd),
      opts.when + opts.duration
    );

    const amp = this.ctx.createGain();
    amp.gain.setValueAtTime(0.0001, opts.when);
    amp.gain.linearRampToValueAtTime(opts.gain, opts.when + opts.attack);
    amp.gain.setValueAtTime(opts.gain * 0.88, opts.when + opts.duration * 0.72);
    amp.gain.exponentialRampToValueAtTime(0.0001, opts.when + opts.duration);

    osc.connect(filter);
    filter.connect(amp);
    amp.connect(this.sfxMasterGain);

    if (this.cavernConvolver && opts.wetMix > 0) {
      const wet = this.ctx.createGain();
      wet.gain.setValueAtTime(opts.wetMix, opts.when);
      amp.connect(wet);
      wet.connect(this.cavernConvolver);
    }

    this.trackSource(osc);
    osc.start(opts.when);
    osc.stop(opts.when + opts.duration + 0.05);
  }

  private triggerMusicBuffer(
    buffer: AudioBuffer,
    when: number,
    gain: number,
    playbackRate: number,
    reverbSend: number
  ): void {
    if (!this.ctx || !this.musicBusGain) return;

    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.setValueAtTime(playbackRate, when);

    const amp = this.ctx.createGain();
    amp.gain.setValueAtTime(gain, when);

    src.connect(amp);
    amp.connect(this.musicBusGain);

    if (this.musicReverbSend && reverbSend > 0) {
      const send = this.ctx.createGain();
      send.gain.setValueAtTime(reverbSend, when);
      amp.connect(send);
      send.connect(this.musicReverbSend);
    }

    this.trackSource(src);
    src.start(when);
  }

  private triggerMusicSynth(opts: {
    when: number;
    freq: number;
    duration: number;
    gain: number;
    waveform: OscillatorType;
    subOctave?: boolean;
    filterStart: number;
    filterEnd: number;
    attack: number;
    reverbSend: number;
  }): void {
    if (!this.ctx || !this.musicBusGain) return;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 3.2;
    filter.frequency.setValueAtTime(opts.filterStart, opts.when);
    filter.frequency.exponentialRampToValueAtTime(
      Math.max(40, opts.filterEnd),
      opts.when + opts.duration
    );

    const amp = this.ctx.createGain();
    amp.gain.setValueAtTime(0.0001, opts.when);
    amp.gain.linearRampToValueAtTime(opts.gain, opts.when + opts.attack);
    amp.gain.exponentialRampToValueAtTime(0.0001, opts.when + opts.duration);

    filter.connect(amp);
    amp.connect(this.musicBusGain);

    if (this.musicReverbSend && opts.reverbSend > 0) {
      const send = this.ctx.createGain();
      send.gain.setValueAtTime(opts.reverbSend, opts.when);
      amp.connect(send);
      send.connect(this.musicReverbSend);
    }

    const osc = this.ctx.createOscillator();
    osc.type = opts.waveform;
    osc.frequency.setValueAtTime(opts.freq, opts.when);
    osc.connect(filter);
    this.trackSource(osc);
    osc.start(opts.when);
    osc.stop(opts.when + opts.duration + 0.03);

    if (opts.subOctave) {
      const sub = this.ctx.createOscillator();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(opts.freq * 0.5, opts.when);
      sub.connect(amp);
      this.trackSource(sub);
      sub.start(opts.when);
      sub.stop(opts.when + opts.duration + 0.03);
    }
  }

  private triggerMusicBrassStab(
    when: number,
    freqs: number[],
    duration: number,
    gain: number
  ): void {
    if (!this.ctx || !this.musicBusGain) return;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 1.6;
    filter.frequency.setValueAtTime(220, when);
    filter.frequency.exponentialRampToValueAtTime(1450, when + Math.min(0.18, duration * 0.35));
    filter.frequency.exponentialRampToValueAtTime(260, when + duration);

    const amp = this.ctx.createGain();
    amp.gain.setValueAtTime(0.0001, when);
    amp.gain.linearRampToValueAtTime(gain, when + 0.045);
    amp.gain.exponentialRampToValueAtTime(0.0001, when + duration);

    filter.connect(amp);
    amp.connect(this.musicBusGain);

    if (this.musicReverbSend) {
      const send = this.ctx.createGain();
      send.gain.setValueAtTime(0.75, when);
      amp.connect(send);
      send.connect(this.musicReverbSend);
    }

    freqs.forEach((f, idx) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f, when);
      osc.detune.setValueAtTime(idx % 2 === 0 ? -6 : 6, when);
      osc.connect(filter);
      this.trackSource(osc);
      osc.start(when);
      osc.stop(when + duration + 0.04);
    });
  }
}

export const soundEngine = new SoundEngine();
