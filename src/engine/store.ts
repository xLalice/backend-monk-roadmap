import type {
  BossRaidDefinition,
  NodeUnlockState,
  PlayerSaveState,
  RealmDefinition,
  RealmId,
  SkillNode,
} from '../types/game';

export const SAVE_STORAGE_KEY = 'backend_monk_yggdrasil_v4';

export interface CharacterRank {
  level: number;
  title: string;
  minXp: number;
}

export const CHARACTER_RANKS: CharacterRank[] = [
  { level: 1, title: 'Initiate of the Wire', minXp: 0 },
  { level: 2, title: 'Apprentice of Transactions', minXp: 700 },
  { level: 3, title: 'Warden of FORCE RLS', minXp: 1800 },
  { level: 4, title: 'Marshal of Outbox Conduits', minXp: 3400 },
  { level: 5, title: 'Forgemaster of Goroutines', minXp: 5400 },
  { level: 6, title: 'Sentinel of the Nine Nines', minXp: 7800 },
  { level: 7, title: 'Sovereign Systems Monk', minXp: 10800 },
];

export function createDefaultSaveState(): PlayerSaveState {
  return {
    version: 4,
    updatedAt: new Date().toISOString(),
    playerName: 'Backend Monk',
    spineXp: 0,
    goldSeals: 0,
    corruption: 0,
    manualActionsCount: 0,
    aiAssistedActionsCount: 0,
    focusMinutes: 0,
    unlockedNodes: {},
    proofs: {},
    defeatedBosses: {},
    sfxMuted: false,
    musicMuted: false,
  };
}

export function loadLocalSaveState(): PlayerSaveState {
  const base = createDefaultSaveState();
  if (typeof window === 'undefined' || !window.localStorage) return base;

  try {
    const raw = window.localStorage.getItem(SAVE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.version === 4) {
        return { ...base, ...parsed };
      }
    }
    // Migrate legacy focus minutes if user played v2/v3
    const legacyMin = Number(window.localStorage.getItem('spine_ai_v2_minutes'));
    if (!Number.isNaN(legacyMin) && legacyMin > 0) {
      base.focusMinutes = legacyMin;
      base.spineXp += legacyMin * 3;
    }
  } catch {
    // ignore storage errors
  }
  return base;
}

export function persistLocalSaveState(save: PlayerSaveState): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(save));
  } catch {
    // ignore
  }
}

/**
 * Computes Fog-of-War visibility state for a SkillNode:
 * - 'gold': Mastered with Gold Skill Labour Seal
 * - 'bronze': Proof Trial conquered (burns away Fog of War around direct children)
 * - 'revealed': Tier-1 open root OR at least one parent prerequisite is 'bronze' or 'gold'
 *               Wait — to enforce strict dependency unlocking while revealing immediate neighbors:
 *               A node is 'revealed' (reachable & inspectable out of dense fog) when ALL of its `requires`
 *               parents are unlocked ('bronze' or 'gold'), OR `requires.length === 0`.
 * - 'fogged': Hidden beneath volumetric Fog of War (cannot be attempted yet; locked padlock emblem shown).
 */
export function getNodeState(node: SkillNode, save: PlayerSaveState): NodeUnlockState {
  const unlocked = save.unlockedNodes[node.id];
  if (unlocked === 'gold') return 'gold';
  if (unlocked === 'bronze') return 'bronze';

  if (node.requires.length === 0) return 'revealed';

  const allParentsUnlocked = node.requires.every((reqId) => {
    const st = save.unlockedNodes[reqId];
    return st === 'bronze' || st === 'gold';
  });

  return allParentsUnlocked ? 'revealed' : 'fogged';
}

/** True if at least one parent is unlocked (dim silhouette edge of fog) while another parent is still missing */
export function isNodeDimEdgeOfFog(node: SkillNode, save: PlayerSaveState): boolean {
  if (getNodeState(node, save) !== 'fogged') return false;
  return node.requires.some((reqId) => Boolean(save.unlockedNodes[reqId]));
}

export function countRealmStats(realmId: RealmId, allNodes: SkillNode[], save: PlayerSaveState) {
  const realmNodes = allNodes.filter((n) => n.realmId === realmId);
  let bronzeOrBetter = 0;
  let goldCount = 0;
  for (const n of realmNodes) {
    const st = save.unlockedNodes[n.id];
    if (st === 'bronze' || st === 'gold') bronzeOrBetter++;
    if (st === 'gold') goldCount++;
  }
  const keystonesReady = realmNodes
    .filter((n) => n.tier === 5)
    .some((n) => Boolean(save.unlockedNodes[n.id]));

  return {
    total: realmNodes.length,
    unlocked: bronzeOrBetter,
    goldSealsInRealm: goldCount,
    keystonesReady,
    pct: realmNodes.length > 0 ? Math.round((bronzeOrBetter / realmNodes.length) * 100) : 0,
  };
}

export function canChallengeBoss(
  boss: BossRaidDefinition,
  allNodes: SkillNode[],
  save: PlayerSaveState
): { allowed: boolean; reason: string; goldInRealm: number; keystoneCleared: boolean } {
  const stats = countRealmStats(boss.realmId, allNodes, save);
  const goldOk = stats.goldSealsInRealm >= boss.goldSealsRequired;
  const keystoneOk = stats.keystonesReady;

  if (keystoneOk && goldOk) {
    return {
      allowed: true,
      reason: 'Apex Seal Broken — Ready for Boss Combat',
      goldInRealm: stats.goldSealsInRealm,
      keystoneCleared: true,
    };
  }

  const missing: string[] = [];
  if (!keystoneOk) missing.push('unlock at least 1 Tier-5 Keystone node in this Realm');
  if (!goldOk) {
    missing.push(
      `forge ${boss.goldSealsRequired} Gold Skill Labour Seals in this Realm (have ${stats.goldSealsInRealm}/${boss.goldSealsRequired})`
    );
  }

  return {
    allowed: false,
    reason: `Boss Arena Sealed: ${missing.join(' + ')}.`,
    goldInRealm: stats.goldSealsInRealm,
    keystoneCleared: keystoneOk,
  };
}

export function compute3070Equilibrium(save: PlayerSaveState): {
  mode: 'RUNIC_OVERCLOCK' | 'BALANCED' | 'CORRUPTED';
  xpMultiplier: number;
  slaBleedMultiplier: number;
  manualRatioPct: number;
  label: string;
} {
  const total = save.manualActionsCount + save.aiAssistedActionsCount;
  const manualRatioPct =
    total === 0 ? 30 : Math.round((save.manualActionsCount / Math.max(1, total)) * 100);

  if (save.corruption >= 55) {
    return {
      mode: 'CORRUPTED',
      xpMultiplier: 0.75,
      slaBleedMultiplier: 1.45,
      manualRatioPct,
      label: 'VIBE-ROT CORRUPTION (1.45x Boss SLA Bleed)',
    };
  }

  if (save.corruption <= 20 && save.manualActionsCount >= 2 && manualRatioPct >= 25) {
    return {
      mode: 'RUNIC_OVERCLOCK',
      xpMultiplier: 1.5,
      slaBleedMultiplier: 0.8,
      manualRatioPct,
      label: '30/70 RUNIC OVERCLOCK (1.5x XP · 0.8x SLA Bleed)',
    };
  }

  return {
    mode: 'BALANCED',
    xpMultiplier: 1.0,
    slaBleedMultiplier: 1.0,
    manualRatioPct,
    label: 'SPINE EQUILIBRIUM NOMINAL (1.0x)',
  };
}

export function resolveCharacterRank(spineXp: number): {
  current: CharacterRank;
  next: CharacterRank | null;
  progressPct: number;
} {
  let current = CHARACTER_RANKS[0];
  let next: CharacterRank | null = null;
  for (let i = 0; i < CHARACTER_RANKS.length; i++) {
    if (spineXp >= CHARACTER_RANKS[i].minXp) {
      current = CHARACTER_RANKS[i];
      next = CHARACTER_RANKS[i + 1] || null;
    }
  }
  if (!next) return { current, next: null, progressPct: 100 };
  const span = Math.max(1, next.minXp - current.minXp);
  const pct = Math.max(0, Math.min(100, Math.round(((spineXp - current.minXp) / span) * 100)));
  return { current, next, progressPct: pct };
}

export function awardBronzeUnlock(
  prev: PlayerSaveState,
  node: SkillNode,
  usedHint: boolean
): PlayerSaveState {
  const alreadyUnlocked = Boolean(prev.unlockedNodes[node.id]);
  const eq = compute3070Equilibrium(prev);
  const gainedXp = alreadyUnlocked ? 25 : Math.round(node.xpReward * eq.xpMultiplier);
  const nextStatus = prev.unlockedNodes[node.id] === 'gold' ? 'gold' : 'bronze';
  const nextCorruption = Math.max(0, Math.min(100, prev.corruption + (usedHint ? 18 : -12)));

  return {
    ...prev,
    updatedAt: new Date().toISOString(),
    spineXp: prev.spineXp + gainedXp,
    corruption: nextCorruption,
    manualActionsCount: prev.manualActionsCount + (usedHint ? 0 : 1),
    aiAssistedActionsCount: prev.aiAssistedActionsCount + (usedHint ? 1 : 0),
    unlockedNodes: {
      ...prev.unlockedNodes,
      [node.id]: nextStatus,
    },
    proofs: {
      ...prev.proofs,
      [node.id]: {
        ...(prev.proofs[node.id] || { nodeId: node.id }),
        bronzeClearedAt: prev.proofs[node.id]?.bronzeClearedAt || new Date().toISOString(),
      },
    },
  };
}

export function awardGoldSeal(
  prev: PlayerSaveState,
  node: SkillNode,
  method: 'github-commit' | 'hardcore-trial' | 'agy-verified',
  commitUrl?: string,
  commitSummary?: string
): PlayerSaveState {
  const alreadyGold = prev.unlockedNodes[node.id] === 'gold';
  const bonusXp = alreadyGold ? 40 : Math.round(node.xpReward * 0.85);

  return {
    ...prev,
    updatedAt: new Date().toISOString(),
    spineXp: prev.spineXp + bonusXp,
    goldSeals: prev.goldSeals + (alreadyGold ? 0 : 1),
    corruption: Math.max(0, prev.corruption - 25),
    manualActionsCount: prev.manualActionsCount + 2,
    unlockedNodes: {
      ...prev.unlockedNodes,
      [node.id]: 'gold',
    },
    proofs: {
      ...prev.proofs,
      [node.id]: {
        ...(prev.proofs[node.id] || { nodeId: node.id }),
        bronzeClearedAt: prev.proofs[node.id]?.bronzeClearedAt || new Date().toISOString(),
        goldClearedAt: new Date().toISOString(),
        goldMethod: method,
        commitUrl: commitUrl || prev.proofs[node.id]?.commitUrl,
        commitSummary: commitSummary || prev.proofs[node.id]?.commitSummary,
      },
    },
  };
}

export function awardBossDefeat(
  prev: PlayerSaveState,
  boss: BossRaidDefinition,
  remainingSlaHp: number
): PlayerSaveState {
  const existing = prev.defeatedBosses[boss.id];
  const ascensionLevel = existing ? existing.ascensionLevel + 1 : 1;
  const gainedXp = existing ? Math.round(boss.xpReward * 0.35) : boss.xpReward;

  return {
    ...prev,
    updatedAt: new Date().toISOString(),
    spineXp: prev.spineXp + gainedXp,
    goldSeals: prev.goldSeals + (existing ? 0 : 1),
    corruption: Math.max(0, prev.corruption - 35),
    manualActionsCount: prev.manualActionsCount + 3,
    defeatedBosses: {
      ...prev.defeatedBosses,
      [boss.id]: {
        clearedAt: new Date().toISOString(),
        remainingSlaHp: Math.round(remainingSlaHp),
        ascensionLevel,
      },
    },
  };
}

export function generatePromotionBragDoc(
  save: PlayerSaveState,
  realms: RealmDefinition[],
  nodes: SkillNode[],
  bosses: BossRaidDefinition[]
): string {
  const rank = resolveCharacterRank(save.spineXp);
  const totalUnlocked = Object.keys(save.unlockedNodes).length;
  const totalGold = Object.values(save.unlockedNodes).filter((v) => v === 'gold').length;
  const bossesSlain = Object.keys(save.defeatedBosses).length;

  const lines: string[] = [
    '# Backend, SRE & AI Agent Engineering Portfolio Ledger',
    '',
    `- **Rank:** Level ${rank.current.level} · ${rank.current.title} (${save.spineXp.toLocaleString()} Spine XP)`,
    `- **Skill Tree Mastery:** ${totalUnlocked}/${nodes.length} Runes Conquered · ${totalGold} Gold Skill Labour Seals (⚜) · ${bossesSlain}/${bosses.length} Apex Bosses Slain`,
    `- **Updated:** ${save.updatedAt.slice(0, 10)}`,
    '',
    '## Mastery by Realm',
  ];

  for (const r of realms) {
    const st = countRealmStats(r.id, nodes, save);
    const bossDone = Boolean(save.defeatedBosses[r.bossId]);
    lines.push(
      `- **Realm ${r.numeral} — ${r.name}:** ${st.unlocked}/${st.total} Nodes (${st.goldSealsInRealm} Gold Seals) ${bossDone ? '· ★ APEX BOSS SLAIN' : ''}`
    );
  }

  lines.push('', '## Verified Gold Skill Labour Proofs & Shipped Artifacts');
  const goldNodes = nodes.filter((n) => save.unlockedNodes[n.id] === 'gold');
  if (goldNodes.length === 0) {
    lines.push('- *No Gold Skill Labour Seals forged yet. Complete a node’s Gold Labour via GitHub Commit, Local Repo Verify, or Hardcore Timed Trial.*');
  } else {
    for (const n of goldNodes) {
      const p = save.proofs[n.id];
      lines.push(
        `- **[${n.id.toUpperCase()}] ${n.title}** (${p?.goldMethod || 'verified'})${p?.commitUrl ? ` — ${p.commitUrl}` : ''}${p?.commitSummary ? ` · ${p.commitSummary}` : ''}`
      );
    }
  }

  lines.push('', '## Apex Production Raids Conquered');
  const slain = bosses.filter((b) => Boolean(save.defeatedBosses[b.id]));
  if (slain.length === 0) {
    lines.push('- *No Apex Boss Raids conquered yet.*');
  } else {
    for (const b of slain) {
      const rec = save.defeatedBosses[b.id];
      lines.push(
        `- **${b.name}** (*${b.relicTitle}*) — Survived with ${rec.remainingSlaHp}% SLA Integrity (Ascension ${rec.ascensionLevel})`
      );
    }
  }

  return lines.join('\n');
}
