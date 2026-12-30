import { describe, expect, it } from 'vitest';
import {
  collectCustomDependencies,
  parseModLocaleJson,
  resolveItemNameWithOverlay,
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
