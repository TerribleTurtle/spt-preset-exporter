import bundledItemNames from '../data/itemNames.json';
import bundledWeaponTemplates from '../data/weaponTemplates.json';
import type { ResolvedItemName } from './types';

function createBundledLookup(): ReadonlyMap<string, string> {
  const lookup = new Map<string, string>();
  for (const [id, name] of Object.entries(bundledItemNames)) {
    if (typeof name === 'string' && name.length > 0) {
      lookup.set(id.toLowerCase(), name);
    }
  }
  return lookup;
}

const BUNDLED_LOOKUP = createBundledLookup();
const BUNDLED_WEAPON_TPLS: ReadonlySet<string> = new Set(
  bundledWeaponTemplates.map((id) => id.toLowerCase()),
);

export function getBundledItemCount(): number {
  return BUNDLED_LOOKUP.size;
}

export function isKnownWeaponTpl(tplId: string): boolean {
  return BUNDLED_WEAPON_TPLS.has(tplId.trim().toLowerCase());
}

export function resolveItemName(
  tplId: string,
  customMap?: Readonly<Record<string, string>>,
): ResolvedItemName {
  const normalized = tplId.trim().toLowerCase();
  if (customMap !== undefined) {
    const exact = customMap[tplId] ?? customMap[normalized];
    if (exact !== undefined && exact.trim().length > 0) {
      return { displayName: exact.trim(), isCustom: false };
    }
    return { displayName: tplId, isCustom: true };
  }

  const resolved = BUNDLED_LOOKUP.get(normalized);
  if (resolved !== undefined) {
    return { displayName: resolved, isCustom: false };
  }

  return { displayName: tplId, isCustom: true };
}
