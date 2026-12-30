import type {
  ParsedWeaponBuild,
  ParseWeaponBuildsResult,
  ProfileSourceFormat,
  RawSptItem,
} from './types';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readString(obj: Record<string, unknown>, keys: readonly string[]): string | undefined {
  for (const key of keys) {
    const value = obj[key];
    if (typeof value === 'string') {
      return value;
    }
  }
  return undefined;
}

function isUnknownArray(value: unknown): value is readonly unknown[] {
  return Array.isArray(value);
}

function readArray(obj: Record<string, unknown>, keys: readonly string[]): readonly unknown[] | undefined {
  for (const key of keys) {
    const value = obj[key];
    if (isUnknownArray(value)) {
      return value;
    }
  }
  return undefined;
}

function parseRawItem(raw: unknown): RawSptItem | null {
  if (!isRecord(raw)) {
    return null;
  }

  const id = readString(raw, ['_id', 'id']);
  const tpl = readString(raw, ['_tpl', 'tpl']);
  if (id === undefined || id.trim().length === 0 || tpl === undefined || tpl.trim().length === 0) {
    return null;
  }

  const parentId = readString(raw, ['parentId']);
  const slotId = readString(raw, ['slotId']);
  const updValue = raw['upd'];
  const upd = isRecord(updValue) ? updValue : undefined;

  return {
    _id: id.trim(),
    _tpl: tpl.trim(),
    ...(parentId !== undefined && parentId.trim().length > 0 ? { parentId: parentId.trim() } : {}),
    ...(slotId !== undefined && slotId.trim().length > 0 ? { slotId: slotId.trim() } : {}),
    ...('location' in raw && raw['location'] !== undefined ? { location: raw['location'] } : {}),
    ...(upd !== undefined ? { upd } : {}),
  };
}

function parseSingleWeaponBuild(
  raw: unknown,
  fallbackIndex: number,
  fallbackKey?: string,
): { readonly build: ParsedWeaponBuild } | { readonly warning: string } {
  if (!isRecord(raw)) {
    return { warning: `Skipped entry #${fallbackIndex + 1}: expected a weapon build object.` };
  }

  const rawItems = readArray(raw, ['Items', 'items', '_items']);
  if (rawItems === undefined || rawItems.length === 0) {
    const label = readString(raw, ['Name', 'name', '_name']) ?? `#${fallbackIndex + 1}`;
    return { warning: `Skipped build "${label}": missing or empty Items array.` };
  }

  const items: RawSptItem[] = [];
  for (const entry of rawItems) {
    const parsedItem = parseRawItem(entry);
    if (parsedItem !== null) {
      items.push(parsedItem);
    }
  }

  if (items.length === 0) {
    const label = readString(raw, ['Name', 'name', '_name']) ?? `#${fallbackIndex + 1}`;
    return { warning: `Skipped build "${label}": no valid items with _id and _tpl.` };
  }

  const explicitRoot = readString(raw, ['Root', 'root', '_parent']);
  const rootItem =
    (explicitRoot !== undefined
      ? items.find((item) => item._id === explicitRoot.trim())
      : undefined) ??
    items.find((item) => item.parentId === undefined) ??
    items[0];

  if (rootItem === undefined) {
    const label = readString(raw, ['Name', 'name', '_name']) ?? `#${fallbackIndex + 1}`;
    return { warning: `Skipped build "${label}": unable to resolve root weapon item.` };
  }

  const originalId =
    readString(raw, ['Id', 'id', '_id'])?.trim() ??
    fallbackKey ??
    `build-${fallbackIndex + 1}`;
  const rawName = readString(raw, ['Name', 'name', '_name'])?.trim();
  const name = rawName !== undefined && rawName.length > 0 ? rawName : `Weapon Build ${fallbackIndex + 1}`;

  return {
    build: {
      sourceKey: `${fallbackIndex}-${originalId}`,
      originalId,
      name,
      rootItemId: rootItem._id,
      baseWeaponTpl: rootItem._tpl,
      items,
    },
  };
}

function isSingleBuildCandidate(obj: Record<string, unknown>): boolean {
  const hasItems = readArray(obj, ['Items', 'items', '_items']) !== undefined;
  const hasRootOrName =
    readString(obj, ['Root', 'root', '_parent', 'Name', 'name', '_name']) !== undefined;
  return hasItems && hasRootOrName;
}

function isPresetRecordCandidate(value: unknown): boolean {
  if (!isRecord(value)) return false;
  return Array.isArray(value['_items']) && typeof value['_parent'] === 'string';
}

function extractRawBuilds(root: unknown): {
  readonly sourceFormat: ProfileSourceFormat;
  readonly entries: readonly { readonly raw: unknown; readonly key?: string }[];
} | null {
  if (isUnknownArray(root)) {
    return {
      sourceFormat: 'build-array',
      entries: root.map((raw) => ({ raw })),
    };
  }

  if (!isRecord(root)) {
    return null;
  }

  // 1. Standard SPT 3.11 / 4.x / 5.0 full profile: profile.userbuilds.weaponBuilds
  const userbuilds = root['userbuilds'];
  if (isRecord(userbuilds)) {
    const weaponBuilds = userbuilds['weaponBuilds'] ?? userbuilds['weaponbuilds'];
    if (isUnknownArray(weaponBuilds)) {
      return {
        sourceFormat: 'spt-profile',
        entries: weaponBuilds.map((raw) => ({ raw })),
      };
    }
    if (isRecord(weaponBuilds)) {
      return {
        sourceFormat: 'spt-profile',
        entries: Object.entries(weaponBuilds).map(([key, raw]) => ({ key, raw })),
      };
    }
  }

  // 2. Direct userbuilds object: { weaponBuilds: [...] }
  const directBuilds = root['weaponBuilds'];
  if (isUnknownArray(directBuilds)) {
    return {
      sourceFormat: 'userbuilds',
      entries: directBuilds.map((raw) => ({ raw })),
    };
  }

  // 3. Legacy lowercase profile.weaponbuilds (array or object map)
  const legacyBuilds = root['weaponbuilds'];
  if (isUnknownArray(legacyBuilds)) {
    return {
      sourceFormat: 'legacy-profile',
      entries: legacyBuilds.map((raw) => ({ raw })),
    };
  }
  if (isRecord(legacyBuilds)) {
    return {
      sourceFormat: 'legacy-profile',
      entries: Object.entries(legacyBuilds).map(([key, raw]) => ({ key, raw })),
    };
  }

  // 4. Single weapon build JSON (e.g. SPT Profile Editor export)
  if (isSingleBuildCandidate(root)) {
    return {
      sourceFormat: 'single-build',
      entries: [{ raw: root }],
    };
  }

  // 5. Existing ItemPresets / WTT-CommonLib dictionary
  const recordEntries = Object.entries(root);
  if (recordEntries.length > 0 && recordEntries.some(([, value]) => isPresetRecordCandidate(value))) {
    return {
      sourceFormat: 'item-presets',
      entries: recordEntries.map(([key, raw]) => ({ key, raw })),
    };
  }

  return null;
}

export const MAX_PROFILE_BYTES = 50 * 1024 * 1024;

export interface ParseWeaponBuildsOptions {
  readonly maxBytes?: number;
}

function exceedsByteLimit(input: string, maxBytes: number): boolean {
  if (input.length > maxBytes) {
    return true;
  }
  if (input.length > Math.floor(maxBytes / 3)) {
    return new Blob([input]).size > maxBytes;
  }
  return false;
}

export function parseWeaponBuilds(
  input: string,
  options: ParseWeaponBuildsOptions = {},
): ParseWeaponBuildsResult {
  const maxBytes = options.maxBytes ?? MAX_PROFILE_BYTES;
  if (exceedsByteLimit(input, maxBytes)) {
    const limitMb = Math.max(1, Math.round(maxBytes / (1024 * 1024)));
    return {
      ok: false,
      error: `Input is larger than ${limitMb} MB. SPT profile JSON files are normally under 10 MB—check that you picked the right file.`,
    };
  }

  const trimmed = input.trim();
  if (trimmed.length === 0) {
    return {
      ok: false,
      error: 'Input is empty. Drop an SPT profile JSON file or paste a weapon build JSON object.',
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch (err) {
    const detail = err instanceof Error ? err.message : 'Invalid JSON syntax';
    return {
      ok: false,
      error: `Could not parse JSON: ${detail}`,
    };
  }

  const extracted = extractRawBuilds(parsed);
  if (extracted === null) {
    return {
      ok: false,
      error:
        'No weapon builds found. Expected an SPT profile with userbuilds.weaponBuilds, legacy weaponbuilds, a single weapon build, or an ItemPresets dictionary.',
    };
  }

  const builds: ParsedWeaponBuild[] = [];
  const warnings: string[] = [];

  for (let i = 0; i < extracted.entries.length; i += 1) {
    const entry = extracted.entries[i];
    if (entry === undefined) continue;
    const outcome = parseSingleWeaponBuild(entry.raw, i, entry.key);
    if ('build' in outcome) {
      builds.push(outcome.build);
    } else {
      warnings.push(outcome.warning);
    }
  }

  if (builds.length === 0) {
    return {
      ok: false,
      error:
        warnings.length > 0
          ? `Found weapon build entries, but none were valid. ${warnings[0] ?? ''}`
          : 'This file contains zero saved weapon builds in userbuilds.weaponBuilds.',
    };
  }

  return {
    ok: true,
    sourceFormat: extracted.sourceFormat,
    builds,
    warnings,
  };
}
