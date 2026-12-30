import { describe, expect, it } from 'vitest';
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
});
