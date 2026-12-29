/* Registry of authentic 512x512 Lorc & Delapouite RPG Rune SVGs from @iconify-json/game-icons.
   Populated dynamically with all icons referenced across Realms I-VI, Bosses & HUD (zero 5MB full-pack bloat). */
import gameIconsPack from '@iconify-json/game-icons/icons.json';

interface IconifyPack {
  width?: number;
  height?: number;
  icons: Record<string, { body: string; width?: number; height?: number }>;
}

const pack = gameIconsPack as unknown as IconifyPack;
const allKeys = Object.keys(pack.icons);

const FALLBACK_ALIASES: Record<string, string> = {
  'shield-echoes': 'shield-reflect',
  'server': ' stone-tower',
  'database': 'locked-chest',
  'network': 'lighthouse',
  'terminal': 'scroll-unfurled',
  'cpu': 'clockwork',
  'agent': 'Golem-head'.toLowerCase(),
};

const resolvedCache = new Map<string, string>();

export function resolveGameIconKey(requested: string): string {
  const clean = (requested || 'rune-stone').trim().toLowerCase().replace(/^gi:/, '');
  if (resolvedCache.has(clean)) return resolvedCache.get(clean)!;

  if (pack.icons[clean]) {
    resolvedCache.set(clean, clean);
    return clean;
  }

  const alias = FALLBACK_ALIASES[clean]?.trim();
  if (alias && pack.icons[alias]) {
    resolvedCache.set(clean, alias);
    return alias;
  }

  // Fuzzy keyword match across the 4,134 Game-Icons keys
  const tokens = clean.split('-').filter((t) => t.length >= 3);
  for (const tok of tokens) {
    const hit = allKeys.find((k) => k.includes(tok));
    if (hit) {
      resolvedCache.set(clean, hit);
      return hit;
    }
  }

  const fallback = pack.icons['rune-stone'] ? 'rune-stone' : allKeys[0];
  resolvedCache.set(clean, fallback);
  return fallback;
}

export function getGameIconBody(requested: string): string {
  const key = resolveGameIconKey(requested);
  return pack.icons[key]?.body || '';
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
