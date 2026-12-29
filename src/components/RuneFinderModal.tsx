import React, { useEffect, useMemo, useRef, useState } from 'react';
import { getNodeState } from '../engine/store';
import { GameIconRune } from './GameIconRune';
import type {
  BossRaidDefinition,
  PlayerSaveState,
  RealmDefinition,
  SkillNode,
} from '../types/game';

export interface RuneFinderModalProps {
  realms: RealmDefinition[];
  nodes: SkillNode[];
  bosses: BossRaidDefinition[];
  save: PlayerSaveState;
  onSelectNode: (nodeId: string) => void;
  onSelectBoss: (bossId: string, realmId: RealmDefinition['id']) => void;
  onClose: () => void;
}

interface SearchHit {
  kind: 'node' | 'boss';
  id: string;
  realmId: RealmDefinition['id'];
  realmNumeral: string;
  realmShort: string;
  title: string;
  subtitle: string;
  icon: string;
  statusTag: string;
  statusTone: 'gold' | 'bronze' | 'revealed' | 'fogged' | 'boss';
}

export const RuneFinderModal: React.FC<RuneFinderModalProps> = ({
  realms,
  nodes,
  bosses,
  save,
  onSelectNode,
  onSelectBoss,
  onClose,
}) => {
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const realmById = useMemo(
    () => new Map(realms.map((r) => [r.id, r])),
    [realms]
  );

  const allHits = useMemo<SearchHit[]>(() => {
    const list: SearchHit[] = [];

    for (const node of nodes) {
      const r = realmById.get(node.realmId);
      const st = getNodeState(node, save);
      list.push({
        kind: 'node',
        id: node.id,
        realmId: node.realmId,
        realmNumeral: r?.numeral || '?',
        realmShort: r?.shortName || node.realmId,
        title: node.title,
        subtitle: `${node.subtitle} · ${node.sourceTrack} · ${node.bronzeTrial.runner}`,
        icon: node.gameIcon,
        statusTag:
          st === 'gold'
            ? 'GOLD ⚜'
            : st === 'bronze'
            ? 'BRONZE'
            : st === 'revealed'
            ? 'READY'
            : `FOG T${node.tier}`,
        statusTone: st,
      });
    }

    for (const boss of bosses) {
      const r = realmById.get(boss.realmId);
      const slain = Boolean(save.defeatedBosses[boss.id]);
      list.push({
        kind: 'boss',
        id: boss.id,
        realmId: boss.realmId,
        realmNumeral: r?.numeral || '?',
        realmShort: r?.shortName || boss.realmId,
        title: `APEX BOSS · ${boss.name}`,
        subtitle: `${boss.title} · ${boss.relicTitle}`,
        icon: boss.relicIcon,
        statusTag: slain ? 'SLAIN ★' : 'APEX RAID',
        statusTone: slain ? 'gold' : 'boss',
      });
    }

    return list;
  }, [nodes, bosses, realmById, save]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allHits.slice(0, 18);
    const terms = q.split(/\s+/).filter(Boolean);
    return allHits
      .filter((hit) => {
        const hay =
          `${hit.title} ${hit.subtitle} ${hit.realmShort} realm ${hit.realmNumeral} ${hit.id} ${hit.statusTag}`.toLowerCase();
        return terms.every((t) => hay.includes(t));
      })
      .slice(0, 24);
  }, [allHits, query]);

  useEffect(() => {
    setActiveIdx(0);
  }, [query]);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const chooseHit = (hit: SearchHit) => {
    if (hit.kind === 'boss') {
      onSelectBoss(hit.id, hit.realmId);
    } else {
      onSelectNode(hit.id);
    }
    onClose();
  };

  return (
    <div
      className="gow-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Rune Finder Quick Jump"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="gow-forged-panel gow-finder-panel">
        <div className="gow-finder-head">
          <GameIconRune icon="magnifying-glass" size={18} color="var(--gow-gold)" />
          <input
            ref={inputRef}
            type="search"
            className="gow-finder-input"
            aria-label="Search 84 runes and 6 bosses"
            placeholder="Jump to rune or boss… (e.g. FORCE RLS, SKIP LOCKED, OAuth, Circuit Breaker, MCP, pgxpool)"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                onClose();
              } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActiveIdx((i) => Math.min(Math.max(0, filtered.length - 1), i + 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActiveIdx((i) => Math.max(0, i - 1));
              } else if (e.key === 'Enter' && filtered[activeIdx]) {
                e.preventDefault();
                chooseHit(filtered[activeIdx]);
              }
            }}
          />
          <button type="button" className="gow-btn" onClick={onClose}>
            Esc
          </button>
        </div>

        <div className="gow-finder-list" role="listbox">
          {filtered.length === 0 ? (
            <div className="gow-finder-empty">
              No runes matched <code>{query}</code>. Try <code>RLS</code>, <code>Docker</code>,{' '}
              <code>Outbox</code>, <code>MCP</code>, or <code>Go</code>.
            </div>
          ) : (
            filtered.map((hit, idx) => (
              <button
                key={`${hit.kind}-${hit.id}`}
                type="button"
                role="option"
                aria-selected={idx === activeIdx}
                className={`gow-finder-row ${idx === activeIdx ? 'is-active' : ''}`}
                onMouseEnter={() => setActiveIdx(idx)}
                onClick={() => chooseHit(hit)}
              >
                <span className="gow-finder-icon">
                  <GameIconRune
                    icon={hit.icon}
                    size={20}
                    color={
                      hit.statusTone === 'gold'
                        ? 'var(--gow-gold)'
                        : hit.statusTone === 'boss'
                        ? 'var(--gow-crimson-bright)'
                        : 'var(--gow-parchment)'
                    }
                  />
                </span>
                <span className="gow-finder-text">
                  <span className="gow-finder-title">{hit.title}</span>
                  <span className="gow-finder-sub">
                    Realm {hit.realmNumeral} · {hit.realmShort} — {hit.subtitle}
                  </span>
                </span>
                <span className={`gow-finder-badge tone-${hit.statusTone}`}>
                  {hit.statusTag}
                </span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
