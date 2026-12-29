import { REALMS } from './realmsMeta';
import { REALMS_1_TO_3_NODES } from './realms1to3';
import { REALMS_4_TO_6_NODES } from './realms4to6';
import { BOSS_RAIDS } from './bossRaids';
import type { BossRaidDefinition, RealmDefinition, RealmId, SkillNode } from '../types/game';

export const ALL_REALMS: RealmDefinition[] = REALMS;

export const ALL_SKILL_NODES: SkillNode[] = [
  ...REALMS_1_TO_3_NODES,
  ...REALMS_4_TO_6_NODES,
];

export const ALL_BOSS_RAIDS: BossRaidDefinition[] = BOSS_RAIDS;

export function getNodesByRealm(realmId: RealmId): SkillNode[] {
  return ALL_SKILL_NODES.filter((n) => n.realmId === realmId);
}

export function getBossByRealm(realmId: RealmId): BossRaidDefinition {
  const realm = ALL_REALMS.find((r) => r.id === realmId) || ALL_REALMS[0];
  return ALL_BOSS_RAIDS.find((b) => b.id === realm.bossId) || ALL_BOSS_RAIDS[0];
}
