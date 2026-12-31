import { describe, expect, it } from 'vitest';
import { convertBuildsToAssort, createDefaultAssortOptions } from '../src/core/convertAssort';
import { convertBuildsToPresets, createInitialConfigs } from '../src/core/convertPresets';
import {
  convertBuildsToQuestRewards,
  createDefaultQuestRewardOptions,
} from '../src/core/convertQuestRewards';
import {
  convertBuildsToWeaponBuilds,
  createDefaultWeaponBuildOptions,
} from '../src/core/convertWeaponBuilds';
import { parseWeaponBuilds } from '../src/core/parseProfile';

const M4_TPL = '5447a9cd4bdc2dbd208b4567';
const BARREL_TPL = '55d3632e4bdc2d972f8b4569';
const ROOT_ID = '660000000000000000000001';
const PART_ID = '660000000000000000000002';

describe('parseWeaponBuilds', () => {
  it('parses standard SPT 3.11 / 4.x / 5.0 profile userbuilds.weaponBuilds[]', () => {
    const profileJson = JSON.stringify({
      info: { id: 'profile123' },
      userbuilds: {
        weaponBuilds: [
          {
            Id: '6600000000000000000000aa',
            Name: 'M4A1 Recce',
            Root: ROOT_ID,
            Items: [
              { _id: ROOT_ID, _tpl: M4_TPL },
              { _id: PART_ID, _tpl: BARREL_TPL, parentId: ROOT_ID, slotId: 'mod_barrel' },
            ],
          },
        ],
        equipmentBuilds: [],
      },
    });

    const result = parseWeaponBuilds(profileJson);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.sourceFormat).toBe('spt-profile');
    expect(result.builds).toHaveLength(1);
    expect(result.builds[0]?.name).toBe('M4A1 Recce');
    expect(result.builds[0]?.rootItemId).toBe(ROOT_ID);
    expect(result.builds[0]?.baseWeaponTpl).toBe(M4_TPL);
    expect(result.builds[0]?.items).toHaveLength(2);
    expect(result.warnings).toHaveLength(0);
  });

  it('parses legacy lowercase weaponbuilds as an object map', () => {
    const legacyJson = JSON.stringify({
      weaponbuilds: {
        legacy_key: {
          id: '6600000000000000000000bb',
          name: 'Legacy M4',
          root: ROOT_ID,
          items: [
            { _id: ROOT_ID, _tpl: M4_TPL },
            { _id: PART_ID, _tpl: BARREL_TPL, parentId: ROOT_ID, slotId: 'mod_barrel' },
          ],
        },
      },
    });

    const result = parseWeaponBuilds(legacyJson);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.sourceFormat).toBe('legacy-profile');
    expect(result.builds).toHaveLength(1);
    expect(result.builds[0]?.name).toBe('Legacy M4');
  });

  it('parses a single weapon build export JSON (e.g. SPT Profile Editor)', () => {
    const singleJson = JSON.stringify({
      Id: '6600000000000000000000cc',
      Name: 'Single Export M4',
      Root: ROOT_ID,
      Items: [{ _id: ROOT_ID, _tpl: M4_TPL }],
    });

    const result = parseWeaponBuilds(singleJson);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.sourceFormat).toBe('single-build');
    expect(result.builds).toHaveLength(1);
    expect(result.builds[0]?.name).toBe('Single Export M4');
  });

  it('parses an existing ItemPresets / WTT-CommonLib dictionary', () => {
    const presetsJson = JSON.stringify({
      '5a32808386f774764a3226d9': {
        _id: '5a32808386f774764a3226d9',
        _type: 'Preset',
        _changeWeaponName: true,
        _name: 'M4A1 Imported Preset',
        _parent: ROOT_ID,
        _items: [
          { _id: ROOT_ID, _tpl: M4_TPL },
          { _id: PART_ID, _tpl: BARREL_TPL, parentId: ROOT_ID, slotId: 'mod_barrel' },
        ],
      },
    });

    const result = parseWeaponBuilds(presetsJson);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.sourceFormat).toBe('item-presets');
    expect(result.builds).toHaveLength(1);
    expect(result.builds[0]?.name).toBe('M4A1 Imported Preset');
    expect(result.builds[0]?.rootItemId).toBe(ROOT_ID);
  });

  it('returns an actionable error on invalid JSON or profiles with no weapon builds', () => {
    const badJson = parseWeaponBuilds('{ not valid json');
    expect(badJson.ok).toBe(false);

    const emptyProfile = parseWeaponBuilds(
      JSON.stringify({ userbuilds: { weaponBuilds: [] } }),
    );
    expect(emptyProfile.ok).toBe(false);
  });

  it('skips broken builds with warnings while keeping valid builds', () => {
    const mixedProfile = JSON.stringify({
      userbuilds: {
        weaponBuilds: [
          { Id: 'bad', Name: 'Broken Build', Root: 'missing_root', Items: [] },
          {
            Id: '6600000000000000000000dd',
            Name: 'Valid M4',
            Root: ROOT_ID,
            Items: [{ _id: ROOT_ID, _tpl: M4_TPL }],
          },
        ],
      },
    });

    const result = parseWeaponBuilds(mixedProfile);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.builds).toHaveLength(1);
    expect(result.builds[0]?.name).toBe('Valid M4');
    expect(result.warnings.length).toBeGreaterThan(0);
  });

  it('rejects oversized ASCII and multi-byte UTF-8 inputs before JSON.parse', () => {
    const oversized = JSON.stringify({
      Id: '6600000000000000000000ee',
      Name: 'A'.repeat(2048),
      Root: ROOT_ID,
      Items: [{ _id: ROOT_ID, _tpl: M4_TPL }],
    });

    const asciiResult = parseWeaponBuilds(oversized, { maxBytes: 1024 });
    expect(asciiResult.ok).toBe(false);
    if (!asciiResult.ok) {
      expect(asciiResult.error).toMatch(/larger than/i);
    }

    // 400 UTF-16 code units of 3-byte UTF-8 chars = 1,200 bytes > 1,024 byte cap
    const multibyteOversized = JSON.stringify({
      Id: '6600000000000000000000ef',
      Name: 'あ'.repeat(400),
      Root: ROOT_ID,
      Items: [{ _id: ROOT_ID, _tpl: M4_TPL }],
    });
    expect(multibyteOversized.length).toBeLessThan(1024);

    const utf8Result = parseWeaponBuilds(multibyteOversized, { maxBytes: 1024 });
    expect(utf8Result.ok).toBe(false);
    if (!utf8Result.ok) {
      expect(utf8Result.error).toMatch(/larger than/i);
    }
  });

  it('extracts equipped PMC weapons (excluding Scabbard), nested stash/case/hideout weapons, and custom modded weapons while rejecting armor/rigs/loose parts', () => {
    const AK74N_TPL = '5644bd2b4bdc2d3b4c8b4572';
    const PISTOL_TPL = '5448bd6b4bdc2dfc2f8b4569';
    const KNIFE_TPL = '54491bb74bdc2d09088b4567';
    const CASE_TPL = '59fb023c86f7746d0d4b423c';
    const ARMOR_TPL = '69aa00000000000000000001';
    const HELMET_TPL = '69aa00000000000000000002';
    const RIG_TPL = '69aa00000000000000000003';
    const LOOSE_UPPER_TPL = '69aa00000000000000000004';
    const LOOSE_BARREL_TPL = '69aa00000000000000000005';
    const SIGNAL_PISTOL_TPL = '620109578d82e67e7911abf2';
    const VANILLA_STOCK_TPL = '55d4ae6c4bdc2d8b2f8b456e';
    const CUSTOM_GUN_TPL = '69ff11112222333344445555';
    const MAG_TPL = '55d4887d4bdc2d962f8b4570';
    const AMMO_TPL = '54527a984bdc2d4e668b4567';

    const profile = {
      userbuilds: { weaponBuilds: [] },
      characters: {
        pmc: {
          Inventory: {
            equipment: 'equip_root',
            stash: 'stash_root',
            hideoutAreaStashes: { '24': 'weapon_stand_root' },
            items: [
              { _id: 'equip_root', _tpl: '55d7217a4bdc2d86028b456d' },
              { _id: 'stash_root', _tpl: '5811ce772459770e9e5f9532' },
              { _id: 'weapon_stand_root', _tpl: '64381b582bb1c5dedd0fc925' },
              // Equipped primary with chambered round + mag + cartridges
              {
                _id: 'eq_primary',
                _tpl: M4_TPL,
                parentId: 'equip_root',
                slotId: 'FirstPrimaryWeapon',
                upd: { Repairable: { Durability: 95 }, Tag: { Name: 'Main' } },
              },
              {
                _id: 'eq_primary_mag',
                _tpl: MAG_TPL,
                parentId: 'eq_primary',
                slotId: 'mod_magazine',
              },
              {
                _id: 'eq_primary_cart',
                _tpl: AMMO_TPL,
                parentId: 'eq_primary_mag',
                slotId: 'cartridges',
              },
              {
                _id: 'eq_primary_chamber',
                _tpl: AMMO_TPL,
                parentId: 'eq_primary',
                slotId: 'patron_in_weapon',
              },
              // Equipped holster pistol
              {
                _id: 'eq_holster',
                _tpl: PISTOL_TPL,
                parentId: 'equip_root',
                slotId: 'Holster',
              },
              // Equipped melee knife -> MUST be excluded
              {
                _id: 'eq_knife',
                _tpl: KNIFE_TPL,
                parentId: 'equip_root',
                slotId: 'Scabbard',
              },
              // Bare vanilla AK-74N directly in stash
              {
                _id: 'stash_ak_1',
                _tpl: AK74N_TPL,
                parentId: 'stash_root',
                slotId: 'hideout',
                location: { x: 0, y: 0, r: 0 },
              },
              // Second AK-74N nested inside a weapon case in stash
              {
                _id: 'weapon_case',
                _tpl: CASE_TPL,
                parentId: 'stash_root',
                slotId: 'hideout',
              },
              {
                _id: 'stash_ak_2',
                _tpl: AK74N_TPL,
                parentId: 'weapon_case',
                slotId: 'main',
              },
              // Weapon on hideout weapon stand
              {
                _id: 'stand_m4',
                _tpl: M4_TPL,
                parentId: 'weapon_stand_root',
                slotId: 'main',
              },
              // Custom modded weapon (unknown _tpl) detected via structural heuristic
              {
                _id: 'custom_gun_1',
                _tpl: CUSTOM_GUN_TPL,
                parentId: 'stash_root',
                slotId: 'hideout',
              },
              {
                _id: 'custom_gun_grip',
                _tpl: '69ff00000000000000000099',
                parentId: 'custom_gun_1',
                slotId: 'mod_pistol_grip',
              },
              {
                _id: 'custom_gun_rec',
                _tpl: '69ff00000000000000000098',
                parentId: 'custom_gun_1',
                slotId: 'mod_reciever',
              },
              {
                _id: 'custom_gun_barrel',
                _tpl: BARREL_TPL,
                parentId: 'custom_gun_rec',
                slotId: 'mod_barrel',
              },
              // False-positive traps in stash: armor, helmet, rig with mag, loose upper, loose barrel
              { _id: 'armor_vest', _tpl: ARMOR_TPL, parentId: 'stash_root', slotId: 'hideout' },
              {
                _id: 'armor_plate',
                _tpl: '69aa00000000000000000010',
                parentId: 'armor_vest',
                slotId: 'Front_plate',
              },
              { _id: 'helmet_1', _tpl: HELMET_TPL, parentId: 'stash_root', slotId: 'hideout' },
              {
                _id: 'helmet_nvg',
                _tpl: '69aa00000000000000000011',
                parentId: 'helmet_1',
                slotId: 'mod_nvg',
              },
              {
                _id: 'helmet_mount',
                _tpl: '69aa00000000000000000012',
                parentId: 'helmet_1',
                slotId: 'mod_mount',
              },
              { _id: 'rig_1', _tpl: RIG_TPL, parentId: 'stash_root', slotId: 'hideout' },
              { _id: 'rig_mag', _tpl: MAG_TPL, parentId: 'rig_1', slotId: '1' },
              { _id: 'rig_ammo', _tpl: AMMO_TPL, parentId: 'rig_mag', slotId: 'cartridges' },
              {
                _id: 'loose_upper',
                _tpl: LOOSE_UPPER_TPL,
                parentId: 'stash_root',
                slotId: 'hideout',
              },
              {
                _id: 'loose_upper_barrel',
                _tpl: BARREL_TPL,
                parentId: 'loose_upper',
                slotId: 'mod_barrel',
              },
              {
                _id: 'loose_barrel',
                _tpl: LOOSE_BARREL_TPL,
                parentId: 'stash_root',
                slotId: 'hideout',
              },
              {
                _id: 'loose_barrel_gas',
                _tpl: '5ae30e795acfc408fb139a0b',
                parentId: 'loose_barrel',
                slotId: 'mod_gas_block',
              },
              {
                _id: 'loose_barrel_muzzle',
                _tpl: '5649aa744bdc2ded0b8b457e',
                parentId: 'loose_barrel',
                slotId: 'mod_muzzle',
              },
              // Loaded vanilla specialSlot signal pistol and loose vanilla stock with pistol grip -> MUST be excluded
              {
                _id: 'special_flare_gun',
                _tpl: SIGNAL_PISTOL_TPL,
                parentId: 'stash_root',
                slotId: 'hideout',
              },
              {
                _id: 'special_flare_round',
                _tpl: AMMO_TPL,
                parentId: 'special_flare_gun',
                slotId: 'patron_in_weapon',
              },
              {
                _id: 'loose_vanilla_chassis',
                _tpl: VANILLA_STOCK_TPL,
                parentId: 'stash_root',
                slotId: 'hideout',
              },
              {
                _id: 'loose_vanilla_chassis_grip',
                _tpl: '55d4b9964bdc2d1d4e8b456e',
                parentId: 'loose_vanilla_chassis',
                slotId: 'mod_pistol_grip',
              },
            ],
          },
        },
      },
    };

    const result = parseWeaponBuilds(JSON.stringify(profile));
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.sourceFormat).toBe('spt-profile');
    expect(result.builds).toHaveLength(6);

    const byRoot = new Map(result.builds.map((b) => [b.rootItemId, b]));
    expect(byRoot.get('eq_primary')?.origin).toBe('equipped');
    expect(byRoot.get('eq_primary')?.name).toBe('M4A1 (Primary)');
    expect(byRoot.get('eq_primary')?.items).toHaveLength(4);

    expect(byRoot.get('eq_holster')?.origin).toBe('equipped');
    expect(byRoot.get('eq_holster')?.name).toMatch(/\(Holster\)$/);

    expect(byRoot.get('stash_ak_1')?.origin).toBe('stash');
    expect(byRoot.get('stash_ak_1')?.name).toBe('AK-74N (Stash #1)');
    expect(byRoot.get('stash_ak_2')?.origin).toBe('stash');
    expect(byRoot.get('stash_ak_2')?.name).toBe('AK-74N (Stash #2)');

    expect(byRoot.get('stand_m4')?.origin).toBe('stash');
    expect(byRoot.get('stand_m4')?.name).toBe('M4A1 (Hideout)');

    expect(byRoot.get('custom_gun_1')?.origin).toBe('stash');
    expect(byRoot.get('custom_gun_1')?.items).toHaveLength(4);

    // Ensure none of the false-positive traps were extracted
    expect(byRoot.has('eq_knife')).toBe(false);
    expect(byRoot.has('armor_vest')).toBe(false);
    expect(byRoot.has('helmet_1')).toBe(false);
    expect(byRoot.has('rig_1')).toBe(false);
    expect(byRoot.has('loose_upper')).toBe(false);
    expect(byRoot.has('loose_barrel')).toBe(false);
    expect(byRoot.has('special_flare_gun')).toBe(false);
    expect(byRoot.has('loose_vanilla_chassis')).toBe(false);
  });

  it('notes detected equipmentBuilds and magazineBuilds in empty-state error when profile has no weapons', () => {
    const emptyWithOtherBuilds = JSON.stringify({
      userbuilds: {
        weaponBuilds: [],
        equipmentBuilds: [{ Id: 'eq1', Name: 'Factory Kit', Items: [] }],
        magazineBuilds: [
          { Id: 'mag1', Name: 'M855A1 Mix', Items: [] },
          { Id: 'mag2', Name: 'BP Mix', Items: [] },
        ],
      },
      characters: { pmc: { Inventory: { equipment: 'e', stash: 's', items: [] } } },
    });

    const result = parseWeaponBuilds(emptyWithOtherBuilds);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toMatch(/1 equipment build/i);
      expect(result.error).toMatch(/2 magazine builds/i);
    }
  });

  it('exports extracted stash and equipped weapons cleanly to both ItemPresets and Trader Assort with stash metadata and ammo stripped', () => {
    const MAG_TPL = '55d4887d4bdc2d962f8b4570';
    const AMMO_TPL = '54527a984bdc2d4e668b4567';

    const profileJson = JSON.stringify({
      userbuilds: {
        weaponBuilds: [
          {
            Id: '6600000000000000000000aa',
            Name: 'Saved M4',
            Root: ROOT_ID,
            Items: [{ _id: ROOT_ID, _tpl: M4_TPL }],
          },
        ],
      },
      characters: {
        pmc: {
          Inventory: {
            equipment: 'equip_id',
            stash: 'stash_id',
            items: [
              { _id: 'equip_id', _tpl: '55d7217a4bdc2d86028b456d' },
              {
                _id: 'sec_weapon',
                _tpl: M4_TPL,
                parentId: 'equip_id',
                slotId: 'SecondPrimaryWeapon',
                location: { x: 0, y: 0, r: 0 },
                upd: {
                  Repairable: { MaxDurability: 100, Durability: 88 },
                  SpawnedInSession: true,
                  Tag: { Name: 'Raid Gun' },
                },
              },
              { _id: 'sec_mag', _tpl: MAG_TPL, parentId: 'sec_weapon', slotId: 'mod_magazine' },
              { _id: 'sec_ammo', _tpl: AMMO_TPL, parentId: 'sec_mag', slotId: 'cartridges' },
              {
                _id: 'sec_chamber',
                _tpl: AMMO_TPL,
                parentId: 'sec_weapon',
                slotId: 'patron_in_weapon',
              },
              { _id: 'sec_camora', _tpl: AMMO_TPL, parentId: 'sec_mag', slotId: 'camora_000' },
            ],
          },
        },
      },
    });

    const parsed = parseWeaponBuilds(profileJson);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.builds).toHaveLength(2);
    expect(parsed.builds[0]?.origin).toBe('saved');
    expect(parsed.builds[1]?.origin).toBe('equipped');
    expect(parsed.builds[1]?.name).toBe('M4A1 (Secondary)');

    // When both saved and inventory weapons exist, saved builds start selected and inventory weapons start unselected
    const initial = createInitialConfigs(parsed.builds);
    expect(initial[0]?.selected).toBe(true);
    expect(initial[1]?.selected).toBe(false);

    const allSelected = initial.map((cfg) => ({ ...cfg, selected: true }));

    // ItemPresets export: strips root parentId, slotId, location, stash upd, and all 3 ammo slot families
    const presetsOut = convertBuildsToPresets(parsed.builds, allSelected);
    expect(presetsOut.errors).toHaveLength(0);
    expect(presetsOut.warnings).toHaveLength(0);
    const secPresetId = allSelected[1]?.presetId ?? '';
    const secPreset = presetsOut.itemPresets[secPresetId];
    expect(secPreset?._items).toHaveLength(2);
    expect(secPreset?._items[0]?.parentId).toBeUndefined();
    expect(secPreset?._items[0]?.slotId).toBeUndefined();
    expect(secPreset?._items[0]?.upd).toBeUndefined();
    expect(secPreset?._items[0] !== undefined && 'location' in secPreset._items[0]).toBe(false);

    // Trader Assort export: emits hideout root + stock upd + stripped ammo
    const assortOut = convertBuildsToAssort(
      parsed.builds,
      allSelected,
      createDefaultAssortOptions(),
    );
    expect(assortOut.errors).toHaveLength(0);
    expect(assortOut.warnings).toHaveLength(0);
    expect(assortOut.exportedCount).toBe(2);
    const roots = assortOut.assort.items.filter((i) => i.parentId === 'hideout');
    expect(roots).toHaveLength(2);
    // 1 item for Saved M4 + 2 items for Secondary M4 (root + mag, ammo stripped)
    expect(assortOut.assort.items).toHaveLength(3);
  });

  it('uses custom item name overlay for equipped/stash default names and detects stripped custom weapons when customWeaponTpls is provided', () => {
    const CUSTOM_RIFLE_TPL = '69cc00001111222233330001';
    const CUSTOM_STRIPPED_TPL = '69cc00001111222233330002';
    const CUSTOM_LOOSE_PART_TPL = '69cc00001111222233330003';

    const profileJson = JSON.stringify({
      userbuilds: { weaponBuilds: [] },
      characters: {
        pmc: {
          Inventory: {
            equipment: 'equip_root',
            stash: 'stash_root',
            items: [
              { _id: 'equip_root', _tpl: '55d7217a4bdc2d86028b456d' },
              { _id: 'stash_root', _tpl: '5811ce772459770e9e5f9532' },
              // Equipped custom weapon
              {
                _id: 'eq_custom',
                _tpl: CUSTOM_RIFLE_TPL,
                parentId: 'equip_root',
                slotId: 'FirstPrimaryWeapon',
              },
              // Stripped (0-attachment) custom weapon placed BEFORE the modded stash gun
              {
                _id: 'stash_stripped_custom',
                _tpl: CUSTOM_STRIPPED_TPL,
                parentId: 'stash_root',
                slotId: 'hideout',
              },
              // Two custom modded weapons in stash sharing the same _tpl
              {
                _id: 'stash_custom_1',
                _tpl: CUSTOM_RIFLE_TPL,
                parentId: 'stash_root',
                slotId: 'hideout',
              },
              {
                _id: 'stash_custom_1_grip',
                _tpl: CUSTOM_LOOSE_PART_TPL,
                parentId: 'stash_custom_1',
                slotId: 'mod_pistol_grip',
              },
              {
                _id: 'stash_custom_2',
                _tpl: CUSTOM_RIFLE_TPL,
                parentId: 'stash_root',
                slotId: 'hideout',
              },
              {
                _id: 'stash_custom_2_grip',
                _tpl: CUSTOM_LOOSE_PART_TPL,
                parentId: 'stash_custom_2',
                slotId: 'mod_pistol_grip',
              },
              // Loose custom non-weapon attachment in stash -> must never be matched as a weapon
              {
                _id: 'stash_loose_part',
                _tpl: CUSTOM_LOOSE_PART_TPL,
                parentId: 'stash_root',
                slotId: 'hideout',
              },
            ],
          },
        },
      },
    });

    // Without custom overlay / weaponTpls: stripped custom weapon is NOT matched, and names use raw IDs
    const withoutOverlay = parseWeaponBuilds(profileJson);
    expect(withoutOverlay.ok).toBe(true);
    if (!withoutOverlay.ok) return;
    expect(withoutOverlay.builds).toHaveLength(3);
    const byRootPlain = new Map(withoutOverlay.builds.map((b) => [b.rootItemId, b]));
    expect(byRootPlain.has('stash_stripped_custom')).toBe(false);
    expect(byRootPlain.get('eq_custom')?.name).toBe(`${CUSTOM_RIFLE_TPL} (Primary)`);
    expect(byRootPlain.get('stash_custom_1')?.name).toBe(`${CUSTOM_RIFLE_TPL} (Stash #1)`);

    // With overlay + customWeaponTpls: stripped custom weapon matches, default names use overlay, and existing sourceKeys stay stable
    const withOverlay = parseWeaponBuilds(profileJson, {
      customItemNames: {
        [CUSTOM_RIFLE_TPL]: 'MK18 Mod 1',
        [CUSTOM_STRIPPED_TPL]: 'Custom 2011',
        [CUSTOM_LOOSE_PART_TPL]: 'Custom Grip',
      },
      customWeaponTpls: [CUSTOM_RIFLE_TPL, CUSTOM_STRIPPED_TPL],
    });
    expect(withOverlay.ok).toBe(true);
    if (!withOverlay.ok) return;

    expect(withOverlay.builds).toHaveLength(4);
    const byRootOverlay = new Map(withOverlay.builds.map((b) => [b.rootItemId, b]));
    expect(byRootOverlay.get('eq_custom')?.name).toBe('MK18 Mod 1 (Primary)');
    expect(byRootOverlay.get('stash_stripped_custom')?.name).toBe('Custom 2011 (Stash)');
    expect(byRootOverlay.get('stash_stripped_custom')?.origin).toBe('stash');
    expect(byRootOverlay.get('stash_custom_1')?.name).toBe('MK18 Mod 1 (Stash #1)');
    expect(byRootOverlay.get('stash_custom_2')?.name).toBe('MK18 Mod 1 (Stash #2)');
    expect(byRootOverlay.has('stash_loose_part')).toBe(false);

    // Existing stash build sourceKey must remain stable even when a stripped weapon is inserted earlier
    expect(byRootOverlay.get('stash_custom_1')?.sourceKey).toBe(
      byRootPlain.get('stash_custom_1')?.sourceKey,
    );
  });

  it('handles stripped custom weapons across case/hideout/equipped slots, disambiguates distinct custom _tpls sharing a name, excludes custom Scabbard melee, and exports all 4 formats cleanly', () => {
    const CUSTOM_PRIMARY_TPL = '69cd00001111222233330001';
    const CUSTOM_SECONDARY_TPL = '69cd00001111222233330002';
    const CUSTOM_HOLSTER_TPL = '69cd00001111222233330003';
    const CUSTOM_KNIFE_TPL = '69cd00001111222233330004';
    const CUSTOM_CASE_GUN_A = '69cd00001111222233330005';
    const CUSTOM_CASE_GUN_B = '69cd00001111222233330006';
    const CUSTOM_HIDEOUT_GUN = '69cd00001111222233330007';
    const CASE_TPL = '59fb023c86f7746d0d4b423c';

    const profileJson = JSON.stringify({
      userbuilds: { weaponBuilds: [] },
      characters: {
        pmc: {
          Inventory: {
            equipment: 'equip_root',
            stash: 'stash_root',
            hideoutAreaStashes: { '24': 'weapon_stand_root' },
            items: [
              { _id: 'equip_root', _tpl: '55d7217a4bdc2d86028b456d' },
              { _id: 'stash_root', _tpl: '5811ce772459770e9e5f9532' },
              { _id: 'weapon_stand_root', _tpl: '64381b582bb1c5dedd0fc925' },
              { _id: 'weapon_case', _tpl: CASE_TPL, parentId: 'stash_root', slotId: 'hideout' },
              // Equipped custom weapons + custom Scabbard knife (must be excluded)
              {
                _id: 'eq_1',
                _tpl: CUSTOM_PRIMARY_TPL,
                parentId: 'equip_root',
                slotId: 'FirstPrimaryWeapon',
              },
              {
                _id: 'eq_2',
                _tpl: CUSTOM_SECONDARY_TPL,
                parentId: 'equip_root',
                slotId: 'SecondPrimaryWeapon',
              },
              {
                _id: 'eq_3',
                _tpl: CUSTOM_HOLSTER_TPL,
                parentId: 'equip_root',
                slotId: 'Holster',
              },
              {
                _id: 'eq_knife_custom',
                _tpl: CUSTOM_KNIFE_TPL,
                parentId: 'equip_root',
                slotId: 'Scabbard',
              },
              // Two stripped custom weapons with DIFFERENT _tpls resolving to the same overlay name in a case
              {
                _id: 'case_gun_a',
                _tpl: CUSTOM_CASE_GUN_A,
                parentId: 'weapon_case',
                slotId: 'main',
              },
              {
                _id: 'case_gun_b',
                _tpl: CUSTOM_CASE_GUN_B,
                parentId: 'weapon_case',
                slotId: 'main',
              },
              // Stripped custom weapon on hideout weapon stand
              {
                _id: 'hideout_gun',
                _tpl: CUSTOM_HIDEOUT_GUN,
                parentId: 'weapon_stand_root',
                slotId: 'main',
              },
            ],
          },
        },
      },
    });

    const parsed = parseWeaponBuilds(profileJson, {
      customItemNames: {
        [CUSTOM_PRIMARY_TPL]: 'Custom Scar',
        [CUSTOM_SECONDARY_TPL]: 'Custom MP7',
        [CUSTOM_HOLSTER_TPL]: 'Custom Glock',
        [CUSTOM_KNIFE_TPL]: 'Custom Karambit',
        [CUSTOM_CASE_GUN_A]: 'Shared AR',
        [CUSTOM_CASE_GUN_B]: 'Shared AR',
        [CUSTOM_HIDEOUT_GUN]: 'Display DMR',
      },
      customWeaponTpls: [
        CUSTOM_CASE_GUN_A,
        CUSTOM_CASE_GUN_B,
        CUSTOM_HIDEOUT_GUN,
        CUSTOM_KNIFE_TPL,
      ],
    });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.builds).toHaveLength(6);
    const byRoot = new Map(parsed.builds.map((b) => [b.rootItemId, b]));
    expect(byRoot.get('eq_1')?.name).toBe('Custom Scar (Primary)');
    expect(byRoot.get('eq_2')?.name).toBe('Custom MP7 (Secondary)');
    expect(byRoot.get('eq_3')?.name).toBe('Custom Glock (Holster)');
    expect(byRoot.has('eq_knife_custom')).toBe(false);
    expect(byRoot.get('case_gun_a')?.name).toBe('Shared AR (Stash #1)');
    expect(byRoot.get('case_gun_b')?.name).toBe('Shared AR (Stash #2)');
    expect(byRoot.get('hideout_gun')?.name).toBe('Display DMR (Hideout)');

    // Export all 6 inventory weapons through all 4 exporters cleanly
    const configs = createInitialConfigs(parsed.builds);
    expect(configs.every((cfg) => cfg.selected)).toBe(true);

    const presets = convertBuildsToPresets(parsed.builds, configs);
    expect(presets.errors).toHaveLength(0);
    expect(presets.exportedCount).toBe(6);
    expect(Object.values(presets.locales)).toContain('Display DMR (Hideout)');

    const assort = convertBuildsToAssort(parsed.builds, configs, createDefaultAssortOptions());
    expect(assort.errors).toHaveLength(0);
    expect(assort.exportedCount).toBe(6);

    const quests = convertBuildsToQuestRewards(
      parsed.builds,
      configs,
      createDefaultQuestRewardOptions(),
    );
    expect(quests.errors).toHaveLength(0);
    expect(quests.exportedCount).toBe(6);

    const weaponBuilds = convertBuildsToWeaponBuilds(
      parsed.builds,
      configs,
      createDefaultWeaponBuildOptions(),
    );
    expect(weaponBuilds.errors).toHaveLength(0);
    expect(weaponBuilds.exportedCount).toBe(6);
  });
});
