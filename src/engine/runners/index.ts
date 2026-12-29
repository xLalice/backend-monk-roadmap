import type { BossRaidDefinition, MicroLabSpec } from '../../types/game';
import {
  runPgliteBossPhase1,
  runPgliteMicroLab,
  type BossPhase1RunResult,
  type LabCheckResult,
  type MicroLabRunResult,
} from './pgliteRunner';
import { runTsBossPhase1, runTsMicroLab } from './tsWorkerRunner';
import { runGoBossPhase1, runGoMicroLab } from './goRunner';
import { runInfraBossPhase1, runInfraMicroLab } from './infraSimRunner';
import { verifyGitHubProofUrl, type GitHubVerificationResult } from './githubVerifier';
import { stripTypeScriptTypes } from './tsStrip';

export interface RunnerOptions {
  offlineOnly?: boolean;
}

export async function executeMicroLab(
  lab: MicroLabSpec,
  userCode: string,
  opts?: RunnerOptions
): Promise<MicroLabRunResult> {
  switch (lab.runner) {
    case 'pglite-sql':
      return runPgliteMicroLab(lab, userCode);
    case 'ts-worker':
      return runTsMicroLab(lab, userCode);
    case 'go-compile':
      return runGoMicroLab(lab, userCode, opts);
    case 'infra-sim':
      return runInfraMicroLab(lab, userCode);
    default: {
      const exhaustive: never = lab.runner;
      const message = `Unsupported micro-lab runner: ${String(exhaustive)}`;
      return {
        passed: false,
        results: [{ name: 'Runner Dispatch', passed: false, detail: message }],
        error: message,
      };
    }
  }
}

export async function executeBossPhase1(
  phase1: BossRaidDefinition['phase1'],
  userCode: string,
  opts?: RunnerOptions
): Promise<BossPhase1RunResult> {
  switch (phase1.runner) {
    case 'pglite-sql':
      return runPgliteBossPhase1(phase1, userCode);
    case 'ts-worker':
      return runTsBossPhase1(phase1, userCode);
    case 'go-compile':
      return runGoBossPhase1(phase1, userCode, opts);
    case 'infra-sim':
      return runInfraBossPhase1(phase1, userCode);
    default: {
      const exhaustive: never = phase1.runner;
      const message = `Unsupported boss runner: ${String(exhaustive)}`;
      return {
        passedTestIds: [],
        testDetails: { error: message },
        error: message,
      };
    }
  }
}

export {
  verifyGitHubProofUrl,
  stripTypeScriptTypes,
  runPgliteMicroLab,
  runPgliteBossPhase1,
  runTsMicroLab,
  runTsBossPhase1,
  runGoMicroLab,
  runGoBossPhase1,
  runInfraMicroLab,
  runInfraBossPhase1,
};

export type {
  LabCheckResult,
  MicroLabRunResult,
  BossPhase1RunResult,
  GitHubVerificationResult,
};
