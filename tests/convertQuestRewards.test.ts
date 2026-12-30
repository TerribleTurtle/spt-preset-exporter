import { describe, expect, it } from 'vitest';
import { createInitialConfigs } from '../src/core/convertPresets';
import {
  convertBuildsToQuestRewards,
  createDefaultQuestRewardOptions,
} from '../src/core/convertQuestRewards';
import { createMongoIdGenerator, isValidMongoId } from '../src/core/mongoId';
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

describe('convertBuildsToQuestRewards', () => {
  it('emits { Success: [...] } with verified SPT reward schema, target === items[0]._id, StackObjectsCount = 1, and stripped ammo', () => {
    const build = makeBuild();
    const config = makeConfig();
    const defaults = createDefaultQuestRewardOptions();

    const result = convertBuildsToQuestRewards([build], [config], defaults, makeDeterministicGen());

    expect(result.errors).toHaveLength(0);
    expect(result.warnings).toHaveLength(0);
    expect(result.selectedCount).toBe(1);
    expect(result.exportedCount).toBe(1);
    expect(result.output).not.toBeNull();
    expect(result.output !== null && 'Success' in result.output).toBe(true);
    expect(result.output !== null && 'Start' in result.output).toBe(false);

    const reward = result.rewards[0];
    expect(reward).toBeDefined();
    if (reward === undefined) return;

    expect(isValidMongoId(reward.id)).toBe(true);
    expect(reward.index).toBe(0);
    expect(reward.type).toBe('Item');
    expect(reward.value).toBe('1');
    expect(reward.findInRaid).toBe(true);
    expect(reward.unknown).toBe(false);

    // 3 items: root + receiver + mag (ammo stripped by default)
    expect(reward.items).toHaveLength(3);
    const root = reward.items[0];
    expect(root).toBeDefined();
    if (root === undefined) return;

    expect(reward.target).toBe(root._id);
    expect(reward.id).not.toBe(root._id);
    expect(isValidMongoId(root._id)).toBe(true);
    expect(root._tpl).toBe(M4_TPL);
    expect(root.parentId).toBeUndefined();
    expect(root.slotId).toBeUndefined();
    expect('location' in root).toBe(false);
    expect(root.upd).toEqual({ StackObjectsCount: 1 });

    const receiver = reward.items.find((item) => item._tpl === RECEIVER_TPL);
    expect(receiver?.parentId).toBe(root._id);
    expect(receiver?.slotId).toBe('mod_reciever');
    expect(receiver?.upd).toBeUndefined();
  });

  it('supports Started stage, custom startIndex, findInRaid false, keepWeaponState, and stripAmmo false across multiple builds', () => {
    const buildA = makeBuild({ sourceKey: 'a', name: 'A' });
    const buildB = makeBuild({ sourceKey: 'b', name: 'B' });
    const configs: PresetExportConfig[] = [
      makeConfig({ sourceKey: 'a', name: 'A', keepWeaponState: true }),
      makeConfig({ sourceKey: 'b', name: 'B', stripAmmo: false }),
    ];

    const result = convertBuildsToQuestRewards(
      [buildA, buildB],
      configs,
      {
        stage: 'Started',
        findInRaid: false,
        startIndex: 4,
      },
      makeDeterministicGen(),
    );

    expect(result.errors).toHaveLength(0);
    expect(result.exportedCount).toBe(2);
    expect(result.output).not.toBeNull();
    expect(result.output !== null && 'Started' in result.output).toBe(true);
    expect(result.output !== null && 'Start' in result.output).toBe(false);

    const [rewardA, rewardB] = result.rewards;
    expect(rewardA?.index).toBe(4);
    expect(rewardB?.index).toBe(5);
    expect(rewardA?.findInRaid).toBe(false);
    expect(rewardB?.findInRaid).toBe(false);
    expect(rewardA?.items[0]?.upd).toEqual({
      StackObjectsCount: 1,
      FireMode: { FireMode: 'fullauto' },
    });
    expect(rewardA?.items).toHaveLength(3);
    expect(rewardB?.items).toHaveLength(5);

    const allIds = result.rewards.flatMap((r) => [r.id, ...r.items.map((item) => item._id)]);
    expect(new Set(allIds).size).toBe(allIds.length);
  });

  it('rejects negative or non-integer startIndex, flags missing roots, and preserves per-build IDs across sibling toggles', () => {
    const build = makeBuild();
    const config = makeConfig();

    const badIndex = convertBuildsToQuestRewards(
      [build],
      [config],
      { stage: 'Success', findInRaid: true, startIndex: -1 },
      makeDeterministicGen(),
    );
    expect(badIndex.errors.some((e) => e.kind === 'invalid-start-index')).toBe(true);
    expect(badIndex.exportedCount).toBe(0);
    expect(badIndex.output).toBeNull();

    const floatIndex = convertBuildsToQuestRewards(
      [build],
      [config],
      { stage: 'Success', findInRaid: true, startIndex: 1.5 },
      makeDeterministicGen(),
    );
    expect(floatIndex.errors.some((e) => e.kind === 'invalid-start-index')).toBe(true);

    const unsafeIndex = convertBuildsToQuestRewards(
      [build],
      [config],
      { stage: 'Success', findInRaid: true, startIndex: Number.MAX_SAFE_INTEGER + 1 },
      makeDeterministicGen(),
    );
    expect(unsafeIndex.errors.some((e) => e.kind === 'invalid-start-index')).toBe(true);

    const missingRoot = convertBuildsToQuestRewards(
      [makeBuild({ rootItemId: 'missing' })],
      [config],
      createDefaultQuestRewardOptions(),
      makeDeterministicGen(),
    );
    expect(missingRoot.errors.some((e) => e.kind === 'missing-root')).toBe(true);
    expect(missingRoot.output).toBeNull();

    const buildA = makeBuild({ sourceKey: 'a', name: 'A' });
    const buildB = makeBuild({ sourceKey: 'b', name: 'B' });
    const configs = createInitialConfigs([buildA, buildB], makeDeterministicGen());
    const opts = createDefaultQuestRewardOptions();

    const both = convertBuildsToQuestRewards([buildA, buildB], configs, opts);
    const onlyB = convertBuildsToQuestRewards(
      [buildA, buildB],
      configs.map((c) => (c.sourceKey === 'a' ? { ...c, selected: false } : c)),
      opts,
    );
    expect(onlyB.rewards[0]?.id).toBe(both.rewards[1]?.id);
    expect(onlyB.rewards[0]?.target).toBe(both.rewards[1]?.target);
  });
});
