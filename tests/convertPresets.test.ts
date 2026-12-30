import { describe, expect, it } from 'vitest';
import { buildAttachmentTree } from '../src/core/buildTree';
import { convertBuildsToPresets, createInitialConfigs } from '../src/core/convertPresets';
import { resolveItemName } from '../src/core/itemNames';
import { createMongoIdGenerator, isValidMongoId } from '../src/core/mongoId';
import type { ParsedWeaponBuild, PresetExportConfig } from '../src/core/types';

const M4_TPL = '5447a9cd4bdc2dbd208b4567';
const RECEIVER_TPL = '55d355e64bdc2d962f8b4569';
const BARREL_TPL = '55d3632e4bdc2d972f8b4569';
const CUSTOM_MOD_TPL = '69ff1234abcd5678ef901234';

function makeDeterministicGen() {
  let seq = 1;
  return createMongoIdGenerator({
    nowSeconds: () => 0x67000000,
    getRandomBytes: (out) => {
      seq += 1;
      out.fill(0);
      out[out.length - 1] = seq & 0xff;
      out[out.length - 2] = (seq >> 8) & 0xff;
      return out;
    },
  });
}

function makeSampleBuild(overrides?: Partial<ParsedWeaponBuild>): ParsedWeaponBuild {
  return {
    sourceKey: 'build-1',
    originalId: '660000000000000000000010',
    name: 'M4A1 Block II',
    rootItemId: 'old_root_id',
    baseWeaponTpl: M4_TPL,
    items: [
      // Deliberately place child before root to verify root-first ordering!
      {
        _id: 'old_barrel_id',
        _tpl: BARREL_TPL,
        parentId: 'old_rec_id',
        slotId: 'mod_barrel',
        upd: { SpawnedInSession: true },
      },
      {
        _id: 'old_root_id',
        _tpl: M4_TPL,
        parentId: 'stash_parent_should_be_stripped',
        slotId: 'hideout',
        location: { x: 1, y: 2, r: 0 },
        upd: {
          Repairable: { MaxDurability: 100, Durability: 97.4 },
          FireMode: { FireMode: 'fullauto' },
          Foldable: { Folded: false },
          SpawnedInSession: true,
        },
      },
      {
        _id: 'old_rec_id',
        _tpl: RECEIVER_TPL,
        parentId: 'old_root_id',
        slotId: 'mod_reciever',
        upd: { Repairable: { MaxDurability: 100, Durability: 100 } },
      },
    ],
    ...overrides,
  };
}

describe('convertBuildsToPresets', () => {
  it('mints fresh non-colliding 24-hex IDs, puts root first, remaps parent chain, and strips stash/upd by default', () => {
    const build = makeSampleBuild();
    const config: PresetExportConfig = {
      sourceKey: build.sourceKey,
      selected: true,
      presetId: '67aa00000000000000000001',
      name: 'M4A1 Block II',
      changeWeaponName: true,
      keepWeaponState: false,
      includeEncyclopedia: false,
    };

    const output = convertBuildsToPresets([build], [config], makeDeterministicGen());
    expect(output.errors).toHaveLength(0);
    expect(output.encyclopediaConflicts).toHaveLength(0);

    const preset = output.itemPresets[config.presetId];
    expect(preset).toBeDefined();
    if (!preset) return;

    expect(preset._id).toBe(config.presetId);
    expect(preset._type).toBe('Preset');
    expect(preset._changeWeaponName).toBe(true);
    expect(preset._name).toBe('M4A1 Block II');
    expect('_encyclopedia' in preset).toBe(false);

    // Root must be first item and match _parent, with parentId/slotId/location/upd stripped
    const rootItem = preset._items[0];
    expect(rootItem).toBeDefined();
    expect(rootItem?._tpl).toBe(M4_TPL);
    expect(preset._parent).toBe(rootItem?._id);
    expect(isValidMongoId(preset._parent)).toBe(true);
    expect(rootItem?.parentId).toBeUndefined();
    expect(rootItem?.slotId).toBeUndefined();
    expect(rootItem !== undefined && 'location' in rootItem).toBe(false);
    expect(rootItem?.upd).toBeUndefined();

    // Verify all minted IDs are unique 24-hex MongoIds and parent chain is intact
    const allIds = new Set<string>([preset._id]);
    for (const item of preset._items) {
      expect(isValidMongoId(item._id)).toBe(true);
      expect(allIds.has(item._id)).toBe(false);
      allIds.add(item._id);
      expect(item.upd).toBeUndefined();
      expect('location' in item).toBe(false);
    }

    const receiver = preset._items.find((i) => i._tpl === RECEIVER_TPL);
    const barrel = preset._items.find((i) => i._tpl === BARREL_TPL);
    expect(receiver?.parentId).toBe(rootItem?._id);
    expect(barrel?.parentId).toBe(receiver?._id);

    // Locale JSON uses bare preset _id key when _changeWeaponName is true
    expect(output.locales).toEqual({
      '67aa00000000000000000001': 'M4A1 Block II',
    });
  });

  it('preserves only FireMode and Foldable when keepWeaponState is enabled', () => {
    const build = makeSampleBuild();
    const config: PresetExportConfig = {
      sourceKey: build.sourceKey,
      selected: true,
      presetId: '67aa00000000000000000002',
      name: 'M4A1 State Preserved',
      changeWeaponName: false,
      keepWeaponState: true,
      includeEncyclopedia: false,
    };

    const output = convertBuildsToPresets([build], [config], makeDeterministicGen());
    const preset = output.itemPresets[config.presetId];
    expect(preset).toBeDefined();

    const rootItem = preset?._items[0];
    expect(rootItem?.upd).toEqual({
      FireMode: { FireMode: 'fullauto' },
      Foldable: { Folded: false },
    });

    // Other items had no FireMode/Foldable so upd remains omitted
    const barrel = preset?._items.find((i) => i._tpl === BARREL_TPL);
    expect(barrel?.upd).toBeUndefined();

    // _changeWeaponName is false -> omitted from locales
    expect(output.locales).toEqual({});
  });

  it('emits _encyclopedia only when opted in and flags duplicate-weapon collisions', () => {
    const buildA = makeSampleBuild({ sourceKey: 'a', name: 'M4 Build A' });
    const buildB = makeSampleBuild({ sourceKey: 'b', name: 'M4 Build B' });

    const configs: PresetExportConfig[] = [
      {
        sourceKey: 'a',
        selected: true,
        presetId: '67aa00000000000000000011',
        name: 'M4 Build A',
        changeWeaponName: true,
        keepWeaponState: false,
        includeEncyclopedia: true,
      },
      {
        sourceKey: 'b',
        selected: true,
        presetId: '67aa00000000000000000012',
        name: 'M4 Build B',
        changeWeaponName: true,
        keepWeaponState: false,
        includeEncyclopedia: true,
      },
    ];

    const output = convertBuildsToPresets([buildA, buildB], configs, makeDeterministicGen());
    expect(output.itemPresets['67aa00000000000000000011']?._encyclopedia).toBe(M4_TPL);
    expect(output.itemPresets['67aa00000000000000000012']?._encyclopedia).toBe(M4_TPL);
    expect(output.encyclopediaConflicts).toHaveLength(1);
    expect(output.encyclopediaConflicts[0]?.weaponTpl).toBe(M4_TPL);
    expect(output.encyclopediaConflicts[0]?.presetIds).toEqual([
      '67aa00000000000000000011',
      '67aa00000000000000000012',
    ]);
  });

  it('flags invalid or duplicate preset IDs and drops orphaned parts with a warning', () => {
    const buildWithOrphan = makeSampleBuild({
      items: [
        { _id: 'old_root_id', _tpl: M4_TPL },
        { _id: 'orphan_1', _tpl: BARREL_TPL, parentId: 'non_existent_parent', slotId: 'mod_barrel' },
      ],
    });
    const secondBuild = makeSampleBuild({ sourceKey: 'b', name: 'Dup ID Build' });

    const output = convertBuildsToPresets(
      [buildWithOrphan, secondBuild],
      [
        {
          sourceKey: 'build-1',
          selected: true,
          presetId: 'not-a-mongo-id',
          name: 'Invalid ID',
          changeWeaponName: true,
          keepWeaponState: false,
          includeEncyclopedia: false,
        },
        {
          sourceKey: 'b',
          selected: true,
          presetId: '67aa00000000000000000022',
          name: 'Valid ID',
          changeWeaponName: true,
          keepWeaponState: false,
          includeEncyclopedia: false,
        },
      ],
      makeDeterministicGen(),
    );

    expect(output.errors.some((e) => e.kind === 'invalid-preset-id')).toBe(true);
    expect(output.warnings.some((w) => w.includes('orphan'))).toBe(true);

    // Also test duplicate valid IDs
    const dupOutput = convertBuildsToPresets(
      [buildWithOrphan, secondBuild],
      [
        {
          sourceKey: 'build-1',
          selected: true,
          presetId: '67aa00000000000000000099',
          name: 'First',
          changeWeaponName: true,
          keepWeaponState: false,
          includeEncyclopedia: false,
        },
        {
          sourceKey: 'b',
          selected: true,
          presetId: '67aa00000000000000000099',
          name: 'Duplicate',
          changeWeaponName: true,
          keepWeaponState: false,
          includeEncyclopedia: false,
        },
      ],
      makeDeterministicGen(),
    );
    expect(dupOutput.errors.some((e) => e.kind === 'duplicate-preset-id')).toBe(true);
  });

  it('keeps sibling build item IDs isolated when per-build itemIdSeed is set', () => {
    const buildA = makeSampleBuild({ sourceKey: 'a', name: 'Build A' });
    const buildB = makeSampleBuild({ sourceKey: 'b', name: 'Build B' });

    const initial = createInitialConfigs([buildA, buildB], makeDeterministicGen());
    const firstRun = convertBuildsToPresets([buildA, buildB], initial);
    const secondRun = convertBuildsToPresets(
      [buildA, buildB],
      initial.map((cfg) => (cfg.sourceKey === 'a' ? { ...cfg, selected: false } : cfg)),
    );

    const presetBId = initial[1]?.presetId ?? '';
    expect(secondRun.itemPresets[presetBId]?._items).toEqual(
      firstRun.itemPresets[presetBId]?._items,
    );
  });

  it('strips chambered rounds, magazine cartridges, revolver camora slots, and their descendants by default', () => {
    const MAG_TPL = '55d4887d4bdc2d962f8b4570';
    const AMMO_TPL = '54527a984bdc2d4e668b4567';
    const SUB_TPL = '54527ac44bdc2d36668b4567';

    const loadedBuild = makeSampleBuild({
      sourceKey: 'loaded-1',
      items: [
        { _id: 'old_root_id', _tpl: M4_TPL },
        { _id: 'old_mag_id', _tpl: MAG_TPL, parentId: 'old_root_id', slotId: 'mod_magazine' },
        { _id: 'ammo_mag_stack', _tpl: AMMO_TPL, parentId: 'old_mag_id', slotId: 'cartridges' },
        { _id: 'ammo_mag_nested', _tpl: SUB_TPL, parentId: 'ammo_mag_stack', slotId: 'nested_child' },
        { _id: 'ammo_chamber', _tpl: AMMO_TPL, parentId: 'old_root_id', slotId: 'patron_in_weapon' },
        {
          _id: 'ammo_chamber_2',
          _tpl: AMMO_TPL,
          parentId: 'old_root_id',
          slotId: 'patron_in_weapon_001',
        },
        { _id: 'ammo_camora', _tpl: AMMO_TPL, parentId: 'old_mag_id', slotId: 'camora_000' },
      ],
    });

    const initialConfigs = createInitialConfigs([loadedBuild], makeDeterministicGen());
    expect(initialConfigs[0]?.stripAmmo).toBe(true);

    const strippedOutput = convertBuildsToPresets(
      [loadedBuild],
      [
        {
          sourceKey: loadedBuild.sourceKey,
          selected: true,
          presetId: '67aa00000000000000000031',
          name: 'Loaded M4',
          changeWeaponName: true,
          keepWeaponState: false,
          includeEncyclopedia: false,
        },
      ],
      makeDeterministicGen(),
    );

    expect(strippedOutput.errors).toHaveLength(0);
    // Stripped ammo must NOT be reported as orphaned parts
    expect(strippedOutput.warnings).toHaveLength(0);
    const strippedItems = strippedOutput.itemPresets['67aa00000000000000000031']?._items ?? [];
    expect(strippedItems.map((item) => item._tpl)).toEqual([M4_TPL, MAG_TPL]);

    // Opting out preserves all ammo slots and descendants
    const keptOutput = convertBuildsToPresets(
      [loadedBuild],
      [
        {
          sourceKey: loadedBuild.sourceKey,
          selected: true,
          presetId: '67aa00000000000000000032',
          name: 'Loaded M4 Kept',
          changeWeaponName: true,
          keepWeaponState: false,
          includeEncyclopedia: false,
          stripAmmo: false,
        },
      ],
      makeDeterministicGen(),
    );

    expect(keptOutput.errors).toHaveLength(0);
    expect(keptOutput.warnings).toHaveLength(0);
    const keptItems = keptOutput.itemPresets['67aa00000000000000000032']?._items ?? [];
    expect(keptItems).toHaveLength(7);
    expect(keptItems.some((item) => item.slotId === 'cartridges')).toBe(true);
    expect(keptItems.some((item) => item.slotId === 'patron_in_weapon')).toBe(true);
    expect(keptItems.some((item) => item.slotId === 'patron_in_weapon_001')).toBe(true);
    expect(keptItems.some((item) => item.slotId === 'camora_000')).toBe(true);
  });

  it('preserves valid imported ItemPresets _ids on merge and reserves active session IDs to prevent collisions', () => {
    const existingPresetId = '67aa00000000000000000051';
    const collidingImportedId = existingPresetId;
    const uniqueImportedId = '67aa00000000000000000052';

    const importedBuilds: ParsedWeaponBuild[] = [
      makeSampleBuild({ sourceKey: 'm1', originalId: uniqueImportedId, name: 'Imported Unique' }),
      makeSampleBuild({ sourceKey: 'm2', originalId: collidingImportedId, name: 'Imported Colliding' }),
    ];

    const mergedConfigs = createInitialConfigs(importedBuilds, makeDeterministicGen(), {
      preserveItemPresetIds: true,
      reservedPresetIds: [existingPresetId],
    });

    expect(mergedConfigs[0]?.presetId).toBe(uniqueImportedId);
    expect(mergedConfigs[1]?.presetId).not.toBe(existingPresetId);
    expect(mergedConfigs[1]?.presetId).not.toBe(uniqueImportedId);
    expect(isValidMongoId(mergedConfigs[1]?.presetId ?? '')).toBe(true);
  });
});

import { SAMPLE_PROFILE_JSON } from '../src/core/sampleProfile';
import { parseWeaponBuilds } from '../src/core/parseProfile';

describe('buildAttachmentTree & resolveItemName', () => {
  it('builds a nested slot tree and falls back to raw 24-hex ID for custom modded templates', () => {
    const map = { [M4_TPL]: 'M4A1', [RECEIVER_TPL]: 'M4A1 Upper' };
    expect(resolveItemName(M4_TPL, map)).toEqual({ displayName: 'M4A1', isCustom: false });
    expect(resolveItemName(CUSTOM_MOD_TPL, map)).toEqual({
      displayName: CUSTOM_MOD_TPL,
      isCustom: true,
    });

    const tree = buildAttachmentTree(makeSampleBuild());
    expect(tree.root?.item._tpl).toBe(M4_TPL);
    expect(tree.root?.children).toHaveLength(1);
    expect(tree.root?.children[0]?.slotId).toBe('mod_reciever');
    expect(tree.root?.children[0]?.children[0]?.item._tpl).toBe(BARREL_TPL);
    expect(tree.orphans).toHaveLength(0);
    expect(tree.truncatedCount).toBe(0);
  });

  it('handles deep parent chains iteratively without stack overflow and caps rendered nodes', () => {
    const depth = 5000;
    const items = Array.from({ length: depth }, (_, i) => ({
      _id: String(i).padStart(24, '0'),
      _tpl: i === 0 ? M4_TPL : BARREL_TPL,
      ...(i > 0
        ? { parentId: String(i - 1).padStart(24, '0'), slotId: 'mod_barrel' }
        : {}),
    }));

    const deepBuild = makeSampleBuild({
      rootItemId: items[0]?._id ?? '',
      items,
    });

    const tree = buildAttachmentTree(deepBuild);
    expect(tree.root?.item._id).toBe(items[0]?._id);
    expect(tree.orphans).toHaveLength(0);
    expect(tree.truncatedCount).toBeGreaterThan(0);

    // Measure actual depth of returned tree to ensure UI recursion is bounded
    let maxDepth = 0;
    let cursor = tree.root;
    while (cursor !== null && cursor.children.length > 0) {
      maxDepth += 1;
      cursor = cursor.children[0] ?? null;
    }
    expect(maxDepth).toBeLessThanOrEqual(32);

    const converted = convertBuildsToPresets(
      [deepBuild],
      [
        {
          sourceKey: deepBuild.sourceKey,
          selected: true,
          presetId: '67aa00000000000000000077',
          name: 'Deep Chain',
          changeWeaponName: false,
          keepWeaponState: false,
          includeEncyclopedia: false,
        },
      ],
      makeDeterministicGen(),
    );
    expect(converted.errors).toHaveLength(0);
    expect(converted.itemPresets['67aa00000000000000000077']?._items).toHaveLength(depth);
  });

  it('caps overly wide attachment trees while keeping orphan counts accurate', () => {
    const rootId = '660000000000000000000000';
    const wideItems = [
      { _id: rootId, _tpl: M4_TPL },
      ...Array.from({ length: 600 }, (_, i) => ({
        _id: String(i + 1).padStart(24, '0'),
        _tpl: BARREL_TPL,
        parentId: rootId,
        slotId: 'mod_barrel',
      })),
      {
        _id: '66000000000000000000ffff',
        _tpl: RECEIVER_TPL,
        parentId: 'missing_parent',
        slotId: 'mod_reciever',
      },
    ];

    const tree = buildAttachmentTree(
      makeSampleBuild({ rootItemId: rootId, items: wideItems }),
    );
    expect(tree.root?.children.length).toBeLessThan(600);
    expect(tree.truncatedCount).toBeGreaterThan(0);
    expect(tree.orphans).toHaveLength(1);
    expect(tree.orphans[0]?._id).toBe('66000000000000000000ffff');
  });

  it('resolves bundled offline item names for the sample profile while preserving custom IDs', () => {
    const parsed = parseWeaponBuilds(SAMPLE_PROFILE_JSON);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.builds).toHaveLength(3);
    expect(resolveItemName('5447a9cd4bdc2dbd208b4567')).toEqual({
      displayName: 'M4A1',
      isCustom: false,
    });
    expect(resolveItemName('69ff9999aaaa000011112222')).toEqual({
      displayName: '69ff9999aaaa000011112222',
      isCustom: true,
    });
  });
});
