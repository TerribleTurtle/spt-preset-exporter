export interface FireModeState {
  readonly FireMode: string;
}

export interface FoldableState {
  readonly Folded: boolean;
}

export interface PreservedWeaponUpd {
  readonly FireMode?: FireModeState;
  readonly Foldable?: FoldableState;
}

export interface RawSptItem {
  readonly _id: string;
  readonly _tpl: string;
  readonly parentId?: string;
  readonly slotId?: string;
  readonly location?: unknown;
  readonly upd?: Readonly<Record<string, unknown>>;
}

export interface SptPresetItem {
  readonly _id: string;
  readonly _tpl: string;
  readonly parentId?: string;
  readonly slotId?: string;
  readonly upd?: PreservedWeaponUpd;
}

export interface SptPreset {
  readonly _id: string;
  readonly _type: 'Preset';
  readonly _changeWeaponName: boolean;
  readonly _name: string;
  readonly _parent: string;
  readonly _items: readonly SptPresetItem[];
  readonly _encyclopedia?: string;
}

export type SptItemPresetsMap = Readonly<Record<string, SptPreset>>;
export type SptLocaleMap = Readonly<Record<string, string>>;

export type ProfileSourceFormat =
  | 'spt-profile'
  | 'legacy-profile'
  | 'userbuilds'
  | 'build-array'
  | 'single-build'
  | 'item-presets';

export type WeaponBuildOrigin = 'saved' | 'equipped' | 'stash';

export interface ParsedWeaponBuild {
  readonly sourceKey: string;
  readonly originalId: string;
  readonly name: string;
  readonly rootItemId: string;
  readonly baseWeaponTpl: string;
  readonly items: readonly RawSptItem[];
  readonly origin?: WeaponBuildOrigin;
  readonly locationLabel?: string;
}

export type ParseWeaponBuildsResult =
  | {
      readonly ok: true;
      readonly sourceFormat: ProfileSourceFormat;
      readonly builds: readonly ParsedWeaponBuild[];
      readonly warnings: readonly string[];
    }
  | {
      readonly ok: false;
      readonly error: string;
    };

export interface PresetExportConfig {
  readonly sourceKey: string;
  readonly selected: boolean;
  readonly presetId: string;
  readonly itemIdSeed?: string;
  readonly name: string;
  readonly changeWeaponName: boolean;
  readonly keepWeaponState: boolean;
  readonly includeEncyclopedia: boolean;
  readonly stripAmmo?: boolean;
}

export type ExportFormat = 'presets' | 'assort';
export type AssortOutputMode = 'wtt-custom-assort' | 'raw-assort';
export type TraderCurrency = 'RUB' | 'USD' | 'EUR' | 'GP';
export type LoyaltyLevel = 1 | 2 | 3 | 4;

export interface SptAssortRootUpd extends PreservedWeaponUpd {
  readonly UnlimitedCount: boolean;
  readonly StackObjectsCount: number;
  readonly BuyRestrictionMax?: number;
}

export interface SptAssortItem {
  readonly _id: string;
  readonly _tpl: string;
  readonly parentId: string;
  readonly slotId?: string;
  readonly upd?: SptAssortRootUpd | PreservedWeaponUpd;
}

export interface SptBarterCost {
  readonly count: number;
  readonly _tpl: string;
}

export interface SptTraderAssort {
  readonly items: readonly SptAssortItem[];
  readonly barter_scheme: Readonly<Record<string, readonly (readonly SptBarterCost[])[]>>;
  readonly loyal_level_items: Readonly<Record<string, LoyaltyLevel>>;
}

export type WttCustomAssortSchemes = Readonly<Record<string, SptTraderAssort>>;

export interface AssortItemSettings {
  readonly currency: TraderCurrency;
  readonly price: number;
  readonly loyaltyLevel: LoyaltyLevel;
  readonly unlimitedCount: boolean;
  readonly stockCount: number;
  readonly buyRestrictionMax?: number;
}

export interface AssortItemOverride {
  readonly currency?: TraderCurrency;
  readonly price?: number;
  readonly loyaltyLevel?: LoyaltyLevel;
  readonly unlimitedCount?: boolean;
  readonly stockCount?: number;
  readonly buyRestrictionMax?: number | null;
}

export interface AssortExportOptions {
  readonly mode: AssortOutputMode;
  readonly traderKey: string;
  readonly defaults: AssortItemSettings;
  readonly overrides?: Readonly<Record<string, AssortItemOverride>>;
}

export interface AssortConversionError {
  readonly kind:
    | 'invalid-trader-id'
    | 'invalid-price'
    | 'invalid-loyalty-level'
    | 'invalid-stock-count'
    | 'invalid-buy-restriction'
    | 'missing-root';
  readonly sourceKey?: string;
  readonly message: string;
}

export interface AssortConversionResult {
  readonly assort: SptTraderAssort;
  readonly wttOutput: WttCustomAssortSchemes | null;
  readonly normalizedTraderKey: string | null;
  readonly selectedCount: number;
  readonly exportedCount: number;
  readonly errors: readonly AssortConversionError[];
  readonly warnings: readonly string[];
}

export interface EncyclopediaConflict {
  readonly weaponTpl: string;
  readonly presetIds: readonly string[];
  readonly presetNames: readonly string[];
}

export interface ConversionError {
  readonly kind: 'invalid-preset-id' | 'duplicate-preset-id' | 'missing-root';
  readonly sourceKey: string;
  readonly presetId: string;
  readonly message: string;
}

export interface ConversionResult {
  readonly itemPresets: SptItemPresetsMap;
  readonly locales: SptLocaleMap;
  readonly selectedCount: number;
  readonly exportedCount: number;
  readonly encyclopediaConflicts: readonly EncyclopediaConflict[];
  readonly errors: readonly ConversionError[];
  readonly warnings: readonly string[];
}

export interface SlotTreeNode {
  readonly item: RawSptItem;
  readonly slotId: string | null;
  readonly children: readonly SlotTreeNode[];
}

export interface AttachmentTreeResult {
  readonly root: SlotTreeNode | null;
  readonly orphans: readonly RawSptItem[];
  readonly truncatedCount: number;
}

export interface ResolvedItemName {
  readonly displayName: string;
  readonly isCustom: boolean;
}

export interface CustomModDependency {
  readonly tplId: string;
  readonly displayName: string;
  readonly resolvedFromLocale: boolean;
  readonly buildCount: number;
}

export type ParseModLocaleResult =
  | {
      readonly ok: true;
      readonly map: Readonly<Record<string, string>>;
      readonly count: number;
    }
  | {
      readonly ok: false;
      readonly error: string;
    };
