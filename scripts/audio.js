/* SPINEFORGE // BEACON-OS — Procedural Web Audio Flight-Deck Synthesizer */
(function (root, factory) {
  if (typeof module !== "undefined" && module.exports) {
    module.exports = factory();
  } else {
    root.SPINEFORGE_AUDIO = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  let ctx = null;
  let muted = false;

  function ensureCtx() {
    if (muted) return null;
    if (typeof window === "undefined") return null;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!ctx) {
      try {
        ctx = new AudioCtx();
      } catch (_) {
        return null;
      }
    }
    if (ctx && ctx.state === "suspended") {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function tone(freq, endFreq, durationSec, type, gainPeak, delaySec) {
    const c = ensureCtx();
    if (!c) return;
    const start = c.currentTime + (delaySec || 0);
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = type || "triangle";
    osc.frequency.setValueAtTime(freq, start);
    if (endFreq && endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), start + durationSec);
    }
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(gainPeak || 0.08, start + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + durationSec);
    osc.connect(gain);
    gain.connect(c.destination);
    osc.start(start);
    osc.stop(start + durationSec + 0.015);
  }

  return {
    setMuted(flag) {
      muted = Boolean(flag);
    },
    isMuted() {
      return muted;
    },
    click() {
      tone(680, 320, 0.032, "triangle", 0.05, 0);
    },
    cardSelect() {
      tone(420, 640, 0.06, "sine", 0.06, 0);
      tone(840, 920, 0.05, "triangle", 0.045, 0.045);
    },
    taskCheck() {
      tone(523.25, 659.25, 0.075, "triangle", 0.065, 0);
      tone(783.99, 1046.5, 0.11, "sine", 0.07, 0.06);
    },
    comboHit(combo) {
      const step = Math.min(Number(combo) || 1, 8);
      const base = 440 * Math.pow(1.09, step);
      tone(base, base * 1.25, 0.09, "triangle", 0.08, 0);
      tone(base * 1.5, base * 1.75, 0.13, "sine", 0.075, 0.055);
    },
    sev1Alert() {
      tone(155, 98, 0.22, "sawtooth", 0.085, 0);
      tone(142, 82, 0.26, "sawtooth", 0.085, 0.18);
    },
    bossHit() {
      tone(220, 80, 0.12, "square", 0.06, 0);
      tone(660, 880, 0.11, "triangle", 0.07, 0.05);
    },
    bossVictory() {
      const notes = [440, 554.37, 659.25, 880];
      notes.forEach((n, idx) => {
        tone(n, n * 1.02, 0.16, "triangle", 0.08, idx * 0.085);
      });
    },
    chaosPing() {
      tone(980, 490, 0.11, "sawtooth", 0.06, 0);
      tone(980, 490, 0.11, "sawtooth", 0.06, 0.13);
    }
  };
});
