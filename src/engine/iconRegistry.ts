/* Registry of authentic 512x512 Lorc & Delapouite RPG Rune SVGs extracted from @iconify-json/game-icons.
   Uses only the ~86 icons referenced across Realms I-VI, Bosses & HUD (~110 KB instead of 5.5 MB). */
import usedIconsJson from '../data/usedGameIcons.json';

const iconsMap = usedIconsJson as Record<string, string>;
const allKeys = Object.keys(iconsMap);

const FALLBACK_ALIASES: Record<string, string> = {
  'shield-echoes': 'shield-reflect',
  server: 'stone-tower',
  database: 'locked-chest',
  network: 'lighthouse',
  terminal: 'scroll-unfurled',
  cpu: 'clockwork',
  agent: 'golem-head',
};

const resolvedCache = new Map<string, string>();

export function resolveGameIconKey(requested: string): string {
  const clean = (requested || 'rune-stone').trim().toLowerCase().replace(/^gi:/, '');
  if (resolvedCache.has(clean)) return resolvedCache.get(clean)!;

  if (iconsMap[clean]) {
    resolvedCache.set(clean, clean);
    return clean;
  }

  const alias = FALLBACK_ALIASES[clean]?.trim();
  if (alias && iconsMap[alias]) {
    resolvedCache.set(clean, alias);
    return alias;
  }

  const tokens = clean.split('-').filter((t) => t.length >= 3);
  for (const tok of tokens) {
    const hit = allKeys.find((k) => k.includes(tok));
    if (hit) {
      resolvedCache.set(clean, hit);
      return hit;
    }
  }

  const fallback = iconsMap['rune-stone'] ? 'rune-stone' : allKeys[0];
  resolvedCache.set(clean, fallback);
  return fallback;
}

export function getGameIconBody(requested: string): string {
  const key = resolveGameIconKey(requested);
  return iconsMap[key] || '';
}

export function extractSvgPathStrings(svgBody: string): string[] {
  const paths: string[] = [];
  const regex = /\bd="([^"]+)"/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(svgBody)) !== null) {
    paths.push(match[1]);
  }
  return paths;
}
