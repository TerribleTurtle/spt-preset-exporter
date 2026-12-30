import { collectReachableItems, extractPreservedWeaponUpd } from './convertPresets';
import {
  createMongoIdGenerator,
  createSeededMongoIdGenerator,
  type MongoIdGenerator,
} from './mongoId';
import type {
  ParsedWeaponBuild,
  PresetExportConfig,
  SptPresetItem,
  SptWeaponBuild,
  WeaponBuildConversionError,
  WeaponBuildConversionResult,
  WeaponBuildExportOptions,
} from './types';

export function createDefaultWeaponBuildOptions(): WeaponBuildExportOptions {
  return {
    wrapSingleInArray: false,
  };
}

export function convertBuildsToWeaponBuilds(
  builds: readonly ParsedWeaponBuild[],
  configs: readonly PresetExportConfig[],
  options: WeaponBuildExportOptions = createDefaultWeaponBuildOptions(),
  idGenerator: MongoIdGenerator = createMongoIdGenerator(),
): WeaponBuildConversionResult {
  const buildByKey = new Map<string, ParsedWeaponBuild>();
  for (const build of builds) {
    buildByKey.set(build.sourceKey, build);
  }

  const selectedConfigs = configs.filter((cfg) => cfg.selected);
  const errors: WeaponBuildConversionError[] = [];
  const warnings: string[] = [];
  const exportedBuilds: SptWeaponBuild[] = [];
  const usedExportIds = new Set<string>();

  for (const cfg of selectedConfigs) {
    const build = buildByKey.get(cfg.sourceKey);
    if (build === undefined) continue;

    const cleanName = cfg.name.trim().length > 0 ? cfg.name.trim() : build.name;
    const { ordered, orphanCount } = collectReachableItems(build, {
      stripAmmo: cfg.stripAmmo ?? true,
    });

    if (ordered.length === 0) {
      errors.push({
        kind: 'missing-root',
        sourceKey: cfg.sourceKey,
        message: `Build "${cleanName}" has no reachable root weapon item.`,
      });
      continue;
    }

    if (orphanCount > 0) {
      warnings.push(
        `Build "${cleanName}": stripped ${orphanCount} orphaned item${orphanCount === 1 ? '' : 's'} whose parentId was not part of the weapon tree.`,
      );
    }

    const buildIdGen =
      cfg.itemIdSeed !== undefined
        ? createSeededMongoIdGenerator(cfg.itemIdSeed, usedExportIds)
        : idGenerator;

    const buildId = buildIdGen.next();
    usedExportIds.add(buildId);
    idGenerator.reserve(buildId);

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

    exportedBuilds.push({
      Id: buildId,
      Name: cleanName,
      Root: newRootId,
      Items: remappedItems,
    });
  }

  const output =
    exportedBuilds.length === 0
      ? null
      : exportedBuilds.length === 1 && !options.wrapSingleInArray
        ? (exportedBuilds[0] ?? null)
        : exportedBuilds;

  return {
    builds: exportedBuilds,
    output,
    selectedCount: selectedConfigs.length,
    exportedCount: exportedBuilds.length,
    errors,
    warnings,
  };
}
