import { crc32 } from '../../src/core/zipBuilder';

export interface ParsedZipEntry {
  readonly path: string;
  readonly compressionMethod: number;
  readonly flags: number;
  readonly crc: number;
  readonly compressedSize: number;
  readonly uncompressedSize: number;
  readonly content: string;
}

function assertZip(condition: boolean, message: string): void {
  if (!condition) {
    throw new Error(`Invalid store ZIP archive: ${message}`);
  }
}

export function parseStoreZip(bytes: Uint8Array): readonly ParsedZipEntry[] {
  assertZip(bytes.byteLength >= 22, `archive too short (${bytes.byteLength} bytes)`);

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const decoder = new TextDecoder();

  // Locate End of Central Directory (22 bytes with no comment)
  const eocdOffset = bytes.byteLength - 22;
  assertZip(
    view.getUint32(eocdOffset, true) === 0x06054b50,
    'missing EOCD signature at expected offset',
  );

  const entryCount = view.getUint16(eocdOffset + 10, true);
  const cdSize = view.getUint32(eocdOffset + 12, true);
  const cdOffset = view.getUint32(eocdOffset + 16, true);
  assertZip(
    cdOffset + cdSize === eocdOffset,
    `central directory bounds (${cdOffset} + ${cdSize}) do not match EOCD offset (${eocdOffset})`,
  );

  const entries: ParsedZipEntry[] = [];
  let cursor = cdOffset;

  for (let i = 0; i < entryCount; i += 1) {
    assertZip(cursor + 46 <= cdOffset + cdSize, `central directory header #${i} truncated`);
    assertZip(
      view.getUint32(cursor, true) === 0x02014b50,
      `invalid central directory signature at entry #${i}`,
    );

    const flags = view.getUint16(cursor + 8, true);
    const compressionMethod = view.getUint16(cursor + 10, true);
    const crc = view.getUint32(cursor + 16, true);
    const compressedSize = view.getUint32(cursor + 20, true);
    const uncompressedSize = view.getUint32(cursor + 24, true);
    const nameLen = view.getUint16(cursor + 28, true);
    const extraLen = view.getUint16(cursor + 30, true);
    const commentLen = view.getUint16(cursor + 32, true);
    const localHeaderOffset = view.getUint32(cursor + 42, true);

    assertZip(
      cursor + 46 + nameLen + extraLen + commentLen <= cdOffset + cdSize,
      `central directory entry #${i} exceeds central directory size`,
    );

    const cdName = decoder.decode(bytes.subarray(cursor + 46, cursor + 46 + nameLen));
    cursor += 46 + nameLen + extraLen + commentLen;

    // Verify corresponding local file header
    assertZip(
      localHeaderOffset + 30 <= cdOffset,
      `local header for "${cdName}" out of bounds`,
    );
    assertZip(
      view.getUint32(localHeaderOffset, true) === 0x04034b50,
      `invalid local file header signature for "${cdName}"`,
    );
    assertZip(
      view.getUint16(localHeaderOffset + 6, true) === flags,
      `flags mismatch for "${cdName}"`,
    );
    assertZip(
      view.getUint16(localHeaderOffset + 8, true) === compressionMethod,
      `compression method mismatch for "${cdName}"`,
    );
    assertZip(
      view.getUint32(localHeaderOffset + 14, true) === crc,
      `local CRC mismatch for "${cdName}"`,
    );
    assertZip(
      view.getUint32(localHeaderOffset + 18, true) === compressedSize,
      `compressed size mismatch for "${cdName}"`,
    );
    assertZip(
      view.getUint32(localHeaderOffset + 22, true) === uncompressedSize,
      `uncompressed size mismatch for "${cdName}"`,
    );

    const localNameLen = view.getUint16(localHeaderOffset + 26, true);
    const localExtraLen = view.getUint16(localHeaderOffset + 28, true);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    assertZip(
      dataStart + uncompressedSize <= cdOffset,
      `entry payload for "${cdName}" out of bounds`,
    );

    const localName = decoder.decode(
      bytes.subarray(localHeaderOffset + 30, localHeaderOffset + 30 + localNameLen),
    );
    assertZip(localName === cdName, `local name "${localName}" !== central name "${cdName}"`);

    const dataSlice = bytes.subarray(dataStart, dataStart + uncompressedSize);
    const computedCrc = crc32(dataSlice);
    assertZip(
      computedCrc === crc,
      `CRC32 mismatch for "${cdName}" (expected 0x${crc.toString(16)}, got 0x${computedCrc.toString(16)})`,
    );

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

  assertZip(cursor === cdOffset + cdSize, 'central directory cursor did not end cleanly');
  return entries;
}
