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

export interface ParsedWeaponBuild {
  readonly sourceKey: string;
  readonly originalId: string;
  readonly name: string;
  readonly rootItemId: string;
  readonly baseWeaponTpl: string;
  readonly items: readonly RawSptItem[];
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
