import {
  createMongoIdGenerator,
  createSeededMongoIdGenerator,
  isValidMongoId,
  mintRandomSeedHex,
  type MongoIdGenerator,
} from './mongoId';
import type {
  ConversionError,
  ConversionResult,
  EncyclopediaConflict,
  ParsedWeaponBuild,
  PreservedWeaponUpd,
  PresetExportConfig,
  RawSptItem,
  SptPreset,
  SptPresetItem,
} from './types';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function extractPreservedWeaponUpd(
  rawUpd: Readonly<Record<string, unknown>> | undefined,
): PreservedWeaponUpd | undefined {
  if (rawUpd === undefined) {
    return undefined;
  }

  let fireMode: { readonly FireMode: string } | undefined;
  const rawFireMode = rawUpd['FireMode'];
  if (isRecord(rawFireMode) && typeof rawFireMode['FireMode'] === 'string') {
    fireMode = { FireMode: rawFireMode['FireMode'] };
  }

  let foldable: { readonly Folded: boolean } | undefined;
  const rawFoldable = rawUpd['Foldable'];
  if (isRecord(rawFoldable) && typeof rawFoldable['Folded'] === 'boolean') {
    foldable = { Folded: rawFoldable['Folded'] };
  }

  if (fireMode === undefined && foldable === undefined) {
    return undefined;
  }

  return {
    ...(fireMode !== undefined ? { FireMode: fireMode } : {}),
    ...(foldable !== undefined ? { Foldable: foldable } : {}),
  };
}

export function isAmmoSlotId(slotId: string | undefined): boolean {
  if (slotId === undefined) {
    return false;
  }
  const normalized = slotId.trim().toLowerCase();
  return (
    normalized === 'cartridges' ||
    normalized.startsWith('patron_in_weapon') ||
    normalized.startsWith('camora_')
  );
}

export interface CollectReachableOptions {
  readonly stripAmmo?: boolean;
}

export interface ReachableItemsResult {
  readonly ordered: readonly RawSptItem[];
  readonly orphanCount: number;
  readonly strippedAmmoCount: number;
}

export function collectReachableItems(
  build: ParsedWeaponBuild,
  options: CollectReachableOptions = {},
): ReachableItemsResult {
  const stripAmmo = options.stripAmmo ?? true;
  const byId = new Map<string, RawSptItem>();
  for (const item of build.items) {
    byId.set(item._id, item);
  }

  const root = byId.get(build.rootItemId);
  if (root === undefined) {
    return { ordered: [], orphanCount: build.items.length, strippedAmmoCount: 0 };
  }

  const childrenByParent = new Map<string, RawSptItem[]>();
  for (const item of build.items) {
    if (item._id === root._id || item.parentId === undefined) continue;
    const list = childrenByParent.get(item.parentId) ?? [];
    list.push(item);
    childrenByParent.set(item.parentId, list);
  }

  // Breadth-first traversal guarantees root is strictly _items[0] and parents precede children.
  // Ammo subtrees are still traversed so they are counted as stripped ammo rather than orphans.
  const ordered: RawSptItem[] = [];
  const visited = new Set<string>([root._id]);
  const queue: Array<{ readonly item: RawSptItem; readonly inAmmoSubtree: boolean }> = [
    { item: root, inAmmoSubtree: false },
  ];
  let strippedAmmoCount = 0;

  let head = 0;
  while (head < queue.length) {
    const current = queue[head];
    head += 1;
    if (current === undefined) break;

    if (current.inAmmoSubtree) {
      strippedAmmoCount += 1;
    } else {
      ordered.push(current.item);
    }

    const children = childrenByParent.get(current.item._id);
    if (children !== undefined) {
      for (const child of children) {
        if (!visited.has(child._id)) {
          visited.add(child._id);
          const childInAmmo = current.inAmmoSubtree || (stripAmmo && isAmmoSlotId(child.slotId));
          queue.push({ item: child, inAmmoSubtree: childInAmmo });
        }
      }
    }
  }

  return {
    ordered,
    orphanCount: Math.max(0, build.items.length - ordered.length - strippedAmmoCount),
    strippedAmmoCount,
  };
}

export function countBuildAmmoItems(build: ParsedWeaponBuild): number {
  return collectReachableItems(build, { stripAmmo: true }).strippedAmmoCount;
}

export interface CreateInitialConfigsOptions {
  readonly preserveItemPresetIds?: boolean;
  readonly reservedPresetIds?: Iterable<string>;
}

export function createInitialConfigs(
  builds: readonly ParsedWeaponBuild[],
  idGenerator: MongoIdGenerator = createMongoIdGenerator(),
  options: CreateInitialConfigsOptions = {},
): readonly PresetExportConfig[] {
  const hasSavedBuilds = builds.some((build) => (build.origin ?? 'saved') === 'saved');
  const claimedPresetIds = new Set<string>();

  if (options.reservedPresetIds !== undefined) {
    for (const id of options.reservedPresetIds) {
      const normalized = id.trim().toLowerCase();
      if (isValidMongoId(normalized)) {
        claimedPresetIds.add(normalized);
        idGenerator.reserve(normalized);
      }
    }
  }

  // Pre-reserve unique valid imported preset IDs so earlier builds minting fresh IDs never steal them.
  const preservedIdsByIndex = new Map<number, string>();
  if (options.preserveItemPresetIds === true) {
    for (let i = 0; i < builds.length; i += 1) {
      const build = builds[i];
      if (build === undefined) continue;
      const candidateOriginalId = build.originalId.trim().toLowerCase();
      if (isValidMongoId(candidateOriginalId) && !claimedPresetIds.has(candidateOriginalId)) {
        claimedPresetIds.add(candidateOriginalId);
        idGenerator.reserve(candidateOriginalId);
        preservedIdsByIndex.set(i, candidateOriginalId);
      }
    }
  }

  return builds.map((build, index) => {
    const preserved = preservedIdsByIndex.get(index);
    const presetId = preserved ?? idGenerator.next();
    claimedPresetIds.add(presetId);

    return {
      sourceKey: build.sourceKey,
      selected: !hasSavedBuilds || (build.origin ?? 'saved') === 'saved',
      presetId,
      itemIdSeed: mintRandomSeedHex(),
      name: build.name,
      changeWeaponName: true,
      keepWeaponState: false,
      includeEncyclopedia: false,
      stripAmmo: true,
    };
  });
}

export function convertBuildsToPresets(
  builds: readonly ParsedWeaponBuild[],
  configs: readonly PresetExportConfig[],
  idGenerator: MongoIdGenerator = createMongoIdGenerator(),
): ConversionResult {
  const buildByKey = new Map<string, ParsedWeaponBuild>();
  for (const build of builds) {
    buildByKey.set(build.sourceKey, build);
  }

  const selectedConfigs = configs.filter((cfg) => cfg.selected);
  const errors: ConversionError[] = [];
  const warnings: string[] = [];

  // Reserve all valid selected preset IDs first so minted item IDs can never collide with them.
  const seenPresetIds = new Set<string>();
  for (const cfg of selectedConfigs) {
    const normalizedId = cfg.presetId.trim().toLowerCase();
    if (!isValidMongoId(normalizedId)) {
      errors.push({
        kind: 'invalid-preset-id',
        sourceKey: cfg.sourceKey,
        presetId: cfg.presetId,
        message: `Preset "${cfg.name}" has an invalid MongoId ("${cfg.presetId}"). Must be 24 hexadecimal characters.`,
      });
      continue;
    }

    if (seenPresetIds.has(normalizedId)) {
      errors.push({
        kind: 'duplicate-preset-id',
        sourceKey: cfg.sourceKey,
        presetId: normalizedId,
        message: `Duplicate preset _id "${normalizedId}" on "${cfg.name}". Each preset must have a unique 24-hex ID.`,
      });
      continue;
    }

    seenPresetIds.add(normalizedId);
    idGenerator.reserve(normalizedId);
  }

  const itemPresets: Record<string, SptPreset> = {};
  const locales: Record<string, string> = {};
  const usedExportIds = new Set<string>(seenPresetIds);
  const encyclopediaByWeapon = new Map<
    string,
    { readonly presetIds: string[]; readonly presetNames: string[] }
  >();

  for (const cfg of selectedConfigs) {
    const build = buildByKey.get(cfg.sourceKey);
    if (build === undefined) continue;

    const presetId = cfg.presetId.trim().toLowerCase();
    const { ordered, orphanCount } = collectReachableItems(build, {
      stripAmmo: cfg.stripAmmo ?? true,
    });
    if (ordered.length === 0) {
      errors.push({
        kind: 'missing-root',
        sourceKey: cfg.sourceKey,
        presetId,
        message: `Build "${cfg.name}" has no reachable root weapon item.`,
      });
      continue;
    }

    if (orphanCount > 0) {
      warnings.push(
        `Build "${cfg.name}": stripped ${orphanCount} orphaned item${orphanCount === 1 ? '' : 's'} whose parentId was not part of the weapon tree.`,
      );
    }

    // Skip emitting into the output dictionary if this preset's _id is invalid or already claimed.
    if (!isValidMongoId(presetId) || presetId in itemPresets) {
      continue;
    }

    // Mint fresh non-colliding 24-hex MongoIds for every item in the weapon tree.
    // When a per-build itemIdSeed is provided, isolate its PRNG stream so edits/toggles on
    // other builds never shift this build's item IDs, while still avoiding cross-build collisions.
    const buildIdGen =
      cfg.itemIdSeed !== undefined
        ? createSeededMongoIdGenerator(cfg.itemIdSeed, usedExportIds)
        : idGenerator;

    const oldToNewId = new Map<string, string>();
    for (const item of ordered) {
      const minted = buildIdGen.next();
      usedExportIds.add(minted);
      idGenerator.reserve(minted);
      oldToNewId.set(item._id, minted);
    }

    const rootOriginal = ordered[0];
    if (rootOriginal === undefined) continue;
    const newRootId = oldToNewId.get(rootOriginal._id);
    if (newRootId === undefined) continue;

    const remappedItems: SptPresetItem[] = [];
    for (let i = 0; i < ordered.length; i += 1) {
      const item = ordered[i];
      if (item === undefined) continue;
      const newId = oldToNewId.get(item._id);
      if (newId === undefined) continue;

      const isRoot = i === 0;
      const newParentId =
        !isRoot && item.parentId !== undefined ? oldToNewId.get(item.parentId) : undefined;
      const preservedUpd = cfg.keepWeaponState ? extractPreservedWeaponUpd(item.upd) : undefined;

      remappedItems.push({
        _id: newId,
        _tpl: item._tpl,
        ...(newParentId !== undefined ? { parentId: newParentId } : {}),
        ...(!isRoot && item.slotId !== undefined ? { slotId: item.slotId } : {}),
        ...(preservedUpd !== undefined ? { upd: preservedUpd } : {}),
      });
    }

    const cleanName = cfg.name.trim().length > 0 ? cfg.name.trim() : build.name;

    const preset: SptPreset = {
      _id: presetId,
      _type: 'Preset',
      _changeWeaponName: cfg.changeWeaponName,
      _name: cleanName,
      _parent: newRootId,
      _items: remappedItems,
      ...(cfg.includeEncyclopedia ? { _encyclopedia: rootOriginal._tpl } : {}),
    };

    itemPresets[presetId] = preset;

    if (cfg.changeWeaponName) {
      locales[presetId] = cleanName;
    }

    if (cfg.includeEncyclopedia) {
      const bucket = encyclopediaByWeapon.get(rootOriginal._tpl) ?? {
        presetIds: [],
        presetNames: [],
      };
      bucket.presetIds.push(presetId);
      bucket.presetNames.push(cleanName);
      encyclopediaByWeapon.set(rootOriginal._tpl, bucket);
    }
  }

  const encyclopediaConflicts: EncyclopediaConflict[] = [];
  for (const [weaponTpl, group] of encyclopediaByWeapon.entries()) {
    if (group.presetIds.length > 1) {
      encyclopediaConflicts.push({
        weaponTpl,
        presetIds: group.presetIds,
        presetNames: group.presetNames,
      });
    }
  }

  return {
    itemPresets,
    locales,
    selectedCount: selectedConfigs.length,
    exportedCount: Object.keys(itemPresets).length,
    encyclopediaConflicts,
    errors,
    warnings,
  };
}
