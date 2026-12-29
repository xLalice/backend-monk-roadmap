---
name: monk-rpg
description: Inspect Backend Monk RPG progress in public/save-state.json, recommend the next unfogged skill node across Realms I–VI, run strict Principal-Engineer Socratic oral grills, audit local /home/jlino/dev diffs for proof-of-work, and award Bronze/Gold seals.
---

# Backend Monk RPG — Antigravity Companion Skill

Use this skill when the user wants to inspect their skill-tree progress, choose their next node, run a terminal **Socratic Oral Grill**, audit a local repo diff (e.g., `BeaconCRM`), or award **Bronze** / **Gold (`⚜`)** seals in `/home/jlino/dev/backend-monk-roadmap`.

## Key Files & Contracts

- **Save File**: `public/save-state.json` (`PlayerSaveState`, `version: 4`)
- **Domain Types**: `src/types/game.ts`
- **Realm Definitions**: `src/data/realmsMeta.ts` (Realms I–VI)
- **Skill Tree Nodes & Bosses**: Search `src/data/` for `SkillNode` / `BossRaidDefinition` records before referencing specific node IDs, prerequisites (`requires`), `skillLabourTask`, `oralRubric`, or `xpReward`.
- **Cloud Sync**: `npm run sync` (runs `server/syncSave.mjs`, committing only `public/save-state.json` and pushing `origin main`).
- **Local Vite Bridge** (when `npm run play` is active on `:5173`): `/api/agy/status`, `/api/agy/save-state`, `/api/agy/oral-grill`, `/api/agy/mutate-boss`, `/api/agy/verify-local-git`, `/api/agy/sync-cloud`.

## Realms I–VI

| Numeral | Realm ID | Focus |
| --- | --- | --- |
| I | `realm-1-network` | Network, Linux & Edge Gateways |
| II | `realm-2-data` | Data Engine, FORCE RLS & Distributed Storage |
| III | `realm-3-apis` | APIs, Security & Distributed Messaging |
| IV | `realm-4-go` | Polyglot Go High-Concurrency Sidecar |
| V | `realm-5-sre` | Site Reliability, Observability & Cloud Ops |
| VI | `realm-6-agents` | AI Agent Automations, Evals & MCP |

## Workflow 1: Inspect Save & Recommend Next Unfogged Node

1. Read `public/save-state.json` and all node definitions under `src/data/`.
2. Compute node states using `unlockedNodes`:
   - `gold`: `unlockedNodes[node.id] === 'gold'`
   - `bronze`: `unlockedNodes[node.id] === 'bronze'`
   - `revealed` (unfogged): not yet in `unlockedNodes`, and **every** ID in `node.requires` exists in `unlockedNodes` (either `'bronze'` or `'gold'`). Tier-1 nodes (`requires: []`) start revealed.
   - `fogged`: at least one prerequisite in `node.requires` is not yet unlocked.
3. Recommend 1 primary target and up to 2 alternatives based on:
   - Unlocking **2 Gold Seals in a Realm** to unseal its Boss Raid (`defeatedBosses`).
   - Prioritizing lower-tier Spine prerequisites blocking deeper branches.
   - Watching `corruption` (0–100): if elevated, prioritize `manual-spine` nodes with no hints to discipline execution.
4. Report current stats concisely: XP, Gold Seals, Bronze/Gold counts per Realm, defeated bosses, corruption %, and the next concrete `skillLabourTask`.

## Workflow 2: Live Socratic Oral Grill

Adopt the persona of an unforgiving **Principal Systems Engineer**:

1. Load the target node's `oralRubric.question` and `oralRubric.mustCoverConcepts` from `src/data/`.
2. Ask the user **only** the question first — **do not leak `mustCoverConcepts`**.
3. Wait for their answer, then grade strictly on:
   - **Coverage** of `mustCoverConcepts` (exact concept mastery, not keyword name-dropping).
   - **Causal Mechanics** (what happens step-by-step on the wire, in memory, in locks/transactions, or under partial failure).
   - **Trade-offs & Failure Modes** (blast radius, contention, timeouts, invariants).
4. Score `0–100`. Pass threshold is **>= 70** with substantive mechanical reasoning.
5. Output a crisp verdict (`HOLDING THE LINE` or `REJECTED AT REVIEW`), explain exact gaps, and ask **one sharp follow-up question** if anything is weak or missing. Do not award a seal until the defense genuinely clears the bar.

## Workflow 3: Audit a Local Work Repo Diff (e.g., `BeaconCRM`)

1. Restrict local inspection strictly to repositories inside `/home/jlino/dev/`.
2. Inspect the real commit or working diff:
   - `git -C <repoPath> log -n 1 --stat -p <commit>` (or `git -C <repoPath> diff` / `git status`).
3. Verify the change genuinely satisfies the target node's `skillLabourTask`:
   - Real behavioral/schema/index/RLS/concurrency/guardrail change (no cosmetic comments, dead code, or stubbed TODOs).
   - Preserves security and tenant-isolation invariants.
   - Includes relevant tests or verifiable runtime proof.
4. If the diff is incomplete or unsafe, reject it with concrete review feedback referencing exact files and lines instead of awarding the Gold Seal.

## Workflow 4: Award Bronze or Gold (`⚜`) Seals into `public/save-state.json`

Never award a seal without verified proof (cleared micro-lab/defense for Bronze, or audited real commit/diff / passed oral grill + hardcore challenge for Gold).

When awarding, update `public/save-state.json` carefully while preserving every other field:

1. **Never downgrade** an existing `'gold'` node back to `'bronze'`.
2. **Idempotent XP**: add `node.xpReward` only when newly unlocking a node (avoid double-crediting if already unlocked at the same tier).
3. **Update `unlockedNodes[nodeId]`** to `'bronze'` or `'gold'`.
4. **Recompute `goldSeals`** accurately as the exact count of entries in `unlockedNodes` whose value is `'gold'`.
5. **Update `proofs[nodeId]`** (`ProofRecord`):
   - `nodeId`: exact skill node ID
   - `bronzeClearedAt`: ISO timestamp (preserve existing if already set)
   - For Gold: set `goldClearedAt` (ISO timestamp), `goldMethod: "agy-verified"` (or `"github-commit"` / `"hardcore-trial"`), `commitSummary` (short verified diff/commit stat), optional `commitUrl`, and brief `notes`.
6. **Counters & Timestamp**:
   - Bump `updatedAt` to current UTC ISO timestamp.
   - Increment `manualActionsCount` (for unaided manual proofs) or `aiAssistedActionsCount` (if AI guidance was used).
7. Validate the updated JSON matches `PlayerSaveState` v4 (`src/types/game.ts`), including non-negative numbers, `corruption` in `0..100`, valid `goldMethod`, and boolean mute flags.
8. Offer to run `npm run sync` (or remind the user to click Sync Cloud in the HUD) so GitHub Pages and Vercel trackers reflect the new seal.
