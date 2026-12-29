import React, { useEffect, useState } from 'react';
import { GameIconRune } from './GameIconRune';
import { FIVE_POINT_AUDIT_GATES, REALM_SPEC_BRIEFS } from '../data/stageSpecs';
import { canChallengeBoss, getNodeState } from '../engine/store';
import type {
  BossRaidDefinition,
  PlayerSaveState,
  RealmDefinition,
  SkillNode,
} from '../types/game';

export interface RightInspectorPanelProps {
  realm: RealmDefinition;
  selectedNode: SkillNode | null;
  selectedBoss: BossRaidDefinition | null;
  allNodes: SkillNode[];
  save: PlayerSaveState;
  agyConnected: boolean;
  onOpenProofModal: (node: SkillNode, initialTab: 'guide' | 'lab' | 'oral' | 'gold') => void;
  onEnterBossArena: (boss: BossRaidDefinition, practiceMode: boolean) => void;
  onSelectNodeById?: (nodeId: string) => void;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
}

const SOURCE_TRACK_LABELS: Record<SkillNode['sourceTrack'], string> = {
  'roadmap-sh': 'ROADMAP.SH',
  'backend-monk': 'BACKEND MONK',
  sre: 'SRE',
  'ai-agents': 'AI AGENTS',
};

const DISCIPLINE_LABELS: Record<SkillNode['discipline'], string> = {
  'manual-spine': 'MANUAL SPINE',
  'ai-velocity': 'AI VELOCITY',
  'sre-ops': 'SRE OPS',
  'agent-auto': 'AGENT AUTO',
};

/** Handles `.png` -> `.jpg` -> realm banner -> rune fallback cleanly when art files differ in extension */
function buildImageCandidates(primary: string, fallback: string): string[] {
  const candidates: string[] = [];
  const pushUnique = (val: string) => {
    if (val && !candidates.includes(val)) candidates.push(val);
  };
  pushUnique(primary);
  if (/\.png$/i.test(primary)) pushUnique(primary.replace(/\.png$/i, '.jpg'));
  if (/\.webp$/i.test(primary)) pushUnique(primary.replace(/\.webp$/i, '.jpg'));
  pushUnique(fallback);
  if (/\.png$/i.test(fallback)) pushUnique(fallback.replace(/\.png$/i, '.jpg'));
  return candidates;
}

interface PaintedFrameProps {
  primarySrc: string;
  fallbackSrc: string;
  alt: string;
  icon: string;
  topLeft: string;
  topRight: string;
  bottomLeft?: string;
  bottomRight?: string;
  topRightTone?: 'default' | 'gold' | 'crimson' | 'emerald';
}

const PaintedVisualFrame: React.FC<PaintedFrameProps> = ({
  primarySrc,
  fallbackSrc,
  alt,
  icon,
  topLeft,
  topRight,
  bottomLeft,
  bottomRight,
  topRightTone = 'default',
}) => {
  const candidates = buildImageCandidates(primarySrc, fallbackSrc);
  const [imgIdx, setImgIdx] = useState(0);

  useEffect(() => {
    setImgIdx(0);
  }, [primarySrc, fallbackSrc]);

  const currentSrc = imgIdx < candidates.length ? candidates[imgIdx] : null;
  const rightClass =
    topRightTone === 'gold'
      ? 'gow-frame-tag is-gold'
      : topRightTone === 'crimson'
        ? 'gow-frame-tag is-crimson'
        : topRightTone === 'emerald'
          ? 'gow-frame-tag is-emerald'
          : 'gow-frame-tag';

  return (
    <div className="gow-visual-frame">
      {currentSrc ? (
        <img
          src={currentSrc}
          alt={alt}
          onError={() => setImgIdx((prev) => prev + 1)}
        />
      ) : (
        <div className="gow-visual-fallback" aria-label={alt}>
          <GameIconRune icon={icon} size={56} color="oklch(0.80 0.135 82)" />
        </div>
      )}
      <div className="gow-visual-vignette" />
      <div className="gow-visual-badges-top">
        <span className="gow-frame-tag">{topLeft}</span>
        <span className={rightClass}>{topRight}</span>
      </div>
      {(bottomLeft || bottomRight) && (
        <div className="gow-visual-badges-bottom">
          {bottomLeft ? <span className="gow-frame-tag">{bottomLeft}</span> : <span />}
          {bottomRight ? <span className="gow-frame-tag is-gold">{bottomRight}</span> : <span />}
        </div>
      )}
    </div>
  );
};

export const RightInspectorPanel: React.FC<RightInspectorPanelProps> = ({
  realm,
  selectedNode,
  selectedBoss,
  allNodes,
  save,
  agyConnected,
  onOpenProofModal,
  onEnterBossArena,
  onSelectNodeById,
  mobileOpen = false,
  onCloseMobile,
}) => {
  const nodeMap = React.useMemo(() => {
    const map = new Map<string, SkillNode>();
    for (const n of allNodes) map.set(n.id, n);
    return map;
  }, [allNodes]);

  const panelClass = `gow-inspector ${mobileOpen ? 'is-mobile-open' : ''}`;

  // Empty selection state
  if (!selectedNode && !selectedBoss) {
    return (
      <aside className={panelClass} aria-label="Skill & Boss Inspector">
        <div className="gow-inspector-header">
          <div>
            <div className="gow-inspector-eyebrow">
              <span className="gow-diamond-mark">◆</span>
              <span>REALM {realm.numeral}</span>
            </div>
            <h2 className="gow-inspector-title">{realm.shortName}</h2>
          </div>
          {onCloseMobile && (
            <button
              type="button"
              className="gow-btn gow-btn-sm gow-btn-icon gow-inspector-close"
              onClick={onCloseMobile}
              aria-label="Close Inspector"
            >
              ✕
            </button>
          )}
        </div>
        <div className="gow-inspector-empty">
          <GameIconRune icon={realm.gameIcon} size={46} color="oklch(0.62 0.08 74)" />
          <p className="gow-section-prose">
            Select any Rune Node or Apex Boss Altar in the Yggdrasil skill constellation to inspect its lore, engineering invariants, and proof-of-work trial.
          </p>
        </div>
      </aside>
    );
  }

  // =========================================================================
  // BOSS RAID INSPECTOR
  // =========================================================================
  if (selectedBoss) {
    const gate = canChallengeBoss(selectedBoss, allNodes, save);
    const defeatedRec = save.defeatedBosses[selectedBoss.id];

    return (
      <aside className={panelClass} aria-label="Apex Boss Inspector">
        <div className="gow-inspector-header">
          <div style={{ minWidth: 0 }}>
            <div className="gow-inspector-eyebrow">
              <span className="gow-diamond-mark">◆</span>
              <span>APEX RAID · REALM {realm.numeral}</span>
            </div>
            <h2 className="gow-inspector-title">{selectedBoss.name}</h2>
            <p className="gow-inspector-subtitle">{selectedBoss.title}</p>
          </div>
          {onCloseMobile && (
            <button
              type="button"
              className="gow-btn gow-btn-sm gow-btn-icon gow-inspector-close"
              onClick={onCloseMobile}
              aria-label="Close Inspector"
            >
              ✕
            </button>
          )}
        </div>

        <PaintedVisualFrame
          primarySrc={selectedBoss.portraitArt}
          fallbackSrc={realm.bannerArt}
          alt={`${selectedBoss.name} — ${selectedBoss.title}`}
          icon={selectedBoss.relicIcon}
          topLeft="APEX ENCOUNTER"
          topRight={defeatedRec ? `SLAIN · ASC ${defeatedRec.ascensionLevel}` : gate.allowed ? 'UNSEALED' : 'SEALED'}
          topRightTone={defeatedRec ? 'gold' : gate.allowed ? 'emerald' : 'crimson'}
          bottomLeft={`${selectedBoss.maxBossHp} HP · -${selectedBoss.slaBleedPerSec}%/s BLEED`}
          bottomRight={`PHASE II @ 40%`}
        />

        <div className="gow-labour-strip">
          <div className="gow-labour-cell">
            <span className="gow-labour-label">GOLD GATE</span>
            <span className={`gow-labour-value ${gate.goldInRealm >= selectedBoss.goldSealsRequired ? 'is-gold' : 'is-crimson'}`}>
              {gate.goldInRealm}/{selectedBoss.goldSealsRequired} ⚜
            </span>
          </div>
          <div className="gow-labour-cell">
            <span className="gow-labour-label">KEYSTONE</span>
            <span className={`gow-labour-value ${gate.keystoneCleared ? 'is-emerald' : 'is-crimson'}`}>
              {gate.keystoneCleared ? 'CLEARED' : 'SEALED'}
            </span>
          </div>
          <div className="gow-labour-cell">
            <span className="gow-labour-label">XP REWARD</span>
            <span className="gow-labour-value is-gold">+{selectedBoss.xpReward}</span>
          </div>
        </div>

        <div className="gow-inspector-body">
          <div className="gow-lore-box">
            <div className="gow-lore-ornament">
              <span className="gow-diamond-mark">◆</span>
              <span>SAGA LORE</span>
            </div>
            {selectedBoss.loreIntro}
          </div>

          <section>
            <h3 className="gow-section-head">
              <span className="gow-diamond-mark">◆</span>
              <span>Relic Trophy</span>
            </h3>
            <div className="gow-mission-box" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <GameIconRune icon={selectedBoss.relicIcon} size={28} color="oklch(0.80 0.135 82)" />
              <div>
                <div style={{ fontFamily: 'var(--font-carved)', fontWeight: 700, fontSize: 12.5, color: 'var(--gow-gold)' }}>
                  {selectedBoss.relicTitle}
                </div>
                <div style={{ fontSize: 11, color: 'var(--gow-ash)' }}>
                  {defeatedRec
                    ? `Conquered with ${defeatedRec.remainingSlaHp}% SLA Integrity (Ascension ${defeatedRec.ascensionLevel})`
                    : 'Awarded upon surviving Phase I & Phase II with SLA > 0%.'}
                </div>
              </div>
            </div>
          </section>

          <section>
            <h3 className="gow-section-head">
              <span className="gow-diamond-mark">◆</span>
              <span>Arena Unlock Gates</span>
            </h3>
            <div className="gow-gate-list">
              <div className={`gow-gate-row ${gate.keystoneCleared ? 'is-met' : ''}`}>
                <span>Unlock 1 Tier-5 Keystone in Realm {realm.numeral}</span>
                <strong style={{ color: gate.keystoneCleared ? 'var(--gow-emerald)' : 'var(--gow-crimson-bright)' }}>
                  {gate.keystoneCleared ? 'MET' : 'MISSING'}
                </strong>
              </div>
              <div className={`gow-gate-row ${gate.goldInRealm >= selectedBoss.goldSealsRequired ? 'is-met' : ''}`}>
                <span>Forge {selectedBoss.goldSealsRequired} Gold Seals in Realm {realm.numeral}</span>
                <strong style={{ color: gate.goldInRealm >= selectedBoss.goldSealsRequired ? 'var(--gow-emerald)' : 'var(--gow-crimson-bright)' }}>
                  {gate.goldInRealm}/{selectedBoss.goldSealsRequired}
                </strong>
              </div>
            </div>
          </section>

          <section>
            <h3 className="gow-section-head">
              <span className="gow-diamond-mark">◆</span>
              <span>Phase I Encounter Brief</span>
            </h3>
            <p className="gow-section-prose">{selectedBoss.phase1.brief}</p>
          </section>
        </div>

        <div className="gow-inspector-actions">
          {!gate.allowed && (
            <div className="gow-locked-banner">
              <strong>Apex Seal Locked</strong>
              {gate.reason}
            </div>
          )}

          <button
            type="button"
            className="gow-btn gow-btn-crimson gow-btn-full"
            disabled={!gate.allowed}
            onClick={() => onEnterBossArena(selectedBoss, false)}
          >
            💀 {defeatedRec ? 'Re-Enter Apex Boss Arena (Ascension)' : 'Enter Apex Boss Arena'}
          </button>

          {(!agyConnected || !gate.allowed) && (
            <button
              type="button"
              className="gow-btn gow-btn-sm gow-btn-full"
              onClick={() => onEnterBossArena(selectedBoss, true)}
              title="Practice the boss mechanics without altering saved Relics or XP"
            >
              Demo Practice Mode (No Relic Awarded)
            </button>
          )}
        </div>
      </aside>
    );
  }

  // =========================================================================
  // SKILL NODE INSPECTOR
  // =========================================================================
  const node = selectedNode!;
  const state = getNodeState(node, save);
  const proof = save.proofs[node.id];
  const branchName = realm.branches[node.branch] || 'SPINE';
  const missingParents = node.requires
    .map((reqId) => nodeMap.get(reqId))
    .filter((p): p is SkillNode => p !== undefined && !save.unlockedNodes[p.id]);

  return (
    <aside className={panelClass} aria-label="Skill Node Inspector">
      <div className="gow-inspector-header">
        <div style={{ minWidth: 0 }}>
          <div className="gow-inspector-eyebrow">
            <span className="gow-diamond-mark">◆</span>
            <span>{branchName}</span>
            <span>·</span>
            <span>TIER {node.tier}</span>
          </div>
          <h2 className="gow-inspector-title">{node.title}</h2>
          <p className="gow-inspector-subtitle">{node.subtitle}</p>
        </div>
        {onCloseMobile && (
          <button
            type="button"
            className="gow-btn gow-btn-sm gow-btn-icon gow-inspector-close"
            onClick={onCloseMobile}
            aria-label="Close Inspector"
          >
            ✕
          </button>
        )}
      </div>

      <PaintedVisualFrame
        primarySrc={realm.bannerArt}
        fallbackSrc="./assets/art/stone-slab.jpg"
        alt={realm.name}
        icon={node.gameIcon}
        topLeft={SOURCE_TRACK_LABELS[node.sourceTrack]}
        topRight={DISCIPLINE_LABELS[node.discipline]}
        topRightTone={state === 'gold' ? 'gold' : state === 'bronze' ? 'emerald' : 'default'}
        bottomLeft={`TIER ${node.tier}${node.tier === 5 ? ' KEYSTONE' : ''}`}
        bottomRight={
          state === 'gold'
            ? '★ GOLD SEALED'
            : state === 'bronze'
              ? 'BRONZE CLEARED'
              : state === 'fogged'
                ? 'FOGGED'
                : 'READY'
        }
      />

      {/* GoW SKILL LABOUR Strip */}
      <div className="gow-labour-strip">
        <div className="gow-labour-cell">
          <span className="gow-labour-label">BRONZE PROOF</span>
          <span className={`gow-labour-value ${state === 'bronze' || state === 'gold' ? 'is-emerald' : ''}`}>
            {state === 'bronze' || state === 'gold' ? 'CLEARED' : 'UNPROVEN'}
          </span>
        </div>
        <div className="gow-labour-cell">
          <span className="gow-labour-label">GOLD SEAL</span>
          <span className={`gow-labour-value ${state === 'gold' ? 'is-gold' : ''}`}>
            {state === 'gold' ? '1/1 ⚜' : '0/1'}
          </span>
        </div>
        <div className="gow-labour-cell">
          <span className="gow-labour-label">XP REWARD</span>
          <span className="gow-labour-value is-gold">+{node.xpReward}</span>
        </div>
      </div>

      {/* Scrollable Inspector Body */}
      <div className="gow-inspector-body">
        <div className="gow-lore-box">
          <div className="gow-lore-ornament">
            <span className="gow-diamond-mark">◆</span>
            <span>RUNIC LORE</span>
          </div>
          {node.lore}
        </div>

        <section>
          <h3 className="gow-section-head">
            <span className="gow-diamond-mark">◆</span>
            <span>Why Principal Engineers Care</span>
          </h3>
          <p className="gow-section-prose">{node.engineeringWhy}</p>
        </section>

        <section className="gow-mission-box">
          <h3 className="gow-section-head">
            <span className="gow-diamond-mark">⚜</span>
            <span>Skill Labour Mission</span>
          </h3>
          <p className="gow-section-prose">{node.skillLabourTask}</p>
        </section>

        {node.requires.length > 0 && (
          <section>
            <h3 className="gow-section-head">
              <span className="gow-diamond-mark">◆</span>
              <span>Prerequisites</span>
            </h3>
            <div className="gow-prereq-list">
              {node.requires.map((reqId) => {
                const parent = nodeMap.get(reqId);
                const parentDone = Boolean(save.unlockedNodes[reqId]);
                return (
                  <button
                    key={reqId}
                    type="button"
                    className={`gow-prereq-pill ${parentDone ? 'is-done' : 'is-missing'}`}
                    onClick={() => onSelectNodeById?.(reqId)}
                    title={parentDone ? 'Prerequisite cleared' : 'Click to inspect missing prerequisite'}
                  >
                    <span>{parentDone ? '✓' : '✕'}</span>
                    <span>{parent ? parent.title : reqId}</span>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {proof && (proof.bronzeClearedAt || proof.goldClearedAt) && (
          <section>
            <h3 className="gow-section-head">
              <span className="gow-diamond-mark">◆</span>
              <span>Verified Proof Receipt</span>
            </h3>
            <div className="gow-proof-receipt">
              {proof.bronzeClearedAt && (
                <div>Bronze Cleared: {proof.bronzeClearedAt.slice(0, 10)}</div>
              )}
              {proof.goldClearedAt && (
                <div style={{ color: 'var(--gow-gold)', marginTop: 3 }}>
                  Gold Sealed ({proof.goldMethod || 'verified'}): {proof.goldClearedAt.slice(0, 10)}
                </div>
              )}
              {proof.commitSummary && (
                <div style={{ marginTop: 4, color: 'var(--gow-ivory)' }}>{proof.commitSummary}</div>
              )}
              {proof.commitUrl && (
                <div style={{ marginTop: 3, color: 'var(--gow-ash)' }}>{proof.commitUrl}</div>
              )}
            </div>
          </section>
        )}

        <section>
          <details className="gow-spec-details">
            <summary className="gow-spec-summary">
              <span>◆ BeaconCRM Stage Spec &amp; 5-Point Diff Gate</span>
              <span className="gow-spec-chevron">▾</span>
            </summary>
            <div className="gow-spec-body">
              <div className="gow-spec-tag">{REALM_SPEC_BRIEFS[realm.id].stageLabel}</div>
              <div className="gow-spec-sub">30% Manual Spine</div>
              <ul>
                {REALM_SPEC_BRIEFS[realm.id].manualSpineBullets.map((b, i) => (
                  <li key={i}>{b}</li>
                ))}
              </ul>
              <div className="gow-spec-sub">Work Win Target</div>
              <p>{REALM_SPEC_BRIEFS[realm.id].workWin}</p>
              <div className="gow-spec-sub">5-Point AI PR Diff Gate</div>
              <ul>
                {FIVE_POINT_AUDIT_GATES.map((g, i) => (
                  <li key={i}>{g}</li>
                ))}
              </ul>
            </div>
          </details>
        </section>

        <section>
          <a
            className="gow-doc-link"
            href={node.docUrl}
            target="_blank"
            rel="noopener noreferrer"
          >
            <span>📜</span>
            <span>{node.docLabel}</span>
            <span>↗</span>
          </a>
        </section>
      </div>

      {/* Pinned Bottom Action Bar (Zero Free Checkboxes!) */}
      <div className="gow-inspector-actions">
        {state === 'fogged' && (
          <div className="gow-locked-banner">
            <strong>Fog of War Sealed</strong>
            Unlock prerequisite rune{missingParents.length === 1 ? '' : 's'} first:{' '}
            {missingParents.length > 0
              ? missingParents.map((p) => p.title).join(', ')
              : node.requires.join(', ')}
            .
          </div>
        )}

        {state === 'revealed' && (
          <>
            {node.id === 'r1-dns' && (
              <button
                type="button"
                className="gow-btn gow-btn-sm gow-btn-full"
                onClick={() => onOpenProofModal(node, 'guide')}
              >
                🧭 Play 7-Step DNS Game &amp; Cutover Sim
              </button>
            )}
            <button
              type="button"
              className="gow-btn gow-btn-gold gow-btn-full"
              onClick={() => onOpenProofModal(node, 'lab')}
            >
              ⚔ Enter Bronze Proof Trial
            </button>
            <button
              type="button"
              className="gow-btn gow-btn-sm gow-btn-full"
              onClick={() => onOpenProofModal(node, 'oral')}
            >
              🗣 AI Principal Oral Grill
            </button>
          </>
        )}

        {(state === 'bronze' || state === 'gold') && (
          <>
            <button
              type="button"
              className="gow-btn gow-btn-gold gow-btn-full"
              onClick={() => onOpenProofModal(node, 'gold')}
            >
              {state === 'gold'
                ? '★ Gold Seal Forged — View Proof'
                : '⚜ Forge Gold Skill Labour Seal'}
            </button>
            <div className="gow-action-row">
              <button
                type="button"
                className="gow-btn gow-btn-sm"
                onClick={() => onOpenProofModal(node, 'lab')}
              >
                Replay Code Trial
              </button>
              <button
                type="button"
                className="gow-btn gow-btn-sm"
                onClick={() => onOpenProofModal(node, 'oral')}
              >
                Oral Defense
              </button>
            </div>
          </>
        )}
      </div>
    </aside>
  );
};
