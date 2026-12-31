import { describe, expect, it } from 'vitest';
import {
  collectCustomDependencies,
  isKnownWeaponTpl,
  parseModLocaleJson,
  resolveItemNameWithOverlay,
  stripJsonc,
} from '../src/core/itemNames';
import { formatSlotLabel } from '../src/core/slotLabels';
import type { ParsedWeaponBuild } from '../src/core/types';

const M4_TPL = '5447a9cd4bdc2dbd208b4567';
const CUSTOM_PART_A = '69ff11112222333344445555';
const CUSTOM_PART_B = '69ff11112222333344446666';

describe('formatSlotLabel', () => {
  it('maps common EFT internal slot IDs to readable labels and falls back cleanly for unknown slots', () => {
    expect(formatSlotLabel('mod_reciever')).toBe('Receiver');
    expect(formatSlotLabel('mod_pistol_grip')).toBe('Pistol Grip');
    expect(formatSlotLabel('mod_charge')).toBe('Charging Handle');
    expect(formatSlotLabel('mod_stock_000')).toBe('Stock');
    expect(formatSlotLabel('mod_tactical_002')).toBe('Tactical');
    expect(formatSlotLabel('patron_in_weapon_000')).toBe('Chamber');
    expect(formatSlotLabel('cartridges')).toBe('Mag Ammo');
    expect(formatSlotLabel('camora_003')).toBe('Cylinder');
    expect(formatSlotLabel('custom_unknown_slot')).toBe('custom_unknown_slot');
    // Prototype-property keys must never return Object.prototype or Function
    expect(formatSlotLabel('__proto__')).toBe('__proto__');
    expect(formatSlotLabel('constructor')).toBe('constructor');
  });
});

describe('parseModLocaleJson', () => {
  it('parses SPT ShortName/Name locale keys (preferring ShortName) and plain 24-hex maps', () => {
    const parsed = parseModLocaleJson(
      JSON.stringify({
        [`${CUSTOM_PART_A} Name`]: 'Custom Full Rifle Name',
        [`${CUSTOM_PART_A} ShortName`]: 'Custom A',
        [`${CUSTOM_PART_B} Name`]: 'Custom Part B Full',
        '69ff11112222333344447777': 'Plain Key Part',
        [`${CUSTOM_PART_A} Description`]: 'Ignored lore text',
        'not-a-mongo-id ShortName': 'Ignored',
      }),
    );

    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.count).toBe(3);
    expect(parsed.map[CUSTOM_PART_A]).toBe('Custom A');
    expect(parsed.map[CUSTOM_PART_B]).toBe('Custom Part B Full');
    expect(parsed.map['69ff11112222333344447777']).toBe('Plain Key Part');
  });

  it('rejects invalid JSON or locale files with zero valid 24-hex entries', () => {
    expect(parseModLocaleJson('{ bad json').ok).toBe(false);
    expect(parseModLocaleJson('[]').ok).toBe(false);
    expect(parseModLocaleJson(JSON.stringify({ hello: 'world' })).ok).toBe(false);
  });

  it('strips JSONC comments, UTF-8 BOM, and trailing commas while preserving strings and failing on malformed syntax', () => {
    const jsonc = `\uFEFF{
      // Line comment with "quotes"
      "${CUSTOM_PART_A} ShortName": "Mk16 // Not a comment",
      /* Block comment
         spanning multiple lines */
      "${CUSTOM_PART_B} Name": "Grip /* literal */, }",
      "69ff11112222333344447777": "Escaped \\"quote\\" \\\\ end", // trailing comment
    }`;

    const stripped = stripJsonc(jsonc);
    expect(() => {
      JSON.parse(stripped);
    }).not.toThrow();

    const parsed = parseModLocaleJson(jsonc);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.count).toBe(3);
    expect(parsed.map[CUSTOM_PART_A]).toBe('Mk16 // Not a comment');
    expect(parsed.map[CUSTOM_PART_B]).toBe('Grip /* literal */, }');
    expect(parsed.map['69ff11112222333344447777']).toBe('Escaped "quote" \\ end');
    expect(parsed.weaponTpls).toEqual([]);

    // Unterminated block comment, double trailing commas, and bare comma-only containers must fail JSON parsing
    expect(parseModLocaleJson(`{ "${CUSTOM_PART_A}": "Test" /* unterminated`).ok).toBe(false);
    expect(parseModLocaleJson(`{ "${CUSTOM_PART_A}": "Test", , }`).ok).toBe(false);
    expect(() => {
      JSON.parse(stripJsonc('{,}'));
    }).toThrow();
    expect(() => {
      JSON.parse(stripJsonc('[,]'));
    }).toThrow();
  });

  it('parses .sptids v1 and legacy entries, preferring shortName and collecting firearm parentId weapons', () => {
    const CUSTOM_RIFLE = '69aa00001111222233330001';
    const CUSTOM_REVOLVER = '69aa00001111222233330002';
    const CUSTOM_GRIP = '69aa00001111222233330003';
    const CUSTOM_FLARE = '69aa00001111222233330004';
    const LEGACY_PART = '69aa00001111222233330005';

    const sptidsJsonc = `{
      // .sptids v1 with schemaVersion and mixed legacy/v1 values
      "schemaVersion": 1,
      "${CUSTOM_RIFLE}": {
        "name": "Custom MK18 Mod 1 5.56x45",
        "shortName": "MK18 Mod 1",
        "kind": "item",
        "description": "Custom rifle lore ignored",
        "parentId": "5447b5f14bdc2d61278b4567"
      },
      "${CUSTOM_REVOLVER}": {
        "name": "Custom .357 Revolver",
        "shortName": "   ",
        "kind": "item",
        "parentId": "617f1ef5e8b54b0998387733"
      },
      "${CUSTOM_GRIP}": {
        "name": "Ergo Custom Grip",
        "kind": "item",
        "parentId": "55818a684bdc2ddd698b456d"
      },
      "${CUSTOM_FLARE}": {
        "name": "Custom Signal Pistol",
        "shortName": "Flare",
        "parentId": "5447bee84bdc2dc3278b4569"
      },
      "${LEGACY_PART}": "Legacy Flat Name",
    }`;

    const parsed = parseModLocaleJson(sptidsJsonc);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.count).toBe(5);
    expect(parsed.map[CUSTOM_RIFLE]).toBe('MK18 Mod 1');
    expect(parsed.map[CUSTOM_REVOLVER]).toBe('Custom .357 Revolver');
    expect(parsed.map[CUSTOM_GRIP]).toBe('Ergo Custom Grip');
    expect(parsed.map[CUSTOM_FLARE]).toBe('Flare');
    expect(parsed.map[LEGACY_PART]).toBe('Legacy Flat Name');
    // Only firearm nodes under 5422acb9af1c889c16000029 (excluding SpecialWeapon flare guns & attachments)
    expect(parsed.weaponTpls).toEqual([CUSTOM_RIFLE, CUSTOM_REVOLVER]);
  });

  it('parses WTT CustomItems JSON with locales.en / newName and collects cloned & firearm-parent custom weapons', () => {
    const WTT_M4_CLONE = '69bb00001111222233330001';
    const WTT_CHAIN_CLONE = '69bb00001111222233330002';
    const WTT_NEWNAME_PISTOL = '69bb00001111222233330003';
    const WTT_NON_WEAPON = '69bb00001111222233330004';
    const WTT_NAMELESS_WEAPON = '69bb00001111222233330005';

    const wttJson = `{
      "${WTT_M4_CLONE}": {
        "itemTplToClone": "${M4_TPL}",
        "newName": "internal_m4_clone",
        "locales": {
          "en": {
            "name": "WTT M4A1 Block III Full",
            "shortName": "M4 Block III",
            "description": "Ignored"
          }
        }
      },
      "${WTT_CHAIN_CLONE}": {
        "itemTplToClone": "${WTT_M4_CLONE}",
        "locales": {
          "en": {
            "name": "WTT M4A1 FDE Full"
          }
        },
        "newName": "internal_m4_fde"
      },
      "${WTT_NEWNAME_PISTOL}": {
        "parentId": "5447b5cf4bdc2d65278b4567",
        "newName": "Custom 2011"
      },
      "${WTT_NON_WEAPON}": {
        "itemTplToClone": "55d4b9964bdc2d1d4e8b456e",
        "locales": {
          "en": {
            "shortName": "Custom Grip"
          }
        }
      }
    }`;

    const parsed = parseModLocaleJson(wttJson);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.count).toBe(4);
    expect(parsed.map[WTT_M4_CLONE]).toBe('M4 Block III');
    expect(parsed.map[WTT_CHAIN_CLONE]).toBe('WTT M4A1 FDE Full');
    expect(parsed.map[WTT_NEWNAME_PISTOL]).toBe('Custom 2011');
    expect(parsed.map[WTT_NON_WEAPON]).toBe('Custom Grip');
    expect(parsed.weaponTpls).toEqual([WTT_M4_CLONE, WTT_CHAIN_CLONE, WTT_NEWNAME_PISTOL]);

    // WTT CustomItems file with weapon metadata only (names live in a separate en.json) still succeeds
    const weaponOnly = parseModLocaleJson(
      JSON.stringify({
        [WTT_NAMELESS_WEAPON]: {
          itemTplToClone: M4_TPL,
          overrideProperties: { Weight: 2.8 },
        },
      }),
    );
    expect(weaponOnly.ok).toBe(true);
    if (!weaponOnly.ok) return;
    expect(weaponOnly.count).toBe(0);
    expect(weaponOnly.weaponTpls).toEqual([WTT_NAMELESS_WEAPON]);

    expect(isKnownWeaponTpl(M4_TPL)).toBe(true);
    expect(isKnownWeaponTpl(WTT_M4_CLONE)).toBe(false);
    expect(isKnownWeaponTpl(WTT_M4_CLONE, new Set(parsed.weaponTpls))).toBe(true);

    // Cross-file chained itemTplToClone via options.knownWeaponTpls and wrapped .sptids entries container
    const CROSS_FILE_CLONE = '69bb00001111222233330006';
    const crossFile = parseModLocaleJson(
      JSON.stringify({
        schemaVersion: 1,
        entries: {
          [CROSS_FILE_CLONE]: {
            itemTplToClone: WTT_M4_CLONE,
            name: 'Cross-File M4 Variant',
            shortName: 'M4 Variant',
          },
        },
      }),
      { knownWeaponTpls: parsed.weaponTpls },
    );
    expect(crossFile.ok).toBe(true);
    if (!crossFile.ok) return;
    expect(crossFile.map[CROSS_FILE_CLONE]).toBe('M4 Variant');
    expect(crossFile.weaponTpls).toEqual([CROSS_FILE_CLONE]);
  });
});

describe('resolveItemNameWithOverlay & collectCustomDependencies', () => {
  it('layers custom mod locale names over bundled vanilla names while preserving isCustom=true on non-vanilla IDs', () => {
    const overlay = {
      [CUSTOM_PART_A]: 'Custom Handguard',
    };

    expect(resolveItemNameWithOverlay(M4_TPL, overlay)).toEqual({
      displayName: 'M4A1',
      isCustom: false,
    });
    expect(resolveItemNameWithOverlay(CUSTOM_PART_A, overlay)).toEqual({
      displayName: 'Custom Handguard',
      isCustom: true,
    });
    expect(resolveItemNameWithOverlay(CUSTOM_PART_B, overlay)).toEqual({
      displayName: CUSTOM_PART_B,
      isCustom: true,
    });
    // Prototype-property keys must not crash overlay lookup
    expect(resolveItemNameWithOverlay('constructor', overlay)).toEqual({
      displayName: 'constructor',
      isCustom: true,
    });
    expect(resolveItemNameWithOverlay('toString', overlay)).toEqual({
      displayName: 'toString',
      isCustom: true,
    });
  });

  it('collects a sorted deduplicated list of custom non-vanilla template IDs across selected builds', () => {
    const builds: readonly ParsedWeaponBuild[] = [
      {
        sourceKey: 'b1',
        originalId: '1',
        name: 'Build 1',
        rootItemId: 'r1',
        baseWeaponTpl: M4_TPL,
        items: [
          { _id: 'r1', _tpl: M4_TPL },
          { _id: 'p1', _tpl: CUSTOM_PART_B, parentId: 'r1', slotId: 'mod_handguard' },
          { _id: 'p2', _tpl: CUSTOM_PART_A, parentId: 'p1', slotId: 'mod_muzzle' },
        ],
      },
      {
        sourceKey: 'b2',
        originalId: '2',
        name: 'Build 2',
        rootItemId: 'r2',
        baseWeaponTpl: M4_TPL,
        items: [
          { _id: 'r2', _tpl: M4_TPL },
          { _id: 'p3', _tpl: CUSTOM_PART_A, parentId: 'r2', slotId: 'mod_handguard' },
        ],
      },
    ];

    const deps = collectCustomDependencies(builds, new Set(['b1', 'b2']), {
      [CUSTOM_PART_A]: 'Custom Muzzle',
    });

    expect(deps).toEqual([
      {
        tplId: CUSTOM_PART_A,
        displayName: 'Custom Muzzle',
        resolvedFromLocale: true,
        buildCount: 2,
      },
      {
        tplId: CUSTOM_PART_B,
        displayName: CUSTOM_PART_B,
        resolvedFromLocale: false,
        buildCount: 1,
      },
    ]);

    // Unselected builds are excluded when selectedKeys is provided
    const onlyB2 = collectCustomDependencies(builds, new Set(['b2']));
    expect(onlyB2.map((d) => d.tplId)).toEqual([CUSTOM_PART_A]);
  });
});
