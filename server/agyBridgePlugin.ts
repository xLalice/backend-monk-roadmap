import { execFile } from 'node:child_process';
import fs from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { Plugin } from 'vite';
import type { PlayerSaveState, ProofRecord, RunnerKind } from '../src/types/game';

const SAVE_RELATIVE_PATH = 'public/save-state.json';
const SYNC_COMMIT_MESSAGE = 'chore(save): sync Backend Monk RPG skill tree progress';
const ALLOWED_DEV_ROOT = '/home/jlino/dev';
const MAX_BODY_BYTES = 2 * 1024 * 1024;
const CLI_TIMEOUT_MS = 50_000;
const GIT_TIMEOUT_MS = 30_000;

interface CliBinaries {
  agyPath: string | null;
  geminiPath: string | null;
}

interface OralGrillRequest {
  nodeTitle: string;
  question: string;
  mustCoverConcepts: string[];
  userAnswer: string;
}

interface OralGrillResponse {
  passed: boolean;
  score: number;
  verdictHeadline: string;
  critique: string;
  followUpQuestion?: string;
  provider?: 'agy' | 'gemini' | 'deterministic-rubric';
}

interface MutateBossRequest {
  bossName: string;
  runner: RunnerKind;
  currentStarterCode: string;
  brief: string;
}

interface MutateBossResponse {
  mutatedCode: string;
  mutationSummary: string;
  provider?: 'agy' | 'gemini' | 'deterministic-remix';
}

interface ExecResult {
  ok: boolean;
  exitCode: number | null;
  stdout: string;
  stderr: string;
  timedOut: boolean;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonNegativeFinite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function isExecutableFile(filePath: string): boolean {
  try {
    const stat = fs.statSync(filePath);
    if (!stat.isFile()) return false;
    fs.accessSync(filePath, fs.constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

function findExecutable(name: string, explicitCandidates: string[]): string | null {
  const pathDirs = (process.env.PATH ?? '').split(path.delimiter).filter(Boolean);
  const candidates = new Set<string>([
    ...explicitCandidates,
    ...pathDirs.map((dir) => path.join(dir, name)),
  ]);

  for (const candidate of candidates) {
    if (isExecutableFile(candidate)) {
      return candidate;
    }
  }
  return null;
}

function detectCliBinaries(): CliBinaries {
  const home = os.homedir();
  const agyPath = findExecutable('agy', [
    '/home/jlino/.local/bin/agy',
    path.join(home, '.local', 'bin', 'agy'),
  ]);
  const geminiPath = findExecutable('gemini', [
    '/home/jlino/.nvm/versions/node/v22.17.0/bin/gemini',
    path.join(home, '.nvm', 'versions', 'node', 'v22.17.0', 'bin', 'gemini'),
  ]);
  return { agyPath, geminiPath };
}

function buildCliEnv(binaries: CliBinaries): NodeJS.ProcessEnv {
  const extraDirs = [
    '/home/jlino/.local/bin',
    binaries.agyPath ? path.dirname(binaries.agyPath) : '',
    binaries.geminiPath ? path.dirname(binaries.geminiPath) : '',
  ].filter(Boolean);

  const currentDirs = (process.env.PATH ?? '').split(path.delimiter).filter(Boolean);
  const merged = Array.from(new Set([...extraDirs, ...currentDirs])).join(path.delimiter);
  return {
    ...process.env,
    PATH: merged,
    NO_COLOR: '1',
  };
}

function runCommand(
  binary: string,
  args: string[],
  options: { cwd: string; timeoutMs: number; env?: NodeJS.ProcessEnv },
): Promise<ExecResult> {
  return new Promise((resolve) => {
    execFile(
      binary,
      args,
      {
        cwd: options.cwd,
        timeout: options.timeoutMs,
        maxBuffer: 4 * 1024 * 1024,
        env: options.env ?? process.env,
        windowsHide: true,
      },
      (error, stdout, stderr) => {
        if (!error) {
          resolve({
            ok: true,
            exitCode: 0,
            stdout: String(stdout ?? ''),
            stderr: String(stderr ?? ''),
            timedOut: false,
          });
          return;
        }
        const errObj = error as NodeJS.ErrnoException & {
          code?: number | string;
          killed?: boolean;
          signal?: string | null;
        };
        const timedOut = Boolean(errObj.killed && errObj.signal === 'SIGTERM');
        const exitCode = typeof errObj.code === 'number' ? errObj.code : null;
        resolve({
          ok: false,
          exitCode,
          stdout: String(stdout ?? ''),
          stderr: String(stderr ?? error.message ?? ''),
          timedOut,
        });
      },
    );
  });
}

function sendJson(res: ServerResponse, statusCode: number, payload: unknown): void {
  const body = JSON.stringify(payload);
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(body);
}

function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let totalBytes = 0;
    let settled = false;

    const fail = (err: Error & { statusCode?: number }) => {
      if (settled) return;
      settled = true;
      reject(err);
    };

    req.on('data', (chunk: Buffer | string) => {
      const buf = typeof chunk === 'string' ? Buffer.from(chunk, 'utf8') : chunk;
      totalBytes += buf.length;
      if (totalBytes > MAX_BODY_BYTES) {
        const err = new Error('Request payload exceeds 2 MB limit') as Error & { statusCode?: number };
        err.statusCode = 413;
        fail(err);
        req.destroy();
        return;
      }
      chunks.push(buf);
    });

    req.on('error', (err) => {
      const wrapped = new Error(`Request stream error: ${err.message}`) as Error & {
        statusCode?: number;
      };
      wrapped.statusCode = 400;
      fail(wrapped);
    });

    req.on('end', () => {
      if (settled) return;
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) {
        settled = true;
        resolve({});
        return;
      }
      try {
        const parsed: unknown = JSON.parse(raw);
        if (!isPlainObject(parsed)) {
          const err = new Error('JSON body must be an object') as Error & { statusCode?: number };
          err.statusCode = 400;
          fail(err);
          return;
        }
        settled = true;
        resolve(parsed);
      } catch {
        const err = new Error('Invalid JSON request body') as Error & { statusCode?: number };
        err.statusCode = 400;
        fail(err);
      }
    });
  });
}

function validateSaveState(
  raw: unknown,
): { ok: true; value: PlayerSaveState } | { ok: false; error: string } {
  if (!isPlainObject(raw)) {
    return { ok: false, error: 'Save state must be a JSON object.' };
  }
  if (raw.version !== 4) {
    return { ok: false, error: 'Unsupported save state version (expected version: 4).' };
  }
  if (typeof raw.updatedAt !== 'string' || raw.updatedAt.trim().length === 0) {
    return { ok: false, error: 'updatedAt must be a non-empty ISO timestamp string.' };
  }
  if (typeof raw.playerName !== 'string' || raw.playerName.trim().length === 0 || raw.playerName.length > 80) {
    return { ok: false, error: 'playerName must be a string between 1 and 80 characters.' };
  }

  const numericFields: Array<keyof PlayerSaveState> = [
    'spineXp',
    'goldSeals',
    'corruption',
    'manualActionsCount',
    'aiAssistedActionsCount',
    'focusMinutes',
  ];
  for (const field of numericFields) {
    if (!isNonNegativeFinite(raw[field])) {
      return { ok: false, error: `${field} must be a finite non-negative number.` };
    }
  }
  if ((raw.corruption as number) > 100) {
    return { ok: false, error: 'corruption must be between 0 and 100.' };
  }

  if (!isPlainObject(raw.unlockedNodes)) {
    return { ok: false, error: 'unlockedNodes must be an object map.' };
  }
  const unlockedNodes: Record<string, 'bronze' | 'gold'> = {};
  for (const [nodeId, tier] of Object.entries(raw.unlockedNodes)) {
    if (!nodeId || (tier !== 'bronze' && tier !== 'gold')) {
      return {
        ok: false,
        error: `Invalid unlockedNodes entry for "${nodeId}" (expected 'bronze' or 'gold').`,
      };
    }
    unlockedNodes[nodeId] = tier;
  }

  if (!isPlainObject(raw.proofs)) {
    return { ok: false, error: 'proofs must be an object map.' };
  }
  const validGoldMethods = new Set(['github-commit', 'hardcore-trial', 'agy-verified']);
  const proofs: Record<string, ProofRecord> = {};
  for (const [key, entry] of Object.entries(raw.proofs)) {
    if (!isPlainObject(entry) || typeof entry.nodeId !== 'string' || entry.nodeId.length === 0) {
      return { ok: false, error: `Invalid proofs entry for "${key}".` };
    }
    if (entry.goldMethod !== undefined && (typeof entry.goldMethod !== 'string' || !validGoldMethods.has(entry.goldMethod))) {
      return { ok: false, error: `Invalid goldMethod for proof "${key}".` };
    }
    const cleanProof: ProofRecord = { nodeId: entry.nodeId };
    if (typeof entry.bronzeClearedAt === 'string') cleanProof.bronzeClearedAt = entry.bronzeClearedAt;
    if (typeof entry.goldClearedAt === 'string') cleanProof.goldClearedAt = entry.goldClearedAt;
    if (typeof entry.goldMethod === 'string') {
      cleanProof.goldMethod = entry.goldMethod as ProofRecord['goldMethod'];
    }
    if (typeof entry.commitUrl === 'string') cleanProof.commitUrl = entry.commitUrl;
    if (typeof entry.commitSummary === 'string') cleanProof.commitSummary = entry.commitSummary;
    if (typeof entry.notes === 'string') cleanProof.notes = entry.notes;
    proofs[key] = cleanProof;
  }

  if (!isPlainObject(raw.defeatedBosses)) {
    return { ok: false, error: 'defeatedBosses must be an object map.' };
  }
  const defeatedBosses: PlayerSaveState['defeatedBosses'] = {};
  for (const [bossId, entry] of Object.entries(raw.defeatedBosses)) {
    if (
      !isPlainObject(entry) ||
      typeof entry.clearedAt !== 'string' ||
      !isNonNegativeFinite(entry.remainingSlaHp) ||
      !isNonNegativeFinite(entry.ascensionLevel)
    ) {
      return { ok: false, error: `Invalid defeatedBosses entry for "${bossId}".` };
    }
    defeatedBosses[bossId] = {
      clearedAt: entry.clearedAt,
      remainingSlaHp: entry.remainingSlaHp,
      ascensionLevel: entry.ascensionLevel,
    };
  }

  if (typeof raw.sfxMuted !== 'boolean' || typeof raw.musicMuted !== 'boolean') {
    return { ok: false, error: 'sfxMuted and musicMuted must be booleans.' };
  }

  return {
    ok: true,
    value: {
      version: 4,
      updatedAt: raw.updatedAt,
      playerName: raw.playerName.trim(),
      spineXp: raw.spineXp as number,
      goldSeals: raw.goldSeals as number,
      corruption: raw.corruption as number,
      manualActionsCount: raw.manualActionsCount as number,
      aiAssistedActionsCount: raw.aiAssistedActionsCount as number,
      focusMinutes: raw.focusMinutes as number,
      unlockedNodes,
      proofs,
      defeatedBosses,
      sfxMuted: raw.sfxMuted,
      musicMuted: raw.musicMuted,
    },
  };
}

function writeJsonAtomically(targetPath: string, data: unknown): void {
  const dir = path.dirname(targetPath);
  fs.mkdirSync(dir, { recursive: true });
  const tempPath = path.join(dir, `.save-state.${process.pid}.${Date.now()}.tmp`);
  fs.writeFileSync(tempPath, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
  fs.renameSync(tempPath, targetPath);
}

function extractFirstJsonObject(text: string): Record<string, unknown> | null {
  const trimmed = text.trim();
  if (!trimmed) return null;

  const tryParse = (candidate: string): Record<string, unknown> | null => {
    try {
      const parsed: unknown = JSON.parse(candidate);
      if (isPlainObject(parsed)) {
        for (const envelopeKey of ['structured_output', 'result', 'response', 'output']) {
          const inner = parsed[envelopeKey];
          if (typeof inner === 'string') {
            const nested = extractFirstJsonObject(inner);
            if (nested) return nested;
          } else if (isPlainObject(inner)) {
            return inner;
          }
        }
        return parsed;
      }
      return null;
    } catch {
      return null;
    }
  };

  const direct = tryParse(trimmed);
  if (direct) return direct;

  const fenceRegex = /```(?:json)?\s*([\s\S]*?)```/gi;
  let match: RegExpExecArray | null;
  while ((match = fenceRegex.exec(trimmed)) !== null) {
    const inside = tryParse(match[1].trim());
    if (inside) return inside;
  }

  // Balanced-brace scan ignoring braces inside JSON strings
  let start = -1;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
      continue;
    }
    if (ch === '{') {
      if (depth === 0) start = i;
      depth++;
    } else if (ch === '}' && depth > 0) {
      depth--;
      if (depth === 0 && start !== -1) {
        const sliced = tryParse(trimmed.slice(start, i + 1));
        if (sliced) return sliced;
        start = -1;
      }
    }
  }
  return null;
}

async function invokeLocalAiJson(
  prompt: string,
  repoRoot: string,
  binaries: CliBinaries,
): Promise<{ provider: 'agy' | 'gemini'; data: Record<string, unknown> } | null> {
  const env = buildCliEnv(binaries);

  if (binaries.agyPath) {
    const agyRes = await runCommand(
      binaries.agyPath,
      [
        '-p',
        prompt,
        '--output-format',
        'text',
        '--disable-slash-commands',
        '--print-timeout',
        '45s',
      ],
      { cwd: repoRoot, timeoutMs: CLI_TIMEOUT_MS, env },
    );
    if (agyRes.ok && agyRes.stdout.trim()) {
      const parsed = extractFirstJsonObject(agyRes.stdout);
      if (parsed) {
        return { provider: 'agy', data: parsed };
      }
    }
  }

  if (binaries.geminiPath) {
    const gemRes = await runCommand(
      binaries.geminiPath,
      ['-p', prompt, '-o', 'text'],
      { cwd: repoRoot, timeoutMs: CLI_TIMEOUT_MS, env },
    );
    if (gemRes.ok && gemRes.stdout.trim()) {
      const parsed = extractFirstJsonObject(gemRes.stdout);
      if (parsed) {
        return { provider: 'gemini', data: parsed };
      }
    }
  }

  return null;
}

const STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'into', 'when', 'where', 'what', 'which',
  'how', 'why', 'are', 'was', 'were', 'has', 'have', 'had', 'not', 'but', 'can', 'will', 'use',
  'using', 'via', 'per', 'all', 'any', 'its', 'one', 'two', 'non', 'over', 'under', 'only',
  'must', 'should', 'would', 'could', 'than', 'then', 'they', 'them', 'their', 'about',
]);

const CONCEPT_ALIASES: Record<string, string[]> = {
  rls: ['row level security', 'row-level security', 'policy', 'tenant'],
  tx: ['transaction', 'trx', 'atomic', 'commit', 'rollback'],
  acid: ['atomicity', 'consistency', 'isolation', 'durability'],
  idempotent: ['idempotency', 'retry', 'duplicate', 'dedup', 'key'],
  backoff: ['exponential', 'jitter', 'retry storm', 'thundering herd'],
  backpressure: ['load shed', '503', 'bounded queue', 'rate limit', 'semaphore'],
  deadlock: ['lock order', 'skip locked', 'for update', 'wait graph'],
  index: ['b-tree', 'btree', 'gin', 'composite', 'seq scan', 'selectivity', 'buffers'],
  explain: ['analyze', 'buffers', 'query plan', 'cost', 'index scan'],
  slo: ['sli', 'error budget', 'burn rate', 'latency', 'availability'],
  otel: ['opentelemetry', 'trace', 'span', 'context propagation', 'correlation'],
  outbox: ['transactional outbox', 'relay', 'skip locked', 'at-least-once'],
  pkce: ['code_verifier', 'code_challenge', 'oauth', 'authorization code'],
  goroutine: ['channel', 'select', 'context', 'leak', 'race', 'waitgroup'],
  context: ['cancel', 'deadline', 'timeout', 'propagation'],
  cap: ['consistency', 'availability', 'partition', 'split brain'],
  rag: ['embedding', 'pgvector', 'hybrid', 'bm25', 'retrieval', 'chunk'],
  injection: ['prompt injection', 'sanitize', 'allowlist', 'privilege', 'sandbox'],
};

function tokenizeWords(input: string): string[] {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9_/-]+/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !STOPWORDS.has(w));
}

function deterministicOralGrill(req: OralGrillRequest): OralGrillResponse {
  const answerLower = req.userAnswer.toLowerCase().trim();
  const answerWords = answerLower.split(/\s+/).filter(Boolean);
  const answerTokens = new Set(tokenizeWords(req.userAnswer));

  const concepts = req.mustCoverConcepts.filter((c) => c.trim().length > 0);
  const covered: string[] = [];
  const missing: string[] = [];

  for (const concept of concepts) {
    const cLower = concept.toLowerCase().trim();
    if (answerLower.includes(cLower)) {
      covered.push(concept);
      continue;
    }

    const tokens = tokenizeWords(concept);
    let matchedCount = 0;
    for (const token of tokens) {
      const stem = token.length > 5 ? token.slice(0, 5) : token;
      const directMatch =
        answerTokens.has(token) ||
        Array.from(answerTokens).some((t) => t.startsWith(stem) || (t.length >= 4 && token.startsWith(t)));

      const aliasList = CONCEPT_ALIASES[token] ?? [];
      const aliasMatch = aliasList.some((alias) => answerLower.includes(alias));

      if (directMatch || aliasMatch) {
        matchedCount++;
      }
    }
    const threshold = tokens.length <= 2 ? 1 : Math.ceil(tokens.length * 0.5);
    if (tokens.length > 0 && matchedCount >= threshold) {
      covered.push(concept);
    } else {
      missing.push(concept);
    }
  }

  const coverageRatio = concepts.length > 0 ? covered.length / concepts.length : 1;

  // Check for causal/trade-off reasoning rather than keyword dumping
  const causalSignals = [
    'because', 'therefore', 'so that', 'prevents', 'causes', 'guarantees', 'fails when',
    'otherwise', 'trade-off', 'tradeoff', 'instead of', 'latency', 'throughput', 'race',
    'atomic', 'consistent', 'boundary', 'bound', 'timeout', 'fallback', 'under load',
    'blast radius', 'rollback', 'invariant', 'leak', 'memory', 'disk', 'lock', 'queue',
  ];
  const causalHits = causalSignals.filter((sig) => answerLower.includes(sig)).length;
  const depthScore = Math.min(1, answerWords.length / 45) * 15 + Math.min(1, causalHits / 3) * 15;
  const coverageScore = coverageRatio * 70;

  let score = Math.round(coverageScore + depthScore);
  if (answerWords.length < 15) {
    score = Math.min(score, 48);
  }
  if (causalHits === 0 && answerWords.length < 30) {
    score = Math.min(score, 62);
  }
  score = Math.max(0, Math.min(100, score));

  const passed = score >= 70 && coverageRatio >= 0.6 && answerWords.length >= 18;

  const coveredNote =
    covered.length > 0 ? `Covered: ${covered.join(', ')}.` : 'Covered: none of the core invariants.';
  const missingNote =
    missing.length > 0 ? ` Missing: ${missing.join(', ')}.` : ' All required rubric concepts were addressed.';

  let verdictHeadline: string;
  let critique: string;
  let followUpQuestion: string | undefined;

  if (passed) {
    verdictHeadline = `HOLDING THE LINE (${score}/100) — Core Mechanics Verified`;
    critique = `[Local Deterministic Rubric] ${coveredNote}${missingNote} Reasoning depth showed ${causalHits} causal/failure-mode signal(s) across ${answerWords.length} words.`;
    if (missing.length > 0) {
      followUpQuestion = `Before closing ${req.nodeTitle}, tighten the gap: how does "${missing[0]}" change your failure behavior under peak traffic or partial outage?`;
    }
  } else {
    verdictHeadline = `REJECTED AT REVIEW (${score}/100) — Incomplete Production Model`;
    critique = `[Local Deterministic Rubric] ${coveredNote}${missingNote} Answer length (${answerWords.length} words) and causal depth (${causalHits} mechanical signal(s)) do not yet clear the Principal bar.`;
    if (missing.length > 0) {
      followUpQuestion = `Explain concretely how "${missing[0]}" behaves during failure or concurrent contention in ${req.nodeTitle}. What breaks if it is omitted?`;
    } else {
      followUpQuestion = `You named the right terms, but skipped the mechanism. Walk step-by-step through what happens in production when ${req.nodeTitle} hits a partial failure.`;
    }
  }

  return {
    passed,
    score,
    verdictHeadline,
    critique,
    ...(followUpQuestion ? { followUpQuestion } : {}),
    provider: 'deterministic-rubric',
  };
}

function normalizeOralGrillResult(
  data: Record<string, unknown>,
  provider: 'agy' | 'gemini',
): OralGrillResponse | null {
  if (typeof data.passed !== 'boolean') return null;
  const rawScore = typeof data.score === 'number' && Number.isFinite(data.score) ? data.score : null;
  if (rawScore === null) return null;
  if (typeof data.verdictHeadline !== 'string' || !data.verdictHeadline.trim()) return null;
  if (typeof data.critique !== 'string' || !data.critique.trim()) return null;

  const followUp =
    typeof data.followUpQuestion === 'string' && data.followUpQuestion.trim().length > 0
      ? data.followUpQuestion.trim()
      : undefined;

  return {
    passed: data.passed,
    score: Math.max(0, Math.min(100, Math.round(rawScore))),
    verdictHeadline: data.verdictHeadline.trim(),
    critique: data.critique.trim(),
    ...(followUp ? { followUpQuestion: followUp } : {}),
    provider,
  };
}

function stripOuterCodeFence(code: string): string {
  const trimmed = code.trim();
  const match = trimmed.match(/^```[a-zA-Z0-9_-]*\n([\s\S]*?)\n```$/);
  return match ? match[1] : code;
}

function extractRequiredIdentifiers(code: string, runner: RunnerKind): string[] {
  const ids = new Set<string>();
  if (runner === 'pglite-sql') {
    for (const m of code.matchAll(/CREATE\s+(?:OR\s+REPLACE\s+)?(?:TABLE|VIEW|FUNCTION|POLICY)\s+(?:IF\s+NOT\s+EXISTS\s+)?([a-zA-Z_][a-zA-Z0-9_.]*)/gi)) {
      ids.add(m[1].toLowerCase());
    }
  } else if (runner === 'go-compile') {
    for (const m of code.matchAll(/\bfunc\s+(?:\([^)]+\)\s*)?([A-Za-z_][A-Za-z0-9_]*)\s*\(/g)) {
      ids.add(m[1]);
    }
  } else if (runner === 'ts-worker') {
    for (const m of code.matchAll(/\b(?:export\s+)?(?:async\s+)?function\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*\(/g)) {
      ids.add(m[1]);
    }
    for (const m of code.matchAll(/\bexport\s+(?:const|let)\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*=/g)) {
      ids.add(m[1]);
    }
  }
  return Array.from(ids);
}

function preservesIdentifiers(original: string, mutated: string, runner: RunnerKind): boolean {
  const required = extractRequiredIdentifiers(original, runner);
  if (required.length === 0) return true;
  const hay = runner === 'pglite-sql' ? mutated.toLowerCase() : mutated;
  return required.every((id) => hay.includes(id));
}

function deterministicBossMutation(req: MutateBossRequest): MutateBossResponse {
  const code = req.currentStarterCode;
  const rules: Array<{
    runners: RunnerKind[];
    match: RegExp;
    replace: string | ((substring: string, ...args: string[]) => string);
    summary: string;
  }> = [
    {
      runners: ['pglite-sql'],
      match: /\s+SKIP\s+LOCKED\b/i,
      replace: '',
      summary: 'Ascension Remix (deterministic): Removed SKIP LOCKED clause from queue selection, causing worker lock contention and duplicate blocking under concurrent pollers.',
    },
    {
      runners: ['pglite-sql'],
      match: /\bFORCE\s+ROW\s+LEVEL\s+SECURITY\b/i,
      replace: 'ROW LEVEL SECURITY',
      summary: 'Ascension Remix (deterministic): Downgraded FORCE ROW LEVEL SECURITY to plain ROW LEVEL SECURITY so table owners silently bypass tenant isolation.',
    },
    {
      runners: ['pglite-sql'],
      match: /\s+ON\s+CONFLICT\s+(?:\([^)]*\)\s+)?DO\s+NOTHING\b/i,
      replace: '',
      summary: 'Ascension Remix (deterministic): Stripped ON CONFLICT DO NOTHING idempotency guard, exposing retried writes to unique-constraint failures.',
    },
    {
      runners: ['go-compile'],
      match: /\bdefer\s+cancel\s*\(\s*\)/,
      replace: '// cancel omitted in remix',
      summary: 'Ascension Remix (deterministic): Removed defer cancel() on derived context, leaking timer/context goroutines across requests.',
    },
    {
      runners: ['go-compile', 'ts-worker'],
      match: />=/,
      replace: '>',
      summary: 'Ascension Remix (deterministic): Mutated inclusive >= boundary check to strict >, introducing an off-by-one threshold bug under exact-limit inputs.',
    },
    {
      runners: ['go-compile', 'ts-worker'],
      match: /<=/,
      replace: '<',
      summary: 'Ascension Remix (deterministic): Mutated inclusive <= boundary check to strict <, introducing an off-by-one boundary flaw.',
    },
    {
      runners: ['infra-sim'],
      match: /(proxy_read_timeout\s+)\d+s/i,
      replace: (_m, prefix: string) => `${prefix}1s`,
      summary: 'Ascension Remix (deterministic): Reduced proxy_read_timeout to 1s, triggering premature 504 Gateway Timeout storms on slow upstream queries.',
    },
    {
      runners: ['infra-sim'],
      match: /(worker_connections\s+)\d+/i,
      replace: (_m, prefix: string) => `${prefix}16`,
      summary: 'Ascension Remix (deterministic): Throttled worker_connections down to 16, exhausting edge sockets under burst traffic.',
    },
  ];

  for (const rule of rules) {
    if (!rule.runners.includes(req.runner)) continue;
    if (rule.match.test(code)) {
      const next =
        typeof rule.replace === 'string'
          ? code.replace(rule.match, rule.replace)
          : code.replace(rule.match, rule.replace);
      if (next !== code && preservesIdentifiers(code, next, req.runner)) {
        return {
          mutatedCode: next,
          mutationSummary: rule.summary,
          provider: 'deterministic-remix',
        };
      }
    }
  }

  return {
    mutatedCode: code,
    mutationSummary:
      `Ascension Remix unavailable offline for ${req.bossName}: no local CLI responded and no safe automatic invariant rule matched. Original starter code preserved unchanged.`,
    provider: 'deterministic-remix',
  };
}

function resolveAllowedRepoPath(inputPath: string): { ok: true; realPath: string } | { ok: false; status: number; error: string } {
  const trimmed = inputPath.trim();
  if (!trimmed) {
    return { ok: false, status: 400, error: 'repoPath is required.' };
  }
  const expanded = trimmed.startsWith('~/')
    ? path.join(os.homedir(), trimmed.slice(2))
    : trimmed;
  const resolved = path.resolve(expanded);

  let allowedReal: string;
  try {
    allowedReal = fs.realpathSync(ALLOWED_DEV_ROOT);
  } catch {
    allowedReal = path.resolve(ALLOWED_DEV_ROOT);
  }

  if (!fs.existsSync(resolved)) {
    return { ok: false, status: 404, error: `Repository path does not exist: ${resolved}` };
  }

  let realRepo: string;
  try {
    realRepo = fs.realpathSync(resolved);
  } catch {
    return { ok: false, status: 400, error: 'Unable to resolve repository real path.' };
  }

  if (!realRepo.startsWith(`${allowedReal}${path.sep}`)) {
    return {
      ok: false,
      status: 403,
      error: `Access denied: repoPath must be a repository inside ${ALLOWED_DEV_ROOT}.`,
    };
  }

  return { ok: true, realPath: realRepo };
}

function parseGitLogStatOutput(raw: string): {
  commitHash: string;
  author: string;
  date: string;
  commitSubject: string;
  stat: string;
} | null {
  const marker = '\n__MONK_STAT__';
  const idx = raw.indexOf(marker);
  if (idx === -1) return null;
  const header = raw.slice(0, idx).replace(/^\n+/, '');
  const stat = raw.slice(idx + marker.length).trim();
  const parts = header.split('\x00');
  if (parts.length < 4 || !parts[0].trim()) return null;
  return {
    commitHash: parts[0].trim(),
    author: parts[1].trim(),
    date: parts[2].trim(),
    commitSubject: parts[3].trim(),
    stat,
  };
}

function isSafeGitRefToken(value: string): boolean {
  return (
    value.length > 0 &&
    !value.startsWith('-') &&
    /^[A-Za-z0-9][A-Za-z0-9._/@~^:-]*$/.test(value) &&
    !value.includes('..')
  );
}

export function agyBridgePlugin(): Plugin {
  return {
    name: 'agy-pro-bridge',
    configureServer(server) {
      const repoRoot = server.config.root ? path.resolve(server.config.root) : process.cwd();
      const saveFilePath = path.join(repoRoot, SAVE_RELATIVE_PATH);

      server.middlewares.use('/api/agy', async (req, res) => {
        const parsedUrl = new URL(req.url ?? '/', 'http://localhost');
        let route = parsedUrl.pathname;
        if (route.startsWith('/api/agy')) {
          route = route.slice('/api/agy'.length) || '/';
        }
        const method = (req.method ?? 'GET').toUpperCase();

        try {
          if (route === '/status') {
            if (method !== 'GET') {
              sendJson(res, 405, { error: 'Method not allowed' });
              return;
            }
            const binaries = detectCliBinaries();
            sendJson(res, 200, {
              connected: true,
              mode: 'local-antigravity-pro',
              agyAvailable: Boolean(binaries.agyPath),
              geminiAvailable: Boolean(binaries.geminiPath),
              savePath: SAVE_RELATIVE_PATH,
            });
            return;
          }

          if (route === '/save-state') {
            if (method !== 'POST') {
              sendJson(res, 405, { error: 'Method not allowed' });
              return;
            }
            const body = await readJsonBody(req);
            const validation = validateSaveState(body);
            if (!validation.ok) {
              sendJson(res, 400, { saved: false, error: validation.error });
              return;
            }
            writeJsonAtomically(saveFilePath, validation.value);
            sendJson(res, 200, {
              saved: true,
              savePath: SAVE_RELATIVE_PATH,
              updatedAt: validation.value.updatedAt,
            });
            return;
          }

          if (route === '/oral-grill') {
            if (method !== 'POST') {
              sendJson(res, 405, { error: 'Method not allowed' });
              return;
            }
            const body = await readJsonBody(req);
            const nodeTitle = typeof body.nodeTitle === 'string' ? body.nodeTitle.trim() : '';
            const question = typeof body.question === 'string' ? body.question.trim() : '';
            const userAnswer = typeof body.userAnswer === 'string' ? body.userAnswer.trim() : '';
            const mustCoverConcepts = Array.isArray(body.mustCoverConcepts)
              ? body.mustCoverConcepts.filter((c): c is string => typeof c === 'string' && c.trim().length > 0)
              : [];

            if (!nodeTitle || !question || !userAnswer) {
              sendJson(res, 400, {
                error: 'nodeTitle, question, and userAnswer are required non-empty strings.',
              });
              return;
            }

            const grillReq: OralGrillRequest = {
              nodeTitle,
              question,
              mustCoverConcepts,
              userAnswer,
            };

            const prompt = [
              'You are an unforgiving Principal Systems Engineer conducting a Socratic oral defense.',
              'Do NOT call any tools, do NOT inspect or modify files, and do NOT wrap your output in prose.',
              'Respond ONLY with a single valid JSON object matching this exact schema:',
              '{"passed": boolean, "score": number (0-100), "verdictHeadline": string, "critique": string, "followUpQuestion": string | null}',
              '',
              `Skill Node: ${nodeTitle}`,
              `Oral Question: ${question}`,
              `Must-Cover Concepts: ${mustCoverConcepts.length > 0 ? mustCoverConcepts.join('; ') : '(general deep systems mechanics)'}`,
              `Candidate Answer: ${userAnswer}`,
              '',
              'Grading rules:',
              '- Pass only if score >= 70 AND the candidate demonstrates real causal mechanics, invariants, and failure-mode reasoning.',
              '- Penalize buzzword soup, vague hand-waving, or skipping concrete trade-offs.',
              '- Set followUpQuestion to one sharp probing question if gaps remain, or null if spotless.',
            ].join('\n');

            const binaries = detectCliBinaries();
            const aiResult = await invokeLocalAiJson(prompt, repoRoot, binaries);
            if (aiResult) {
              const normalized = normalizeOralGrillResult(aiResult.data, aiResult.provider);
              if (normalized) {
                sendJson(res, 200, normalized);
                return;
              }
            }

            sendJson(res, 200, deterministicOralGrill(grillReq));
            return;
          }

          if (route === '/mutate-boss') {
            if (method !== 'POST') {
              sendJson(res, 405, { error: 'Method not allowed' });
              return;
            }
            const body = await readJsonBody(req);
            const bossName = typeof body.bossName === 'string' ? body.bossName.trim() : '';
            const runner = body.runner as RunnerKind;
            const currentStarterCode =
              typeof body.currentStarterCode === 'string' ? body.currentStarterCode : '';
            const brief = typeof body.brief === 'string' ? body.brief.trim() : '';
            const validRunners = new Set<RunnerKind>(['pglite-sql', 'ts-worker', 'go-compile', 'infra-sim']);

            if (!bossName || !validRunners.has(runner) || !currentStarterCode.trim()) {
              sendJson(res, 400, {
                error: 'bossName, valid runner, and non-empty currentStarterCode are required.',
              });
              return;
            }

            const mutateReq: MutateBossRequest = {
              bossName,
              runner,
              currentStarterCode,
              brief,
            };

            const prompt = [
              'You are designing an "Ascension Remix" production-incident bug inside a coding boss fight.',
              'Do NOT call any tools, do NOT inspect or modify files.',
              'Introduce ONE subtle, realistic production bug into the starter code below (race condition, boundary flaw, missing lock/guard, misconfigured limit, or silent failure).',
              'CRITICAL CONSTRAINTS:',
              '- Keep the exact same exported function names, parameter signatures, SQL table/column names, Go func signatures, and config keys so existing unit tests execute cleanly against your mutated code.',
              '- Keep valid syntax for the target runner.',
              '- Do NOT add comments that spoil or highlight the injected bug.',
              'Respond ONLY with a single valid JSON object matching:',
              '{"mutatedCode": string, "mutationSummary": string}',
              '',
              `Boss: ${bossName}`,
              `Runner: ${runner}`,
              `Brief: ${brief || '(none)'}`,
              'Starter Code:',
              currentStarterCode,
            ].join('\n');

            const binaries = detectCliBinaries();
            const aiResult = await invokeLocalAiJson(prompt, repoRoot, binaries);
            if (aiResult) {
              const rawCode =
                typeof aiResult.data.mutatedCode === 'string'
                  ? stripOuterCodeFence(aiResult.data.mutatedCode)
                  : '';
              const rawSummary =
                typeof aiResult.data.mutationSummary === 'string'
                  ? aiResult.data.mutationSummary.trim()
                  : '';
              if (
                rawCode.trim().length > 0 &&
                rawCode.trim() !== currentStarterCode.trim() &&
                rawSummary.length > 0 &&
                preservesIdentifiers(currentStarterCode, rawCode, runner)
              ) {
                const payload: MutateBossResponse = {
                  mutatedCode: rawCode,
                  mutationSummary: rawSummary,
                  provider: aiResult.provider,
                };
                sendJson(res, 200, payload);
                return;
              }
            }

            sendJson(res, 200, deterministicBossMutation(mutateReq));
            return;
          }

          if (route === '/verify-local-git') {
            if (method !== 'POST') {
              sendJson(res, 405, { error: 'Method not allowed' });
              return;
            }
            const body = await readJsonBody(req);
            const repoPathInput = typeof body.repoPath === 'string' ? body.repoPath : '';
            const commitOrGrep =
              typeof body.commitOrGrep === 'string' ? body.commitOrGrep.trim() : '';
            const nodeId = typeof body.nodeId === 'string' ? body.nodeId.trim() : '';

            if (!commitOrGrep || commitOrGrep.length > 200 || /[\x00-\x1f\x7f]/.test(commitOrGrep)) {
              sendJson(res, 400, {
                verified: false,
                error: 'commitOrGrep must be a clean string between 1 and 200 characters.',
              });
              return;
            }

            const resolvedRepo = resolveAllowedRepoPath(repoPathInput);
            if (!resolvedRepo.ok) {
              sendJson(res, resolvedRepo.status, {
                verified: false,
                error: resolvedRepo.error,
              });
              return;
            }

            const workTreeCheck = await runCommand(
              'git',
              ['-C', resolvedRepo.realPath, 'rev-parse', '--is-inside-work-tree'],
              { cwd: resolvedRepo.realPath, timeoutMs: GIT_TIMEOUT_MS },
            );
            if (!workTreeCheck.ok || workTreeCheck.stdout.trim() !== 'true') {
              sendJson(res, 400, {
                verified: false,
                nodeId,
                repoPath: resolvedRepo.realPath,
                error: 'Target directory is not a Git repository.',
              });
              return;
            }

            const formatArg = '--format=%H%x00%an%x00%aI%x00%s%x00%n__MONK_STAT__';
            let matchMode: 'commit' | 'grep' | 'pickaxe' | null = null;
            let parsedCommit: ReturnType<typeof parseGitLogStatOutput> = null;

            if (isSafeGitRefToken(commitOrGrep)) {
              const refRes = await runCommand(
                'git',
                ['-C', resolvedRepo.realPath, 'log', '-n', '1', '--stat', formatArg, commitOrGrep, '--'],
                { cwd: resolvedRepo.realPath, timeoutMs: GIT_TIMEOUT_MS },
              );
              if (refRes.ok) {
                parsedCommit = parseGitLogStatOutput(refRes.stdout);
                if (parsedCommit) matchMode = 'commit';
              }
            }

            if (!parsedCommit) {
              const grepRes = await runCommand(
                'git',
                [
                  '-C',
                  resolvedRepo.realPath,
                  'log',
                  '-n',
                  '1',
                  '--stat',
                  '--fixed-strings',
                  `--grep=${commitOrGrep}`,
                  formatArg,
                  '--',
                ],
                { cwd: resolvedRepo.realPath, timeoutMs: GIT_TIMEOUT_MS },
              );
              if (grepRes.ok) {
                parsedCommit = parseGitLogStatOutput(grepRes.stdout);
                if (parsedCommit) matchMode = 'grep';
              }
            }

            if (!parsedCommit) {
              const pickaxeRes = await runCommand(
                'git',
                [
                  '-C',
                  resolvedRepo.realPath,
                  'log',
                  '-n',
                  '1',
                  '--stat',
                  `-S${commitOrGrep}`,
                  formatArg,
                  '--',
                ],
                { cwd: resolvedRepo.realPath, timeoutMs: GIT_TIMEOUT_MS },
              );
              if (pickaxeRes.ok) {
                parsedCommit = parseGitLogStatOutput(pickaxeRes.stdout);
                if (parsedCommit) matchMode = 'pickaxe';
              }
            }

            if (!parsedCommit || !matchMode) {
              sendJson(res, 200, {
                verified: false,
                nodeId,
                repoPath: resolvedRepo.realPath,
                reason: `No commit matching "${commitOrGrep}" was found by ref, commit message grep, or diff pickaxe.`,
                summary: '',
              });
              return;
            }

            const humanSummary = `${parsedCommit.commitHash.slice(0, 8)} — ${parsedCommit.commitSubject} (${parsedCommit.author}, ${parsedCommit.date})\n${parsedCommit.stat}`.trim();
            sendJson(res, 200, {
              verified: true,
              nodeId,
              repoPath: resolvedRepo.realPath,
              matchMode,
              commitHash: parsedCommit.commitHash,
              commitSubject: parsedCommit.commitSubject,
              author: parsedCommit.author,
              date: parsedCommit.date,
              summary: humanSummary,
              stat: parsedCommit.stat,
            });
            return;
          }

          if (route === '/sync-cloud') {
            if (method !== 'POST') {
              sendJson(res, 405, { error: 'Method not allowed' });
              return;
            }

            if (!fs.existsSync(saveFilePath)) {
              sendJson(res, 400, {
                synced: false,
                committed: false,
                pushed: false,
                output: `${SAVE_RELATIVE_PATH} does not exist yet.`,
              });
              return;
            }

            let parsedSave: unknown;
            try {
              parsedSave = JSON.parse(fs.readFileSync(saveFilePath, 'utf8'));
            } catch (err) {
              sendJson(res, 400, {
                synced: false,
                committed: false,
                pushed: false,
                output: `Invalid JSON in ${SAVE_RELATIVE_PATH}: ${(err as Error).message}`,
              });
              return;
            }
            const validation = validateSaveState(parsedSave);
            if (!validation.ok) {
              sendJson(res, 400, {
                synced: false,
                committed: false,
                pushed: false,
                output: `Save validation failed: ${validation.error}`,
              });
              return;
            }

            const logs: string[] = [];
            const addRes = await runCommand(
              'git',
              ['-C', repoRoot, 'add', '--', SAVE_RELATIVE_PATH],
              { cwd: repoRoot, timeoutMs: GIT_TIMEOUT_MS },
            );
            if (!addRes.ok) {
              sendJson(res, 500, {
                synced: false,
                committed: false,
                pushed: false,
                output: `git add failed:\n${addRes.stderr || addRes.stdout}`.trim(),
              });
              return;
            }

            const diffCheck = await runCommand(
              'git',
              ['-C', repoRoot, 'diff', '--cached', '--quiet', '--', SAVE_RELATIVE_PATH],
              { cwd: repoRoot, timeoutMs: GIT_TIMEOUT_MS },
            );

            let committed = false;
            if (diffCheck.exitCode === 1) {
              const commitRes = await runCommand(
                'git',
                ['-C', repoRoot, 'commit', '--only', '-m', SYNC_COMMIT_MESSAGE, '--', SAVE_RELATIVE_PATH],
                { cwd: repoRoot, timeoutMs: GIT_TIMEOUT_MS },
              );
              if (!commitRes.ok) {
                sendJson(res, 500, {
                  synced: false,
                  committed: false,
                  pushed: false,
                  output: `git commit failed:\n${commitRes.stderr || commitRes.stdout}`.trim(),
                });
                return;
              }
              committed = true;
              logs.push(commitRes.stdout.trim() || `Committed ${SAVE_RELATIVE_PATH}`);
            } else if (diffCheck.exitCode === 0) {
              logs.push(`No new changes in ${SAVE_RELATIVE_PATH} to commit.`);
            } else {
              sendJson(res, 500, {
                synced: false,
                committed: false,
                pushed: false,
                output: `git diff check failed:\n${diffCheck.stderr || diffCheck.stdout}`.trim(),
              });
              return;
            }

            const pushRes = await runCommand(
              'git',
              ['-C', repoRoot, 'push', 'origin', 'main'],
              { cwd: repoRoot, timeoutMs: GIT_TIMEOUT_MS },
            );
            if (!pushRes.ok) {
              const pushOut = [pushRes.stdout.trim(), pushRes.stderr.trim()].filter(Boolean).join('\n');
              sendJson(res, 502, {
                synced: false,
                committed,
                pushed: false,
                output: [...logs, `git push origin main failed:\n${pushOut}`].join('\n\n'),
              });
              return;
            }

            const pushOut = [pushRes.stdout.trim(), pushRes.stderr.trim()].filter(Boolean).join('\n');
            logs.push(pushOut || 'Pushed origin main successfully.');
            sendJson(res, 200, {
              synced: true,
              committed,
              pushed: true,
              output: logs.join('\n\n'),
            });
            return;
          }

          sendJson(res, 404, { error: `Unknown /api/agy endpoint: ${route}` });
        } catch (err) {
          const typed = err as Error & { statusCode?: number };
          const status = typeof typed.statusCode === 'number' ? typed.statusCode : 500;
          sendJson(res, status, { error: typed.message || 'Internal bridge error' });
        }
      });
    },
  };
}
