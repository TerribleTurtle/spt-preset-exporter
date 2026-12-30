import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const TARKOV_DEV_ITEMS_EN_URL = 'https://json.tarkov.dev/regular/items_en';

const SHORT_NAME_KEY_RE = /^([0-9a-f]{24}) ShortName$/i;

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

const isDirectExecution =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectExecution) {
  syncItemNames()
    .then(({ outPath, processed, skipped }) => {
      console.log(
        `Synced ${processed} item names (skipped ${skipped} non-shortName entries) -> ${path.relative(process.cwd(), outPath)}`,
      );
    })
    .catch((error) => {
      console.error('sync-item-names failed:', error instanceof Error ? error.message : String(error));
      process.exitCode = 1;
    });
}
