import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { GameIconRune } from './GameIconRune';
import { CodeEditor } from './CodeEditor';
import { executeBossPhase1 } from '../engine/runners';
import { compute3070Equilibrium } from '../engine/store';
import { soundEngine } from '../engine/audio/soundEngine';
import type {
  BossRaidDefinition,
  PlayerSaveState,
  RealmDefinition,
} from '../types/game';

export interface BossRaidArenaProps {
  boss: BossRaidDefinition;
  realm: RealmDefinition;
  save: PlayerSaveState;
  agyConnected: boolean;
  practiceMode?: boolean;
  onExit: () => void;
  onBossDefeated: (boss: BossRaidDefinition, remainingSlaHp: number) => void;
  onToggleSfx?: () => void;
  onToggleMusic?: () => void;
}

interface LogEntry {
  id: number;
  text: string;
  tone: 'neutral' | 'ok' | 'bad' | 'gold';
}

function buildPortraitCandidates(primary: string, fallback: string): string[] {
  const list: string[] = [];
  const push = (v: string) => {
    if (v && !list.includes(v)) list.push(v);
  };
  push(primary);
  if (/\.png$/i.test(primary)) push(primary.replace(/\.png$/i, '.jpg'));
  if (/\.webp$/i.test(primary)) push(primary.replace(/\.webp$/i, '.jpg'));
  push(fallback);
  return list;
}

export const BossRaidArena: React.FC<BossRaidArenaProps> = ({
  boss,
  realm,
  save,
  agyConnected,
  practiceMode = false,
  onExit,
  onBossDefeated,
  onToggleSfx,
  onToggleMusic,
}) => {
  const eq = useMemo(() => compute3070Equilibrium(save), [save]);
  const effectiveBleedPerSec = boss.slaBleedPerSec * eq.slaBleedMultiplier;
  const phase2Threshold = boss.maxBossHp * 0.4;

  const editableTabIndex = Math.max(
    0,
    boss.phase1.tabs.findIndex((t) => t.editable)
  );
  const editableTab = boss.phase1.tabs[editableTabIndex];

  const [bossHp, setBossHp] = useState(boss.maxBossHp);
  const [slaHp, setSlaHp] = useState(boss.maxPlayerSlaHp);
  const [activeTabIdx, setActiveTabIdx] = useState(editableTabIndex);
  const [userCode, setUserCode] = useState(editableTab?.starterCode || '');
  const [strikeRunning, setStrikeRunning] = useState(false);
  const [clearedTestIds, setClearedTestIds] = useState<Record<string, boolean>>({});
  const [lastTestDetails, setLastTestDetails] = useState<Record<string, string>>({});
  const [phase1Output, setPhase1Output] = useState<string>('');
  const [phase1Error, setPhase1Error] = useState<string>('');

  // Phase 2 state
  const [usedActionIds, setUsedActionIds] = useState<Record<string, 'correct' | 'wrong'>>({});
  const [logs, setLogs] = useState<LogEntry[]>(() =>
    boss.phase2.liveLogStream.map((line, idx) => ({
      id: idx + 1,
      text: line,
      tone: 'neutral',
    }))
  );

  // FX, Outcome & Ascension Mutation
  const [slashKey, setSlashKey] = useState(0);
  const [damageKey, setDamageKey] = useState(0);
  const [shakeKey, setShakeKey] = useState(0);
  const [mutating, setMutating] = useState(false);
  const [mutationBanner, setMutationBanner] = useState<string | null>(null);
  const [portraitIdx, setPortraitIdx] = useState(0);
  const [backdropVisible, setBackdropVisible] = useState(true);

  const phase2TriggeredRef = useRef(false);
  const outcomeFiredRef = useRef(false);
  const slaHpRef = useRef(boss.maxPlayerSlaHp);
  const logContainerRef = useRef<HTMLDivElement | null>(null);
  const nextLogIdRef = useRef(boss.phase2.liveLogStream.length + 1);

  const isVictory = bossHp <= 0;
  const isDefeat = !isVictory && slaHp <= 0;
  const isPhase2 = !isVictory && bossHp <= phase2Threshold;

  const portraitCandidates = buildPortraitCandidates(boss.portraitArt, realm.bannerArt);
  const currentPortrait = portraitIdx < portraitCandidates.length ? portraitCandidates[portraitIdx] : null;

  const appendLog = useCallback((text: string, tone: LogEntry['tone']) => {
    const id = nextLogIdRef.current++;
    setLogs((prev) => [...prev, { id, text, tone }]);
  }, []);

  // Audio lifecycle: Boss intro + Phase 1 music on mount, cleanup on exit
  useEffect(() => {
    soundEngine.playBossIntro();
    soundEngine.startBossMusic(1);
    return () => {
      soundEngine.stopBossMusic();
    };
  }, [boss.id]);

  // Trigger Phase 2 music intensification at <= 40% Boss HP
  useEffect(() => {
    if (isPhase2 && !phase2TriggeredRef.current) {
      phase2TriggeredRef.current = true;
      soundEngine.setBossMusicPhase(2);
      setShakeKey((k) => k + 1);
      appendLog(`[PHASE II ESCALATION] ${boss.phase2.alertHeadline}`, 'bad');
    }
  }, [isPhase2, boss.phase2.alertHeadline, appendLog]);

  // Auto-scroll live telemetry terminal
  useEffect(() => {
    if (logContainerRef.current) {
      logContainerRef.current.scrollTop = logContainerRef.current.scrollHeight;
    }
  }, [logs]);

  // Continuous SLA HP bleed via requestAnimationFrame (clamped dt <= 0.25s)
  useEffect(() => {
    if (isVictory || isDefeat) return;
    let rafId = 0;
    let lastTs = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(0.25, Math.max(0, (now - lastTs) / 1000));
      lastTs = now;

      const next = Math.max(0, slaHpRef.current - effectiveBleedPerSec * dt);
      slaHpRef.current = next;
      setSlaHp(next);

      if (next > 0) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        soundEngine.playSlaDamage();
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [isVictory, isDefeat, effectiveBleedPerSec]);

  // Victory callback fires exactly once (skipped in practice mode)
  useEffect(() => {
    if (isVictory && !outcomeFiredRef.current) {
      outcomeFiredRef.current = true;
      soundEngine.stopBossMusic();
      soundEngine.playBossVictory();
      if (!practiceMode) {
        onBossDefeated(boss, Math.round(slaHpRef.current));
      }
    }
  }, [isVictory, boss, practiceMode, onBossDefeated]);

  // Stop music on defeat
  useEffect(() => {
    if (isDefeat && !outcomeFiredRef.current) {
      outcomeFiredRef.current = true;
      soundEngine.stopBossMusic();
      soundEngine.playSlaDamage();
    }
  }, [isDefeat]);

  // Strike handler for Phase 1
  const handlePhase1Strike = useCallback(async () => {
    if (strikeRunning || isPhase2 || isVictory || isDefeat) return;
    setStrikeRunning(true);
    setPhase1Error('');

    try {
      const res = await executeBossPhase1(boss.phase1, userCode);
      setLastTestDetails(res.testDetails || {});
      setPhase1Output(res.rawOutput || '');
      if (res.error) setPhase1Error(res.error);

      const passedSet = new Set(res.passedTestIds);
      const newlyPassed = boss.phase1.tests.filter(
        (t) => passedSet.has(t.id) && !clearedTestIds[t.id]
      );

      if (newlyPassed.length > 0) {
        const totalDmg = newlyPassed.reduce((acc, t) => acc + t.damageToBoss, 0);
        const comboIdx = Object.keys(clearedTestIds).length + newlyPassed.length;

        setClearedTestIds((prev) => {
          const next = { ...prev };
          for (const t of newlyPassed) next[t.id] = true;
          return next;
        });

        setBossHp((prev) => Math.max(0, prev - totalDmg));
        setSlashKey((k) => k + 1);
        setShakeKey((k) => k + 1);
        soundEngine.playTestStrikeHit(comboIdx);
      } else {
        // Recoil damage on failed strike
        const nextSla = Math.max(0, slaHpRef.current - 6);
        slaHpRef.current = nextSla;
        setSlaHp(nextSla);
        setDamageKey((k) => k + 1);
        setShakeKey((k) => k + 1);
        soundEngine.playSlaDamage();
      }
    } catch (err) {
      setPhase1Error(err instanceof Error ? err.message : String(err));
      const nextSla = Math.max(0, slaHpRef.current - 6);
      slaHpRef.current = nextSla;
      setSlaHp(nextSla);
      setDamageKey((k) => k + 1);
      soundEngine.playSlaDamage();
    } finally {
      setStrikeRunning(false);
    }
  }, [strikeRunning, isPhase2, isVictory, isDefeat, boss.phase1, userCode, clearedTestIds]);

  // Phase 2 SRE Mitigation Action
  const handleMitigation = (actionId: string) => {
    if (usedActionIds[actionId] || isVictory || isDefeat) return;
    const action = boss.phase2.actions.find((a) => a.id === actionId);
    if (!action) return;

    if (action.isCorrect) {
      setUsedActionIds((prev) => ({ ...prev, [actionId]: 'correct' }));
      const nextCorrectCount =
        Object.values(usedActionIds).filter((v) => v === 'correct').length + 1;

      setSlashKey((k) => k + 1);
      setShakeKey((k) => k + 1);
      soundEngine.playTestStrikeHit(4 + nextCorrectCount);
      appendLog(`[MITIGATED -${action.damageToBoss} HP] ${action.impactLog}`, 'ok');

      if (nextCorrectCount >= boss.phase2.requiredCorrectCount) {
        appendLog(`[ALL INCIDENT VECTORS NEUTRALIZED] ${boss.name} collapsing!`, 'gold');
        setBossHp(0);
      } else {
        setBossHp((prev) => Math.max(0, prev - action.damageToBoss));
      }
    } else {
      setUsedActionIds((prev) => ({ ...prev, [actionId]: 'wrong' }));
      const nextSla = Math.max(0, slaHpRef.current - action.slaPenalty);
      slaHpRef.current = nextSla;
      setSlaHp(nextSla);
      setDamageKey((k) => k + 1);
      setShakeKey((k) => k + 1);
      soundEngine.playSlaDamage();
      appendLog(`[PANIC ERROR -${action.slaPenalty}% SLA] ${action.impactLog}`, 'bad');
    }
  };

  // AI Ascension Mutate (local AGY Pro Bridge)
  const handleMutateBoss = async () => {
    if (!agyConnected || mutating || isPhase2 || isVictory || isDefeat) return;
    setMutating(true);
    try {
      const res = await fetch('/api/agy/mutate-boss', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bossName: boss.name,
          runner: boss.phase1.runner,
          currentStarterCode: userCode,
          brief: boss.phase1.brief,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        mutatedCode?: string;
        mutationSummary?: string;
        error?: string;
      };
      if (res.ok && data.mutatedCode) {
        setUserCode(data.mutatedCode);
        setActiveTabIdx(editableTabIndex);
        setMutationBanner(data.mutationSummary || 'Ascension mutation applied to editable file.');
        soundEngine.playRealmSwitch();
      } else {
        setMutationBanner(data.error || `Mutation unavailable (HTTP ${res.status}). Starter code unchanged.`);
      }
    } catch (err) {
      setMutationBanner(
        err instanceof Error ? `Mutation request failed: ${err.message}` : 'Mutation request failed.'
      );
    } finally {
      setMutating(false);
    }
  };

  const handleReAttempt = () => {
    phase2TriggeredRef.current = false;
    outcomeFiredRef.current = false;
    slaHpRef.current = boss.maxPlayerSlaHp;
    setBossHp(boss.maxBossHp);
    setSlaHp(boss.maxPlayerSlaHp);
    setClearedTestIds({});
    setLastTestDetails({});
    setPhase1Output('');
    setPhase1Error('');
    setUsedActionIds({});
    setUserCode(editableTab?.starterCode || '');
    setActiveTabIdx(editableTabIndex);
    setMutationBanner(null);
    setLogs(
      boss.phase2.liveLogStream.map((line, idx) => ({
        id: idx + 1,
        text: line,
        tone: 'neutral',
      }))
    );
    nextLogIdRef.current = boss.phase2.liveLogStream.length + 1;
    soundEngine.startBossMusic(1);
  };

  const handleEditorKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      void handlePhase1Strike();
      return;
    }
    if (e.key === 'Tab') {
      e.preventDefault();
      const target = e.currentTarget;
      const start = target.selectionStart;
      const end = target.selectionEnd;
      const next = `${userCode.slice(0, start)}  ${userCode.slice(end)}`;
      setUserCode(next);
      window.requestAnimationFrame(() => {
        target.selectionStart = target.selectionEnd = start + 2;
      });
    }
  };

  const bossHpPct = Math.max(0, Math.min(100, (bossHp / Math.max(1, boss.maxBossHp)) * 100));
  const slaPct = Math.max(0, Math.min(100, (slaHp / Math.max(1, boss.maxPlayerSlaHp)) * 100));
  const currentTab = boss.phase1.tabs[activeTabIdx] || editableTab;
  const correctMitigations = Object.values(usedActionIds).filter((v) => v === 'correct').length;

  return (
    <div
      className={`gow-boss-arena ${isPhase2 ? 'is-phase2' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label={`Apex Boss Encounter: ${boss.name}`}
    >
      {/* Atmospheric forge backdrop */}
      {backdropVisible && (
        <img
          src="./assets/art/forge-anvil-bg.jpg"
          alt=""
          className="gow-boss-backdrop"
          aria-hidden="true"
          onError={() => setBackdropVisible(false)}
        />
      )}
      <div className="gow-boss-backdrop-shade" />

      {/* Impact FX */}
      {slashKey > 0 && <div key={`slash-${slashKey}`} className="gow-slash-flash" />}
      {damageKey > 0 && <div key={`dmg-${damageKey}`} className="gow-damage-flash" />}

      <div key={`shake-${shakeKey}`} className={`gow-boss-content ${shakeKey > 0 ? 'gow-arena-shake' : ''}`}>
        {/* ============ COMBAT HEADER ============ */}
        <header className="gow-boss-header">
          <div className="gow-boss-portrait">
            {currentPortrait ? (
              <img
                src={currentPortrait}
                alt={boss.name}
                onError={() => setPortraitIdx((i) => i + 1)}
              />
            ) : (
              <GameIconRune icon={boss.relicIcon} size={38} color="oklch(0.80 0.135 82)" />
            )}
          </div>

          <div className="gow-boss-bars">
            <div className="gow-boss-name-row">
              <div>
                <h2 className="gow-boss-name">{boss.name}</h2>
                <div className="gow-boss-subtitle">
                  {boss.title}
                  {practiceMode ? ' · DEMO PRACTICE MODE' : ''}
                  {isPhase2 ? ' · PHASE II OVERDRIVE' : ''}
                </div>
              </div>
              <span className="gow-frame-tag is-gold">
                {boss.phase1.runner.toUpperCase()}
              </span>
            </div>

            {/* Boss HP Bar with 40% Phase II notch */}
            <div className="gow-bar-group">
              <div className="gow-bar-meta">
                <span>BOSS INTEGRITY</span>
                <span>
                  {Math.round(bossHp)} / {boss.maxBossHp} HP ({Math.round(bossHpPct)}%)
                </span>
              </div>
              <div className="gow-boss-hp-track">
                <div className="gow-boss-hp-fill" style={{ width: `${bossHpPct}%` }} />
                <div className="gow-phase2-notch" aria-hidden="true" />
                <span className="gow-phase2-notch-label">40% PHASE II</span>
              </div>
            </div>

            {/* Player Production SLA Integrity Bar */}
            <div className="gow-bar-group">
              <div className="gow-bar-meta">
                <span>PRODUCTION SLA INTEGRITY</span>
                <span style={{ color: slaPct <= 25 ? 'var(--gow-crimson-bright)' : 'var(--gow-emerald)' }}>
                  {slaPct.toFixed(1)}% · BLEED -{effectiveBleedPerSec.toFixed(2)}%/s
                  {eq.slaBleedMultiplier !== 1 ? ` (${eq.slaBleedMultiplier}x)` : ''}
                </span>
              </div>
              <div className="gow-sla-hp-track">
                <div
                  className={`gow-sla-hp-fill ${slaPct <= 25 ? 'is-crit' : slaPct <= 55 ? 'is-warn' : ''}`}
                  style={{ width: `${slaPct}%` }}
                />
              </div>
            </div>
          </div>

          <div className="gow-boss-controls">
            <div className="gow-boss-controls-row">
              {agyConnected && !isPhase2 && (
                <button
                  type="button"
                  className="gow-btn gow-btn-sm gow-btn-gold"
                  disabled={mutating || isVictory || isDefeat}
                  onClick={() => void handleMutateBoss()}
                  title="Inject fresh AI-generated production bugs into starter code"
                >
                  {mutating ? 'Mutating…' : '⚡ AI Ascension Mutate'}
                </button>
              )}
              <button
                type="button"
                className="gow-btn gow-btn-sm"
                onClick={onExit}
              >
                Retreat
              </button>
            </div>

            <div className="gow-boss-controls-row">
              {onToggleSfx && (
                <button
                  type="button"
                  className={`gow-btn gow-btn-sm ${save.sfxMuted ? 'gow-btn-ghost' : ''}`}
                  onClick={() => {
                    soundEngine.setSfxMuted(!save.sfxMuted);
                    onToggleSfx();
                  }}
                >
                  {save.sfxMuted ? 'SFX✕' : 'SFX ON'}
                </button>
              )}
              {onToggleMusic && (
                <button
                  type="button"
                  className={`gow-btn gow-btn-sm ${save.musicMuted ? 'gow-btn-ghost' : ''}`}
                  onClick={() => {
                    soundEngine.setMusicMuted(!save.musicMuted);
                    onToggleMusic();
                  }}
                >
                  {save.musicMuted ? '♪✕' : '♪ ON'}
                </button>
              )}
            </div>
          </div>
        </header>

        {/* ============ COMBAT BODY ============ */}
        <div className="gow-boss-body">
          {!isPhase2 ? (
            /* -------------------- PHASE 1: CODE STRIKE -------------------- */
            <>
              <div className="gow-boss-main-pane">
                {mutationBanner && (
                  <div className="gow-hint-box">
                    <strong style={{ fontFamily: 'var(--font-carved)', letterSpacing: '0.08em' }}>
                      ⚡ ASCENSION MUTATION INJECTED:{' '}
                    </strong>
                    {mutationBanner}
                  </div>
                )}

                <div className="gow-boss-panel">
                  <div className="gow-section-head">
                    <span className="gow-diamond-mark">◆</span>
                    <span>Phase I · Production Code Breach</span>
                  </div>
                  <p className="gow-section-prose">{boss.phase1.brief}</p>

                  <div className="gow-boss-tabs" role="tablist">
                    {boss.phase1.tabs.map((tab, idx) => (
                      <button
                        key={tab.filename}
                        type="button"
                        role="tab"
                        aria-selected={activeTabIdx === idx}
                        className={`gow-file-tab ${activeTabIdx === idx ? 'is-active' : ''}`}
                        onClick={() => setActiveTabIdx(idx)}
                      >
                        {tab.editable ? '✎ ' : '🔒 '}
                        {tab.filename}
                      </button>
                    ))}
                  </div>

                  {currentTab && (
                    <CodeEditor
                      ariaLabel={`Boss Phase 1 editor: ${currentTab.filename}`}
                      language={currentTab.language}
                      value={currentTab.editable ? userCode : currentTab.starterCode}
                      readOnly={!currentTab.editable}
                      onChange={(next) => {
                        if (currentTab.editable) setUserCode(next);
                      }}
                      onExecuteShortcut={() => {
                        if (currentTab.editable) void handlePhase1Strike();
                      }}
                      minHeight="330px"
                    />
                  )}

                  <div className="gow-trial-toolbar">
                    <button
                      type="button"
                      className="gow-btn gow-btn-gold"
                      disabled={strikeRunning}
                      onClick={() => void handlePhase1Strike()}
                    >
                      {strikeRunning
                        ? 'Executing Strike…'
                        : '⚔ Strike With Test Suite (Ctrl+Enter)'}
                    </button>
                    <span style={{ fontFamily: 'var(--font-mono)', fontSize: 10.5, color: 'var(--gow-ash)' }}>
                      Failed run recoils -6% SLA HP
                    </span>
                  </div>

                  {phase1Error && (
                    <div className="gow-raw-console" style={{ color: 'var(--gow-crimson-bright)' }}>
                      {phase1Error}
                    </div>
                  )}
                  {phase1Output && (
                    <pre className="gow-raw-console">{phase1Output}</pre>
                  )}
                </div>
              </div>

              <div className="gow-boss-side-pane">
                <div className="gow-boss-panel">
                  <div className="gow-section-head">
                    <span className="gow-diamond-mark">⚔</span>
                    <span>Boss Unit Strike Suite</span>
                  </div>
                  <p className="gow-section-prose" style={{ fontSize: 11.5, color: 'var(--gow-ash)' }}>
                    Break all unit shields to drive {boss.name} below 40% HP and trigger Phase II Crisis Telemetry.
                  </p>

                  {boss.phase1.tests.map((test) => {
                    const cleared = Boolean(clearedTestIds[test.id]);
                    const detail = lastTestDetails[test.id];
                    return (
                      <div
                        key={test.id}
                        className={`gow-strike-card ${cleared ? 'is-cleared' : detail ? 'is-failed' : ''}`}
                      >
                        <div className="gow-strike-top">
                          <span className="gow-strike-title">
                            {cleared ? '✓ ' : '◆ '}
                            {test.name}
                          </span>
                          <span className="gow-strike-dmg">{test.damageToBoss} DMG</span>
                        </div>
                        <div style={{ fontSize: 11, color: 'var(--gow-ash)' }}>
                          {test.description}
                        </div>
                        {detail && (
                          <div
                            style={{
                              fontFamily: 'var(--font-mono)',
                              fontSize: 10.5,
                              color: cleared ? 'var(--gow-emerald)' : 'var(--gow-crimson-bright)',
                              marginTop: 2,
                            }}
                          >
                            {detail}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          ) : (
            /* -------------------- PHASE 2: LIVE SRE INCIDENT CONSOLE -------------------- */
            <>
              <div className="gow-boss-main-pane">
                <div className="gow-phase2-alert" role="alert">
                  <div>
                    <div style={{ fontFamily: 'var(--font-mono)', fontSize: 9.5, color: 'var(--gow-gold)', letterSpacing: '0.12em' }}>
                      ◆ PHASE II · LIVE PRODUCTION INCIDENT
                    </div>
                    <h3 className="gow-phase2-alert-title">{boss.phase2.alertHeadline}</h3>
                  </div>
                  <span className="gow-frame-tag is-crimson">
                    {correctMitigations}/{boss.phase2.requiredCorrectCount} MITIGATED
                  </span>
                </div>

                <div className="gow-metrics-grid">
                  {boss.phase2.metricsSnapshot.map((m) => (
                    <div key={m.label} className={`gow-metric-tile is-${m.status}`}>
                      <div className="gow-metric-label">{m.label}</div>
                      <div className="gow-metric-value">{m.value}</div>
                    </div>
                  ))}
                </div>

                <div className="gow-boss-panel">
                  <div className="gow-section-head">
                    <span className="gow-diamond-mark">◆</span>
                    <span>Live Incident Telemetry Stream</span>
                  </div>
                  <div className="gow-log-terminal" ref={logContainerRef}>
                    {logs.map((entry) => (
                      <div
                        key={entry.id}
                        className={`gow-log-line ${
                          entry.tone === 'ok'
                            ? 'is-ok'
                            : entry.tone === 'bad'
                              ? 'is-bad'
                              : entry.tone === 'gold'
                                ? 'is-gold'
                                : ''
                        }`}
                      >
                        {entry.text}
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="gow-boss-side-pane">
                <div className="gow-boss-panel">
                  <div className="gow-section-head">
                    <span className="gow-diamond-mark">⚠</span>
                    <span>Execute Incident Mitigations</span>
                  </div>
                  <p className="gow-section-prose">{boss.phase2.prompt}</p>

                  <div className="gow-action-deck">
                    {boss.phase2.actions.map((action) => {
                      const status = usedActionIds[action.id];
                      return (
                        <button
                          key={action.id}
                          type="button"
                          disabled={Boolean(status)}
                          className={`gow-mitigation-btn ${
                            status === 'correct'
                              ? 'is-correct'
                              : status === 'wrong'
                                ? 'is-wrong'
                                : ''
                          }`}
                          onClick={() => handleMitigation(action.id)}
                        >
                          <div className="gow-mitigation-head">
                            <span className="gow-mitigation-cmd">{action.commandLabel}</span>
                            <span className="gow-mitigation-cat">
                              {status === 'correct'
                                ? 'MITIGATED'
                                : status === 'wrong'
                                  ? 'BACKFIRED'
                                  : action.category}
                            </span>
                          </div>
                          <span className="gow-mitigation-desc">{action.description}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* ============ VICTORY OVERLAY ============ */}
      {isVictory && (
        <div className="gow-outcome-card" role="alertdialog" aria-modal="true">
          <div className="gow-outcome-inner">
            <GameIconRune icon={boss.relicIcon} size={62} color="oklch(0.84 0.135 82)" />
            <div className="gow-hud-realm-kicker">
              <span className="gow-diamond-mark">★</span>
              <span>{practiceMode ? 'PRACTICE ENCOUNTER CLEARED' : 'REALM APEX RAID CONQUERED'}</span>
            </div>
            <h2 className="gow-outcome-title">BOSS SLAIN</h2>
            <p className="gow-section-prose" style={{ fontSize: 13 }}>
              {boss.name} shattered with <strong>{Math.round(slaHp)}% Production SLA Integrity</strong> remaining.
              {practiceMode
                ? ' (Demo Practice Mode — unlock the Tier-5 Keystone and Realm Gold Seals to claim the permanent Relic & XP.)'
                : ` Relic unlocked: ${boss.relicTitle} (+${boss.xpReward} Spine XP).`}
            </p>
            <div className="gow-boss-controls-row">
              <button type="button" className="gow-btn gow-btn-gold" onClick={onExit}>
                Return to Skill Tree
              </button>
              <button type="button" className="gow-btn" onClick={handleReAttempt}>
                Play Again
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ============ DEFEAT OVERLAY ============ */}
      {isDefeat && (
        <div className="gow-outcome-card" role="alertdialog" aria-modal="true">
          <div className="gow-outcome-inner is-defeat">
            <div className="gow-hud-realm-kicker" style={{ color: 'var(--gow-crimson-bright)' }}>
              <span>⚠</span>
              <span>SEV-1 POSTMORTEM REQUIRED</span>
            </div>
            <h2 className="gow-outcome-title">PRODUCTION OUTAGE</h2>
            <p className="gow-section-prose" style={{ fontSize: 13 }}>
              SLA Integrity breached 0% against {boss.name}. Refine your invariants, lower Vibe-Rot Corruption to slow passive bleed, and re-attempt the encounter.
            </p>
            <div className="gow-boss-controls-row">
              <button type="button" className="gow-btn gow-btn-crimson" onClick={handleReAttempt}>
                Re-Attempt Raid
              </button>
              <button type="button" className="gow-btn" onClick={onExit}>
                Retreat to Tree
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
