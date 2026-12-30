import type { WttBundleParams, ZipEntryInput } from './types';

const CRC32_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i += 1) {
  let c = i;
  for (let bit = 0; bit < 8; bit += 1) {
    c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC32_TABLE[i] = c >>> 0;
}

const UTF8_ENCODER = new TextEncoder();

// Fixed valid DOS timestamp (2025-01-01 00:00:00) for deterministic archive bytes.
const DOS_MOD_TIME = 0x0000;
const DOS_MOD_DATE = ((2025 - 1980) << 9) | (1 << 5) | 1;
const ZIP_VERSION_20 = 20;
const ZIP_UTF8_FLAG = 0x0800;
const ZIP_METHOD_STORE = 0;

const LOCAL_FILE_HEADER_SIG = 0x04034b50;
const CENTRAL_DIR_HEADER_SIG = 0x02014b50;
const EOCD_SIG = 0x06054b50;

const LOCAL_HEADER_FIXED_SIZE = 30;
const CENTRAL_DIR_FIXED_SIZE = 46;
const EOCD_SIZE = 22;
const MAX_ZIP_ENTRIES = 0xffff;
const MAX_ZIP_UINT32 = 0xffffffff;

const WINDOWS_RESERVED_NAME_RE = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i;
const TRAILING_EXPORT_EXT_RE = /(?:\.(?:json|zip))+$/i;
const UNSAFE_FILENAME_CHARS_RE = /[<>:"/\\|?*]+/g;
const MAX_BASE_FILENAME_LENGTH = 80;

export function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i += 1) {
    const byte = data[i];
    if (byte === undefined) continue;
    const tableEntry = CRC32_TABLE[(crc ^ byte) & 0xff] ?? 0;
    crc = tableEntry ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function replaceControlChars(input: string): string {
  let out = '';
  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i);
    out += code <= 0x1f || code === 0x7f ? '-' : (input[i] ?? '');
  }
  return out;
}

export function sanitizeBaseFilename(raw: string, fallback: string): string {
  const withoutControl = replaceControlChars(raw.trim());
  const sanitized = withoutControl
    .replace(UNSAFE_FILENAME_CHARS_RE, '-')
    .replace(/\s+/g, '-')
    .replace(/\.{2,}/g, '.')
    .replace(/-{2,}/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '')
    .replace(TRAILING_EXPORT_EXT_RE, '')
    .replace(/[-.]+$/g, '')
    .slice(0, MAX_BASE_FILENAME_LENGTH)
    .replace(/[-.]+$/g, '')
    .replace(TRAILING_EXPORT_EXT_RE, '')
    .replace(/[-.]+$/g, '');

  if (sanitized.length === 0 || WINDOWS_RESERVED_NAME_RE.test(sanitized)) {
    return fallback;
  }
  return sanitized;
}

function normalizeZipPath(rawPath: string): string {
  const normalized = rawPath.replace(/\\/g, '/').replace(/^\/+/, '');
  if (normalized.length === 0 || normalized.endsWith('/')) {
    throw new Error(`Invalid ZIP entry path "${rawPath}": path must point to a file.`);
  }

  const segments = normalized.split('/');
  for (const segment of segments) {
    if (segment.length === 0 || segment === '.' || segment === '..') {
      throw new Error(`Invalid ZIP entry path "${rawPath}": unsafe path segment.`);
    }
  }
  return normalized;
}

interface PreparedZipEntry {
  readonly nameBytes: Uint8Array;
  readonly dataBytes: Uint8Array;
  readonly checksum: number;
  readonly localHeaderOffset: number;
}

export function buildZipArchive(entries: readonly ZipEntryInput[]): Uint8Array<ArrayBuffer> {
  if (entries.length > MAX_ZIP_ENTRIES) {
    throw new Error(`ZIP archive supports at most ${MAX_ZIP_ENTRIES} entries.`);
  }

  const seenPaths = new Set<string>();
  const prepared: PreparedZipEntry[] = [];
  let localSectionSize = 0;
  let centralDirSize = 0;

  for (const entry of entries) {
    const cleanPath = normalizeZipPath(entry.path);
    const lowerPath = cleanPath.toLowerCase();
    if (seenPaths.has(lowerPath)) {
      throw new Error(`Duplicate ZIP entry path "${cleanPath}".`);
    }
    seenPaths.add(lowerPath);

    const nameBytes = UTF8_ENCODER.encode(cleanPath);
    if (nameBytes.byteLength > MAX_ZIP_ENTRIES) {
      throw new Error(`ZIP entry path "${cleanPath}" exceeds maximum length.`);
    }

    const dataBytes =
      typeof entry.content === 'string' ? UTF8_ENCODER.encode(entry.content) : entry.content;
    if (dataBytes.byteLength > MAX_ZIP_UINT32) {
      throw new Error(`ZIP entry "${cleanPath}" exceeds 4 GiB standard ZIP limit.`);
    }

    prepared.push({
      nameBytes,
      dataBytes,
      checksum: crc32(dataBytes),
      localHeaderOffset: localSectionSize,
    });

    localSectionSize += LOCAL_HEADER_FIXED_SIZE + nameBytes.byteLength + dataBytes.byteLength;
    centralDirSize += CENTRAL_DIR_FIXED_SIZE + nameBytes.byteLength;
  }

  const totalSize = localSectionSize + centralDirSize + EOCD_SIZE;
  if (totalSize > MAX_ZIP_UINT32) {
    throw new Error('ZIP archive exceeds 4 GiB standard ZIP limit.');
  }

  const out = new Uint8Array(totalSize);
  const view = new DataView(out.buffer);

  let offset = 0;
  for (const item of prepared) {
    view.setUint32(offset, LOCAL_FILE_HEADER_SIG, true);
    view.setUint16(offset + 4, ZIP_VERSION_20, true);
    view.setUint16(offset + 6, ZIP_UTF8_FLAG, true);
    view.setUint16(offset + 8, ZIP_METHOD_STORE, true);
    view.setUint16(offset + 10, DOS_MOD_TIME, true);
    view.setUint16(offset + 12, DOS_MOD_DATE, true);
    view.setUint32(offset + 14, item.checksum, true);
    view.setUint32(offset + 18, item.dataBytes.byteLength, true);
    view.setUint32(offset + 22, item.dataBytes.byteLength, true);
    view.setUint16(offset + 26, item.nameBytes.byteLength, true);
    view.setUint16(offset + 28, 0, true);
    out.set(item.nameBytes, offset + LOCAL_HEADER_FIXED_SIZE);
    out.set(item.dataBytes, offset + LOCAL_HEADER_FIXED_SIZE + item.nameBytes.byteLength);
    offset += LOCAL_HEADER_FIXED_SIZE + item.nameBytes.byteLength + item.dataBytes.byteLength;
  }

  const centralDirOffset = offset;
  for (const item of prepared) {
    view.setUint32(offset, CENTRAL_DIR_HEADER_SIG, true);
    view.setUint16(offset + 4, ZIP_VERSION_20, true);
    view.setUint16(offset + 6, ZIP_VERSION_20, true);
    view.setUint16(offset + 8, ZIP_UTF8_FLAG, true);
    view.setUint16(offset + 10, ZIP_METHOD_STORE, true);
    view.setUint16(offset + 12, DOS_MOD_TIME, true);
    view.setUint16(offset + 14, DOS_MOD_DATE, true);
    view.setUint32(offset + 16, item.checksum, true);
    view.setUint32(offset + 20, item.dataBytes.byteLength, true);
    view.setUint32(offset + 24, item.dataBytes.byteLength, true);
    view.setUint16(offset + 28, item.nameBytes.byteLength, true);
    view.setUint16(offset + 30, 0, true);
    view.setUint16(offset + 32, 0, true);
    view.setUint16(offset + 34, 0, true);
    view.setUint16(offset + 36, 0, true);
    view.setUint32(offset + 38, 0, true);
    view.setUint32(offset + 42, item.localHeaderOffset, true);
    out.set(item.nameBytes, offset + CENTRAL_DIR_FIXED_SIZE);
    offset += CENTRAL_DIR_FIXED_SIZE + item.nameBytes.byteLength;
  }

  view.setUint32(offset, EOCD_SIG, true);
  view.setUint16(offset + 4, 0, true);
  view.setUint16(offset + 6, 0, true);
  view.setUint16(offset + 8, prepared.length, true);
  view.setUint16(offset + 10, prepared.length, true);
  view.setUint32(offset + 12, centralDirSize, true);
  view.setUint32(offset + 16, centralDirOffset, true);
  view.setUint16(offset + 20, 0, true);

  return out;
}

export function buildWttBundleEntries(params: WttBundleParams): readonly ZipEntryInput[] {
  const safeBase = sanitizeBaseFilename(
    params.baseFilename,
    params.fallbackFilename ?? 'custom-weapon-presets',
  );
  const entries: ZipEntryInput[] = [];

  if (params.presetsJson !== undefined && params.presetsJson.length > 0) {
    entries.push({
      path: `db/CustomWeaponPresets/${safeBase}.json`,
      content: params.presetsJson,
    });
  }

  if (params.localesJson !== undefined && params.localesJson.length > 0) {
    entries.push({
      path: 'db/CustomLocales/en.json',
      content: params.localesJson,
    });
  }

  if (params.assortJson !== undefined && params.assortJson.length > 0) {
    entries.push({
      path: `db/CustomAssortSchemes/${safeBase}.json`,
      content: params.assortJson,
    });
  }

  return entries;
}
