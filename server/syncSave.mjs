#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(SCRIPT_DIR, '..');
const SAVE_REL_PATH = 'public/save-state.json';
const SAVE_ABS_PATH = path.join(REPO_ROOT, SAVE_REL_PATH);
const COMMIT_MESSAGE = 'chore(save): sync Backend Monk RPG skill tree progress';
const VALID_GOLD_METHODS = new Set(['github-commit', 'hardcore-trial', 'agy-verified']);

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonNegativeFinite(value) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function validateSaveState(raw) {
  const errors = [];
  if (!isPlainObject(raw)) {
    return ['Root value must be a JSON object.'];
  }
  if (raw.version !== 4) {
    errors.push(`version must be 4 (found ${JSON.stringify(raw.version)}).`);
  }
  if (typeof raw.updatedAt !== 'string' || !raw.updatedAt.trim()) {
    errors.push('updatedAt must be a non-empty ISO timestamp string.');
  }
  if (typeof raw.playerName !== 'string' || !raw.playerName.trim() || raw.playerName.length > 80) {
    errors.push('playerName must be a string between 1 and 80 characters.');
  }

  for (const field of [
    'spineXp',
    'goldSeals',
    'corruption',
    'manualActionsCount',
    'aiAssistedActionsCount',
    'focusMinutes',
  ]) {
    if (!isNonNegativeFinite(raw[field])) {
      errors.push(`${field} must be a finite non-negative number.`);
    }
  }
  if (typeof raw.corruption === 'number' && raw.corruption > 100) {
    errors.push('corruption must be between 0 and 100.');
  }

  if (!isPlainObject(raw.unlockedNodes)) {
    errors.push('unlockedNodes must be an object map.');
  } else {
    for (const [nodeId, tier] of Object.entries(raw.unlockedNodes)) {
      if (!nodeId || (tier !== 'bronze' && tier !== 'gold')) {
        errors.push(`unlockedNodes["${nodeId}"] must be "bronze" or "gold".`);
      }
    }
  }

  if (!isPlainObject(raw.proofs)) {
    errors.push('proofs must be an object map.');
  } else {
    for (const [key, proof] of Object.entries(raw.proofs)) {
      if (!isPlainObject(proof) || typeof proof.nodeId !== 'string' || !proof.nodeId) {
        errors.push(`proofs["${key}"] must be an object with non-empty nodeId.`);
      } else if (
        proof.goldMethod !== undefined &&
        (typeof proof.goldMethod !== 'string' || !VALID_GOLD_METHODS.has(proof.goldMethod))
      ) {
        errors.push(`proofs["${key}"].goldMethod is invalid.`);
      }
    }
  }

  if (!isPlainObject(raw.defeatedBosses)) {
    errors.push('defeatedBosses must be an object map.');
  } else {
    for (const [bossId, entry] of Object.entries(raw.defeatedBosses)) {
      if (
        !isPlainObject(entry) ||
        typeof entry.clearedAt !== 'string' ||
        !isNonNegativeFinite(entry.remainingSlaHp) ||
        !isNonNegativeFinite(entry.ascensionLevel)
      ) {
        errors.push(`defeatedBosses["${bossId}"] is missing valid fields.`);
      }
    }
  }

  if (typeof raw.sfxMuted !== 'boolean' || typeof raw.musicMuted !== 'boolean') {
    errors.push('sfxMuted and musicMuted must be booleans.');
  }

  return errors;
}

function runGit(args) {
  return execFileSync('git', ['-C', REPO_ROOT, ...args], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

function main() {
  console.log('=== Backend Monk RPG Cloud Save Sync ===');

  if (!fs.existsSync(SAVE_ABS_PATH)) {
    console.error(`Error: ${SAVE_REL_PATH} not found at ${SAVE_ABS_PATH}`);
    process.exit(1);
  }

  let saveData;
  try {
    saveData = JSON.parse(fs.readFileSync(SAVE_ABS_PATH, 'utf8'));
  } catch (err) {
    console.error(`Error: Failed to parse ${SAVE_REL_PATH}: ${err.message}`);
    process.exit(1);
  }

  const errors = validateSaveState(saveData);
  if (errors.length > 0) {
    console.error(`Error: ${SAVE_REL_PATH} failed PlayerSaveState v4 validation:`);
    for (const err of errors) {
      console.error(`  - ${err}`);
    }
    process.exit(1);
  }

  const unlockedEntries = Object.values(saveData.unlockedNodes);
  const bronzeCount = unlockedEntries.filter((t) => t === 'bronze').length;
  const goldCount = unlockedEntries.filter((t) => t === 'gold').length;
  const bossCount = Object.keys(saveData.defeatedBosses).length;
  console.log(
    `Validated save for "${saveData.playerName}" | XP: ${saveData.spineXp} | ` +
      `Nodes: ${bronzeCount} bronze / ${goldCount} gold | Seals: ${saveData.goldSeals} | ` +
      `Bosses: ${bossCount} | Corruption: ${saveData.corruption}%`,
  );

  try {
    runGit(['add', '--', SAVE_REL_PATH]);
  } catch (err) {
    console.error(`Error: git add failed:\n${err.stderr || err.stdout || err.message}`);
    process.exit(1);
  }

  let hasStagedChanges = false;
  try {
    runGit(['diff', '--cached', '--quiet', '--', SAVE_REL_PATH]);
  } catch (err) {
    if (err.status === 1) {
      hasStagedChanges = true;
    } else {
      console.error(`Error: git diff check failed:\n${err.stderr || err.stdout || err.message}`);
      process.exit(1);
    }
  }

  if (hasStagedChanges) {
    try {
      const commitOut = runGit([
        'commit',
        '--only',
        '-m',
        COMMIT_MESSAGE,
        '--',
        SAVE_REL_PATH,
      ]).trim();
      console.log(`Committed ${SAVE_REL_PATH}:`);
      console.log(commitOut);
    } catch (err) {
      console.error(`Error: git commit failed:\n${err.stderr || err.stdout || err.message}`);
      process.exit(1);
    }
  } else {
    console.log(`No new changes in ${SAVE_REL_PATH} to commit.`);
  }

  try {
    console.log('Pushing to origin main...');
    const pushOut = execFileSync('git', ['-C', REPO_ROOT, 'push', 'origin', 'main'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    if (pushOut.trim()) {
      console.log(pushOut.trim());
    }
    console.log('Sync complete. Cloud tracker (GitHub Pages / Vercel) will update from origin/main.');
  } catch (err) {
    const details = [err.stdout, err.stderr].filter(Boolean).join('\n').trim() || err.message;
    console.error(`Error: git push origin main failed:\n${details}`);
    console.error('Check network connectivity, Git credentials, or pull/rebase if origin/main has diverged.');
    process.exit(1);
  }
}

main();
