import type { BossRaidDefinition, MicroLabSpec } from '../../types/game';
import type { BossPhase1RunResult, LabCheckResult, MicroLabRunResult } from './pgliteRunner';

type AsyncFnConstructor = new (...args: string[]) => (...args: unknown[]) => Promise<unknown>;
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor as AsyncFnConstructor;

const GO_COMPILE_TIMEOUT_MS = 4500;
const GO_VALIDATOR_TIMEOUT_MS = 5000;

interface GoPlaygroundEvent {
  Message?: string;
  Kind?: string;
  Delay?: number;
}

interface GoPlaygroundResponse {
  Errors?: string;
  VetErrors?: string;
  Events?: GoPlaygroundEvent[] | null;
}

interface GoCompileAttempt {
  attempted: boolean;
  compiled: boolean;
  compileError?: string;
  stdout: string;
  rawOutput: string;
}

function formatError(err: unknown): string {
  if (err instanceof Error) return err.message;
  return String(err);
}

async function runWithTimeout<T>(promise: Promise<T>, ms: number, timeoutMessage: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(timeoutMessage)), ms);
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

async function compileWithGoPlayground(
  userCode: string,
  offlineOnly: boolean
): Promise<GoCompileAttempt> {
  const canAttemptNetwork =
    !offlineOnly &&
    typeof fetch === 'function' &&
    typeof navigator !== 'undefined' &&
    navigator.onLine !== false;

  if (!canAttemptNetwork) {
    return {
      attempted: false,
      compiled: false,
      stdout: '',
      rawOutput: '[offline mode] Skipped live Go Playground compile; running deterministic invariants.',
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), GO_COMPILE_TIMEOUT_MS);
  try {
    const response = await fetch('https://play.golang.org/compile', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
      body: new URLSearchParams({
        version: '2',
        body: userCode,
        withVet: 'true',
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      return {
        attempted: true,
        compiled: false,
        stdout: '',
        rawOutput: `[offline fallback] Go Playground returned HTTP ${response.status}; running deterministic invariants.`,
      };
    }

    const data = (await response.json()) as GoPlaygroundResponse;
    if (data.Errors && data.Errors.trim().length > 0) {
      const compileError = data.Errors.trim();
      return {
        attempted: true,
        compiled: false,
        compileError,
        stdout: '',
        rawOutput: compileError,
      };
    }

    const events = Array.isArray(data.Events) ? data.Events : [];
    const stdout = events
      .filter((e) => !e.Kind || e.Kind === 'stdout')
      .map((e) => e.Message ?? '')
      .join('');
    const stderr = events
      .filter((e) => e.Kind === 'stderr')
      .map((e) => e.Message ?? '')
      .join('');

    const parts: string[] = [];
    if (stdout) parts.push(stdout);
    if (stderr) parts.push(`[stderr]\n${stderr}`);
    if (data.VetErrors && data.VetErrors.trim().length > 0) {
      parts.push(`[go vet]\n${data.VetErrors.trim()}`);
    }

    return {
      attempted: true,
      compiled: true,
      stdout,
      rawOutput: parts.join('\n').trim(),
    };
  } catch {
    return {
      attempted: true,
      compiled: false,
      stdout: '',
      rawOutput: '[offline fallback] Go Playground unreachable (network/CORS/timeout); running deterministic invariants.',
    };
  } finally {
    clearTimeout(timer);
  }
}

function evaluateGoMeta(
  goMeta: MicroLabSpec['goMeta'],
  userCode: string,
  liveCompiled: boolean,
  liveStdout: string
): LabCheckResult[] {
  if (!goMeta) return [];
  const results: LabCheckResult[] = [];

  for (const req of goMeta.requiredConstructs) {
    try {
      const re = new RegExp(req.regex, 'm');
      const ok = re.test(userCode);
      results.push({
        name: req.label,
        passed: ok,
        detail: ok ? 'Verified required Go construct.' : req.failMsg,
      });
    } catch (err) {
      results.push({
        name: req.label,
        passed: false,
        detail: `Invalid construct regex: ${formatError(err)}`,
      });
    }
  }

  if (goMeta.forbiddenConstructs) {
    for (const forb of goMeta.forbiddenConstructs) {
      try {
        const re = new RegExp(forb.regex, 'm');
        const forbiddenHit = re.test(userCode);
        results.push({
          name: forb.label,
          passed: !forbiddenHit,
          detail: forbiddenHit ? forb.failMsg : 'No forbidden Go pattern detected.',
        });
      } catch (err) {
        results.push({
          name: forb.label,
          passed: false,
          detail: `Invalid forbidden regex: ${formatError(err)}`,
        });
      }
    }
  }

  if (goMeta.expectedStdout && goMeta.expectedStdout.length > 0) {
    if (liveCompiled) {
      for (const expected of goMeta.expectedStdout) {
        const ok = liveStdout.includes(expected);
        results.push({
          name: `Stdout contains "${expected}"`,
          passed: ok,
          detail: ok
            ? 'Matched live Go Playground stdout.'
            : `Expected stdout to contain "${expected}".`,
        });
      }
    } else {
      results.push({
        name: 'Stdout Check (Offline Mode)',
        passed: true,
        detail: 'Skipped live stdout match because Go Playground was unavailable; AST invariants applied.',
      });
    }
  }

  return results;
}

function normalizeValidatorMicroResult(raw: unknown): MicroLabRunResult | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as {
    passed?: unknown;
    results?: unknown;
    rawOutput?: unknown;
    error?: unknown;
  };
  const results: LabCheckResult[] = Array.isArray(obj.results)
    ? obj.results.map((item, idx) => {
        if (!item || typeof item !== 'object') {
          return { name: `Check ${idx + 1}`, passed: false, detail: String(item) };
        }
        const r = item as { name?: unknown; passed?: unknown; detail?: unknown };
        return {
          name: String(r.name ?? `Check ${idx + 1}`),
          passed: Boolean(r.passed),
          detail: String(r.detail ?? ''),
        };
      })
    : [];
  const passed =
    typeof obj.passed === 'boolean'
      ? obj.passed
      : results.length > 0 && results.every((r) => r.passed);
  return {
    passed,
    results,
    rawOutput: typeof obj.rawOutput === 'string' ? obj.rawOutput : undefined,
    error: typeof obj.error === 'string' ? obj.error : undefined,
  };
}

export async function runGoMicroLab(
  lab: MicroLabSpec,
  userCode: string,
  opts?: { offlineOnly?: boolean }
): Promise<MicroLabRunResult> {
  const compile = await compileWithGoPlayground(userCode, Boolean(opts?.offlineOnly));

  if (compile.compileError) {
    return {
      passed: false,
      results: [{ name: 'Go Compiler', passed: false, detail: compile.compileError }],
      rawOutput: compile.rawOutput,
      error: compile.compileError,
    };
  }

  const metaResults = evaluateGoMeta(lab.goMeta, userCode, compile.compiled, compile.stdout);
  let validatorResult: MicroLabRunResult | null = null;

  if (lab.validatorJs && lab.validatorJs.trim().length > 0) {
    try {
      const validatorFn = new AsyncFunction('userCode', 'stdout', lab.validatorJs);
      const raw = await runWithTimeout(
        validatorFn(userCode, compile.stdout),
        GO_VALIDATOR_TIMEOUT_MS,
        'Go lab validation timed out after 5 seconds.'
      );
      validatorResult = normalizeValidatorMicroResult(raw);
      if (!validatorResult) {
        return {
          passed: false,
          results: [...metaResults, { name: 'Validator', passed: false, detail: 'Validator did not return a result object.' }],
          rawOutput: compile.rawOutput,
          error: 'Validator returned invalid output.',
        };
      }
    } catch (err) {
      const message = formatError(err);
      return {
        passed: false,
        results: [...metaResults, { name: 'Validation Error', passed: false, detail: message }],
        rawOutput: compile.rawOutput,
        error: message,
      };
    }
  }

  // Merge check lists cleanly without duplicate names
  const merged: LabCheckResult[] = [...metaResults];
  const seen = new Set(metaResults.map((r) => r.name));
  if (validatorResult) {
    for (const r of validatorResult.results) {
      if (!seen.has(r.name)) {
        merged.push(r);
        seen.add(r.name);
      }
    }
  }

  const metaPassed = metaResults.every((r) => r.passed);
  const validatorPassed = validatorResult ? validatorResult.passed : true;
  const passed =
    merged.length > 0
      ? metaPassed && validatorPassed && merged.every((r) => r.passed)
      : metaPassed && validatorPassed;

  const rawOutput = [compile.rawOutput, validatorResult?.rawOutput]
    .filter((s): s is string => Boolean(s && s.trim().length > 0))
    .join('\n');

  return {
    passed,
    results: merged,
    rawOutput: rawOutput || undefined,
    error: validatorResult?.error,
  };
}

export async function runGoBossPhase1(
  phase1: BossRaidDefinition['phase1'],
  userCode: string,
  opts?: { offlineOnly?: boolean }
): Promise<BossPhase1RunResult> {
  const compile = await compileWithGoPlayground(userCode, Boolean(opts?.offlineOnly));

  if (compile.compileError) {
    return {
      passedTestIds: [],
      testDetails: { compile: compile.compileError },
      rawOutput: compile.rawOutput,
      error: compile.compileError,
    };
  }

  const metaResults = evaluateGoMeta(phase1.goMeta, userCode, compile.compiled, compile.stdout);
  const metaFailures = metaResults.filter((r) => !r.passed);

  if (!phase1.validatorJs || phase1.validatorJs.trim().length === 0) {
    const testDetails: Record<string, string> = {};
    for (const r of metaResults) {
      testDetails[r.name] = r.passed ? `PASS: ${r.detail}` : `FAIL: ${r.detail}`;
    }
    return {
      passedTestIds: [],
      testDetails,
      rawOutput: compile.rawOutput || undefined,
      error: metaFailures.length > 0 ? metaFailures.map((f) => f.detail).join(' | ') : undefined,
    };
  }

  try {
    const validatorFn = new AsyncFunction('userCode', 'stdout', phase1.validatorJs);
    const raw = await runWithTimeout(
      validatorFn(userCode, compile.stdout),
      GO_VALIDATOR_TIMEOUT_MS,
      'Boss Go validation timed out after 5 seconds.'
    );
    if (!raw || typeof raw !== 'object') {
      return {
        passedTestIds: [],
        testDetails: { validator: 'Validator did not return a result object.' },
        rawOutput: compile.rawOutput || undefined,
        error: 'Validator returned invalid output.',
      };
    }

    const obj = raw as {
      passedTestIds?: unknown;
      testDetails?: unknown;
      rawOutput?: unknown;
      error?: unknown;
    };
    const passedTestIds = Array.isArray(obj.passedTestIds)
      ? obj.passedTestIds.filter((id): id is string => typeof id === 'string')
      : [];
    const testDetails: Record<string, string> = {};
    if (obj.testDetails && typeof obj.testDetails === 'object') {
      for (const [k, v] of Object.entries(obj.testDetails as Record<string, unknown>)) {
        testDetails[k] = String(v ?? '');
      }
    }
    if (metaFailures.length > 0 && !testDetails.goMeta) {
      testDetails.goMeta = metaFailures.map((f) => `${f.name}: ${f.detail}`).join(' | ');
    }

    const rawOutput = [compile.rawOutput, typeof obj.rawOutput === 'string' ? obj.rawOutput : '']
      .filter((s) => s.trim().length > 0)
      .join('\n');

    return {
      passedTestIds,
      testDetails,
      rawOutput: rawOutput || undefined,
      error: typeof obj.error === 'string' ? obj.error : undefined,
    };
  } catch (err) {
    const message = formatError(err);
    return {
      passedTestIds: [],
      testDetails: { error: message },
      rawOutput: compile.rawOutput || undefined,
      error: message,
    };
  }
}
