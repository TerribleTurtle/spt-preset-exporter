import { describe, expect, it } from 'vitest';
import { createInitialConfigs } from '../src/core/convertPresets';
import {
  convertBuildsToWeaponBuilds,
  createDefaultWeaponBuildOptions,
} from '../src/core/convertWeaponBuilds';
import { createMongoIdGenerator, isValidMongoId } from '../src/core/mongoId';
import { parseWeaponBuilds } from '../src/core/parseProfile';
import type { ParsedWeaponBuild, PresetExportConfig } from '../src/core/types';

const M4_TPL = '5447a9cd4bdc2dbd208b4567';
const RECEIVER_TPL = '55d355e64bdc2d962f8b4569';
const MAG_TPL = '55d4887d4bdc2d962f8b4570';
const AMMO_TPL = '54527a984bdc2d4e668b4567';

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

function makeBuild(overrides?: Partial<ParsedWeaponBuild>): ParsedWeaponBuild {
  return {
    sourceKey: 'build-1',
    originalId: '660000000000000000000010',
    name: 'M4A1 Block II',
    rootItemId: 'old_root',
    baseWeaponTpl: M4_TPL,
    items: [
      {
        _id: 'old_rec',
        _tpl: RECEIVER_TPL,
        parentId: 'old_root',
        slotId: 'mod_reciever',
        location: { x: 0, y: 0, r: 0 },
        upd: { SpawnedInSession: true },
      },
      {
        _id: 'old_root',
        _tpl: M4_TPL,
        parentId: 'stash_parent',
        slotId: 'main',
        location: { x: 1, y: 2, r: 0 },
        upd: {
          Repairable: { MaxDurability: 100, Durability: 95 },
          FireMode: { FireMode: 'fullauto' },
          Foldable: { Folded: false },
          SpawnedInSession: true,
        },
      },
      {
        _id: 'old_mag',
        _tpl: MAG_TPL,
        parentId: 'old_root',
        slotId: 'mod_magazine',
      },
      {
        _id: 'old_ammo',
        _tpl: AMMO_TPL,
        parentId: 'old_mag',
        slotId: 'cartridges',
      },
      {
        _id: 'old_chamber',
        _tpl: AMMO_TPL,
        parentId: 'old_root',
        slotId: 'patron_in_weapon',
      },
    ],
    ...overrides,
  };
}

function makeConfig(overrides?: Partial<PresetExportConfig>): PresetExportConfig {
  return {
    sourceKey: 'build-1',
    selected: true,
    presetId: '67aa00000000000000000001',
    name: 'M4A1 Block II',
    changeWeaponName: true,
    keepWeaponState: false,
    includeEncyclopedia: false,
    stripAmmo: true,
    ...overrides,
  };
}

describe('convertBuildsToWeaponBuilds', () => {
  it('emits a single clean { Id, Name, Root, Items } object when 1 build is selected and omits obsolete "type"', () => {
    const build = makeBuild();
    const config = makeConfig({ name: 'M4A1 SOPMOD' });

    const result = convertBuildsToWeaponBuilds(
      [build],
      [config],
      createDefaultWeaponBuildOptions(),
      makeDeterministicGen(),
    );

    expect(result.errors).toHaveLength(0);
    expect(result.warnings).toHaveLength(0);
    expect(result.selectedCount).toBe(1);
    expect(result.exportedCount).toBe(1);
    expect(result.output).not.toBeNull();
    expect(Array.isArray(result.output)).toBe(false);

    const exported = result.builds[0];
    expect(exported).toBeDefined();
    if (exported === undefined) return;

    expect(Object.keys(exported).sort()).toEqual(['Id', 'Items', 'Name', 'Root']);
    expect('type' in exported).toBe(false);
    expect(isValidMongoId(exported.Id)).toBe(true);
    expect(exported.Name).toBe('M4A1 SOPMOD');

    // Root is Items[0], ammo is stripped (root + receiver + mag = 3 items), stash metadata removed
    expect(exported.Items).toHaveLength(3);
    const root = exported.Items[0];
    expect(root).toBeDefined();
    if (root === undefined) return;

    expect(exported.Root).toBe(root._id);
    expect(isValidMongoId(root._id)).toBe(true);
    expect(exported.Id).not.toBe(root._id);
    expect(root._tpl).toBe(M4_TPL);
    expect(root.parentId).toBeUndefined();
    expect(root.slotId).toBeUndefined();
    expect('location' in root).toBe(false);
    expect(root.upd).toBeUndefined();

    const receiver = exported.Items.find((item) => item._tpl === RECEIVER_TPL);
    expect(receiver?.parentId).toBe(root._id);
    expect(receiver?.slotId).toBe('mod_reciever');
    expect(receiver?.upd).toBeUndefined();
    expect(receiver !== undefined && 'location' in receiver).toBe(false);

    // Round-trips cleanly through parseWeaponBuilds
    const reparsed = parseWeaponBuilds(JSON.stringify(result.output));
    expect(reparsed.ok).toBe(true);
    if (reparsed.ok) {
      expect(reparsed.sourceFormat).toBe('single-build');
      expect(reparsed.builds).toHaveLength(1);
      expect(reparsed.builds[0]?.name).toBe('M4A1 SOPMOD');
    }
  });

  it('wraps a single build in an array when wrapSingleInArray is true and always emits an array for multiple builds', () => {
    const buildA = makeBuild({ sourceKey: 'a', name: 'Build A' });
    const buildB = makeBuild({ sourceKey: 'b', name: 'Build B' });
    const configA = makeConfig({ sourceKey: 'a', name: 'Build A', keepWeaponState: true });
    const configB = makeConfig({ sourceKey: 'b', name: 'Build B', stripAmmo: false });

    const singleWrapped = convertBuildsToWeaponBuilds(
      [buildA],
      [configA],
      { wrapSingleInArray: true },
      makeDeterministicGen(),
    );
    expect(Array.isArray(singleWrapped.output)).toBe(true);
    expect(singleWrapped.builds).toHaveLength(1);
    expect(singleWrapped.builds[0]?.Items[0]?.upd).toEqual({
      FireMode: { FireMode: 'fullauto' },
      Foldable: { Folded: false },
    });

    const multi = convertBuildsToWeaponBuilds(
      [buildA, buildB],
      [configA, configB],
      { wrapSingleInArray: false },
      makeDeterministicGen(),
    );
    expect(Array.isArray(multi.output)).toBe(true);
    expect(multi.exportedCount).toBe(2);
    expect(multi.builds[0]?.Items).toHaveLength(3);
    expect(multi.builds[1]?.Items).toHaveLength(5);

    // Zero ID collisions across build Ids and item _ids
    const allIds = multi.builds.flatMap((b) => [b.Id, ...b.Items.map((item) => item._id)]);
    expect(new Set(allIds).size).toBe(allIds.length);
  });

  it('reports missing-root errors, warns on orphaned parts, and keeps per-build IDs deterministic across sibling toggles', () => {
    const missingRoot = makeBuild({ sourceKey: 'bad', rootItemId: 'does_not_exist' });
    const missingRes = convertBuildsToWeaponBuilds(
      [missingRoot],
      [makeConfig({ sourceKey: 'bad' })],
      createDefaultWeaponBuildOptions(),
      makeDeterministicGen(),
    );
    expect(missingRes.errors).toHaveLength(1);
    expect(missingRes.errors[0]?.kind).toBe('missing-root');
    expect(missingRes.output).toBeNull();

    const orphanBuild = makeBuild({
      sourceKey: 'orphan',
      items: [
        { _id: 'old_root', _tpl: M4_TPL },
        { _id: 'orphan_1', _tpl: RECEIVER_TPL, parentId: 'missing_parent', slotId: 'mod_reciever' },
      ],
    });
    const orphanRes = convertBuildsToWeaponBuilds(
      [orphanBuild],
      [makeConfig({ sourceKey: 'orphan' })],
      createDefaultWeaponBuildOptions(),
      makeDeterministicGen(),
    );
    expect(orphanRes.warnings).toHaveLength(1);
    expect(orphanRes.builds[0]?.Items).toHaveLength(1);

    const buildA = makeBuild({ sourceKey: 'a', name: 'A' });
    const buildB = makeBuild({ sourceKey: 'b', name: 'B' });
    const configs = createInitialConfigs([buildA, buildB], makeDeterministicGen());

    const both = convertBuildsToWeaponBuilds(
      [buildA, buildB],
      configs,
      createDefaultWeaponBuildOptions(),
    );
    const onlyB = convertBuildsToWeaponBuilds(
      [buildA, buildB],
      configs.map((c) => (c.sourceKey === 'a' ? { ...c, selected: false } : c)),
      createDefaultWeaponBuildOptions(),
    );
    expect(onlyB.builds[0]?.Id).toBe(both.builds[1]?.Id);
    expect(onlyB.builds[0]?.Root).toBe(both.builds[1]?.Root);
  });
});
