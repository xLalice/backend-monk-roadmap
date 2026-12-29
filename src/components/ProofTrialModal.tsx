import React, { useCallback, useEffect, useRef, useState } from 'react';
import { executeMicroLab, verifyGitHubProofUrl, type MicroLabRunResult } from '../engine/runners';
import { soundEngine } from '../engine/audio/soundEngine';
import { CodeEditor } from './CodeEditor';
import { DnsResolutionGame } from './DnsResolutionGame';
import type {
  MicroLabSpec,
  NodeUnlockState,
  ProofRecord,
  RunnerKind,
  SkillNode,
} from '../types/game';

export type ProofModalTab = 'guide' | 'lab' | 'oral' | 'gold';

export interface ProofTrialModalProps {
  node: SkillNode;
  nodeState: NodeUnlockState;
  proofRecord?: ProofRecord;
  initialTab?: ProofModalTab;
  agyConnected: boolean;
  onClose: () => void;
  onBronzeCleared: (node: SkillNode, usedHint: boolean) => void;
  onGoldCleared: (
    node: SkillNode,
    method: 'github-commit' | 'hardcore-trial' | 'agy-verified',
    commitUrl?: string,
    commitSummary?: string
  ) => void;
}

interface OralVerdict {
  passed: boolean;
  score: number;
  verdictHeadline: string;
  critique: string;
  followUpQuestion?: string;
  provider?: string;
}

const RUNNER_BADGE_LABELS: Record<RunnerKind, string> = {
  'pglite-sql': 'PGLITE POSTGRES 18 WASM',
  'ts-worker': 'TS SANDBOX',
  'go-compile': 'GO COMPILER',
  'infra-sim': 'INFRA SIMULATOR',
};

const STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'into', 'when', 'where', 'what', 'which',
  'how', 'why', 'are', 'was', 'were', 'has', 'have', 'had', 'not', 'but', 'can', 'will', 'use',
  'using', 'via', 'per', 'all', 'any', 'its', 'one', 'two', 'non', 'over', 'under', 'only',
  'must', 'should', 'would', 'could', 'than', 'then', 'they', 'them', 'their', 'about',
]);

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9_/-]+/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !STOPWORDS.has(w));
}

/** Strict client-side concept-coverage rubric fallback when offline or Public Tracker mode */
function gradeOralLocally(node: SkillNode, userAnswer: string): OralVerdict {
  const answerLower = userAnswer.toLowerCase().trim();
  const words = answerLower.split(/\s+/).filter(Boolean);
  const answerTokens = new Set(tokenize(userAnswer));
  const concepts = node.oralRubric.mustCoverConcepts.filter((c) => c.trim().length > 0);

  const covered: string[] = [];
  const missing: string[] = [];

  for (const concept of concepts) {
    const cLower = concept.toLowerCase().trim();
    if (answerLower.includes(cLower)) {
      covered.push(concept);
      continue;
    }
    const tokens = tokenize(concept);
    let hits = 0;
    for (const tok of tokens) {
      const stem = tok.length > 5 ? tok.slice(0, 5) : tok;
      const hit =
        answerTokens.has(tok) ||
        Array.from(answerTokens).some(
          (t) => t.startsWith(stem) || (t.length >= 4 && tok.startsWith(t))
        );
      if (hit) hits++;
    }
    const threshold = tokens.length <= 2 ? 1 : Math.ceil(tokens.length * 0.45);
    if (tokens.length > 0 && hits >= threshold) {
      covered.push(concept);
    } else {
      missing.push(concept);
    }
  }

  const coverageRatio = concepts.length > 0 ? covered.length / concepts.length : 1;
  const causalSignals = [
    'because', 'therefore', 'prevents', 'causes', 'guarantees', 'fails', 'otherwise',
    'trade-off', 'tradeoff', 'latency', 'throughput', 'race', 'atomic', 'consistent',
    'boundary', 'timeout', 'fallback', 'load', 'rollback', 'invariant', 'leak', 'memory',
    'lock', 'queue', 'cache', 'index', 'retry', 'idempoten', 'isolation', 'security',
  ];
  const causalHits = causalSignals.filter((sig) => answerLower.includes(sig)).length;
  const depthScore = Math.min(1, words.length / 45) * 15 + Math.min(1, causalHits / 3) * 15;
  let score = Math.round(coverageRatio * 70 + depthScore);

  if (words.length < 15) score = Math.min(score, 48);
  if (causalHits === 0 && words.length < 30) score = Math.min(score, 62);
  score = Math.max(0, Math.min(100, score));

  const passed = score >= 70 && coverageRatio >= 0.6 && words.length >= 18;
  const coveredText = covered.length > 0 ? `Covered: ${covered.join('; ')}.` : 'Covered: none of the core mechanics.';
  const missingText = missing.length > 0 ? ` Missing: ${missing.join('; ')}.` : ' All required mechanics addressed.';

  return {
    passed,
    score,
    verdictHeadline: passed
      ? `HOLDING THE LINE (${score}/100) — Oral Defense Passed`
      : `DEFENSE REJECTED (${score}/100) — Strengthen Production Model`,
    critique: `[Client Concept Rubric] ${coveredText}${missingText} (${words.length} words, ${causalHits} causal signal${causalHits === 1 ? '' : 's'}).`,
    followUpQuestion:
      missing.length > 0
        ? `Walk through what fails in production if "${missing[0]}" is violated under peak load.`
        : passed
          ? undefined
          : `Explain the concrete failure sequence and trade-off step-by-step for ${node.title}.`,
    provider: 'client-rubric',
  };
}

function formatClock(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function handleCodeTabIndent(
  e: React.KeyboardEvent<HTMLTextAreaElement>,
  value: string,
  setValue: (next: string) => void,
  onRunShortcut: () => void
) {
  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
    e.preventDefault();
    onRunShortcut();
    return;
  }
  if (e.key === 'Tab') {
    e.preventDefault();
    const target = e.currentTarget;
    const start = target.selectionStart;
    const end = target.selectionEnd;

    if (e.shiftKey) {
      const lineStart = value.lastIndexOf('\n', start - 1) + 1;
      if (value.slice(lineStart, lineStart + 2) === '  ') {
        const next = value.slice(0, lineStart) + value.slice(lineStart + 2);
        setValue(next);
        window.requestAnimationFrame(() => {
          target.selectionStart = Math.max(lineStart, start - 2);
          target.selectionEnd = Math.max(lineStart, end - 2);
        });
      }
      return;
    }

    const next = `${value.slice(0, start)}  ${value.slice(end)}`;
    setValue(next);
    window.requestAnimationFrame(() => {
      target.selectionStart = target.selectionEnd = start + 2;
    });
  }
}

export const ProofTrialModal: React.FC<ProofTrialModalProps> = ({
  node,
  nodeState,
  proofRecord,
  initialTab = 'lab',
  agyConnected,
  onClose,
  onBronzeCleared,
  onGoldCleared,
}) => {
  const [activeTab, setActiveTab] = useState<ProofModalTab>(initialTab);

  // Tab 1: Hands-On Micro-Lab
  const [labCode, setLabCode] = useState(node.bronzeTrial.starterCode);
  const [labRunning, setLabRunning] = useState(false);
  const [labResult, setLabResult] = useState<MicroLabRunResult | null>(null);
  const [hintRevealed, setHintRevealed] = useState(false);
  const [bronzeJustCleared, setBronzeJustCleared] = useState(false);

  // Tab 2: Oral Grill
  const [oralAnswer, setOralAnswer] = useState('');
  const [oralRunning, setOralRunning] = useState(false);
  const [oralVerdict, setOralVerdict] = useState<OralVerdict | null>(null);

  // Tab 3: Gold Seal Forge (3 Paths)
  const [githubUrl, setGithubUrl] = useState(proofRecord?.commitUrl || '');
  const [ghBusy, setGhBusy] = useState(false);
  const [ghStatus, setGhStatus] = useState<{ ok: boolean; msg: string } | null>(null);

  const [localRepoPath, setLocalRepoPath] = useState('/home/jlino/dev/backend-monk-roadmap');
  const [localRefQuery, setLocalRefQuery] = useState('');
  const [localBusy, setLocalBusy] = useState(false);
  const [localStatus, setLocalStatus] = useState<{ ok: boolean; msg: string } | null>(null);

  const hardcoreLimit = node.goldChallenge?.timeLimitSec ?? 180;
  const hardcoreStarter = node.goldChallenge?.starterCode ?? node.bronzeTrial.starterCode;
  const [hcPhase, setHcPhase] = useState<'idle' | 'active' | 'expired' | 'passed'>('idle');
  const [hcRemainingSec, setHcRemainingSec] = useState(hardcoreLimit);
  const [hcCode, setHcCode] = useState(hardcoreStarter);
  const [hcRunning, setHcRunning] = useState(false);
  const [hcResult, setHcResult] = useState<MicroLabRunResult | null>(null);
  const [goldJustForged, setGoldJustForged] = useState(false);
  const timerRef = useRef<number | null>(null);

  // Reset modal state whenever a different node opens
  useEffect(() => {
    setActiveTab(initialTab);
    setLabCode(node.bronzeTrial.starterCode);
    setLabResult(null);
    setHintRevealed(false);
    setBronzeJustCleared(false);
    setOralAnswer('');
    setOralVerdict(null);
    setGithubUrl(proofRecord?.commitUrl || '');
    setGhStatus(null);
    setLocalStatus(null);
    setHcPhase('idle');
    setHcRemainingSec(node.goldChallenge?.timeLimitSec ?? 180);
    setHcCode(node.goldChallenge?.starterCode ?? node.bronzeTrial.starterCode);
    setHcResult(null);
    setGoldJustForged(false);
  }, [node.id, initialTab]);

  // Escape key closes modal
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  // Hardcore countdown timer
  useEffect(() => {
    if (hcPhase !== 'active') {
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
      return;
    }

    timerRef.current = window.setInterval(() => {
      setHcRemainingSec((prev) => {
        if (prev <= 1) {
          setHcPhase('expired');
          soundEngine.playSlaDamage();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => {
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [hcPhase]);

  // Tab 1 runner
  const handleRunLab = useCallback(async () => {
    if (labRunning) return;
    setLabRunning(true);
    try {
      const res = await executeMicroLab(node.bronzeTrial, labCode);
      setLabResult(res);
      if (res.passed) {
        soundEngine.playBronzeUnlock();
        setBronzeJustCleared(true);
        onBronzeCleared(node, hintRevealed);
      } else {
        soundEngine.playSlaDamage();
      }
    } catch (err) {
      setLabResult({
        passed: false,
        results: [
          {
            name: 'Execution Error',
            passed: false,
            detail: err instanceof Error ? err.message : String(err),
          },
        ],
        error: err instanceof Error ? err.message : String(err),
      });
      soundEngine.playSlaDamage();
    } finally {
      setLabRunning(false);
    }
  }, [labRunning, node, labCode, hintRevealed, onBronzeCleared]);

  // Tab 2 oral grill
  const handleSubmitOral = useCallback(async () => {
    const trimmed = oralAnswer.trim();
    if (oralRunning || !trimmed) return;
    setOralRunning(true);
    try {
      let verdict: OralVerdict | null = null;
      if (agyConnected) {
        try {
          const res = await fetch('/api/agy/oral-grill', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              nodeTitle: node.title,
              question: node.oralRubric.question,
              mustCoverConcepts: node.oralRubric.mustCoverConcepts,
              userAnswer: trimmed,
            }),
          });
          if (res.ok) {
            const data = (await res.json()) as OralVerdict;
            if (typeof data.passed === 'boolean' && typeof data.score === 'number') {
              verdict = data;
            }
          }
        } catch {
          // Graceful fallback to strict client rubric
        }
      }

      const finalVerdict = verdict ?? gradeOralLocally(node, trimmed);
      setOralVerdict(finalVerdict);

      if (finalVerdict.passed) {
        soundEngine.playBronzeUnlock();
        setBronzeJustCleared(true);
        onBronzeCleared(node, false);
      } else {
        soundEngine.playSlaDamage();
      }
    } finally {
      setOralRunning(false);
    }
  }, [oralAnswer, oralRunning, agyConnected, node, onBronzeCleared]);

  // Tab 3 Path A: Public GitHub URL
  const handleVerifyGitHub = async () => {
    if (ghBusy) return;
    setGhBusy(true);
    setGhStatus(null);
    try {
      const res = await verifyGitHubProofUrl(githubUrl);
      setGhStatus({ ok: res.verified, msg: res.summary });
      if (res.verified) {
        soundEngine.playGoldSealForge();
        setGoldJustForged(true);
        onGoldCleared(node, 'github-commit', githubUrl.trim(), res.summary);
      }
    } finally {
      setGhBusy(false);
    }
  };

  // Tab 3 Path B: Local Antigravity Git
  const handleVerifyLocalGit = async () => {
    if (localBusy || !agyConnected) return;
    setLocalBusy(true);
    setLocalStatus(null);
    try {
      const res = await fetch('/api/agy/verify-local-git', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          repoPath: localRepoPath.trim(),
          commitOrGrep: localRefQuery.trim(),
          nodeId: node.id,
        }),
      });
      const data = (await res.json()) as {
        verified?: boolean;
        summary?: string;
        commitHash?: string;
        reason?: string;
        error?: string;
      };
      if (res.ok && data.verified) {
        const refTag = data.commitHash ? `#${data.commitHash.slice(0, 8)}` : '';
        const summary = data.summary || `Verified local git proof in ${localRepoPath}`;
        setLocalStatus({ ok: true, msg: summary });
        soundEngine.playGoldSealForge();
        setGoldJustForged(true);
        onGoldCleared(node, 'agy-verified', `${localRepoPath.trim()}${refTag}`, summary);
      } else {
        setLocalStatus({
          ok: false,
          msg: data.reason || data.error || 'No matching local git proof found.',
        });
      }
    } catch (err) {
      setLocalStatus({
        ok: false,
        msg: err instanceof Error ? err.message : 'Failed reaching /api/agy/verify-local-git.',
      });
    } finally {
      setLocalBusy(false);
    }
  };

  // Tab 3 Path C: Hardcore Timed Trial
  const handleStartHardcore = () => {
    setHcCode(hardcoreStarter);
    setHcResult(null);
    setHcRemainingSec(hardcoreLimit);
    setHcPhase('active');
    soundEngine.playRealmSwitch();
  };

  const handleRunHardcore = useCallback(async () => {
    if (hcRunning || hcPhase !== 'active') return;
    setHcRunning(true);
    try {
      const spec: MicroLabSpec = node.goldChallenge
        ? {
            ...node.bronzeTrial,
            title: `Hardcore Gold Trial: ${node.title}`,
            brief: node.goldChallenge.prompt,
            starterCode: node.goldChallenge.starterCode,
            solutionCode: node.goldChallenge.solutionCode,
            validatorJs: node.goldChallenge.validatorJs,
            goMeta: undefined, // gold challenges carry their own validator; bronze goMeta doesn't apply
            hint: '',
          }
        : node.bronzeTrial;

      const res = await executeMicroLab(spec, hcCode);
      setHcResult(res);
      if (res.passed) {
        setHcPhase('passed');
        setGoldJustForged(true);
        soundEngine.playGoldSealForge();
        onGoldCleared(
          node,
          'hardcore-trial',
          undefined,
          `Cleared Hardcore Timed Trial (no hints) with ${formatClock(hcRemainingSec)} remaining.`
        );
      } else {
        soundEngine.playSlaDamage();
      }
    } catch (err) {
      setHcResult({
        passed: false,
        results: [
          {
            name: 'Execution Error',
            passed: false,
            detail: err instanceof Error ? err.message : String(err),
          },
        ],
        error: err instanceof Error ? err.message : String(err),
      });
      soundEngine.playSlaDamage();
    } finally {
      setHcRunning(false);
    }
  }, [hcRunning, hcPhase, node, hcCode, hcRemainingSec, onGoldCleared]);

  const oralWordCount = oralAnswer.trim() ? oralAnswer.trim().split(/\s+/).length : 0;
  const isAlreadyGold = nodeState === 'gold' || goldJustForged;

  return (
    <div
      className="gow-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="proof-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="gow-modal-frame">
        {/* Header */}
        <div className="gow-modal-head">
          <div className="gow-modal-title-wrap">
            <div className="gow-modal-kicker">
              <span className="gow-diamond-mark">◆</span>
              <span>PROOF FORGE</span>
              <span>·</span>
              <span>TIER {node.tier}</span>
              {isAlreadyGold && <span style={{ color: 'var(--gow-gold)' }}>· ⚜ GOLD SEALED</span>}
              {!isAlreadyGold && (nodeState === 'bronze' || bronzeJustCleared) && (
                <span style={{ color: 'var(--gow-emerald)' }}>· BRONZE CLEARED</span>
              )}
            </div>
            <h2 id="proof-modal-title" className="gow-modal-title">
              {node.title}
            </h2>
          </div>
          <button
            type="button"
            className="gow-btn gow-btn-sm"
            onClick={onClose}
            aria-label="Close Proof Forge"
          >
            Close [Esc]
          </button>
        </div>

        {/* Carved Forge Tabs */}
        <div className="gow-modal-tabs" role="tablist">
          {node.id === 'r1-dns' && (
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'guide'}
              className={`gow-modal-tab ${activeTab === 'guide' ? 'is-active' : ''}`}
              onClick={() => setActiveTab('guide')}
            >
              <span>🧭</span>
              <span>7-Step DNS Game</span>
            </button>
          )}
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'lab'}
            className={`gow-modal-tab ${activeTab === 'lab' ? 'is-active' : ''}`}
            onClick={() => setActiveTab('lab')}
          >
            <span>⚔</span>
            <span>Micro-Lab (Bronze)</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'oral'}
            className={`gow-modal-tab ${activeTab === 'oral' ? 'is-active' : ''}`}
            onClick={() => setActiveTab('oral')}
          >
            <span>🗣</span>
            <span>Principal Oral Grill</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'gold'}
            className={`gow-modal-tab ${activeTab === 'gold' ? 'is-active' : ''}`}
            onClick={() => setActiveTab('gold')}
          >
            <span>⚜</span>
            <span>Gold Skill Labour</span>
          </button>
        </div>

        {/* Modal Body */}
        <div className="gow-modal-body">
          {/* ===================== OPTIONAL 7-STEP INTERACTIVE GAME ===================== */}
          {activeTab === 'guide' && node.id === 'r1-dns' && (
            <DnsResolutionGame
              onJumpToChallenge={() => setActiveTab('lab')}
              onJumpToGold={() => setActiveTab('gold')}
            />
          )}

          {/* ===================== TAB 1: MICRO-LAB ===================== */}
          {activeTab === 'lab' && (
            <>
              <div className="gow-lab-top">
                <div style={{ minWidth: 0 }}>
                  <h3 className="gow-section-head" style={{ marginBottom: 4 }}>
                    <span className="gow-diamond-mark">◆</span>
                    <span>{node.bronzeTrial.title}</span>
                  </h3>
                  <p className="gow-section-prose">{node.bronzeTrial.brief}</p>
                </div>
                <span className="gow-runner-badge">
                  {RUNNER_BADGE_LABELS[node.bronzeTrial.runner]}
                </span>
              </div>

              <div>
                <label className="gow-label">
                  Trial Code Editor (CodeMirror 6 · Tab indents · Ctrl+Enter executes)
                </label>
                <CodeEditor
                  ariaLabel="Bronze Proof Trial Code Editor"
                  language={
                    node.bronzeTrial.runner === 'pglite-sql'
                      ? 'sql'
                      : node.bronzeTrial.runner === 'go-compile'
                        ? 'go'
                        : node.bronzeTrial.runner === 'infra-sim'
                          ? 'conf'
                          : 'typescript'
                  }
                  value={labCode}
                  onChange={setLabCode}
                  onExecuteShortcut={() => void handleRunLab()}
                  minHeight="250px"
                />
              </div>

              <div className="gow-trial-toolbar">
                <div className="gow-trial-toolbar-group">
                  <button
                    type="button"
                    className="gow-btn gow-btn-gold"
                    disabled={labRunning}
                    onClick={() => void handleRunLab()}
                  >
                    {labRunning ? 'Executing Suite…' : '⚡ Execute Proof Suite'}
                  </button>
                  <button
                    type="button"
                    className="gow-btn gow-btn-sm gow-btn-ghost"
                    onClick={() => {
                      setLabCode(node.bronzeTrial.starterCode);
                      setLabResult(null);
                    }}
                  >
                    Reset Starter
                  </button>
                </div>

                {!hintRevealed ? (
                  <button
                    type="button"
                    className="gow-btn gow-btn-sm"
                    onClick={() => setHintRevealed(true)}
                  >
                    Reveal Hint (+18% Corruption)
                  </button>
                ) : (
                  <span className="gow-frame-tag is-crimson">HINT USED (+18% ROT)</span>
                )}
              </div>

              {hintRevealed && (
                <div className="gow-hint-box">
                  <strong style={{ fontFamily: 'var(--font-carved)', letterSpacing: '0.08em' }}>
                    ORACLE HINT:{' '}
                  </strong>
                  {node.bronzeTrial.hint}
                </div>
              )}

              {labResult && (
                <>
                  <div className={`gow-status-banner ${labResult.passed ? 'is-victory' : 'is-danger'}`}>
                    <div>
                      <strong style={{ fontFamily: 'var(--font-carved)', letterSpacing: '0.08em' }}>
                        {labResult.passed
                          ? 'BRONZE PROOF CONQUERED — FOG BURNED BACK'
                          : 'PROOF SUITE FAILED — REFINE & RE-RUN'}
                      </strong>
                      {labResult.error && (
                        <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11, marginTop: 3 }}>
                          {labResult.error}
                        </div>
                      )}
                    </div>
                    {labResult.passed && (
                      <button
                        type="button"
                        className="gow-btn gow-btn-sm gow-btn-gold"
                        onClick={() => setActiveTab('gold')}
                      >
                        Forge Gold Seal →
                      </button>
                    )}
                  </div>

                  <div className="gow-results-list">
                    {labResult.results.map((r, i) => (
                      <div
                        key={`${r.name}-${i}`}
                        className={`gow-result-row ${r.passed ? 'is-pass' : 'is-fail'}`}
                      >
                        <div style={{ minWidth: 0 }}>
                          <div className="gow-result-name">
                            {r.passed ? '✓' : '✕'} {r.name}
                          </div>
                          <div className="gow-result-detail">{r.detail}</div>
                        </div>
                        <span className={`gow-frame-tag ${r.passed ? 'is-emerald' : 'is-crimson'}`}>
                          {r.passed ? 'PASS' : 'FAIL'}
                        </span>
                      </div>
                    ))}
                  </div>

                  {labResult.rawOutput && (
                    <pre className="gow-raw-console">{labResult.rawOutput}</pre>
                  )}
                </>
              )}
            </>
          )}

          {/* ===================== TAB 2: ORAL GRILL ===================== */}
          {activeTab === 'oral' && (
            <>
              <div className="gow-lab-top">
                <div>
                  <h3 className="gow-section-head" style={{ marginBottom: 4 }}>
                    <span className="gow-diamond-mark">◆</span>
                    <span>Socratic Principal Review</span>
                  </h3>
                  <p style={{ margin: 0, fontSize: 14, color: 'var(--gow-ivory)', lineHeight: 1.5 }}>
                    {node.oralRubric.question}
                  </p>
                  <p style={{ margin: '6px 0 0', fontSize: 11, color: 'var(--gow-ash)' }}>
                    Pass threshold: 70/100 score · Explain concrete failure modes, invariants, and trade-offs (
                    {node.oralRubric.mustCoverConcepts.length} core rubric concepts evaluated). Passing grants Bronze Unlock!
                  </p>
                </div>
                <span className="gow-runner-badge">
                  {agyConnected ? '⚡ LIVE AGY PRO' : 'CLIENT RUBRIC'}
                </span>
              </div>

              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 5 }}>
                  <label htmlFor="oral-defense-input" className="gow-label" style={{ marginBottom: 0 }}>
                    Your Architectural Defense (Ctrl+Enter submits)
                  </label>
                  <span style={{ fontFamily: 'var(--font-mono)', fontSize: 10.5, color: oralWordCount >= 18 ? 'var(--gow-emerald)' : 'var(--gow-ash)' }}>
                    {oralWordCount} words
                  </span>
                </div>
                <textarea
                  id="oral-defense-input"
                  className="gow-textarea"
                  placeholder="Walk through the exact mechanism, invariants, and what breaks under concurrent traffic or partial outage..."
                  value={oralAnswer}
                  onChange={(e) => setOralAnswer(e.target.value)}
                  onKeyDown={(e) => {
                    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                      e.preventDefault();
                      void handleSubmitOral();
                    }
                  }}
                />
              </div>

              <div className="gow-trial-toolbar">
                <button
                  type="button"
                  className="gow-btn gow-btn-gold"
                  disabled={oralRunning || oralAnswer.trim().length < 8}
                  onClick={() => void handleSubmitOral()}
                >
                  {oralRunning ? 'Principal Grading…' : 'Submit Defense'}
                </button>
              </div>

              {oralVerdict && (
                <div className={`gow-status-banner ${oralVerdict.passed ? 'is-victory' : 'is-danger'}`} style={{ flexDirection: 'column', alignItems: 'stretch' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                    <strong style={{ fontFamily: 'var(--font-carved)', letterSpacing: '0.07em', fontSize: 13 }}>
                      {oralVerdict.verdictHeadline}
                    </strong>
                    <span className={`gow-frame-tag ${oralVerdict.passed ? 'is-emerald' : 'is-crimson'}`}>
                      {oralVerdict.score}/100 · {(oralVerdict.provider || 'rubric').toUpperCase()}
                    </span>
                  </div>
                  <p className="gow-section-prose" style={{ color: 'var(--gow-ivory)' }}>
                    {oralVerdict.critique}
                  </p>
                  {oralVerdict.followUpQuestion && (
                    <div className="gow-hint-box" style={{ marginTop: 4 }}>
                      <strong style={{ fontFamily: 'var(--font-carved)', fontSize: 10.5, letterSpacing: '0.08em' }}>
                        FOLLOW-UP PROBE:{' '}
                      </strong>
                      {oralVerdict.followUpQuestion}
                    </div>
                  )}
                </div>
              )}
            </>
          )}

          {/* ===================== TAB 3: GOLD SKILL LABOUR FORGE ===================== */}
          {activeTab === 'gold' && (
            <>
              <div className="gow-mission-box">
                <h3 className="gow-section-head">
                  <span className="gow-diamond-mark">⚜</span>
                  <span>Real-World Gold Skill Labour Mission</span>
                </h3>
                <p className="gow-section-prose">{node.skillLabourTask}</p>
              </div>

              {isAlreadyGold && (
                <div className="gow-status-banner is-gold">
                  <div>
                    <strong style={{ fontFamily: 'var(--font-carved)', letterSpacing: '0.09em' }}>
                      ★ GOLD SKILL LABOUR SEAL FORGED
                    </strong>
                    <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11, marginTop: 2 }}>
                      {proofRecord?.commitSummary || 'Verified mastery sealed in your Portfolio Ledger.'}
                    </div>
                  </div>
                  <span className="gow-frame-tag is-gold">
                    {(proofRecord?.goldMethod || 'verified').toUpperCase()}
                  </span>
                </div>
              )}

              <div className="gow-gold-paths">
                {/* Path 1: Public GitHub Commit / PR Verifier */}
                <div className="gow-gold-card">
                  <h4 className="gow-gold-card-title">
                    <span>1. Public GitHub Commit / PR</span>
                    <span className="gow-frame-tag">GITHUB API</span>
                  </h4>
                  <p className="gow-section-prose" style={{ fontSize: 11.5 }}>
                    Paste a real public commit or merged PR URL containing non-empty code changes proving this labour.
                  </p>
                  <div>
                    <label htmlFor="gh-proof-url" className="gow-label">
                      Commit or PR URL
                    </label>
                    <input
                      id="gh-proof-url"
                      type="url"
                      className="gow-input"
                      placeholder="https://github.com/owner/repo/commit/abc1234"
                      value={githubUrl}
                      onChange={(e) => setGithubUrl(e.target.value)}
                    />
                  </div>
                  <button
                    type="button"
                    className="gow-btn gow-btn-gold"
                    disabled={ghBusy || !githubUrl.trim()}
                    onClick={() => void handleVerifyGitHub()}
                  >
                    {ghBusy ? 'Verifying on GitHub…' : 'Verify GitHub Proof'}
                  </button>
                  {ghStatus && (
                    <div
                      className="gow-raw-console"
                      style={{
                        color: ghStatus.ok ? 'var(--gow-emerald)' : 'var(--gow-crimson-bright)',
                        borderColor: ghStatus.ok ? 'var(--gow-emerald)' : 'var(--gow-crimson)',
                      }}
                    >
                      {ghStatus.msg}
                    </div>
                  )}
                </div>

                {/* Path 2: Local Antigravity Git Verifier */}
                <div className="gow-gold-card">
                  <h4 className="gow-gold-card-title">
                    <span>2. Local Antigravity Git</span>
                    <span className={`gow-frame-tag ${agyConnected ? 'is-gold' : ''}`}>
                      {agyConnected ? '⚡ LIVE BRIDGE' : 'BRIDGE OFFLINE'}
                    </span>
                  </h4>
                  <p className="gow-section-prose" style={{ fontSize: 11.5 }}>
                    Verify private work or BeaconCRM commits directly under <code>/home/jlino/dev/</code> via git ref, message grep, or diff pickaxe.
                  </p>
                  <div>
                    <label htmlFor="local-repo-path" className="gow-label">
                      Local Repo Path
                    </label>
                    <input
                      id="local-repo-path"
                      type="text"
                      className="gow-input"
                      placeholder="/home/jlino/dev/beacon-crm"
                      value={localRepoPath}
                      disabled={!agyConnected}
                      onChange={(e) => setLocalRepoPath(e.target.value)}
                    />
                  </div>
                  <div>
                    <label htmlFor="local-ref-query" className="gow-label">
                      Commit SHA, Message Grep, or Code Symbol
                    </label>
                    <input
                      id="local-ref-query"
                      type="text"
                      className="gow-input"
                      placeholder="e.g. FORCE ROW LEVEL SECURITY or abc1234"
                      value={localRefQuery}
                      disabled={!agyConnected}
                      onChange={(e) => setLocalRefQuery(e.target.value)}
                    />
                  </div>
                  <button
                    type="button"
                    className="gow-btn gow-btn-gold"
                    disabled={!agyConnected || localBusy || !localRepoPath.trim() || !localRefQuery.trim()}
                    onClick={() => void handleVerifyLocalGit()}
                  >
                    {!agyConnected
                      ? 'Requires Local AGY Bridge'
                      : localBusy
                        ? 'Scanning Git History…'
                        : 'Verify Local Commit'}
                  </button>
                  {localStatus && (
                    <div
                      className="gow-raw-console"
                      style={{
                        color: localStatus.ok ? 'var(--gow-emerald)' : 'var(--gow-crimson-bright)',
                        borderColor: localStatus.ok ? 'var(--gow-emerald)' : 'var(--gow-crimson)',
                      }}
                    >
                      {localStatus.msg}
                    </div>
                  )}
                </div>

                {/* Path 3: Hardcore Timed Trial (No Hints) */}
                <div className="gow-gold-card is-full">
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
                    <div>
                      <h4 className="gow-gold-card-title" style={{ justifyContent: 'flex-start' }}>
                        <span>3. Hardcore Timed Trial (Hints Disabled)</span>
                        <span className="gow-frame-tag is-crimson">{hardcoreLimit}s LIMIT</span>
                      </h4>
                      <p className="gow-section-prose" style={{ fontSize: 11.5, marginTop: 4 }}>
                        {node.goldChallenge?.prompt ||
                          'No private repo? Conquer this node’s full proof suite from scratch before the clock hits 00:00 with zero hints.'}
                      </p>
                    </div>
                    <span className={`gow-countdown-clock ${hcRemainingSec <= 30 && hcPhase === 'active' ? 'is-critical' : ''}`}>
                      {formatClock(hcRemainingSec)}
                    </span>
                  </div>

                  {hcPhase === 'idle' && (
                    <div>
                      <button
                        type="button"
                        className="gow-btn gow-btn-crimson"
                        onClick={handleStartHardcore}
                      >
                        ⏱ Start {hardcoreLimit}s Hardcore Trial
                      </button>
                    </div>
                  )}

                  {hcPhase === 'expired' && (
                    <div className="gow-status-banner is-danger">
                      <strong style={{ fontFamily: 'var(--font-carved)', letterSpacing: '0.08em' }}>
                        TIME EXPIRED (00:00) — SEAL REMAINED LOCKED
                      </strong>
                      <button
                        type="button"
                        className="gow-btn gow-btn-sm gow-btn-crimson"
                        onClick={handleStartHardcore}
                      >
                        Retry Timed Trial
                      </button>
                    </div>
                  )}

                  {(hcPhase === 'active' || hcPhase === 'passed') && (
                    <>
                      <CodeEditor
                        ariaLabel="Hardcore Gold Trial Code Editor"
                        language={
                          node.bronzeTrial.runner === 'pglite-sql'
                            ? 'sql'
                            : node.bronzeTrial.runner === 'go-compile'
                              ? 'go'
                              : node.bronzeTrial.runner === 'infra-sim'
                                ? 'conf'
                                : 'typescript'
                        }
                        value={hcCode}
                        readOnly={hcPhase === 'passed'}
                        onChange={setHcCode}
                        onExecuteShortcut={() => void handleRunHardcore()}
                        minHeight="200px"
                      />

                      <div className="gow-trial-toolbar">
                        <button
                          type="button"
                          className="gow-btn gow-btn-gold"
                          disabled={hcRunning || hcPhase !== 'active'}
                          onClick={() => void handleRunHardcore()}
                        >
                          {hcPhase === 'passed'
                            ? '⚜ Hardcore Trial Passed'
                            : hcRunning
                              ? 'Checking…'
                              : '⚡ Submit Before Timeout'}
                        </button>
                        <span className="gow-frame-tag">HINTS DISABLED</span>
                      </div>

                      {hcResult && (
                        <div className="gow-results-list">
                          {hcResult.results.map((r, i) => (
                            <div
                              key={`hc-${r.name}-${i}`}
                              className={`gow-result-row ${r.passed ? 'is-pass' : 'is-fail'}`}
                            >
                              <div>
                                <div className="gow-result-name">
                                  {r.passed ? '✓' : '✕'} {r.name}
                                </div>
                                <div className="gow-result-detail">{r.detail}</div>
                              </div>
                              <span className={`gow-frame-tag ${r.passed ? 'is-emerald' : 'is-crimson'}`}>
                                {r.passed ? 'PASS' : 'FAIL'}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
