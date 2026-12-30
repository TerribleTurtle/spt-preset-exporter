import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildItemNameMap,
  buildWeaponTemplateIds,
  syncItemNames,
  syncWeaponTemplates,
} from '../scripts/sync-item-names.mjs';

describe('buildItemNameMap', () => {
  it('extracts sorted lowercase 24-hex tpl -> shortName entries and skips non-shortName/invalid rows', () => {
    const result = buildItemNameMap({
      data: {
        '55D3632E4BDC2D972F8B4569 ShortName': 'M4A1 260mm',
        '5447a9cd4bdc2dbd208b4567 ShortName': 'M4A1',
        '5447a9cd4bdc2dbd208b4567 Name': 'Colt M4A1 5.56x45 assault rifle',
        '5447a9cd4bdc2dbd208b4567 Description': 'Long lore text must never be bundled',
        'not-a-mongo-id ShortName': 'Skip Me',
        '5447a9cd4bdc2dbd208b4568 ShortName': '   ',
      },
    });

    expect(result.processed).toBe(2);
    expect(result.skipped).toBe(4);
    expect(Object.keys(result.map)).toEqual([
      '5447a9cd4bdc2dbd208b4567',
      '55d3632e4bdc2d972f8b4569',
    ]);
    expect(result.map['5447a9cd4bdc2dbd208b4567']).toBe('M4A1');
  });

  it('throws loudly on malformed payloads', () => {
    expect(() => buildItemNameMap({})).toThrow(/missing data dictionary/i);
    expect(() => buildItemNameMap({ data: [] })).toThrow(/missing data dictionary/i);
  });
});

describe('buildWeaponTemplateIds', () => {
  it('extracts sorted lowercase 24-hex firearm template IDs and excludes presets, specialSlot flares, and non-guns', () => {
    const result = buildWeaponTemplateIds({
      data: {
        items: {
          '5644BD2B4BDC2D3B4C8B4572': {
            id: '5644BD2B4BDC2D3B4C8B4572',
            types: ['gun', 'wearable'],
          },
          '5447a9cd4bdc2dbd208b4567': {
            id: '5447a9cd4bdc2dbd208b4567',
            types: ['gun', 'wearable'],
          },
          '70726573657400000000006b': {
            id: '70726573657400000000006b',
            types: ['gun', 'preset'],
          },
          '62178be9d0050232da3485d9': {
            id: '62178be9d0050232da3485d9',
            types: ['gun', 'specialSlot'],
          },
          '54491bb74bdc2d09088b4567': {
            id: '54491bb74bdc2d09088b4567',
            types: ['wearable'],
          },
          'not-a-mongo-id': {
            id: 'not-a-mongo-id',
            types: ['gun'],
          },
        },
      },
    });

    expect(result.processed).toBe(2);
    expect(result.skipped).toBe(4);
    expect(result.ids).toEqual(['5447a9cd4bdc2dbd208b4567', '5644bd2b4bdc2d3b4c8b4572']);
  });

  it('throws loudly on malformed items payloads', () => {
    expect(() => buildWeaponTemplateIds({})).toThrow(/missing data\.items dictionary/i);
    expect(() => buildWeaponTemplateIds({ data: { items: [] } })).toThrow(
      /missing data\.items dictionary/i,
    );
  });
});

describe('syncItemNames', () => {
  it('writes deterministic JSON via injected fetch without live network calls', async () => {
    const tmpDir = await mkdtemp(path.join(os.tmpdir(), 'spt-preset-sync-'));
    const outPath = path.join(tmpDir, 'itemNames.json');

    try {
      const fakeFetch: typeof fetch = () =>
        Promise.resolve(
          new Response(
            JSON.stringify({
              data: {
                '5447a9cd4bdc2dbd208b4567 ShortName': 'M4A1',
                '5447a9cd4bdc2dbd208b4567 Description': 'Excluded description',
              },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          ),
        );

      const summary = await syncItemNames({ fetchImpl: fakeFetch, outPath });
      expect(summary.processed).toBe(1);
      const written: unknown = JSON.parse(await readFile(outPath, 'utf8'));
      expect(written).toEqual({ '5447a9cd4bdc2dbd208b4567': 'M4A1' });
    } finally {
      await rm(tmpDir, { recursive: true, force: true });
    }
  });
});

describe('syncWeaponTemplates', () => {
  it('writes plain sorted 24-hex weapon template IDs via injected fetch without live network calls', async () => {
    const tmpDir = await mkdtemp(path.join(os.tmpdir(), 'spt-weapon-tpl-sync-'));
    const outPath = path.join(tmpDir, 'weaponTemplates.json');

    try {
      const fakeFetch: typeof fetch = () =>
        Promise.resolve(
          new Response(
            JSON.stringify({
              data: {
                items: {
                  '5447a9cd4bdc2dbd208b4567': {
                    id: '5447a9cd4bdc2dbd208b4567',
                    types: ['gun', 'wearable'],
                    iconLink: 'https://example.com/must-never-be-bundled.png',
                  },
                },
              },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          ),
        );

      const summary = await syncWeaponTemplates({ fetchImpl: fakeFetch, outPath });
      expect(summary.processed).toBe(1);
      const written: unknown = JSON.parse(await readFile(outPath, 'utf8'));
      expect(written).toEqual(['5447a9cd4bdc2dbd208b4567']);
    } finally {
      await rm(tmpDir, { recursive: true, force: true });
    }
  });
});
