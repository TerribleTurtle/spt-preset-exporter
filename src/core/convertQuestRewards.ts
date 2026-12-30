import { collectReachableItems, extractPreservedWeaponUpd } from './convertPresets';
import {
  createMongoIdGenerator,
  createSeededMongoIdGenerator,
  type MongoIdGenerator,
} from './mongoId';
import type {
  ParsedWeaponBuild,
  PresetExportConfig,
  QuestRewardConversionError,
  QuestRewardConversionResult,
  QuestRewardExportOptions,
  QuestRewardStage,
  SptQuestReward,
  SptQuestRewardItem,
  SptQuestRewardRootUpd,
} from './types';

export const QUEST_REWARD_STAGES: readonly QuestRewardStage[] = ['Success', 'Started'];

export function createDefaultQuestRewardOptions(): QuestRewardExportOptions {
  return {
    stage: 'Success',
    findInRaid: true,
    startIndex: 0,
  };
}

export function convertBuildsToQuestRewards(
  builds: readonly ParsedWeaponBuild[],
  configs: readonly PresetExportConfig[],
  options: QuestRewardExportOptions = createDefaultQuestRewardOptions(),
  idGenerator: MongoIdGenerator = createMongoIdGenerator(),
): QuestRewardConversionResult {
  const buildByKey = new Map<string, ParsedWeaponBuild>();
  for (const build of builds) {
    buildByKey.set(build.sourceKey, build);
  }

  const selectedConfigs = configs.filter((cfg) => cfg.selected);
  const errors: QuestRewardConversionError[] = [];
  const warnings: string[] = [];

  if (!Number.isSafeInteger(options.startIndex) || options.startIndex < 0) {
    errors.push({
      kind: 'invalid-start-index',
      message: 'Starting reward index must be a whole number (0 or greater).',
    });
    return {
      rewards: [],
      output: null,
      selectedCount: selectedConfigs.length,
      exportedCount: 0,
      errors,
      warnings,
    };
  }

  const rewards: SptQuestReward[] = [];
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

    const rewardId = buildIdGen.next();
    usedExportIds.add(rewardId);
    idGenerator.reserve(rewardId);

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

    const remappedItems: SptQuestRewardItem[] = [];
    for (let i = 0; i < ordered.length; i += 1) {
      const item = ordered[i];
      if (item === undefined) continue;
      const newId = oldToNewId.get(item._id);
      if (newId === undefined) continue;

      const preservedUpd = cfg.keepWeaponState ? extractPreservedWeaponUpd(item.upd) : undefined;

      if (i === 0) {
        const rootUpd: SptQuestRewardRootUpd = {
          StackObjectsCount: 1,
          ...(preservedUpd ?? {}),
        };
        remappedItems.push({
          _id: newId,
          _tpl: item._tpl,
          upd: rootUpd,
        });
      } else {
        const newParentId = item.parentId !== undefined ? oldToNewId.get(item.parentId) : undefined;
        if (newParentId === undefined) continue;

        remappedItems.push({
          _id: newId,
          _tpl: item._tpl,
          parentId: newParentId,
          ...(item.slotId !== undefined ? { slotId: item.slotId } : {}),
          ...(preservedUpd !== undefined ? { upd: preservedUpd } : {}),
        });
      }
    }

    rewards.push({
      id: rewardId,
      index: options.startIndex + rewards.length,
      type: 'Item',
      target: newRootId,
      value: '1',
      findInRaid: options.findInRaid,
      unknown: false,
      items: remappedItems,
    });
  }

  const output =
    rewards.length === 0
      ? null
      : options.stage === 'Started'
        ? { Started: rewards }
        : { Success: rewards };

  return {
    rewards,
    output,
    selectedCount: selectedConfigs.length,
    exportedCount: rewards.length,
    errors,
    warnings,
  };
}
