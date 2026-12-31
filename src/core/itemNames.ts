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

// EFT firearm category nodes under root Weapon (5422acb9af1c889c16000029),
// intentionally excluding SpecialWeapon (5447bee84bdc2dc3278b4569, flare guns).
const FIREARM_PARENT_IDS: ReadonlySet<string> = new Set([
  '5422acb9af1c889c16000029', // Weapon (root)
  '5447b5cf4bdc2d65278b4567', // Pistol
  '5447b5e04bdc2d62278b4567', // SMG
  '5447b5f14bdc2d61278b4567', // Assault rifle
  '5447b5fc4bdc2d87278b4567', // Assault carbine
  '5447b6094bdc2dc3278b4567', // Shotgun
  '5447b6194bdc2d67278b4567', // Marksman rifle
  '5447b6254bdc2dc3278b4568', // Sniper rifle
  '5447bed64bdc2d97278b4568', // Machinegun
  '5447bedf4bdc2d87278b4568', // Grenade launcher
  '617f1ef5e8b54b0998387733', // Revolver
]);

const MAX_LOCALE_BYTES = 50 * 1024 * 1024;
const PLAIN_TPL_KEY_RE = /^([0-9a-f]{24})$/i;
const SHORT_NAME_KEY_RE = /^([0-9a-f]{24}) ShortName$/i;
const FULL_NAME_KEY_RE = /^([0-9a-f]{24}) Name$/i;
const LOCALE_CODE_KEY_RE = /^[a-z]{2,3}(?:[-_][a-z0-9]{2,4})?$/i;

function isEnglishLocaleKey(key: string): boolean {
  const lower = key.toLowerCase();
  return lower === 'en' || lower.startsWith('en-') || lower.startsWith('en_');
}

export function getBundledItemCount(): number {
  return BUNDLED_LOOKUP.size;
}

function isFirearmParentId(parentId: string): boolean {
  return FIREARM_PARENT_IDS.has(parentId.trim().toLowerCase());
}

export function isKnownWeaponTpl(
  tplId: string,
  extraWeaponTpls?: ReadonlySet<string>,
): boolean {
  const trimmed = tplId.trim();
  const normalized = trimmed.toLowerCase();
  if (BUNDLED_WEAPON_TPLS.has(normalized)) {
    return true;
  }
  if (extraWeaponTpls === undefined) {
    return false;
  }
  return extraWeaponTpls.has(normalized) || extraWeaponTpls.has(trimmed);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readOwnProp(
  obj: Readonly<Record<string, unknown>>,
  keys: readonly string[],
): unknown {
  for (const key of keys) {
    if (Object.hasOwn(obj, key)) {
      return obj[key];
    }
  }
  return undefined;
}

function readOwnNonEmptyString(
  obj: Readonly<Record<string, unknown>>,
  keys: readonly string[],
): string | undefined {
  for (const key of keys) {
    if (!Object.hasOwn(obj, key)) continue;
    const value = obj[key];
    if (typeof value === 'string') {
      const trimmed = value.trim();
      if (trimmed.length > 0) {
        return trimmed;
      }
    }
  }
  return undefined;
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

export function stripJsonc(raw: string): string {
  const input = raw.startsWith('\uFEFF') ? raw.slice(1) : raw;

  // Pass 1: strip // and /* */ comments outside string literals
  const noComments: string[] = [];
  let chunkStart = 0;
  let inString = false;
  let i = 0;
  const len = input.length;

  while (i < len) {
    const ch = input[i];
    if (inString) {
      if (ch === '\\') {
        i += 2;
        continue;
      }
      if (ch === '"') {
        inString = false;
      }
      i += 1;
      continue;
    }

    if (ch === '"') {
      inString = true;
      i += 1;
      continue;
    }

    if (ch === '/' && i + 1 < len) {
      const next = input[i + 1];
      if (next === '/') {
        if (i > chunkStart) {
          noComments.push(input.slice(chunkStart, i));
        }
        i += 2;
        while (i < len && input[i] !== '\n' && input[i] !== '\r') {
          i += 1;
        }
        chunkStart = i;
        continue;
      }
      if (next === '*') {
        const closeIndex = input.indexOf('*/', i + 2);
        if (closeIndex === -1) {
          // Leave unterminated block comment intact so JSON.parse fails loudly.
          break;
        }
        if (i > chunkStart) {
          noComments.push(input.slice(chunkStart, i));
        }
        noComments.push(' ');
        i = closeIndex + 2;
        chunkStart = i;
        continue;
      }
    }

    i += 1;
  }

  if (chunkStart < len) {
    noComments.push(input.slice(chunkStart));
  }

  const stripped = noComments.join('');

  // Pass 2: strip single trailing commas before } or ] outside string literals
  const out: string[] = [];
  let outStart = 0;
  inString = false;
  let prevNonWs = '';
  const sLen = stripped.length;
  let j = 0;

  while (j < sLen) {
    const ch = stripped[j] ?? '';
    if (inString) {
      if (ch === '\\') {
        j += 2;
        continue;
      }
      if (ch === '"') {
        inString = false;
        prevNonWs = '"';
      }
      j += 1;
      continue;
    }

    if (ch === '"') {
      inString = true;
      j += 1;
      continue;
    }

    if (ch === ',') {
      let k = j + 1;
      while (k < sLen) {
        const ws = stripped[k];
        if (ws === ' ' || ws === '\t' || ws === '\r' || ws === '\n') {
          k += 1;
        } else {
          break;
        }
      }
      if (
        prevNonWs !== '' &&
        prevNonWs !== '{' &&
        prevNonWs !== '[' &&
        prevNonWs !== ',' &&
        k < sLen &&
        (stripped[k] === '}' || stripped[k] === ']')
      ) {
        if (j > outStart) {
          out.push(stripped.slice(outStart, j));
        }
        outStart = j + 1;
        j += 1;
        continue;
      }
    }

    if (ch !== ' ' && ch !== '\t' && ch !== '\r' && ch !== '\n') {
      prevNonWs = ch;
    }

    j += 1;
  }

  if (outStart < sLen) {
    out.push(stripped.slice(outStart));
  }

  return out.join('');
}

export interface ParseModLocaleOptions {
  readonly knownWeaponTpls?: ReadonlySet<string> | readonly string[];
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

export function parseModLocaleJson(
  rawJson: string,
  options: ParseModLocaleOptions = {},
): ParseModLocaleResult {
  if (
    rawJson.length > MAX_LOCALE_BYTES ||
    (rawJson.length > Math.floor(MAX_LOCALE_BYTES / 3) &&
      new Blob([rawJson]).size > MAX_LOCALE_BYTES)
  ) {
    return {
      ok: false,
      error:
        'Mod ID file is larger than 50 MB. Check that you picked an en.json(c), .sptids, or WTT CustomItems file.',
    };
  }

  const trimmed = rawJson.trim();
  if (trimmed.length === 0) {
    return { ok: false, error: 'Mod ID file is empty.' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(stripJsonc(trimmed));
  } catch (err) {
    const detail = err instanceof Error ? err.message : 'Invalid JSON syntax';
    return { ok: false, error: `Could not parse mod ID JSON: ${detail}` };
  }

  if (!isRecord(parsed)) {
    return {
      ok: false,
      error:
        'Expected a JSON object from an en.json(c) locale, .sptids file, or WTT CustomItems JSON.',
    };
  }

  const seedKnownWeapons = new Set<string>();
  if (options.knownWeaponTpls !== undefined) {
    for (const id of options.knownWeaponTpls) {
      const normalized = id.trim().toLowerCase();
      if (normalized.length > 0) {
        seedKnownWeapons.add(normalized);
      }
    }
  }

  interface NameBuckets {
    readonly shortNames: Map<string, string>;
    readonly fullNames: Map<string, string>;
    readonly plainNames: Map<string, string>;
    readonly fallbackNames: Map<string, string>;
  }

  function createNameBuckets(): NameBuckets {
    return {
      shortNames: new Map<string, string>(),
      fullNames: new Map<string, string>(),
      plainNames: new Map<string, string>(),
      fallbackNames: new Map<string, string>(),
    };
  }

  function mergeBucketsInto(target: Record<string, string>, buckets: NameBuckets): void {
    for (const [id, name] of buckets.fallbackNames.entries()) {
      target[id] = name;
    }
    for (const [id, name] of buckets.fullNames.entries()) {
      target[id] = name;
    }
    for (const [id, name] of buckets.plainNames.entries()) {
      target[id] = name;
    }
    for (const [id, name] of buckets.shortNames.entries()) {
      target[id] = name;
    }
  }

  const weaponTplSet = new Set<string>();
  const pendingCloneChecks: Array<readonly [string, string]> = [];

  function extractLocaleValue(
    id: string,
    localeVal: unknown,
    buckets: NameBuckets,
  ): {
    readonly matchedShort: boolean;
    readonly matchedName: boolean;
    readonly matchedAny: boolean;
  } {
    if (typeof localeVal === 'string') {
      const clean = localeVal.trim();
      if (clean.length > 0) {
        buckets.plainNames.set(id, clean);
        return { matchedShort: false, matchedName: false, matchedAny: true };
      }
      return { matchedShort: false, matchedName: false, matchedAny: false };
    }
    if (!isRecord(localeVal)) {
      return { matchedShort: false, matchedName: false, matchedAny: false };
    }
    const locParentId = readOwnNonEmptyString(localeVal, ['parentId', 'ParentId', 'ParentID']);
    if (locParentId !== undefined && isFirearmParentId(locParentId)) {
      weaponTplSet.add(id);
    }
    const locShort = readOwnNonEmptyString(localeVal, ['shortName', 'ShortName']);
    const locName = readOwnNonEmptyString(localeVal, ['name', 'Name']);
    if (locShort !== undefined) {
      buckets.shortNames.set(id, locShort);
    }
    if (locName !== undefined) {
      buckets.fullNames.set(id, locName);
    }
    return {
      matchedShort: locShort !== undefined,
      matchedName: locName !== undefined,
      matchedAny: locShort !== undefined || locName !== undefined,
    };
  }

  function extractEnglishLocaleFromMap(
    id: string,
    localeMap: Record<string, unknown>,
    buckets: NameBuckets,
  ): {
    readonly matchedShort: boolean;
    readonly matchedName: boolean;
    readonly matchedAny: boolean;
  } {
    const exactEn = readOwnProp(localeMap, ['en', 'EN', 'En']);
    const exactResult = extractLocaleValue(id, exactEn, buckets);
    if (exactResult.matchedAny) {
      return exactResult;
    }
    for (const [locKey, locVal] of Object.entries(localeMap)) {
      if (isEnglishLocaleKey(locKey)) {
        const regionResult = extractLocaleValue(id, locVal, buckets);
        if (regionResult.matchedAny) {
          return regionResult;
        }
      }
    }
    return { matchedShort: false, matchedName: false, matchedAny: false };
  }

  function extractFirstAnyLocaleFromMap(
    id: string,
    localeMap: Record<string, unknown>,
    buckets: NameBuckets,
  ): boolean {
    for (const [locKey, locVal] of Object.entries(localeMap)) {
      if (LOCALE_CODE_KEY_RE.test(locKey) && extractLocaleValue(id, locVal, buckets).matchedAny) {
        return true;
      }
    }
    return false;
  }

  function extractFromObjectEntry(
    id: string,
    entry: Record<string, unknown>,
    buckets: NameBuckets,
  ): void {
    const parentId = readOwnNonEmptyString(entry, ['parentId', 'ParentId', 'ParentID']);
    const cloneTpl = readOwnNonEmptyString(entry, ['itemTplToClone', 'ItemTplToClone']);

    if (parentId !== undefined && isFirearmParentId(parentId)) {
      weaponTplSet.add(id);
    } else if (cloneTpl !== undefined) {
      if (isKnownWeaponTpl(cloneTpl, seedKnownWeapons)) {
        weaponTplSet.add(id);
      } else {
        pendingCloneChecks.push([id, cloneTpl.toLowerCase()]);
      }
    }

    // WTT CustomItems locales.en ({ name, shortName } or string)
    let localeResult = { matchedShort: false, matchedName: false, matchedAny: false };
    const rawLocales = readOwnProp(entry, ['locales', 'Locales']);
    if (isRecord(rawLocales)) {
      localeResult = extractEnglishLocaleFromMap(id, rawLocales, buckets);
    }

    // .sptids v1 { name, shortName?, kind?, description?, parentId? }
    const directShort = readOwnNonEmptyString(entry, ['shortName', 'ShortName']);
    const directName = readOwnNonEmptyString(entry, ['name', 'Name']);
    if (directShort !== undefined && !localeResult.matchedShort) {
      buckets.shortNames.set(id, directShort);
    }
    if (directName !== undefined && !localeResult.matchedName) {
      buckets.fullNames.set(id, directName);
    }

    // WTT CustomItems fallback newName
    const newName = readOwnNonEmptyString(entry, ['newName', 'NewName']);
    if (newName !== undefined) {
      buckets.fallbackNames.set(id, newName);
    }

    // Non-English fallbacks when no English name/shortName/newName is available
    if (
      !localeResult.matchedAny &&
      directShort === undefined &&
      directName === undefined &&
      newName === undefined
    ) {
      if (isRecord(rawLocales) && extractFirstAnyLocaleFromMap(id, rawLocales, buckets)) {
        return;
      }
      // Legacy SPT ID Highlighter per-ID locale map: { "<id>": { "en": { "Name": "...", "ShortName": "..." } } }
      if (!extractEnglishLocaleFromMap(id, entry, buckets).matchedAny) {
        extractFirstAnyLocaleFromMap(id, entry, buckets);
      }
    }
  }

  function scanFlatEntries(
    record: Record<string, unknown>,
    buckets: NameBuckets,
    allowWrapperContainers: boolean,
  ): void {
    for (const [key, value] of Object.entries(record)) {
      if (typeof value === 'string') {
        const cleanValue = value.trim();
        if (cleanValue.length === 0) continue;

        const shortMatch = SHORT_NAME_KEY_RE.exec(key);
        if (shortMatch !== null && shortMatch[1] !== undefined) {
          buckets.shortNames.set(shortMatch[1].toLowerCase(), cleanValue);
          continue;
        }

        const fullMatch = FULL_NAME_KEY_RE.exec(key);
        if (fullMatch !== null && fullMatch[1] !== undefined) {
          buckets.fullNames.set(fullMatch[1].toLowerCase(), cleanValue);
          continue;
        }

        const plainMatch = PLAIN_TPL_KEY_RE.exec(key.trim());
        if (plainMatch !== null && plainMatch[1] !== undefined) {
          buckets.plainNames.set(plainMatch[1].toLowerCase(), cleanValue);
        }
        continue;
      }

      if (!isRecord(value)) {
        continue;
      }

      const plainMatch = PLAIN_TPL_KEY_RE.exec(key.trim());
      if (plainMatch !== null && plainMatch[1] !== undefined) {
        extractFromObjectEntry(plainMatch[1].toLowerCase(), value, buckets);
        continue;
      }

      if (allowWrapperContainers && (key === 'entries' || key === 'items' || key === 'ids')) {
        scanFlatEntries(value, buckets, false);
      }
    }
  }

  const merged: Record<string, string> = {};

  // Legacy SPT ID Highlighter top-level locale blocks: { "en": { "<id>": ... } }
  // Resolve each block into its own buckets so English Name always beats non-English ShortName.
  if (!Object.hasOwn(parsed, 'schemaVersion')) {
    const nonEnBlocks: Record<string, unknown>[] = [];
    const enRegionBlocks: Record<string, unknown>[] = [];
    const enExactBlocks: Record<string, unknown>[] = [];
    for (const [key, value] of Object.entries(parsed)) {
      if (
        key === 'entries' ||
        key === 'items' ||
        key === 'ids' ||
        !isRecord(value) ||
        !LOCALE_CODE_KEY_RE.test(key)
      ) {
        continue;
      }
      const lower = key.toLowerCase();
      if (lower === 'en') {
        enExactBlocks.push(value);
      } else if (isEnglishLocaleKey(key)) {
        enRegionBlocks.push(value);
      } else {
        nonEnBlocks.push(value);
      }
    }
    for (const block of [...nonEnBlocks, ...enRegionBlocks, ...enExactBlocks]) {
      const blockBuckets = createNameBuckets();
      scanFlatEntries(block, blockBuckets, false);
      mergeBucketsInto(merged, blockBuckets);
    }
  }

  const rootBuckets = createNameBuckets();
  scanFlatEntries(parsed, rootBuckets, true);
  mergeBucketsInto(merged, rootBuckets);

  // Resolve chained custom weapon clones within the same file (e.g. weapon B cloning custom weapon A)
  let changed = true;
  while (changed && pendingCloneChecks.length > 0) {
    changed = false;
    for (const [id, cloneTpl] of pendingCloneChecks) {
      if (!weaponTplSet.has(id) && weaponTplSet.has(cloneTpl)) {
        weaponTplSet.add(id);
        changed = true;
      }
    }
  }

  const count = Object.keys(merged).length;
  const weaponTpls = [...weaponTplSet].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

  if (count === 0 && weaponTpls.length === 0) {
    return {
      ok: false,
      error:
        'No custom item names or weapon IDs found. Expected SPT en.json(c) keys, .sptids entries, or WTT CustomItems JSON.',
    };
  }

  return { ok: true, map: merged, count, weaponTpls };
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
