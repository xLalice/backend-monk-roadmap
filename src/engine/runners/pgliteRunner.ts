import { PGlite } from '@electric-sql/pglite';
import type { BossRaidDefinition, MicroLabSpec } from '../../types/game';

export interface LabCheckResult {
  name: string;
  passed: boolean;
  detail: string;
}

export interface MicroLabRunResult {
  passed: boolean;
  results: LabCheckResult[];
  rawOutput?: string;
  error?: string;
}

export interface BossPhase1RunResult {
  passedTestIds: string[];
  testDetails: Record<string, string>;
  rawOutput?: string;
  error?: string;
}

type AsyncFnConstructor = new (...args: string[]) => (...args: unknown[]) => Promise<unknown>;
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor as AsyncFnConstructor;

const SQL_EXEC_TIMEOUT_MS = 15000;

function formatPgError(err: unknown): string {
  if (err && typeof err === 'object') {
    const pgErr = err as { message?: string; detail?: string; hint?: string; code?: string };
    const parts: string[] = [];
    if (pgErr.code) parts.push(`[${pgErr.code}]`);
    parts.push(pgErr.message || String(err));
    if (pgErr.detail) parts.push(`Detail: ${pgErr.detail}`);
    if (pgErr.hint) parts.push(`Hint: ${pgErr.hint}`);
    return parts.join(' ');
  }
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
    rawError?: unknown;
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
  const error =
    typeof obj.error === 'string'
      ? obj.error
      : typeof obj.rawError === 'string'
        ? obj.rawError
        : undefined;

  return {
    passedTestIds,
    testDetails,
    rawOutput: typeof obj.rawOutput === 'string' ? obj.rawOutput : undefined,
    error,
  };
}

export async function runPgliteMicroLab(
  lab: MicroLabSpec,
  userSql: string
): Promise<MicroLabRunResult> {
  const db = new PGlite();
  try {
    if (lab.seedSql && lab.seedSql.trim().length > 0) {
      try {
        await runWithTimeout(
          db.exec(lab.seedSql),
          SQL_EXEC_TIMEOUT_MS,
          'Seed SQL timed out after 15 seconds.'
        );
      } catch (err) {
        const message = `Seed SQL error: ${formatPgError(err)}`;
        return {
          passed: false,
          results: [{ name: 'Database Seed', passed: false, detail: message }],
          error: message,
        };
      }
    }

    if (userSql.trim().length > 0) {
      try {
        await runWithTimeout(
          db.exec(userSql),
          SQL_EXEC_TIMEOUT_MS,
          'SQL execution timed out after 15 seconds.'
        );
      } catch (err) {
        const message = formatPgError(err);
        return {
          passed: false,
          results: [{ name: 'PostgreSQL Execution', passed: false, detail: message }],
          error: message,
        };
      }
    }

    const validatorFn = new AsyncFunction('db', 'userSql', lab.validatorJs);
    const raw = await runWithTimeout(
      validatorFn(db, userSql),
      SQL_EXEC_TIMEOUT_MS,
      'SQL validation timed out after 15 seconds.'
    );
    return normalizeMicroLabResult(raw);
  } catch (err) {
    const message = formatPgError(err);
    return {
      passed: false,
      results: [{ name: 'Validation Error', passed: false, detail: message }],
      error: message,
    };
  } finally {
    try {
      await db.close();
    } catch {
      // Ignore close errors after aborted/failed WASM session
    }
  }
}

export async function runPgliteBossPhase1(
  phase1: BossRaidDefinition['phase1'],
  userSql: string
): Promise<BossPhase1RunResult> {
  const db = new PGlite();
  try {
    if (phase1.seedSql && phase1.seedSql.trim().length > 0) {
      try {
        await runWithTimeout(
          db.exec(phase1.seedSql),
          SQL_EXEC_TIMEOUT_MS,
          'Boss seed SQL timed out after 15 seconds.'
        );
      } catch (err) {
        const message = `Seed SQL error: ${formatPgError(err)}`;
        return { passedTestIds: [], testDetails: { error: message }, error: message };
      }
    }

    if (userSql.trim().length > 0) {
      try {
        await runWithTimeout(
          db.exec(userSql),
          SQL_EXEC_TIMEOUT_MS,
          'SQL execution timed out after 15 seconds.'
        );
      } catch (err) {
        const message = formatPgError(err);
        return { passedTestIds: [], testDetails: { error: message }, error: message };
      }
    }

    const validatorFn = new AsyncFunction('db', 'userSql', phase1.validatorJs);
    const raw = await runWithTimeout(
      validatorFn(db, userSql),
      SQL_EXEC_TIMEOUT_MS,
      'Boss SQL validation timed out after 15 seconds.'
    );
    return normalizeBossPhase1Result(raw);
  } catch (err) {
    const message = formatPgError(err);
    return { passedTestIds: [], testDetails: { error: message }, error: message };
  } finally {
    try {
      await db.close();
    } catch {
      // Ignore close errors after aborted/failed WASM session
    }
  }
}
