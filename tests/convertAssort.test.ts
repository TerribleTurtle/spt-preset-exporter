import { describe, expect, it } from 'vitest';
import {
  convertBuildsToAssort,
  createDefaultAssortOptions,
  isValidTraderKey,
  TRADER_CURRENCY_TPLS,
} from '../src/core/convertAssort';
import { createInitialConfigs } from '../src/core/convertPresets';
import { createMongoIdGenerator, isValidMongoId } from '../src/core/mongoId';
import type { AssortExportOptions, ParsedWeaponBuild, PresetExportConfig } from '../src/core/types';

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

describe('isValidTraderKey', () => {
  it('accepts WTT trader aliases case-insensitively and 24-hex MongoIds, rejecting invalid strings', () => {
    expect(isValidTraderKey('mechanic')).toBe(true);
    expect(isValidTraderKey('Peacekeeper')).toBe(true);
    expect(isValidTraderKey('badger')).toBe(true);
    expect(isValidTraderKey('5a7c2eca46aef81a7ca2145d')).toBe(true);
    expect(isValidTraderKey('not-a-trader')).toBe(false);
    expect(isValidTraderKey('')).toBe(false);
    expect(isValidTraderKey('5a7c2eca46aef81a7ca2145')).toBe(false);
  });
});

describe('convertBuildsToAssort', () => {
  it('emits WTT CustomAssortSchemes wrapped by trader alias with remapped chains, hideout root, stock upd, and stripped ammo', () => {
    const build = makeBuild();
    const config = makeConfig();
    const options: AssortExportOptions = {
      ...createDefaultAssortOptions(),
      mode: 'wtt-custom-assort',
      traderKey: 'Mechanic',
      defaults: {
        currency: 'RUB',
        price: 145000,
        loyaltyLevel: 3,
        unlimitedCount: true,
        stockCount: 5,
      },
    };

    const result = convertBuildsToAssort([build], [config], options, makeDeterministicGen());
    expect(result.errors).toHaveLength(0);
    expect(result.warnings).toHaveLength(0);
    expect(result.exportedCount).toBe(1);
    expect(result.wttOutput).not.toBeNull();

    const wrapped = result.wttOutput?.['mechanic'];
    expect(wrapped).toBeDefined();
    if (wrapped === undefined) return;

    // 3 items: root + receiver + mag (cartridges + patron_in_weapon stripped)
    expect(wrapped.items).toHaveLength(3);
    const root = wrapped.items[0];
    expect(root).toBeDefined();
    if (root === undefined) return;

    expect(isValidMongoId(root._id)).toBe(true);
    expect(root._tpl).toBe(M4_TPL);
    expect(root.parentId).toBe('hideout');
    expect(root.slotId).toBe('hideout');
    expect('location' in root).toBe(false);
    expect(root.upd).toEqual({
      UnlimitedCount: true,
      StackObjectsCount: 999999,
    });

    const receiver = wrapped.items.find((i) => i._tpl === RECEIVER_TPL);
    expect(receiver?.parentId).toBe(root._id);
    expect(receiver?.slotId).toBe('mod_reciever');
    expect(receiver?.upd).toBeUndefined();
    expect(receiver !== undefined && 'location' in receiver).toBe(false);

    expect(wrapped.barter_scheme[root._id]).toEqual([
      [{ count: 145000, _tpl: TRADER_CURRENCY_TPLS.RUB }],
    ]);
    expect(wrapped.loyal_level_items[root._id]).toBe(3);
  });

  it('emits raw unwrapped assort.json with per-build overrides for currency, price, loyalty, finite stock, and BuyRestrictionMax', () => {
    const buildA = makeBuild({ sourceKey: 'a', name: 'M4A1 A' });
    const buildB = makeBuild({ sourceKey: 'b', name: 'M4A1 B' });
    const configs: PresetExportConfig[] = [
      makeConfig({ sourceKey: 'a', name: 'M4A1 A', keepWeaponState: true }),
      makeConfig({ sourceKey: 'b', name: 'M4A1 B', stripAmmo: false }),
    ];

    const options: AssortExportOptions = {
      mode: 'raw-assort',
      traderKey: 'invalid-ignored-in-raw-mode',
      defaults: {
        currency: 'USD',
        price: 1200,
        loyaltyLevel: 2,
        unlimitedCount: false,
        stockCount: 4,
        buyRestrictionMax: 1,
      },
      overrides: {
        b: {
          currency: 'GP',
          price: 15,
          loyaltyLevel: 4,
          unlimitedCount: true,
          buyRestrictionMax: null,
        },
      },
    };

    const result = convertBuildsToAssort([buildA, buildB], configs, options, makeDeterministicGen());
    expect(result.errors).toHaveLength(0);
    expect(result.exportedCount).toBe(2);
    expect(result.wttOutput).toBeNull();

    const roots = result.assort.items.filter((i) => i.parentId === 'hideout');
    expect(roots).toHaveLength(2);
    const [rootA, rootB] = roots;
    expect(rootA).toBeDefined();
    expect(rootB).toBeDefined();
    if (rootA === undefined || rootB === undefined) return;

    // Zero ID collisions across all items in assort
    const ids = result.assort.items.map((i) => i._id);
    expect(new Set(ids).size).toBe(ids.length);

    expect(rootA.upd).toEqual({
      UnlimitedCount: false,
      StackObjectsCount: 4,
      BuyRestrictionMax: 1,
      FireMode: { FireMode: 'fullauto' },
    });
    expect(result.assort.barter_scheme[rootA._id]).toEqual([
      [{ count: 1200, _tpl: TRADER_CURRENCY_TPLS.USD }],
    ]);
    expect(result.assort.loyal_level_items[rootA._id]).toBe(2);

    expect(rootB.upd).toEqual({
      UnlimitedCount: true,
      StackObjectsCount: 999999,
    });
    expect(result.assort.barter_scheme[rootB._id]).toEqual([
      [{ count: 15, _tpl: TRADER_CURRENCY_TPLS.GP }],
    ]);
    expect(result.assort.loyal_level_items[rootB._id]).toBe(4);

    // Build B had stripAmmo: false -> 5 items; Build A had stripAmmo: true -> 3 items
    expect(result.assort.items).toHaveLength(8);
  });

  it('rejects invalid custom trader IDs in WTT mode and invalid price/stock values', () => {
    const build = makeBuild();
    const config = makeConfig();

    const badTrader = convertBuildsToAssort(
      [build],
      [config],
      {
        ...createDefaultAssortOptions(),
        mode: 'wtt-custom-assort',
        traderKey: 'not_valid_trader_id',
      },
      makeDeterministicGen(),
    );
    expect(badTrader.errors.some((e) => e.kind === 'invalid-trader-id')).toBe(true);
    expect(badTrader.wttOutput).toBeNull();
    expect(badTrader.exportedCount).toBe(0);

    const badPriceAndStock = convertBuildsToAssort(
      [build],
      [config],
      {
        mode: 'raw-assort',
        traderKey: 'mechanic',
        defaults: {
          currency: 'EUR',
          price: 0,
          loyaltyLevel: 2,
          unlimitedCount: false,
          stockCount: 0,
          buyRestrictionMax: -1,
        },
      },
      makeDeterministicGen(),
    );
    expect(badPriceAndStock.errors.some((e) => e.kind === 'invalid-price')).toBe(true);
    expect(badPriceAndStock.errors.some((e) => e.kind === 'invalid-stock-count')).toBe(true);
    expect(badPriceAndStock.errors.some((e) => e.kind === 'invalid-buy-restriction')).toBe(true);
    expect(badPriceAndStock.exportedCount).toBe(0);

    const missingRootBuild = makeBuild({ rootItemId: 'does_not_exist' });
    const missingRootResult = convertBuildsToAssort(
      [missingRootBuild],
      [config],
      createDefaultAssortOptions(),
      makeDeterministicGen(),
    );
    expect(missingRootResult.errors.some((e) => e.kind === 'missing-root')).toBe(true);
    expect(missingRootResult.exportedCount).toBe(0);
  });

  it('normalizes custom 24-hex trader MongoIds to lowercase keys in WTT mode', () => {
    const build = makeBuild();
    const config = makeConfig();
    const customTraderId = '5A7C2ECA46AEF81A7CA2145D';

    const result = convertBuildsToAssort(
      [build],
      [config],
      {
        ...createDefaultAssortOptions(),
        mode: 'wtt-custom-assort',
        traderKey: customTraderId,
      },
      makeDeterministicGen(),
    );

    expect(result.errors).toHaveLength(0);
    expect(result.exportedCount).toBe(1);
    expect(result.normalizedTraderKey).toBe(customTraderId.toLowerCase());
    expect(result.wttOutput?.[customTraderId.toLowerCase()]).toBeDefined();
  });

  it('keeps per-build root and child IDs deterministic across sibling selection toggles', () => {
    const buildA = makeBuild({ sourceKey: 'a', name: 'Build A' });
    const buildB = makeBuild({ sourceKey: 'b', name: 'Build B' });
    const configs = createInitialConfigs([buildA, buildB], makeDeterministicGen());
    const options = createDefaultAssortOptions();

    const both = convertBuildsToAssort([buildA, buildB], configs, options);
    const onlyB = convertBuildsToAssort(
      [buildA, buildB],
      configs.map((c) => (c.sourceKey === 'a' ? { ...c, selected: false } : c)),
      options,
    );

    const rootsBoth = both.assort.items.filter((i) => i.parentId === 'hideout');
    const rootBFirst = rootsBoth[1];
    const rootBSecond = onlyB.assort.items[0];
    expect(rootBSecond?._id).toBe(rootBFirst?._id);
    expect(onlyB.assort.barter_scheme).toEqual({
      [rootBFirst?._id ?? '']: both.assort.barter_scheme[rootBFirst?._id ?? ''],
    });
  });
});
