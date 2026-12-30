import { describe, expect, it } from 'vitest';
import {
  buildWttBundleEntries,
  buildZipArchive,
  crc32,
  sanitizeBaseFilename,
} from '../src/core/zipBuilder';
import { parseStoreZip } from './helpers/parseStoreZip';

describe('crc32', () => {
  it('matches standard IEEE 802.3 CRC-32 test vectors', () => {
    const encoder = new TextEncoder();
    expect(crc32(new Uint8Array())).toBe(0x00000000);
    expect(crc32(encoder.encode('123456789'))).toBe(0xcbf43926);
  });
});

describe('sanitizeBaseFilename', () => {
  it('sanitizes unsafe characters, extensions, traversal patterns, and reserved device names', () => {
    expect(sanitizeBaseFilename('my-m4-pack', 'custom-weapon-presets')).toBe('my-m4-pack');
    expect(sanitizeBaseFilename('  M4A1 Block II.json  ', 'custom-weapon-presets')).toBe(
      'M4A1-Block-II',
    );
    expect(sanitizeBaseFilename('my_pack.zip', 'custom-weapon-presets')).toBe('my_pack');
    expect(sanitizeBaseFilename('../evil/path:name*?.json', 'fallback')).toBe('evil-path-name');
    expect(sanitizeBaseFilename('my-pack.json*', 'fallback')).toBe('my-pack');
    expect(sanitizeBaseFilename('my-pack.zip/', 'fallback')).toBe('my-pack');
    expect(sanitizeBaseFilename('   ...   ', 'custom-weapon-presets')).toBe(
      'custom-weapon-presets',
    );
    expect(sanitizeBaseFilename('CON', 'custom-weapon-presets')).toBe('custom-weapon-presets');
    expect(sanitizeBaseFilename('nul.txt', 'custom-weapon-presets')).toBe('custom-weapon-presets');
  });
});

describe('buildZipArchive', () => {
  it('builds a valid store-only UTF-8 ZIP archive with accurate local headers, central directory, and CRC32', () => {
    const presetJson = '{"abc":{"_name":"M4A1 — Block II"}}\n';
    const localeJson = '{"abc":"M4A1 — Block II"}\n';

    const zipBytes = buildZipArchive([
      { path: 'db/CustomWeaponPresets/my-pack.json', content: presetJson },
      { path: 'db/CustomLocales/en.json', content: localeJson },
    ]);

    const entries = parseStoreZip(zipBytes);
    expect(entries).toHaveLength(2);
    expect(entries[0]).toMatchObject({
      path: 'db/CustomWeaponPresets/my-pack.json',
      compressionMethod: 0,
      flags: 0x0800,
      content: presetJson,
    });
    expect(entries[1]).toMatchObject({
      path: 'db/CustomLocales/en.json',
      compressionMethod: 0,
      flags: 0x0800,
      content: localeJson,
    });

    // Multi-byte UTF-8 em-dash takes 3 bytes so byteLength > string.length
    expect(entries[0]?.uncompressedSize).toBe(new TextEncoder().encode(presetJson).byteLength);
  });

  it('rejects empty, traversal, and duplicate entry paths', () => {
    expect(() => buildZipArchive([{ path: '', content: '{}' }])).toThrow();
    expect(() => buildZipArchive([{ path: '../outside.json', content: '{}' }])).toThrow();
    expect(() => buildZipArchive([{ path: 'db/../outside.json', content: '{}' }])).toThrow();
    expect(() =>
      buildZipArchive([
        { path: 'db/CustomLocales/en.json', content: '{}' },
        { path: 'db/CustomLocales/en.json', content: '{}' },
      ]),
    ).toThrow();
  });
});

describe('buildWttBundleEntries', () => {
  it('packages exact WTT-CommonLib db/ paths for presets, optional locales, and optional assort schemes', () => {
    const entries = buildWttBundleEntries({
      baseFilename: 'My Custom Pack.json',
      presetsJson: '{"a":{}}\n',
      localesJson: '{"a":"M4"}\n',
      assortJson: '{"mechanic":{}}\n',
    });

    expect(entries.map((entry) => entry.path)).toEqual([
      'db/CustomWeaponPresets/My-Custom-Pack.json',
      'db/CustomLocales/en.json',
      'db/CustomAssortSchemes/My-Custom-Pack.json',
    ]);

    const presetsOnly = buildWttBundleEntries({
      baseFilename: '   ',
      presetsJson: '{"a":{}}\n',
    });
    expect(presetsOnly.map((entry) => entry.path)).toEqual([
      'db/CustomWeaponPresets/custom-weapon-presets.json',
    ]);
  });
});
