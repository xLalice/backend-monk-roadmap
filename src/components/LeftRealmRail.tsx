import React from 'react';
import { GameIconRune } from './GameIconRune';
import { countRealmStats } from '../engine/store';
import { soundEngine } from '../engine/audio/soundEngine';
import type { PlayerSaveState, RealmDefinition, RealmId, SkillNode } from '../types/game';

export interface LeftRealmRailProps {
  realms: RealmDefinition[];
  activeRealmId: RealmId;
  allNodes: SkillNode[];
  save: PlayerSaveState;
  onSelectRealm: (realmId: RealmId) => void;
}

export const LeftRealmRail: React.FC<LeftRealmRailProps> = ({
  realms,
  activeRealmId,
  allNodes,
  save,
  onSelectRealm,
}) => {
  const handleSelect = (realmId: RealmId) => {
    if (realmId !== activeRealmId) {
      soundEngine.playRealmSwitch();
    }
    onSelectRealm(realmId);
  };

  return (
    <nav className="gow-realm-rail" aria-label="Realms Weapon Switcher">
      <div className="gow-rail-heading">REALMS</div>

      {realms.map((realm) => {
        const isActive = realm.id === activeRealmId;
        const stats = countRealmStats(realm.id, allNodes, save);
        const bossSlain = Boolean(save.defeatedBosses[realm.bossId]);

        return (
          <button
            key={realm.id}
            type="button"
            className={`gow-realm-tile ${isActive ? 'is-active' : ''}`}
            onClick={() => handleSelect(realm.id)}
            aria-current={isActive ? 'true' : undefined}
            title={`Realm ${realm.numeral} — ${realm.name} (${stats.unlocked}/${stats.total} conquered, ${stats.goldSealsInRealm} Gold Seals${bossSlain ? ', Apex Boss Slain' : ''})`}
          >
            <span className="gow-tile-numeral">{realm.numeral}</span>
            {bossSlain && (
              <span className="gow-tile-star" aria-label="Apex Boss Slain">
                ★
              </span>
            )}
            <span className="gow-tile-icon">
              <GameIconRune
                icon={realm.gameIcon}
                size={24}
                color={isActive ? 'oklch(0.14 0.018 65)' : 'oklch(0.84 0.06 80)'}
              />
            </span>
            <span className="gow-tile-count">
              {stats.unlocked}/{stats.total}
            </span>
          </button>
        );
      })}

      <div className="gow-rail-legend" aria-hidden="true">
        <span style={{ color: 'var(--gow-gold)' }}>★ BOSS</span>
        <span>I–VI</span>
      </div>
    </nav>
  );
};
