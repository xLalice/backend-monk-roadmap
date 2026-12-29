import type { BossRaidDefinition, MicroLabSpec } from '../../types/game';
import { wrapTypeScriptForEval } from './tsStrip';
import type { BossPhase1RunResult, LabCheckResult, MicroLabRunResult } from './pgliteRunner';

type AsyncFnConstructor = new (...args: string[]) => (...args: unknown[]) => Promise<unknown>;
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor as AsyncFnConstructor;

const TS_EXEC_TIMEOUT_MS = 5000;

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

async function evalUserTypeScript(userCode: string): Promise<Record<string, unknown>> {
  const { jsCode } = wrapTypeScriptForEval(userCode);
  const exportsObj: Record<string, unknown> = {};
  const userFn = new AsyncFunction('exports', jsCode);
  const result = await runWithTimeout(
    Promise.resolve(userFn(exportsObj)),
    TS_EXEC_TIMEOUT_MS,
    'Execution timed out after 5 seconds (check for infinite loops or unresolved promises).'
  );
  if (result && typeof result === 'object') {
    return result as Record<string, unknown>;
  }
  return exportsObj;
}

function normalizeMicroLabResult(raw: unknown): MicroLabRunResult {
  if (!raw || typeof raw !== 'object') {
    return {
      passed: false,
      results: [{ name: 'Validator', passed: false, detail: 'Validator did not return a result object.' }],
      error: 'Validator returned invalid output.',
    };
  }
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

function normalizeBossPhase1Result(raw: unknown): BossPhase1RunResult {
  if (!raw || typeof raw !== 'object') {
    return {
      passedTestIds: [],
      testDetails: { validator: 'Validator did not return a result object.' },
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
  return {
    passedTestIds,
    testDetails,
    rawOutput: typeof obj.rawOutput === 'string' ? obj.rawOutput : undefined,
    error: typeof obj.error === 'string' ? obj.error : undefined,
  };
}

export async function runTsMicroLab(
  lab: MicroLabSpec,
  userCode: string
): Promise<MicroLabRunResult> {
  let userExports: Record<string, unknown>;
  try {
    userExports = await evalUserTypeScript(userCode);
  } catch (err) {
    const message = formatError(err);
    return {
      passed: false,
      results: [{ name: 'Compilation / Runtime', passed: false, detail: message }],
      error: message,
    };
  }

  try {
    const validatorFn = new AsyncFunction('exports', 'userCode', lab.validatorJs);
    const raw = await runWithTimeout(
      validatorFn(userExports, userCode),
      TS_EXEC_TIMEOUT_MS,
      'Validation timed out after 5 seconds.'
    );
    return normalizeMicroLabResult(raw);
  } catch (err) {
    const message = formatError(err);
    return {
      passed: false,
      results: [{ name: 'Validation Error', passed: false, detail: message }],
      error: message,
    };
  }
}

export async function runTsBossPhase1(
  phase1: BossRaidDefinition['phase1'],
  userCode: string
): Promise<BossPhase1RunResult> {
  let userExports: Record<string, unknown>;
  try {
    userExports = await evalUserTypeScript(userCode);
  } catch (err) {
    const message = formatError(err);
    return {
      passedTestIds: [],
      testDetails: { error: message },
      error: message,
    };
  }

  try {
    const validatorFn = new AsyncFunction('exports', 'userCode', phase1.validatorJs);
    const raw = await runWithTimeout(
      validatorFn(userExports, userCode),
      TS_EXEC_TIMEOUT_MS,
      'Boss test suite timed out after 5 seconds.'
    );
    return normalizeBossPhase1Result(raw);
  } catch (err) {
    const message = formatError(err);
    return {
      passedTestIds: [],
      testDetails: { error: message },
      error: message,
    };
  }
}
