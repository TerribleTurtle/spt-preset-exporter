import { isKnownWeaponTpl, resolveItemName, resolveItemNameWithOverlay } from './itemNames';
import type {
  ParsedWeaponBuild,
  ParseWeaponBuildsResult,
  ProfileSourceFormat,
  RawSptItem,
  WeaponBuildOrigin,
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

function countCollectionEntries(value: unknown): number {
  if (isUnknownArray(value)) {
    return value.length;
  }
  if (isRecord(value)) {
    return Object.keys(value).length;
  }
  return 0;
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
      origin: 'saved',
    },
  };
}

const EQUIPPED_WEAPON_SLOT_LABELS: Readonly<Record<string, string>> = {
  FirstPrimaryWeapon: 'Primary',
  SecondPrimaryWeapon: 'Secondary',
  Holster: 'Holster',
};

const EQUIPPED_WEAPON_SLOT_ORDER: readonly string[] = [
  'FirstPrimaryWeapon',
  'SecondPrimaryWeapon',
  'Holster',
];

const STRONG_WEAPON_ROOT_CHILD_SLOTS: ReadonlySet<string> = new Set([
  'mod_pistol_grip',
  'mod_reciever',
  'mod_receiver',
  'mod_charge',
  'mod_magazine',
  'mod_trigger',
  'mod_hammer',
  'mod_catch',
]);

const GAS_BLOCK_COMPANION_SLOTS: ReadonlySet<string> = new Set([
  'mod_barrel',
  'mod_stock',
  'mod_handguard',
  'mod_sight_rear',
  'mod_mount',
  'mod_scope',
]);

const NON_WEAPON_CHILD_SLOTS: ReadonlySet<string> = new Set([
  'main',
  'front_plate',
  'back_plate',
  'left_side_plate',
  'right_side_plate',
  'groin',
  'collar',
  'mod_nvg',
]);

const NUMERIC_GRID_SLOT_RE = /^\d+$/;

function isNestedWeaponPartSlot(slotId: string | undefined): boolean {
  if (slotId === undefined) return false;
  const lower = slotId.toLowerCase();
  return (
    lower.startsWith('mod_') ||
    lower.startsWith('patron_') ||
    lower.startsWith('camora_') ||
    lower === 'cartridges'
  );
}

function isNonWeaponChildSlot(slotId: string): boolean {
  const lower = slotId.toLowerCase();
  return (
    NON_WEAPON_CHILD_SLOTS.has(lower) ||
    NUMERIC_GRID_SLOT_RE.test(lower) ||
    lower.startsWith('soft_armor_') ||
    lower.startsWith('shoulder_') ||
    lower.startsWith('helmet_') ||
    lower.startsWith('mod_equipment')
  );
}

function isStrongWeaponRootChildSlot(slotId: string): boolean {
  const lower = slotId.toLowerCase();
  return (
    STRONG_WEAPON_ROOT_CHILD_SLOTS.has(lower) ||
    lower === 'patron_in_weapon' ||
    lower.startsWith('patron_in_weapon_')
  );
}

function isGasBlockCompanionSlot(slotId: string): boolean {
  const lower = slotId.toLowerCase();
  return GAS_BLOCK_COMPANION_SLOTS.has(lower) || lower.startsWith('mod_stock_');
}

function matchesCustomWeaponHeuristic(directChildren: readonly RawSptItem[]): boolean {
  if (directChildren.length === 0) {
    return false;
  }

  let hasStrongSlot = false;
  let hasGasBlock = false;
  let hasGasBlockCompanion = false;

  for (const child of directChildren) {
    const slotId = child.slotId;
    if (slotId === undefined) continue;
    if (isNonWeaponChildSlot(slotId)) {
      return false;
    }
    if (isStrongWeaponRootChildSlot(slotId)) {
      hasStrongSlot = true;
    }
    const lower = slotId.toLowerCase();
    if (lower === 'mod_gas_block') {
      hasGasBlock = true;
    } else if (isGasBlockCompanionSlot(slotId)) {
      hasGasBlockCompanion = true;
    }
  }

  return hasStrongSlot || (hasGasBlock && hasGasBlockCompanion);
}

function collectInventorySubtree(
  root: RawSptItem,
  childrenByParent: ReadonlyMap<string, readonly RawSptItem[]>,
): readonly RawSptItem[] {
  const items: RawSptItem[] = [];
  const visited = new Set<string>([root._id]);
  const queue: RawSptItem[] = [root];

  let head = 0;
  while (head < queue.length) {
    const current = queue[head];
    head += 1;
    if (current === undefined) break;
    items.push(current);

    const children = childrenByParent.get(current._id);
    if (children !== undefined) {
      for (const child of children) {
        if (!visited.has(child._id)) {
          visited.add(child._id);
          queue.push(child);
        }
      }
    }
  }

  return items;
}

interface DetectedInventoryWeapon {
  readonly root: RawSptItem;
  readonly origin: WeaponBuildOrigin;
  readonly locationLabel: string;
  readonly sortRank: number;
}

function readPmcInventory(root: Record<string, unknown>): Record<string, unknown> | null {
  const characters = root['characters'];
  if (!isRecord(characters)) return null;
  const pmc = characters['pmc'];
  if (!isRecord(pmc)) return null;
  const inventory = pmc['Inventory'] ?? pmc['inventory'];
  return isRecord(inventory) ? inventory : null;
}

interface InventoryExtractionOptions {
  readonly customItemNames?: Readonly<Record<string, string>>;
  readonly customWeaponTpls?: ReadonlySet<string>;
}

function normalizeWeaponTplSet(
  input: ReadonlySet<string> | readonly string[] | undefined,
): ReadonlySet<string> | undefined {
  if (input === undefined) return undefined;
  const normalized = new Set<string>();
  for (const id of input) {
    const clean = id.trim().toLowerCase();
    if (clean.length > 0) {
      normalized.add(clean);
    }
  }
  return normalized.size > 0 ? normalized : undefined;
}

function extractPmcInventoryWeapons(
  root: Record<string, unknown>,
  options: InventoryExtractionOptions = {},
): readonly ParsedWeaponBuild[] {
  const inventory = readPmcInventory(root);
  if (inventory === null) {
    return [];
  }

  const rawItems = readArray(inventory, ['items', 'Items']);
  if (rawItems === undefined || rawItems.length === 0) {
    return [];
  }

  const allItems: RawSptItem[] = [];
  const byId = new Map<string, RawSptItem>();
  for (const entry of rawItems) {
    const parsed = parseRawItem(entry);
    if (parsed !== null && !byId.has(parsed._id)) {
      allItems.push(parsed);
      byId.set(parsed._id, parsed);
    }
  }

  if (allItems.length === 0) {
    return [];
  }

  const childrenByParent = new Map<string, RawSptItem[]>();
  for (const item of allItems) {
    if (item.parentId === undefined) continue;
    const list = childrenByParent.get(item.parentId) ?? [];
    list.push(item);
    childrenByParent.set(item.parentId, list);
  }

  const equipmentId = readString(inventory, ['equipment'])?.trim();
  const stashId = readString(inventory, ['stash'])?.trim();
  const questRaidId = readString(inventory, ['questRaidItems'])?.trim();
  const questStashId = readString(inventory, ['questStashItems'])?.trim();

  const hideoutStashIds = new Set<string>();
  const rawHideoutStashes = inventory['hideoutAreaStashes'];
  if (isRecord(rawHideoutStashes)) {
    for (const value of Object.values(rawHideoutStashes)) {
      if (typeof value === 'string' && value.trim().length > 0) {
        hideoutStashIds.add(value.trim());
      }
    }
  }

  const containerRootIds = new Set<string>(hideoutStashIds);
  if (equipmentId !== undefined && equipmentId.length > 0) containerRootIds.add(equipmentId);
  if (stashId !== undefined && stashId.length > 0) containerRootIds.add(stashId);
  if (questRaidId !== undefined && questRaidId.length > 0) containerRootIds.add(questRaidId);
  if (questStashId !== undefined && questStashId.length > 0) containerRootIds.add(questStashId);

  const detectedById = new Map<string, DetectedInventoryWeapon>();

  // Pass 1: Equipped PMC weapon slots (FirstPrimaryWeapon, SecondPrimaryWeapon, Holster; excludes Scabbard)
  if (equipmentId !== undefined && equipmentId.length > 0) {
    const equippedChildren = childrenByParent.get(equipmentId) ?? [];
    for (const item of equippedChildren) {
      if (item.slotId === undefined) continue;
      const slotLabel = EQUIPPED_WEAPON_SLOT_LABELS[item.slotId];
      if (slotLabel === undefined) continue;
      const orderIndex = EQUIPPED_WEAPON_SLOT_ORDER.indexOf(item.slotId);
      detectedById.set(item._id, {
        root: item,
        origin: 'equipped',
        locationLabel: slotLabel,
        sortRank: orderIndex >= 0 ? orderIndex : 10,
      });
    }
  }

  // Pass 2: Vanilla weapon _tpl matches + structural heuristic for custom modded weapons
  const candidateRoots: RawSptItem[] = [];
  for (const item of allItems) {
    if (detectedById.has(item._id)) continue;
    if (containerRootIds.has(item._id)) continue;

    // Skip direct non-weapon equipment slots (Scabbard, ArmorVest, Backpack, Headwear, etc.)
    if (equipmentId !== undefined && item.parentId === equipmentId) {
      continue;
    }

    // Attachments/ammo mounted onto another item are never standalone weapon roots
    if (isNestedWeaponPartSlot(item.slotId)) {
      continue;
    }

    const directChildren = childrenByParent.get(item._id) ?? [];
    if (
      isKnownWeaponTpl(item._tpl, options.customWeaponTpls) ||
      (resolveItemName(item._tpl).isCustom && matchesCustomWeaponHeuristic(directChildren))
    ) {
      candidateRoots.push(item);
    }
  }

  const candidateIdSet = new Set<string>([
    ...detectedById.keys(),
    ...candidateRoots.map((item) => item._id),
  ]);

  function inspectAncestors(item: RawSptItem): {
    readonly hasWeaponAncestor: boolean;
    readonly inHideoutStash: boolean;
  } {
    let cursorId = item.parentId;
    const seen = new Set<string>([item._id]);
    let inHideoutStash = false;

    while (cursorId !== undefined && !seen.has(cursorId)) {
      seen.add(cursorId);
      if (candidateIdSet.has(cursorId)) {
        return { hasWeaponAncestor: true, inHideoutStash };
      }
      if (hideoutStashIds.has(cursorId)) {
        inHideoutStash = true;
      }
      const parent = byId.get(cursorId);
      cursorId = parent?.parentId;
    }

    return { hasWeaponAncestor: false, inHideoutStash };
  }

  let stashRank = 100;
  for (const item of candidateRoots) {
    const { hasWeaponAncestor, inHideoutStash } = inspectAncestors(item);
    if (hasWeaponAncestor) continue;
    detectedById.set(item._id, {
      root: item,
      origin: 'stash',
      locationLabel: inHideoutStash ? 'Hideout' : 'Stash',
      sortRank: stashRank,
    });
    stashRank += 1;
  }

  const detected = [...detectedById.values()].sort((a, b) => a.sortRank - b.sortRank);

  // Disambiguate duplicate display names within the same location bucket (e.g. AK-74N (Stash #1), AK-74N (Stash #2))
  const labelTotals = new Map<string, number>();
  for (const entry of detected) {
    const baseName = resolveItemNameWithOverlay(
      entry.root._tpl,
      options.customItemNames,
    ).displayName;
    const key = `${baseName}|${entry.locationLabel}`;
    labelTotals.set(key, (labelTotals.get(key) ?? 0) + 1);
  }

  const labelSeen = new Map<string, number>();
  const builds: ParsedWeaponBuild[] = [];

  for (let i = 0; i < detected.length; i += 1) {
    const entry = detected[i];
    if (entry === undefined) continue;
    const baseName = resolveItemNameWithOverlay(
      entry.root._tpl,
      options.customItemNames,
    ).displayName;
    const key = `${baseName}|${entry.locationLabel}`;
    const total = labelTotals.get(key) ?? 1;
    const indexInGroup = (labelSeen.get(key) ?? 0) + 1;
    labelSeen.set(key, indexInGroup);

    const suffix = total > 1 ? `${entry.locationLabel} #${indexInGroup}` : entry.locationLabel;
    const name = `${baseName} (${suffix})`;
    const items = collectInventorySubtree(entry.root, childrenByParent);
    const sourcePrefix =
      entry.origin === 'equipped'
        ? `equipped-${entry.root.slotId ?? i}`
        : 'stash';

    builds.push({
      sourceKey: `${sourcePrefix}-${entry.root._id}`,
      originalId: entry.root._id,
      name,
      rootItemId: entry.root._id,
      baseWeaponTpl: entry.root._tpl,
      items,
      origin: entry.origin,
      locationLabel: entry.locationLabel,
    });
  }

  return builds;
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

interface ExtractedBuildSources {
  readonly sourceFormat: ProfileSourceFormat;
  readonly entries: readonly { readonly raw: unknown; readonly key?: string }[];
  readonly inventoryBuilds: readonly ParsedWeaponBuild[];
  readonly equipmentBuildCount: number;
  readonly magazineBuildCount: number;
}

function extractRawBuilds(
  root: unknown,
  inventoryOptions: InventoryExtractionOptions = {},
): ExtractedBuildSources | null {
  if (isUnknownArray(root)) {
    return {
      sourceFormat: 'build-array',
      entries: root.map((raw) => ({ raw })),
      inventoryBuilds: [],
      equipmentBuildCount: 0,
      magazineBuildCount: 0,
    };
  }

  if (!isRecord(root)) {
    return null;
  }

  const inventoryBuilds = extractPmcInventoryWeapons(root, inventoryOptions);

  // 1. Standard SPT 3.11 / 4.x / 5.0 full profile: profile.userbuilds.weaponBuilds (+ PMC inventory)
  const userbuilds = root['userbuilds'];
  if (isRecord(userbuilds)) {
    const equipmentBuildCount = countCollectionEntries(
      userbuilds['equipmentBuilds'] ?? userbuilds['equipmentbuilds'],
    );
    const magazineBuildCount = countCollectionEntries(
      userbuilds['magazineBuilds'] ?? userbuilds['magazinebuilds'],
    );
    const weaponBuilds = userbuilds['weaponBuilds'] ?? userbuilds['weaponbuilds'];
    if (isUnknownArray(weaponBuilds)) {
      return {
        sourceFormat: 'spt-profile',
        entries: weaponBuilds.map((raw) => ({ raw })),
        inventoryBuilds,
        equipmentBuildCount,
        magazineBuildCount,
      };
    }
    if (isRecord(weaponBuilds)) {
      return {
        sourceFormat: 'spt-profile',
        entries: Object.entries(weaponBuilds).map(([key, raw]) => ({ key, raw })),
        inventoryBuilds,
        equipmentBuildCount,
        magazineBuildCount,
      };
    }
    if (inventoryBuilds.length > 0 || equipmentBuildCount > 0 || magazineBuildCount > 0) {
      return {
        sourceFormat: 'spt-profile',
        entries: [],
        inventoryBuilds,
        equipmentBuildCount,
        magazineBuildCount,
      };
    }
  }

  // 2. Direct userbuilds object: { weaponBuilds: [...] }
  const directBuilds = root['weaponBuilds'];
  if (isUnknownArray(directBuilds)) {
    return {
      sourceFormat: 'userbuilds',
      entries: directBuilds.map((raw) => ({ raw })),
      inventoryBuilds,
      equipmentBuildCount: countCollectionEntries(root['equipmentBuilds']),
      magazineBuildCount: countCollectionEntries(root['magazineBuilds']),
    };
  }

  // 3. Legacy lowercase profile.weaponbuilds (array or object map)
  const legacyBuilds = root['weaponbuilds'];
  if (isUnknownArray(legacyBuilds)) {
    return {
      sourceFormat: 'legacy-profile',
      entries: legacyBuilds.map((raw) => ({ raw })),
      inventoryBuilds,
      equipmentBuildCount: 0,
      magazineBuildCount: 0,
    };
  }
  if (isRecord(legacyBuilds)) {
    return {
      sourceFormat: 'legacy-profile',
      entries: Object.entries(legacyBuilds).map(([key, raw]) => ({ key, raw })),
      inventoryBuilds,
      equipmentBuildCount: 0,
      magazineBuildCount: 0,
    };
  }

  // 4. Full SPT profile with PMC inventory even if userbuilds is missing
  if (readPmcInventory(root) !== null) {
    return {
      sourceFormat: 'spt-profile',
      entries: [],
      inventoryBuilds,
      equipmentBuildCount: 0,
      magazineBuildCount: 0,
    };
  }

  // 5. Single weapon build JSON (e.g. SPT Profile Editor export)
  if (isSingleBuildCandidate(root)) {
    return {
      sourceFormat: 'single-build',
      entries: [{ raw: root }],
      inventoryBuilds: [],
      equipmentBuildCount: 0,
      magazineBuildCount: 0,
    };
  }

  // 6. Existing ItemPresets / WTT-CommonLib dictionary
  const recordEntries = Object.entries(root);
  if (recordEntries.length > 0 && recordEntries.some(([, value]) => isPresetRecordCandidate(value))) {
    return {
      sourceFormat: 'item-presets',
      entries: recordEntries.map(([key, raw]) => ({ key, raw })),
      inventoryBuilds: [],
      equipmentBuildCount: 0,
      magazineBuildCount: 0,
    };
  }

  return null;
}

export const MAX_PROFILE_BYTES = 50 * 1024 * 1024;

export interface ParseWeaponBuildsOptions {
  readonly maxBytes?: number;
  readonly customItemNames?: Readonly<Record<string, string>>;
  readonly customWeaponTpls?: ReadonlySet<string> | readonly string[];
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

function buildEmptyProfileError(extracted: ExtractedBuildSources): string {
  const otherNotes: string[] = [];
  if (extracted.equipmentBuildCount > 0) {
    otherNotes.push(
      `${extracted.equipmentBuildCount} equipment ${extracted.equipmentBuildCount === 1 ? 'build' : 'builds'}`,
    );
  }
  if (extracted.magazineBuildCount > 0) {
    otherNotes.push(
      `${extracted.magazineBuildCount} magazine ${extracted.magazineBuildCount === 1 ? 'build' : 'builds'}`,
    );
  }

  if (otherNotes.length > 0) {
    const totalOther = extracted.equipmentBuildCount + extracted.magazineBuildCount;
    const verb = totalOther === 1 ? 'is not a weapon preset' : 'are not weapon presets';
    return `This profile contains zero saved weapon builds and no weapons in PMC inventory (detected ${otherNotes.join(' and ')}, which ${verb}).`;
  }

  return 'This file contains zero saved weapon builds in userbuilds.weaponBuilds and no weapons in PMC inventory.';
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

  const customWeaponTpls = normalizeWeaponTplSet(options.customWeaponTpls);
  const extracted = extractRawBuilds(parsed, {
    ...(options.customItemNames !== undefined ? { customItemNames: options.customItemNames } : {}),
    ...(customWeaponTpls !== undefined ? { customWeaponTpls } : {}),
  });
  if (extracted === null) {
    return {
      ok: false,
      error:
        'No weapon builds found. Expected an SPT profile with userbuilds.weaponBuilds or PMC inventory weapons, legacy weaponbuilds, a single weapon build, or an ItemPresets dictionary.',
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

  for (const inventoryBuild of extracted.inventoryBuilds) {
    builds.push(inventoryBuild);
  }

  if (builds.length === 0) {
    return {
      ok: false,
      error:
        warnings.length > 0
          ? `Found weapon build entries, but none were valid. ${warnings[0] ?? ''}`
          : buildEmptyProfileError(extracted),
    };
  }

  return {
    ok: true,
    sourceFormat: extracted.sourceFormat,
    builds,
    warnings,
  };
}
