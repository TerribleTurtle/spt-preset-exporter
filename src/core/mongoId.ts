const MONGO_ID_RE = /^[0-9a-f]{24}$/i;

export interface MongoIdGenerator {
  next(): string;
  reserve(id: string): void;
}

export interface MongoIdGeneratorOptions {
  readonly reserved?: Iterable<string>;
  readonly nowSeconds?: () => number;
  readonly getRandomBytes?: (out: Uint8Array) => Uint8Array;
}

export function isValidMongoId(value: string): boolean {
  return MONGO_ID_RE.test(value);
}

function defaultGetRandomBytes(out: Uint8Array): Uint8Array {
  return globalThis.crypto.getRandomValues(out);
}

function toHexByte(value: number): string {
  return value.toString(16).padStart(2, '0');
}

export function mintRandomSeedHex(): string {
  const bytes = new Uint8Array(8);
  defaultGetRandomBytes(bytes);
  let hex = '';
  for (const b of bytes) {
    hex += toHexByte(b);
  }
  return hex;
}

/**
 * Deterministic 24-hex MongoId generator seeded from a cryptographically random
 * 16-hex seed (from `mintRandomSeedHex()`) so live preview IDs remain stable while
 * editing names/options and change completely whenever the seed is regenerated.
 */
export function createSeededMongoIdGenerator(
  seedHex: string,
  reserved?: Iterable<string>,
): MongoIdGenerator {
  const cleanSeed = seedHex.replace(/[^0-9a-f]/gi, '').toLowerCase().padEnd(16, '0').slice(0, 16);
  const tsHex = cleanSeed.slice(0, 8);
  let stateHi = Number.parseInt(cleanSeed.slice(0, 8), 16) >>> 0;
  let stateLo = Number.parseInt(cleanSeed.slice(8, 16), 16) >>> 0;
  if (stateHi === 0 && stateLo === 0) {
    stateLo = 0x9e3779b9;
  }

  let counter = 0;
  const used = new Set<string>();
  if (reserved !== undefined) {
    for (const id of reserved) {
      used.add(id.toLowerCase());
    }
  }

  function nextWord(): number {
    counter = (counter + 1) >>> 0;
    let x = (stateLo ^ counter ^ Math.imul(stateHi, 0x85ebca6b)) >>> 0;
    x = Math.imul(x ^ (x >>> 15), 0x2c1b3c6d) >>> 0;
    x = Math.imul(x ^ (x >>> 12), 0x297a2d39) >>> 0;
    x = (x ^ (x >>> 15)) >>> 0;
    stateHi = stateLo;
    stateLo = x;
    return x;
  }

  return {
    reserve(id: string): void {
      used.add(id.toLowerCase());
    },

    next(): string {
      for (let attempt = 0; attempt < 10_000; attempt += 1) {
        const w1 = nextWord().toString(16).padStart(8, '0');
        const w2 = nextWord().toString(16).padStart(8, '0');
        const candidate = `${tsHex}${w1}${w2}`;
        if (!used.has(candidate)) {
          used.add(candidate);
          return candidate;
        }
      }
      throw new Error('Failed to mint a unique seeded 24-hex MongoId.');
    },
  };
}

export function createMongoIdGenerator(options: MongoIdGeneratorOptions = {}): MongoIdGenerator {
  const used = new Set<string>();
  if (options.reserved !== undefined) {
    for (const id of options.reserved) {
      used.add(id.toLowerCase());
    }
  }

  const nowSeconds = options.nowSeconds ?? (() => Math.floor(Date.now() / 1000));
  const getRandomBytes = options.getRandomBytes ?? defaultGetRandomBytes;

  return {
    reserve(id: string): void {
      used.add(id.toLowerCase());
    },

    next(): string {
      const randomTail = new Uint8Array(8);
      for (let attempt = 0; attempt < 10_000; attempt += 1) {
        const ts = (nowSeconds() >>> 0).toString(16).padStart(8, '0');
        getRandomBytes(randomTail);
        let hexTail = '';
        for (const byte of randomTail) {
          hexTail += toHexByte(byte);
        }
        const candidate = `${ts}${hexTail}`;
        if (!used.has(candidate)) {
          used.add(candidate);
          return candidate;
        }
      }
      throw new Error('Failed to mint a unique 24-hex MongoId after 10,000 attempts.');
    },
  };
}
