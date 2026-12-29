import { describe, it, expect } from 'vitest';
import { ALL_SKILL_NODES, ALL_BOSS_RAIDS, ALL_REALMS } from '../src/data';
import { executeMicroLab, executeBossPhase1 } from '../src/engine/runners';
import gameIcons from '@iconify-json/game-icons/icons.json';

const icons = (gameIcons as unknown as { icons: Record<string, unknown> }).icons;

describe('Curriculum integrity', () => {
  it('has 84 nodes, 14 per realm, unique ids', () => {
    expect(ALL_SKILL_NODES.length).toBe(84);
    const ids = new Set(ALL_SKILL_NODES.map((n) => n.id));
    expect(ids.size).toBe(84);
    for (const r of ALL_REALMS) {
      expect(ALL_SKILL_NODES.filter((n) => n.realmId === r.id).length).toBe(14);
    }
  });

  it('every prerequisite exists in the same realm and tier-1 roots are open', () => {
    const byId = new Map(ALL_SKILL_NODES.map((n) => [n.id, n]));
    for (const n of ALL_SKILL_NODES) {
      for (const req of n.requires) {
        const parent = byId.get(req);
        expect(parent, `${n.id} requires missing ${req}`).toBeDefined();
        expect(parent!.realmId).toBe(n.realmId);
      }
      if (n.tier === 1) expect(n.requires).toEqual([]);
    }
  });

  it('every node and relic icon exists in game-icons', () => {
    for (const n of ALL_SKILL_NODES) expect(icons[n.gameIcon], `${n.id}: ${n.gameIcon}`).toBeDefined();
    for (const b of ALL_BOSS_RAIDS) expect(icons[b.relicIcon], `${b.id}: ${b.relicIcon}`).toBeDefined();
  });
});

describe('Bronze proof trials: starter fails, solution passes', () => {
  for (const node of ALL_SKILL_NODES) {
    it(`${node.id} (${node.bronzeTrial.runner})`, async () => {
      const lab = node.bronzeTrial;
      const bad = await executeMicroLab(lab, lab.starterCode, { offlineOnly: true });
      expect(bad.passed, `${node.id} starter should fail`).toBe(false);
      const good = await executeMicroLab(lab, lab.solutionCode, { offlineOnly: true });
      const failing = good.results.filter((r) => !r.passed).map((r) => `${r.name}: ${r.detail}`);
      expect(good.passed, `${node.id} solution failed: ${good.error ?? ''} ${failing.join(' | ')}`).toBe(true);
    });
  }
});

describe('Gold hardcore challenges: starter fails, solution passes', () => {
  for (const node of ALL_SKILL_NODES.filter((n) => n.goldChallenge)) {
    it(`${node.id} gold`, async () => {
      const gc = node.goldChallenge!;
      // Mirror ProofTrialModal: gold challenge runs with its own validator, without bronze goMeta
      const lab = { ...node.bronzeTrial, goMeta: undefined, starterCode: gc.starterCode, solutionCode: gc.solutionCode, validatorJs: gc.validatorJs };
      const bad = await executeMicroLab(lab, gc.starterCode, { offlineOnly: true });
      expect(bad.passed).toBe(false);
      const good = await executeMicroLab(lab, gc.solutionCode, { offlineOnly: true });
      const failing = good.results.filter((r) => !r.passed).map((r) => `${r.name}: ${r.detail}`);
      expect(good.passed, `${node.id} gold solution failed: ${good.error ?? ''} ${failing.join(' | ')}`).toBe(true);
    });
  }
});

describe('Boss raids: phase 1 goes 0/4 -> 4/4, phase 2 math kills the boss', () => {
  for (const boss of ALL_BOSS_RAIDS) {
    it(boss.id, async () => {
      const tab = boss.phase1.tabs.find((t) => t.editable)!;
      const bad = await executeBossPhase1(boss.phase1, tab.starterCode, { offlineOnly: true });
      expect(bad.passedTestIds.length).toBe(0);
      const good = await executeBossPhase1(boss.phase1, tab.solutionCode, { offlineOnly: true });
      expect(good.passedTestIds.length, `${boss.id}: ${JSON.stringify(good.testDetails)} ${good.error ?? ''}`).toBe(4);

      const p1Dmg = boss.phase1.tests.reduce((s, t) => s + t.damageToBoss, 0);
      const p2Dmg = boss.phase2.actions.filter((a) => a.isCorrect).reduce((s, a) => s + a.damageToBoss, 0);
      expect(boss.maxBossHp - p1Dmg).toBeLessThanOrEqual(boss.maxBossHp * 0.4);
      expect(p1Dmg + p2Dmg).toBeGreaterThanOrEqual(boss.maxBossHp);
    });
  }
});
