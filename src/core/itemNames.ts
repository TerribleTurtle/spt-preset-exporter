import bundledItemNames from '../data/itemNames.json';
import bundledWeaponTemplates from '../data/weaponTemplates.json';
import type {
  CustomModDependency,
  ParsedWeaponBuild,
  ParseModLocaleResult,
  ResolvedItemName,
} from './types';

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

const MAX_LOCALE_BYTES = 50 * 1024 * 1024;
const PLAIN_TPL_KEY_RE = /^([0-9a-f]{24})$/i;
const SHORT_NAME_KEY_RE = /^([0-9a-f]{24}) ShortName$/i;
const FULL_NAME_KEY_RE = /^([0-9a-f]{24}) Name$/i;

export function getBundledItemCount(): number {
  return BUNDLED_LOOKUP.size;
}

export function isKnownWeaponTpl(tplId: string): boolean {
  return BUNDLED_WEAPON_TPLS.has(tplId.trim().toLowerCase());
}

function readOwnString(
  map: Readonly<Record<string, string>>,
  key: string,
): string | undefined {
  if (!Object.hasOwn(map, key)) {
    return undefined;
  }
  const value = map[key];
  return typeof value === 'string' ? value : undefined;
}

export function resolveItemName(
  tplId: string,
  customMap?: Readonly<Record<string, string>>,
): ResolvedItemName {
  const normalized = tplId.trim().toLowerCase();
  if (customMap !== undefined) {
    const exact = readOwnString(customMap, tplId) ?? readOwnString(customMap, normalized);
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

export function resolveItemNameWithOverlay(
  tplId: string,
  overlay?: Readonly<Record<string, string>>,
): ResolvedItemName {
  const normalized = tplId.trim().toLowerCase();
  const isVanilla = BUNDLED_LOOKUP.has(normalized);

  if (overlay !== undefined) {
    const overlayName = readOwnString(overlay, normalized) ?? readOwnString(overlay, tplId);
    if (overlayName !== undefined && overlayName.trim().length > 0) {
      return { displayName: overlayName.trim(), isCustom: !isVanilla };
    }
  }

  const bundled = BUNDLED_LOOKUP.get(normalized);
  if (bundled !== undefined) {
    return { displayName: bundled, isCustom: false };
  }

  return { displayName: tplId, isCustom: true };
}

export function parseModLocaleJson(rawJson: string): ParseModLocaleResult {
  if (
    rawJson.length > MAX_LOCALE_BYTES ||
    (rawJson.length > Math.floor(MAX_LOCALE_BYTES / 3) &&
      new Blob([rawJson]).size > MAX_LOCALE_BYTES)
  ) {
    return {
      ok: false,
      error: 'Locale file is larger than 50 MB. Check that you picked an en.json locale file.',
    };
  }

  const trimmed = rawJson.trim();
  if (trimmed.length === 0) {
    return { ok: false, error: 'Locale file is empty.' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch (err) {
    const detail = err instanceof Error ? err.message : 'Invalid JSON syntax';
    return { ok: false, error: `Could not parse locale JSON: ${detail}` };
  }

  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return {
      ok: false,
      error: 'Expected a JSON object mapping 24-hex item IDs (or "<id> ShortName") to names.',
    };
  }

  const shortNames = new Map<string, string>();
  const fullNames = new Map<string, string>();
  const plainNames = new Map<string, string>();

  for (const [key, value] of Object.entries(parsed)) {
    if (typeof value !== 'string') continue;
    const cleanValue = value.trim();
    if (cleanValue.length === 0) continue;

    const shortMatch = SHORT_NAME_KEY_RE.exec(key);
    if (shortMatch !== null && shortMatch[1] !== undefined) {
      shortNames.set(shortMatch[1].toLowerCase(), cleanValue);
      continue;
    }

    const fullMatch = FULL_NAME_KEY_RE.exec(key);
    if (fullMatch !== null && fullMatch[1] !== undefined) {
      fullNames.set(fullMatch[1].toLowerCase(), cleanValue);
      continue;
    }

    const plainMatch = PLAIN_TPL_KEY_RE.exec(key.trim());
    if (plainMatch !== null && plainMatch[1] !== undefined) {
      plainNames.set(plainMatch[1].toLowerCase(), cleanValue);
    }
  }

  const merged: Record<string, string> = {};
  for (const [id, name] of fullNames.entries()) {
    merged[id] = name;
  }
  for (const [id, name] of plainNames.entries()) {
    merged[id] = name;
  }
  for (const [id, name] of shortNames.entries()) {
    merged[id] = name;
  }

  const count = Object.keys(merged).length;
  if (count === 0) {
    return {
      ok: false,
      error:
        'No item names found. Expected SPT locale keys ("<24-hex> ShortName" / "Name") or plain { "<24-hex>": "Name" } entries.',
    };
  }

  return { ok: true, map: merged, count };
}

export function collectCustomDependencies(
  builds: readonly ParsedWeaponBuild[],
  selectedKeys?: ReadonlySet<string>,
  overlay?: Readonly<Record<string, string>>,
): readonly CustomModDependency[] {
  const buildSetsByTpl = new Map<string, Set<string>>();

  for (const build of builds) {
    if (selectedKeys !== undefined && !selectedKeys.has(build.sourceKey)) {
      continue;
    }
    for (const item of build.items) {
      const normalized = item._tpl.trim().toLowerCase();
      if (BUNDLED_LOOKUP.has(normalized)) continue;
      const set = buildSetsByTpl.get(normalized) ?? new Set<string>();
      set.add(build.sourceKey);
      buildSetsByTpl.set(normalized, set);
    }
  }

  const sortedIds = [...buildSetsByTpl.keys()].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

  return sortedIds.map((tplId) => {
    const resolved = resolveItemNameWithOverlay(tplId, overlay);
    return {
      tplId,
      displayName: resolved.displayName,
      resolvedFromLocale: resolved.displayName.toLowerCase() !== tplId,
      buildCount: buildSetsByTpl.get(tplId)?.size ?? 0,
    };
  });
}
