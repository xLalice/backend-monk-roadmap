import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ALL_BOSS_RAIDS,
  ALL_REALMS,
  ALL_SKILL_NODES,
  getBossByRealm,
  getNodesByRealm,
} from './data';
import {
  awardBossDefeat,
  awardBronzeUnlock,
  awardGoldSeal,
  canChallengeBoss,
  getNodeState,
  loadLocalSaveState,
  persistLocalSaveState,
} from './engine/store';
import { soundEngine } from './engine/audio/soundEngine';
import { TopRpgHud } from './components/TopRpgHud';
import { LeftRealmRail } from './components/LeftRealmRail';
import { SkillTreeCanvas } from './components/SkillTreeCanvas';
import { RightInspectorPanel } from './components/RightInspectorPanel';
import { ProofTrialModal } from './components/ProofTrialModal';
import { BossRaidArena } from './components/BossRaidArena';
import { BragDocModal } from './components/BragDocModal';
import { RuneFinderModal } from './components/RuneFinderModal';
import type { BossRaidDefinition, PlayerSaveState, RealmId, SkillNode } from './types/game';

export const App: React.FC = () => {
  const [save, setSave] = useState<PlayerSaveState>(() => loadLocalSaveState());
  const [activeRealmId, setActiveRealmId] = useState<RealmId>('realm-1-network');
  const [selectedId, setSelectedId] = useState<string>(() => {
    const first = getNodesByRealm('realm-1-network')[0];
    return first ? first.id : 'r1-dns';
  });
  const [agyConnected, setAgyConnected] = useState<boolean>(false);
  const [syncingCloud, setSyncingCloud] = useState<boolean>(false);

  const [proofModal, setProofModal] = useState<{
    node: SkillNode;
    tab: 'guide' | 'lab' | 'oral' | 'gold';
  } | null>(null);

  const [activeBossRaid, setActiveBossRaid] = useState<{
    boss: BossRaidDefinition;
    practiceMode: boolean;
  } | null>(null);

  const [bragDocOpen, setBragDocOpen] = useState<boolean>(false);
  const [runeFinderOpen, setRuneFinderOpen] = useState<boolean>(false);
  const [mobileInspectorOpen, setMobileInspectorOpen] = useState<boolean>(false);

  // Global Cmd+K / Ctrl+K / '/' Rune Finder shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setRuneFinderOpen((v) => !v);
        return;
      }
      if (e.key === '/' && !proofModal && !activeBossRaid && !bragDocOpen) {
        const tag = ((e.target as HTMLElement | null)?.tagName || '').toUpperCase();
        const isEditable =
          tag === 'INPUT' ||
          tag === 'TEXTAREA' ||
          tag === 'SELECT' ||
          (e.target as HTMLElement | null)?.isContentEditable;
        if (!isEditable) {
          e.preventDefault();
          setRuneFinderOpen(true);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [proofModal, activeBossRaid, bragDocOpen]);

  // Sync audio mute state
  useEffect(() => {
    soundEngine.setSfxMuted(save.sfxMuted);
    soundEngine.setMusicMuted(save.musicMuted);
  }, [save.sfxMuted, save.musicMuted]);

  // Detect Local Antigravity Pro Bridge + hydrate committed save-state.json if richer
  useEffect(() => {
    let cancelled = false;

    async function probeEnvironment() {
      try {
        const res = await fetch('/api/agy/status', { cache: 'no-store' });
        if (!cancelled && res.ok) {
          const data = await res.json();
          if (data && data.connected) {
            setAgyConnected(true);
          }
        }
      } catch {
        // Static public deployment (GitHub Pages / Vercel / Cloudflare)
      }

      try {
        const saveRes = await fetch('./save-state.json', { cache: 'no-store' });
        if (!cancelled && saveRes.ok) {
          const remoteSave = (await saveRes.json()) as PlayerSaveState;
          if (remoteSave && remoteSave.version === 4) {
            setSave((local) => {
              const localCount = Object.keys(local.unlockedNodes).length;
              const remoteCount = Object.keys(remoteSave.unlockedNodes || {}).length;
              if (remoteCount > localCount || remoteSave.spineXp > local.spineXp) {
                persistLocalSaveState(remoteSave);
                return remoteSave;
              }
              return local;
            });
          }
        }
      } catch {
        // Ignore fetch errors in test/offline environments
      }
    }

    probeEnvironment();
    return () => {
      cancelled = true;
    };
  }, []);

  const commitSaveUpdate = useCallback(
    (updater: (prev: PlayerSaveState) => PlayerSaveState) => {
      setSave((prev) => {
        const next = updater(prev);
        persistLocalSaveState(next);
        if (agyConnected) {
          fetch('/api/agy/save-state', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(next),
          }).catch(() => {});
        }
        return next;
      });
    },
    [agyConnected]
  );

  const activeRealm = useMemo(
    () => ALL_REALMS.find((r) => r.id === activeRealmId) || ALL_REALMS[0],
    [activeRealmId]
  );

  const realmNodes = useMemo(() => getNodesByRealm(activeRealm.id), [activeRealm.id]);
  const realmBoss = useMemo(() => getBossByRealm(activeRealm.id), [activeRealm.id]);

  const selectedNode = useMemo(
    () => ALL_SKILL_NODES.find((n) => n.id === selectedId) || null,
    [selectedId]
  );

  const selectedBoss = useMemo(
    () => (selectedId === realmBoss.id ? realmBoss : null),
    [selectedId, realmBoss]
  );

  const handleSelectRealm = useCallback((nextRealmId: RealmId) => {
    setActiveRealmId(nextRealmId);
    const nodes = getNodesByRealm(nextRealmId);
    if (nodes.length > 0) {
      setSelectedId(nodes[0].id);
    }
  }, []);

  const handleSelectNodeById = useCallback((nodeId: string) => {
    const target = ALL_SKILL_NODES.find((n) => n.id === nodeId);
    if (target) {
      setActiveRealmId(target.realmId);
      setSelectedId(target.id);
    }
  }, []);

  const handleDoubleClickTarget = useCallback(
    (id: string, isBoss: boolean) => {
      if (isBoss) {
        const gate = canChallengeBoss(realmBoss, ALL_SKILL_NODES, save);
        setActiveBossRaid({ boss: realmBoss, practiceMode: !gate.allowed });
        return;
      }
      const node = ALL_SKILL_NODES.find((n) => n.id === id);
      if (!node) return;
      const st = getNodeState(node, save);
      if (st === 'fogged') return;
      setProofModal({ node, tab: st === 'bronze' ? 'gold' : 'lab' });
    },
    [realmBoss, save]
  );

  const handleBronzeCleared = useCallback(
    (node: SkillNode, usedHint: boolean) => {
      soundEngine.playBronzeUnlock();
      commitSaveUpdate((prev) => awardBronzeUnlock(prev, node, usedHint));
    },
    [commitSaveUpdate]
  );

  const handleGoldCleared = useCallback(
    (
      node: SkillNode,
      method: 'github-commit' | 'hardcore-trial' | 'agy-verified',
      commitUrl?: string,
      commitSummary?: string
    ) => {
      soundEngine.playGoldSealForge();
      commitSaveUpdate((prev) =>
        awardGoldSeal(prev, node, method, commitUrl, commitSummary)
      );
    },
    [commitSaveUpdate]
  );

  const handleBossDefeated = useCallback(
    (boss: BossRaidDefinition, remainingSlaHp: number) => {
      commitSaveUpdate((prev) => awardBossDefeat(prev, boss, remainingSlaHp));
    },
    [commitSaveUpdate]
  );

  const handleSyncCloud = useCallback(async () => {
    if (!agyConnected || syncingCloud) return;
    setSyncingCloud(true);
    try {
      await fetch('/api/agy/save-state', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(save),
      });
      await fetch('/api/agy/sync-cloud', { method: 'POST' });
    } finally {
      setSyncingCloud(false);
    }
  }, [agyConnected, save, syncingCloud]);

  const handleToggleSfx = useCallback(() => {
    commitSaveUpdate((prev) => ({ ...prev, sfxMuted: !prev.sfxMuted }));
  }, [commitSaveUpdate]);

  const handleToggleMusic = useCallback(() => {
    commitSaveUpdate((prev) => ({ ...prev, musicMuted: !prev.musicMuted }));
  }, [commitSaveUpdate]);

  const handleLogFocusMinute = useCallback(
    (minutesDelta: number, completedBonusXp = 0) => {
      commitSaveUpdate((prev) => ({
        ...prev,
        updatedAt: new Date().toISOString(),
        focusMinutes: prev.focusMinutes + minutesDelta,
        spineXp: prev.spineXp + minutesDelta * 3 + completedBonusXp,
        corruption: Math.max(0, prev.corruption - (completedBonusXp > 0 ? 15 : 0)),
      }));
    },
    [commitSaveUpdate]
  );

  return (
    <div className="gow-app-shell">
      <TopRpgHud
        realm={activeRealm}
        save={save}
        agyConnected={agyConnected}
        onSyncCloud={handleSyncCloud}
        syncingCloud={syncingCloud}
        onOpenBragDoc={() => setBragDocOpen(true)}
        onOpenRuneFinder={() => setRuneFinderOpen(true)}
        onLogFocusMinute={handleLogFocusMinute}
        onToggleSfx={handleToggleSfx}
        onToggleMusic={handleToggleMusic}
        onOpenMobileInspector={() => setMobileInspectorOpen(true)}
      />

      <div className="gow-workspace">
        <LeftRealmRail
          realms={ALL_REALMS}
          activeRealmId={activeRealm.id}
          allNodes={ALL_SKILL_NODES}
          save={save}
          onSelectRealm={handleSelectRealm}
        />

        <main className="gow-canvas-stage" aria-label={`${activeRealm.name} Skill Tree`}>
          <SkillTreeCanvas
            realm={activeRealm}
            nodes={realmNodes}
            boss={realmBoss}
            save={save}
            selectedId={selectedId}
            onSelectNode={(id) => {
              setSelectedId(id);
            }}
            onSelectBoss={(bid) => {
              setSelectedId(bid);
            }}
            onDoubleClickTarget={handleDoubleClickTarget}
            onHoverSound={() => soundEngine.playNodeHover()}
          />
        </main>

        <RightInspectorPanel
          realm={activeRealm}
          selectedNode={selectedNode}
          selectedBoss={selectedBoss}
          allNodes={ALL_SKILL_NODES}
          save={save}
          agyConnected={agyConnected}
          onOpenProofModal={(node, tab) => {
            setMobileInspectorOpen(false);
            setProofModal({ node, tab });
          }}
          onEnterBossArena={(boss, practiceMode) => {
            setMobileInspectorOpen(false);
            setActiveBossRaid({ boss, practiceMode });
          }}
          onSelectNodeById={handleSelectNodeById}
          mobileOpen={mobileInspectorOpen}
          onCloseMobile={() => setMobileInspectorOpen(false)}
        />
      </div>

      {proofModal && (
        <ProofTrialModal
          node={proofModal.node}
          nodeState={getNodeState(proofModal.node, save)}
          proofRecord={save.proofs[proofModal.node.id]}
          initialTab={proofModal.tab}
          agyConnected={agyConnected}
          onClose={() => setProofModal(null)}
          onBronzeCleared={handleBronzeCleared}
          onGoldCleared={handleGoldCleared}
        />
      )}

      {activeBossRaid && (
        <BossRaidArena
          boss={activeBossRaid.boss}
          realm={activeRealm}
          save={save}
          agyConnected={agyConnected}
          practiceMode={activeBossRaid.practiceMode}
          onExit={() => {
            soundEngine.stopBossMusic();
            setActiveBossRaid(null);
          }}
          onBossDefeated={(boss, remainingSlaHp) => {
            if (!activeBossRaid.practiceMode) {
              handleBossDefeated(boss, remainingSlaHp);
            }
          }}
          onToggleSfx={handleToggleSfx}
          onToggleMusic={handleToggleMusic}
        />
      )}

      {runeFinderOpen && (
        <RuneFinderModal
          realms={ALL_REALMS}
          nodes={ALL_SKILL_NODES}
          bosses={ALL_BOSS_RAIDS}
          save={save}
          onSelectNode={handleSelectNodeById}
          onSelectBoss={(bossId, realmId) => {
            setActiveRealmId(realmId);
            setSelectedId(bossId);
          }}
          onClose={() => setRuneFinderOpen(false)}
        />
      )}

      {bragDocOpen && (
        <BragDocModal
          save={save}
          realms={ALL_REALMS}
          nodes={ALL_SKILL_NODES}
          bosses={ALL_BOSS_RAIDS}
          onClose={() => setBragDocOpen(false)}
          onImportSave={(imported) => {
            commitSaveUpdate(() => imported);
            setBragDocOpen(false);
          }}
        />
      )}
    </div>
  );
};
