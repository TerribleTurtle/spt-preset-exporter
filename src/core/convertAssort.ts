import { collectReachableItems, extractPreservedWeaponUpd } from './convertPresets';
import {
  createMongoIdGenerator,
  createSeededMongoIdGenerator,
  isValidMongoId,
  type MongoIdGenerator,
} from './mongoId';
import type {
  AssortConversionError,
  AssortConversionResult,
  AssortExportOptions,
  AssortItemOverride,
  AssortItemSettings,
  LoyaltyLevel,
  ParsedWeaponBuild,
  PresetExportConfig,
  SptAssortItem,
  SptAssortRootUpd,
  SptBarterCost,
  SptTraderAssort,
  TraderCurrency,
} from './types';

export const WTT_TRADER_ALIASES = [
  'mechanic',
  'skier',
  'peacekeeper',
  'therapist',
  'prapor',
  'jaeger',
  'ragman',
  'fence',
  'ref',
  'badger',
] as const;

export type WttTraderAlias = (typeof WTT_TRADER_ALIASES)[number];

export const WTT_TRADER_LABELS: Readonly<Record<WttTraderAlias, string>> = {
  mechanic: 'Mechanic',
  skier: 'Skier',
  peacekeeper: 'Peacekeeper',
  therapist: 'Therapist',
  prapor: 'Prapor',
  jaeger: 'Jaeger',
  ragman: 'Ragman',
  fence: 'Fence',
  ref: 'Ref',
  badger: 'Badger',
};

const WTT_TRADER_ALIAS_SET = new Set<string>(WTT_TRADER_ALIASES);

export const TRADER_CURRENCY_TPLS: Readonly<Record<TraderCurrency, string>> = {
  RUB: '5449016a4bdc2d6f028b456f',
  USD: '5696686a4bdc2da3298b456a',
  EUR: '569668774bdc2da2298b4568',
  GP: '5d235b4d86f7742e017bc88a',
};

export const TRADER_CURRENCIES: readonly TraderCurrency[] = ['RUB', 'USD', 'EUR', 'GP'];
export const LOYALTY_LEVELS: readonly LoyaltyLevel[] = [1, 2, 3, 4];

const UNLIMITED_STACK_COUNT = 999999;

export function isWttTraderAlias(value: string): value is WttTraderAlias {
  return WTT_TRADER_ALIAS_SET.has(value.trim().toLowerCase());
}

function normalizeTraderKey(value: string): string | null {
  const trimmed = value.trim().toLowerCase();
  if (WTT_TRADER_ALIAS_SET.has(trimmed) || isValidMongoId(trimmed)) {
    return trimmed;
  }
  return null;
}

export function isValidTraderKey(value: string): boolean {
  return normalizeTraderKey(value) !== null;
}

export function createDefaultAssortOptions(): AssortExportOptions {
  return {
    mode: 'wtt-custom-assort',
    traderKey: 'mechanic',
    defaults: {
      currency: 'RUB',
      price: 100000,
      loyaltyLevel: 2,
      unlimitedCount: true,
      stockCount: 5,
    },
    overrides: {},
  };
}

export function resolveAssortItemSettings(
  defaults: AssortItemSettings,
  override?: AssortItemOverride,
): AssortItemSettings {
  if (override === undefined) {
    return defaults;
  }

  const buyRestrictionMax =
    override.buyRestrictionMax === null
      ? undefined
      : (override.buyRestrictionMax ?? defaults.buyRestrictionMax);

  return {
    currency: override.currency ?? defaults.currency,
    price: override.price ?? defaults.price,
    loyaltyLevel: override.loyaltyLevel ?? defaults.loyaltyLevel,
    unlimitedCount: override.unlimitedCount ?? defaults.unlimitedCount,
    stockCount: override.stockCount ?? defaults.stockCount,
    ...(buyRestrictionMax !== undefined ? { buyRestrictionMax } : {}),
  };
}

function isValidLoyaltyLevel(value: number): value is LoyaltyLevel {
  return value === 1 || value === 2 || value === 3 || value === 4;
}

export function convertBuildsToAssort(
  builds: readonly ParsedWeaponBuild[],
  configs: readonly PresetExportConfig[],
  options: AssortExportOptions,
  idGenerator: MongoIdGenerator = createMongoIdGenerator(),
): AssortConversionResult {
  const buildByKey = new Map<string, ParsedWeaponBuild>();
  for (const build of builds) {
    buildByKey.set(build.sourceKey, build);
  }

  const selectedConfigs = configs.filter((cfg) => cfg.selected);
  const errors: AssortConversionError[] = [];
  const warnings: string[] = [];

  const normalizedTraderKey =
    options.mode === 'wtt-custom-assort' ? normalizeTraderKey(options.traderKey) : null;

  if (options.mode === 'wtt-custom-assort' && normalizedTraderKey === null) {
    errors.push({
      kind: 'invalid-trader-id',
      message: `Trader key "${options.traderKey}" is not valid. Pick a WTT trader alias or enter a 24-hex trader MongoId.`,
    });
    return {
      assort: { items: [], barter_scheme: {}, loyal_level_items: {} },
      wttOutput: null,
      normalizedTraderKey: null,
      selectedCount: selectedConfigs.length,
      exportedCount: 0,
      errors,
      warnings,
    };
  }

  const items: SptAssortItem[] = [];
  const barterScheme: Record<string, readonly (readonly SptBarterCost[])[]> = {};
  const loyalLevelItems: Record<string, LoyaltyLevel> = {};
  const usedExportIds = new Set<string>();
  let exportedCount = 0;

  for (const cfg of selectedConfigs) {
    const build = buildByKey.get(cfg.sourceKey);
    if (build === undefined) continue;

    const cleanName = cfg.name.trim().length > 0 ? cfg.name.trim() : build.name;
    const settings = resolveAssortItemSettings(
      options.defaults,
      options.overrides?.[cfg.sourceKey],
    );

    let hasBuildError = false;

    if (!Number.isFinite(settings.price) || settings.price <= 0) {
      errors.push({
        kind: 'invalid-price',
        sourceKey: cfg.sourceKey,
        message: `Build "${cleanName}" needs a positive numeric price.`,
      });
      hasBuildError = true;
    }

    if (!isValidLoyaltyLevel(settings.loyaltyLevel)) {
      errors.push({
        kind: 'invalid-loyalty-level',
        sourceKey: cfg.sourceKey,
        message: `Build "${cleanName}" loyalty level must be 1, 2, 3, or 4.`,
      });
      hasBuildError = true;
    }

    if (
      !settings.unlimitedCount &&
      (!Number.isInteger(settings.stockCount) || settings.stockCount < 1)
    ) {
      errors.push({
        kind: 'invalid-stock-count',
        sourceKey: cfg.sourceKey,
        message: `Build "${cleanName}" finite stock count must be a whole number of at least 1.`,
      });
      hasBuildError = true;
    }

    if (
      settings.buyRestrictionMax !== undefined &&
      (!Number.isInteger(settings.buyRestrictionMax) || settings.buyRestrictionMax < 1)
    ) {
      errors.push({
        kind: 'invalid-buy-restriction',
        sourceKey: cfg.sourceKey,
        message: `Build "${cleanName}" buy limit must be a whole number of at least 1.`,
      });
      hasBuildError = true;
    }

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

    if (hasBuildError) {
      continue;
    }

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

    for (let i = 0; i < ordered.length; i += 1) {
      const item = ordered[i];
      if (item === undefined) continue;
      const newId = oldToNewId.get(item._id);
      if (newId === undefined) continue;

      const preservedUpd = cfg.keepWeaponState ? extractPreservedWeaponUpd(item.upd) : undefined;

      if (i === 0) {
        const rootUpd: SptAssortRootUpd = {
          UnlimitedCount: settings.unlimitedCount,
          StackObjectsCount: settings.unlimitedCount ? UNLIMITED_STACK_COUNT : settings.stockCount,
          ...(settings.buyRestrictionMax !== undefined
            ? { BuyRestrictionMax: settings.buyRestrictionMax }
            : {}),
          ...(preservedUpd ?? {}),
        };

        items.push({
          _id: newId,
          _tpl: item._tpl,
          parentId: 'hideout',
          slotId: 'hideout',
          upd: rootUpd,
        });
      } else {
        const newParentId = item.parentId !== undefined ? oldToNewId.get(item.parentId) : undefined;
        if (newParentId === undefined) continue;

        items.push({
          _id: newId,
          _tpl: item._tpl,
          parentId: newParentId,
          ...(item.slotId !== undefined ? { slotId: item.slotId } : {}),
          ...(preservedUpd !== undefined ? { upd: preservedUpd } : {}),
        });
      }
    }

    barterScheme[newRootId] = [
      [
        {
          count: settings.price,
          _tpl: TRADER_CURRENCY_TPLS[settings.currency],
        },
      ],
    ];
    loyalLevelItems[newRootId] = settings.loyaltyLevel;
    exportedCount += 1;
  }

  const assort: SptTraderAssort = {
    items,
    barter_scheme: barterScheme,
    loyal_level_items: loyalLevelItems,
  };

  return {
    assort,
    wttOutput:
      options.mode === 'wtt-custom-assort' && normalizedTraderKey !== null
        ? { [normalizedTraderKey]: assort }
        : null,
    normalizedTraderKey,
    selectedCount: selectedConfigs.length,
    exportedCount,
    errors,
    warnings,
  };
}
