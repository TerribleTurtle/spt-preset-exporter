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

function extractPreservedWeaponUpd(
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

function collectReachableItems(build: ParsedWeaponBuild): {
  readonly ordered: readonly RawSptItem[];
  readonly orphanCount: number;
} {
  const byId = new Map<string, RawSptItem>();
  for (const item of build.items) {
    byId.set(item._id, item);
  }

  const root = byId.get(build.rootItemId);
  if (root === undefined) {
    return { ordered: [], orphanCount: build.items.length };
  }

  const childrenByParent = new Map<string, RawSptItem[]>();
  for (const item of build.items) {
    if (item._id === root._id || item.parentId === undefined) continue;
    const list = childrenByParent.get(item.parentId) ?? [];
    list.push(item);
    childrenByParent.set(item.parentId, list);
  }

  // Breadth-first traversal guarantees root is strictly _items[0] and parents precede children.
  const ordered: RawSptItem[] = [];
  const visited = new Set<string>();
  const queue: RawSptItem[] = [root];
  visited.add(root._id);

  let head = 0;
  while (head < queue.length) {
    const current = queue[head];
    head += 1;
    if (current === undefined) break;
    ordered.push(current);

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

  return {
    ordered,
    orphanCount: build.items.length - ordered.length,
  };
}

export function createInitialConfigs(
  builds: readonly ParsedWeaponBuild[],
  idGenerator: MongoIdGenerator = createMongoIdGenerator(),
): readonly PresetExportConfig[] {
  return builds.map((build) => ({
    sourceKey: build.sourceKey,
    selected: true,
    presetId: idGenerator.next(),
    itemIdSeed: mintRandomSeedHex(),
    name: build.name,
    changeWeaponName: true,
    keepWeaponState: false,
    includeEncyclopedia: false,
  }));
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
    const { ordered, orphanCount } = collectReachableItems(build);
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
