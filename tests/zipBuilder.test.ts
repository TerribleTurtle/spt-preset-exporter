import { describe, expect, it } from 'vitest';
import {
  buildWttBundleEntries,
  buildZipArchive,
  crc32,
  sanitizeBaseFilename,
} from '../src/core/zipBuilder';

interface ParsedZipEntry {
  readonly path: string;
  readonly compressionMethod: number;
  readonly flags: number;
  readonly crc: number;
  readonly compressedSize: number;
  readonly uncompressedSize: number;
  readonly content: string;
}

function parseStoreZip(bytes: Uint8Array): readonly ParsedZipEntry[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const decoder = new TextDecoder();

  // Locate End of Central Directory (22 bytes with no comment)
  const eocdOffset = bytes.byteLength - 22;
  expect(eocdOffset).toBeGreaterThanOrEqual(0);
  expect(view.getUint32(eocdOffset, true)).toBe(0x06054b50);

  const entryCount = view.getUint16(eocdOffset + 10, true);
  const cdSize = view.getUint32(eocdOffset + 12, true);
  const cdOffset = view.getUint32(eocdOffset + 16, true);
  expect(cdOffset + cdSize).toBe(eocdOffset);

  const entries: ParsedZipEntry[] = [];
  let cursor = cdOffset;

  for (let i = 0; i < entryCount; i += 1) {
    expect(view.getUint32(cursor, true)).toBe(0x02014b50);
    const flags = view.getUint16(cursor + 8, true);
    const compressionMethod = view.getUint16(cursor + 10, true);
    const crc = view.getUint32(cursor + 16, true);
    const compressedSize = view.getUint32(cursor + 20, true);
    const uncompressedSize = view.getUint32(cursor + 24, true);
    const nameLen = view.getUint16(cursor + 28, true);
    const extraLen = view.getUint16(cursor + 30, true);
    const commentLen = view.getUint16(cursor + 32, true);
    const localHeaderOffset = view.getUint32(cursor + 42, true);

    const cdName = decoder.decode(bytes.subarray(cursor + 46, cursor + 46 + nameLen));
    cursor += 46 + nameLen + extraLen + commentLen;

    // Verify corresponding local file header
    expect(view.getUint32(localHeaderOffset, true)).toBe(0x04034b50);
    expect(view.getUint16(localHeaderOffset + 6, true)).toBe(flags);
    expect(view.getUint16(localHeaderOffset + 8, true)).toBe(compressionMethod);
    expect(view.getUint32(localHeaderOffset + 14, true)).toBe(crc);
    expect(view.getUint32(localHeaderOffset + 18, true)).toBe(compressedSize);
    expect(view.getUint32(localHeaderOffset + 22, true)).toBe(uncompressedSize);

    const localNameLen = view.getUint16(localHeaderOffset + 26, true);
    const localExtraLen = view.getUint16(localHeaderOffset + 28, true);
    const localName = decoder.decode(
      bytes.subarray(localHeaderOffset + 30, localHeaderOffset + 30 + localNameLen),
    );
    expect(localName).toBe(cdName);

    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const dataSlice = bytes.subarray(dataStart, dataStart + uncompressedSize);
    expect(crc32(dataSlice)).toBe(crc);

    entries.push({
      path: cdName,
      compressionMethod,
      flags,
      crc,
      compressedSize,
      uncompressedSize,
      content: decoder.decode(dataSlice),
    });
  }

  expect(cursor).toBe(cdOffset + cdSize);
  return entries;
}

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
