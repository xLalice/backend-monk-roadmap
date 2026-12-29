/* Shared Strict Domain Contracts for BACKEND MONK // YGGDRASIL OF SYSTEMS (GoW Ragnarök × PoE RPG) */

export type RealmId =
  | 'realm-1-network'
  | 'realm-2-data'
  | 'realm-3-apis'
  | 'realm-4-go'
  | 'realm-5-sre'
  | 'realm-6-agents';

export type BranchColumn = 0 | 1 | 2; // 0 = Left Branch, 1 = Center Spine, 2 = Right Branch

export type RunnerKind =
  | 'pglite-sql'     // Executes real PostgreSQL 18 DDL/DML/RLS/EXPLAIN in browser WASM via PGlite
  | 'ts-worker'      // Executes real JS/TS functions & concurrency/agent tests in sandboxed Worker/Function
  | 'go-compile'     // Compiles & runs real Go code via Go Playground API + offline AST invariant fallback
  | 'infra-sim';     // Evaluates real Dockerfile, Nginx, HTTP/DNS, OTel, Prometheus/SLO configs against traffic sim

export type NodeTier = 1 | 2 | 3 | 4 | 5; // Tier 5 = Apex Boss Anchor / Keystone

export type NodeUnlockState = 'fogged' | 'revealed' | 'bronze' | 'gold';

export interface TestCaseSpec {
  id: string;
  name: string;
  description: string;
}

export interface MicroLabSpec {
  runner: RunnerKind;
  title: string;
  brief: string;
  /** Optional SQL seed executed before user SQL in pglite-sql runner */
  seedSql?: string;
  /** Initial broken or incomplete code/SQL/config presented in the Trial Forge editor */
  starterCode: string;
  /** Reference solution used by automated test suite to guarantee 100% of labs are solvable */
  solutionCode: string;
  /** Hint shown ONLY if user spends Spine XP / accepts Corruption penalty */
  hint: string;
  /**
   * Executable validation script or declarative assertions:
   * - For 'pglite-sql': JS async body receiving `(db, userSql)` that runs queries and returns `{ passed: boolean, results: Array<{ name: string, passed: boolean, detail: string }> }`
   * - For 'ts-worker': JS async body receiving `(userModuleExports, userCode)` returning `{ passed, results }`
   * - For 'go-compile': Go test harness or invariant assertions `{ requiredPatterns: string[], forbiddenPatterns?: string[], expectedStdoutContains?: string[], goTestWrapper?: string }`
   * - For 'infra-sim': JS synchronous/async evaluator receiving `(configText)` returning `{ passed, results }`
   */
  validatorJs: string;
  /** For Go compile runner: optional full main/test wrapper or expected stdout checks */
  goMeta?: {
    expectedStdout?: string[];
    requiredConstructs: Array<{ label: string; regex: string; failMsg: string }>;
    forbiddenConstructs?: Array<{ label: string; regex: string; failMsg: string }>;
  };
}

export interface HardcoreGoldChallenge {
  /** Time limit in seconds to solve from scratch without hints if earning Gold Seal without GitHub commit */
  timeLimitSec: number;
  prompt: string;
  starterCode: string;
  solutionCode: string;
  validatorJs: string;
}

export interface SkillNode {
  id: string;
  realmId: RealmId;
  branch: BranchColumn;
  tier: NodeTier;
  /** Canvas normalized coordinates inside the Realm canvas (x: 0..1000, y: 0..1150) */
  x: number;
  y: number;
  /** Prerequisites within the tree. Empty array = Tier-1 Open Root (unfogged on Day 1) */
  requires: string[];
  /** Exact icon key from @iconify-json/game-icons (without 'gi:' prefix, e.g. 'anvil-impact', 'shield-echoes') */
  gameIcon: string;
  title: string;
  subtitle: string;
  /** Origin tag showing curriculum fusion */
  sourceTrack: 'backend-monk' | 'roadmap-sh' | 'sre' | 'ai-agents';
  /** Manual Spine vs AI Velocity discipline tag */
  discipline: 'manual-spine' | 'ai-velocity' | 'sre-ops' | 'agent-auto';
  xpReward: number;
  lore: string;
  engineeringWhy: string;
  /** Concrete real-world Skill Labour prompt for BeaconCRM or Work Repo GitHub commit */
  skillLabourTask: string;
  /** Suggested external primary doc / interactive resource */
  docUrl: string;
  docLabel: string;
  /** Bronze Proof-of-Work Micro-Lab (unlocks node + burns fog around children) */
  bronzeTrial: MicroLabSpec;
  /** Socratic Oral Grill rubric used by Local Antigravity Pro Bridge (and offline fallback questions) */
  oralRubric: {
    question: string;
    mustCoverConcepts: string[];
  };
  /** Alternative Hardcore Timed No-Hints Trial to earn Gold Seal when work repo is private */
  goldChallenge?: HardcoreGoldChallenge;
}

export interface RealmDefinition {
  id: RealmId;
  numeral: 'I' | 'II' | 'III' | 'IV' | 'V' | 'VI';
  name: string;
  shortName: string;
  weaponTitle: string;
  gameIcon: string;
  bannerArt: string; // e.g. './assets/art/realm-1-network.webp'
  accentHex: string;
  branches: [string, string, string]; // 3 GoW specialization column titles
  description: string;
  bossId: string;
}

export interface BossCodeTab {
  filename: string;
  language: 'sql' | 'typescript' | 'go' | 'conf';
  editable: boolean;
  starterCode: string;
  solutionCode: string;
}

export interface BossUnitStrikeTest {
  id: string;
  name: string;
  damageToBoss: number; // Sum across tests brings Boss to <= 40% HP to trigger Phase 2!
  description: string;
}

export interface BossPhase2IncidentAction {
  id: string;
  commandLabel: string;
  category: 'traffic' | 'database' | 'rollback' | 'agent-guard';
  description: string;
  isCorrect: boolean;
  impactLog: string;
  damageToBoss: number; // Correct actions drain remaining 40% Boss HP; wrong actions chunk Player SLA HP!
  slaPenalty: number;
}

export interface BossRaidDefinition {
  id: string;
  realmId: RealmId;
  name: string;
  title: string;
  portraitArt: string; // e.g. './assets/art/boss-2-leviathan.webp'
  maxBossHp: number;
  maxPlayerSlaHp: number;
  /** Passive SLA HP bleed per second during combat as broken prod traffic hits the service */
  slaBleedPerSec: number;
  goldSealsRequired: number; // Default 2 Gold Seals in that Realm to unseal Boss!
  xpReward: number;
  relicTitle: string;
  relicIcon: string;
  loreIntro: string;
  /** Phase 1 (100% -> 40% Boss HP): Multi-file broken codebase + real executable test suite */
  phase1: {
    runner: RunnerKind;
    seedSql?: string;
    brief: string;
    tabs: BossCodeTab[];
    tests: BossUnitStrikeTest[];
    /** Evaluates edited primary editable tab and returns map of passed test IDs + diagnostic output */
    validatorJs: string;
    goMeta?: MicroLabSpec['goMeta'];
  };
  /** Phase 2 (<= 40% Boss HP -> 0%): Music intensifies + Live SRE Chaos Telemetry & Mitigation Console */
  phase2: {
    alertHeadline: string;
    metricsSnapshot: Array<{ label: string; value: string; status: 'critical' | 'warn' | 'ok' }>;
    liveLogStream: string[];
    prompt: string;
    requiredCorrectCount: number;
    actions: BossPhase2IncidentAction[];
  };
}

export interface ProofRecord {
  nodeId: string;
  bronzeClearedAt?: string;
  goldClearedAt?: string;
  goldMethod?: 'github-commit' | 'hardcore-trial' | 'agy-verified';
  commitUrl?: string;
  commitSummary?: string;
  notes?: string;
}

export interface PlayerSaveState {
  version: 4;
  updatedAt: string;
  playerName: string;
  spineXp: number;
  goldSeals: number;
  corruption: number; // 0..100 Vibe-Rot / Hint abuse meter (accelerates Boss SLA bleed!)
  manualActionsCount: number;
  aiAssistedActionsCount: number;
  focusMinutes: number;
  unlockedNodes: Record<string, 'bronze' | 'gold'>;
  proofs: Record<string, ProofRecord>;
  defeatedBosses: Record<string, { clearedAt: string; remainingSlaHp: number; ascensionLevel: number }>;
  sfxMuted: boolean;
  musicMuted: boolean;
}
