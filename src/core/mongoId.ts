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
