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

  it('parses legacy SPT ID Highlighter .sptids per-ID locale maps and top-level locale blocks with ParentID', () => {
    const LOCKPICK = '6622c28aed7e3bc72e301e22';
    const LEGACY_RIFLE = '662400eb756ca8948fe64fe8';
    const TOP_LOCALE_GUN = '662400eb756ca8948fe64fe9';
    const TOP_LOCALE_PART = '662400eb756ca8948fe64fea';

    // Exact shape used by real legacy .sptids files (e.g. SkillsExtended)
    const perIdLocaleMap = JSON.stringify({
      [LOCKPICK]: {
        en: {
          Name: 'Lockpick set',
          ShortName: 'Lockpick',
          Type: 'ITEM',
          Weight: 0.5,
          Description: 'Used for picking locks',
        },
      },
      [LEGACY_RIFLE]: {
        fr: {
          Name: 'Fusil Custom FR',
          ShortName: 'Fusil FR',
        },
        en: {
          Name: 'Custom Legacy Rifle',
          ShortName: 'Legacy AR',
          ParentID: '5447b5f14bdc2d61278b4567',
        },
      },
    });

    const parsedPerId = parseModLocaleJson(perIdLocaleMap);
    expect(parsedPerId.ok).toBe(true);
    if (!parsedPerId.ok) return;
    expect(parsedPerId.count).toBe(2);
    expect(parsedPerId.map[LOCKPICK]).toBe('Lockpick');
    expect(parsedPerId.map[LEGACY_RIFLE]).toBe('Legacy AR');
    expect(parsedPerId.weaponTpls).toEqual([LEGACY_RIFLE]);

    // Top-level locale-keyed legacy .sptids block (en takes precedence over other locales)
    const topLocaleBlock = JSON.stringify({
      ru: {
        [TOP_LOCALE_GUN]: { Name: 'Russian Name', ShortName: 'RU Gun' },
      },
      en: {
        [TOP_LOCALE_GUN]: {
          Name: 'English Full Gun',
          ShortName: 'EN Gun',
          ParentID: '5447b5cf4bdc2d65278b4567',
        },
        [`${TOP_LOCALE_PART} ShortName`]: 'EN Part',
      },
    });

    const parsedTopLocale = parseModLocaleJson(topLocaleBlock);
    expect(parsedTopLocale.ok).toBe(true);
    if (!parsedTopLocale.ok) return;
    expect(parsedTopLocale.count).toBe(2);
    expect(parsedTopLocale.map[TOP_LOCALE_GUN]).toBe('EN Gun');
    expect(parsedTopLocale.map[TOP_LOCALE_PART]).toBe('EN Part');
    expect(parsedTopLocale.weaponTpls).toEqual([TOP_LOCALE_GUN]);

    // English Name must beat non-English ShortName in top-level locale blocks, and en-US counts as English
    const EN_NAME_ONLY_ID = '662400eb756ca8948fe64feb';
    const EN_US_ID = '662400eb756ca8948fe64fec';
    const mixedLocalePrecedence = parseModLocaleJson(
      JSON.stringify({
        ru: {
          [EN_NAME_ONLY_ID]: { Name: 'RU Full', ShortName: 'RU Short' },
          [EN_US_ID]: { Name: 'RU Full 2', ShortName: 'RU Short 2' },
        },
        en: {
          [EN_NAME_ONLY_ID]: { Name: 'English Name Only' },
        },
        'en-US': {
          [EN_US_ID]: { Name: 'US English Full' },
        },
      }),
    );
    expect(mixedLocalePrecedence.ok).toBe(true);
    if (!mixedLocalePrecedence.ok) return;
    expect(mixedLocalePrecedence.map[EN_NAME_ONLY_ID]).toBe('English Name Only');
    expect(mixedLocalePrecedence.map[EN_US_ID]).toBe('US English Full');

    // WTT CustomItems with only non-English locales falls back to first available locale when newName is absent
    const WTT_RU_ONLY = '662400eb756ca8948fe64fed';
    const wttNonEn = parseModLocaleJson(
      JSON.stringify({
        [WTT_RU_ONLY]: {
          itemTplToClone: M4_TPL,
          locales: {
            ru: { name: 'RU Rifle Full', shortName: 'RU Rifle' },
          },
        },
      }),
    );
    expect(wttNonEn.ok).toBe(true);
    if (!wttNonEn.ok) return;
    expect(wttNonEn.map[WTT_RU_ONLY]).toBe('RU Rifle');
    expect(wttNonEn.weaponTpls).toEqual([WTT_RU_ONLY]);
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

  it('classifies every EFT firearm parent node under 5422acb9af1c889c16000029 and rejects non-firearm parents', () => {
    const firearmParents = [
      '5422acb9af1c889c16000029', // Weapon (root)
      '5447b5cf4bdc2d65278b4567', // Pistol
      '5447b5e04bdc2d62278b4567', // SMG
      '5447b5f14bdc2d61278b4567', // Assault rifle
      '5447b5fc4bdc2d87278b4567', // Assault carbine
      '5447b6094bdc2dc3278b4567', // Shotgun
      '5447b6194bdc2d67278b4567', // Marksman rifle
      '5447b6254bdc2dc3278b4568', // Sniper rifle
      '5447bed64bdc2d97278b4568', // Machinegun
      '5447bedf4bdc2d87278b4568', // Grenade launcher
      '617f1ef5e8b54b0998387733', // Revolver
    ];
    const nonFirearmParents = [
      '5447bee84bdc2dc3278b4569', // SpecialWeapon (flare gun)
      '5447e1d04bdc2dff2f8b4567', // Knife
      '543be6564bdc2df4348b4568', // ThrowWeap
      '5448e54d4bdc2dcc718b4568', // Armor
      '55818a104bdc2db9688b4569', // Handguard
      '55818ad54bdc2ddc698b4569', // Scope
    ];

    const payload: Record<string, { name: string; parentId: string }> = {};
    const expectedWeapons: string[] = [];

    firearmParents.forEach((parentId, index) => {
      const id = `69fa000000000000000000${String(index).padStart(2, '0')}`;
      payload[id] = { name: `Firearm ${index}`, parentId };
      expectedWeapons.push(id);
    });
    nonFirearmParents.forEach((parentId, index) => {
      const id = `69fb000000000000000000${String(index).padStart(2, '0')}`;
      payload[id] = { name: `NonFirearm ${index}`, parentId };
    });

    const parsed = parseModLocaleJson(JSON.stringify(payload));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.count).toBe(firearmParents.length + nonFirearmParents.length);
    expect(parsed.weaponTpls).toEqual(expectedWeapons);
  });

  it('handles C# PascalCase WTT fields, lowercase SPT locale suffixes, string locales.en, wrapped .sptids items/ids, CRLF/EOF comments, and large 2000-entry bundles', () => {
    const PASCAL_GUN = '69fc00001111222233330001';
    const STRING_LOCALE_GUN = '69fc00001111222233330002';
    const LOWER_LOCALE_PART = '69fc00001111222233330003';
    const WRAPPED_ITEMS_GUN = '69fc00001111222233330004';
    const WRAPPED_IDS_PART = '69fc00001111222233330005';

    const mixedJsonc =
      `{\r\n` +
      `  /* empty block comment */ /**/\r\n` +
      `  "${PASCAL_GUN}": {\r\n` +
      `    "ItemTplToClone": "${M4_TPL}",\r\n` +
      `    "NewName": "fallback_pascal",\r\n` +
      `    "Locales": { "EN": { "Name": "Pascal Full", "ShortName": "Pascal M4", }, },\r\n` +
      `  },\r\n` +
      `  "${STRING_LOCALE_GUN}": {\r\n` +
      `    "ParentId": "5447B5E04BDC2D62278B4567",\r\n` +
      `    "locales": { "En": "String En SMG" },\r\n` +
      `  },\r\n` +
      `  "${LOWER_LOCALE_PART} name": "Lowercase Full",\r\n` +
      `  "${LOWER_LOCALE_PART} shortName": "Lowercase Short",\r\n` +
      `  "items": {\r\n` +
      `    "${WRAPPED_ITEMS_GUN}": { "name": "Wrapped Sniper", "parentId": "5447b6254bdc2dc3278b4568", },\r\n` +
      `  },\r\n` +
      `  "ids": {\r\n` +
      `    "${WRAPPED_IDS_PART}": { "name": "Wrapped Trader", "kind": "trader", "description": "ignored" },\r\n` +
      `  },\r\n` +
      `} // trailing comment at EOF without newline`;

    const parsed = parseModLocaleJson(mixedJsonc);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.map[PASCAL_GUN]).toBe('Pascal M4');
    expect(parsed.map[STRING_LOCALE_GUN]).toBe('String En SMG');
    expect(parsed.map[LOWER_LOCALE_PART]).toBe('Lowercase Short');
    expect(parsed.map[WRAPPED_ITEMS_GUN]).toBe('Wrapped Sniper');
    expect(parsed.map[WRAPPED_IDS_PART]).toBe('Wrapped Trader');
    expect(parsed.weaponTpls).toEqual([PASCAL_GUN, STRING_LOCALE_GUN, WRAPPED_ITEMS_GUN]);

    // Scale smoke check: 2,000-entry JSONC file with comments & trailing commas
    const lines: string[] = ['{ // large mod pack'];
    for (let i = 0; i < 2000; i += 1) {
      const id = `69fd${String(i).padStart(20, '0')}`;
      if (i % 10 === 0) {
        lines.push(
          `  "${id}": { "itemTplToClone": "${M4_TPL}", "locales": { "en": { "shortName": "Gun ${i}" } } },`,
        );
      } else {
        lines.push(`  "${id} ShortName": "Part ${i}",`);
      }
    }
    lines.push('}');
    const largeParsed = parseModLocaleJson(lines.join('\n'));
    expect(largeParsed.ok).toBe(true);
    if (!largeParsed.ok) return;
    expect(largeParsed.count).toBe(2000);
    expect(largeParsed.weaponTpls).toHaveLength(200);
    expect(largeParsed.map['69fd00000000000000000000']).toBe('Gun 0');
    expect(largeParsed.map['69fd00000000000000001999']).toBe('Part 1999');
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
