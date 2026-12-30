import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const TARKOV_DEV_ITEMS_EN_URL = 'https://json.tarkov.dev/regular/items_en';
export const TARKOV_DEV_ITEMS_URL = 'https://json.tarkov.dev/regular/items';

const SHORT_NAME_KEY_RE = /^([0-9a-f]{24}) ShortName$/i;
const MONGO_ID_RE = /^[0-9a-f]{24}$/i;

/**
 * Extracts a deterministic, plain `{ [tplId]: shortName }` map from a
 * `json.tarkov.dev/regular/items_en` payload (`{ data: { "<id> ShortName": "..." } }`).
 * Stores only 24-hex template IDs and shortName strings (never icons, textures,
 * models, or descriptions/lore).
 *
 * @param {unknown} payload
 * @returns {{ map: Record<string, string>, processed: number, skipped: number }}
 */
export function buildItemNameMap(payload) {
  if (
    typeof payload !== 'object' ||
    payload === null ||
    !('data' in payload) ||
    typeof payload.data !== 'object' ||
    payload.data === null ||
    Array.isArray(payload.data)
  ) {
    throw new Error('Unexpected json.tarkov.dev payload: missing data dictionary.');
  }

  /** @type {Array<[string, string]>} */
  const entries = [];
  let skipped = 0;

  for (const [key, value] of Object.entries(payload.data)) {
    const match = SHORT_NAME_KEY_RE.exec(key);
    if (match === null) {
      skipped += 1;
      continue;
    }

    const id = match[1].toLowerCase();
    const shortName = typeof value === 'string' ? value.trim() : '';
    if (shortName.length === 0) {
      skipped += 1;
      continue;
    }

    entries.push([id, shortName]);
  }

  entries.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));

  /** @type {Record<string, string>} */
  const map = {};
  for (const [id, shortName] of entries) {
    map[id] = shortName;
  }

  return {
    map,
    processed: Object.keys(map).length,
    skipped,
  };
}

/**
 * Extracts a deterministic, sorted list of plain 24-hex firearm template IDs from a
 * `json.tarkov.dev/regular/items` payload (`{ data: { items: { "<id>": { types: [...] } } } }`).
 * Stores only 24-hex IDs (never icons, textures, models, or lore).
 *
 * @param {unknown} payload
 * @returns {{ ids: string[], processed: number, skipped: number }}
 */
export function buildWeaponTemplateIds(payload) {
  if (
    typeof payload !== 'object' ||
    payload === null ||
    !('data' in payload) ||
    typeof payload.data !== 'object' ||
    payload.data === null ||
    Array.isArray(payload.data) ||
    !('items' in payload.data) ||
    typeof payload.data.items !== 'object' ||
    payload.data.items === null ||
    Array.isArray(payload.data.items)
  ) {
    throw new Error('Unexpected json.tarkov.dev items payload: missing data.items dictionary.');
  }

  const seen = new Set();
  let skipped = 0;

  for (const [key, entry] of Object.entries(payload.data.items)) {
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) {
      skipped += 1;
      continue;
    }

    const rawId = typeof entry.id === 'string' && entry.id.trim().length > 0 ? entry.id.trim() : key;
    if (!MONGO_ID_RE.test(rawId)) {
      skipped += 1;
      continue;
    }

    const types = Array.isArray(entry.types) ? entry.types : [];
    const isFirearm =
      types.includes('gun') && !types.includes('preset') && !types.includes('specialSlot');
    if (!isFirearm) {
      skipped += 1;
      continue;
    }

    seen.add(rawId.toLowerCase());
  }

  const ids = [...seen].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

  return {
    ids,
    processed: ids.length,
    skipped,
  };
}

/**
 * Fetches English item short names from json.tarkov.dev and writes them
 * to src/data/itemNames.json.
 *
 * @param {{ fetchImpl?: typeof fetch, outPath?: string, endpoint?: string }} [options]
 */
export async function syncItemNames(options = {}) {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const endpoint = options.endpoint ?? TARKOV_DEV_ITEMS_EN_URL;
  const currentDir = path.dirname(fileURLToPath(import.meta.url));
  const outPath =
    options.outPath ?? path.resolve(currentDir, '..', 'src', 'data', 'itemNames.json');

  const response = await fetchImpl(endpoint, {
    method: 'GET',
    headers: {
      Accept: 'application/json',
      'User-Agent': 'spt-preset-exporter-sync/0.1',
    },
  });

  if (!response.ok) {
    throw new Error(`tarkov.dev request failed with HTTP ${response.status} ${response.statusText}`);
  }

  const payload = await response.json();
  const { map, processed, skipped } = buildItemNameMap(payload);
  if (processed === 0) {
    throw new Error('tarkov.dev returned zero valid item shortNames; refusing to overwrite itemNames.json.');
  }

  await mkdir(path.dirname(outPath), { recursive: true });
  await writeFile(outPath, `${JSON.stringify(map, null, 2)}\n`, 'utf8');

  return { outPath, processed, skipped };
}

/**
 * Fetches vanilla firearm template IDs from json.tarkov.dev and writes them
 * to src/data/weaponTemplates.json.
 *
 * @param {{ fetchImpl?: typeof fetch, outPath?: string, endpoint?: string }} [options]
 */
export async function syncWeaponTemplates(options = {}) {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const endpoint = options.endpoint ?? TARKOV_DEV_ITEMS_URL;
  const currentDir = path.dirname(fileURLToPath(import.meta.url));
  const outPath =
    options.outPath ?? path.resolve(currentDir, '..', 'src', 'data', 'weaponTemplates.json');

  const response = await fetchImpl(endpoint, {
    method: 'GET',
    headers: {
      Accept: 'application/json',
      'User-Agent': 'spt-preset-exporter-sync/0.1',
    },
  });

  if (!response.ok) {
    throw new Error(`tarkov.dev items request failed with HTTP ${response.status} ${response.statusText}`);
  }

  const payload = await response.json();
  const { ids, processed, skipped } = buildWeaponTemplateIds(payload);
  if (processed === 0) {
    throw new Error(
      'tarkov.dev returned zero valid firearm template IDs; refusing to overwrite weaponTemplates.json.',
    );
  }

  await mkdir(path.dirname(outPath), { recursive: true });
  await writeFile(outPath, `${JSON.stringify(ids, null, 2)}\n`, 'utf8');

  return { outPath, processed, skipped };
}

const isDirectExecution =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectExecution) {
  Promise.all([syncItemNames(), syncWeaponTemplates()])
    .then(([names, weapons]) => {
      console.log(
        `Synced ${names.processed} item names (skipped ${names.skipped} non-shortName entries) -> ${path.relative(process.cwd(), names.outPath)}`,
      );
      console.log(
        `Synced ${weapons.processed} weapon template IDs (skipped ${weapons.skipped} non-firearm entries) -> ${path.relative(process.cwd(), weapons.outPath)}`,
      );
    })
    .catch((error) => {
      console.error('sync-item-names failed:', error instanceof Error ? error.message : String(error));
      process.exitCode = 1;
    });
}
