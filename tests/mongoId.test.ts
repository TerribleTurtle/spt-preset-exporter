import { describe, expect, it } from 'vitest';
import {
  createMongoIdGenerator,
  createSeededMongoIdGenerator,
  isValidMongoId,
} from '../src/core/mongoId';

describe('createSeededMongoIdGenerator', () => {
  it('produces identical sequences for the same seed and distinct sequences for different seeds', () => {
    const a = createSeededMongoIdGenerator('6700a1b2c3d4e5f6');
    const b = createSeededMongoIdGenerator('6700a1b2c3d4e5f6');
    const c = createSeededMongoIdGenerator('6700ffff00001111');

    const seqA = [a.next(), a.next(), a.next()];
    const seqB = [b.next(), b.next(), b.next()];
    const seqC = [c.next(), c.next(), c.next()];

    expect(seqA).toEqual(seqB);
    expect(seqA).not.toEqual(seqC);
    for (const id of [...seqA, ...seqC]) {
      expect(isValidMongoId(id)).toBe(true);
    }
  });
});

describe('isValidMongoId', () => {
  it('accepts 24-character lowercase and uppercase hex strings', () => {
    expect(isValidMongoId('5a32808386f774764a3226d9')).toBe(true);
    expect(isValidMongoId('ABCDEF0123456789abcdef01')).toBe(true);
  });

  it('rejects wrong lengths, non-hex characters, and surrounding whitespace', () => {
    expect(isValidMongoId('')).toBe(false);
    expect(isValidMongoId('5a32808386f774764a3226d')).toBe(false);
    expect(isValidMongoId('5a32808386f774764a3226d90')).toBe(false);
    expect(isValidMongoId('5a32808386f774764a3226dg')).toBe(false);
    expect(isValidMongoId(' 5a32808386f774764a3226d9')).toBe(false);
  });
});

describe('createMongoIdGenerator', () => {
  it('generates unique 24-hex lowercase MongoIds that avoid reserved IDs', () => {
    let counter = 0;
    const fakeRandomBytes = (out: Uint8Array): Uint8Array => {
      counter += 1;
      for (let i = 0; i < out.length; i += 1) {
        out[i] = (counter + i) & 0xff;
      }
      return out;
    };

    const timestampSeconds = 0x67001234;
    const firstExpected = createMongoIdGenerator({
      nowSeconds: () => timestampSeconds,
      getRandomBytes: (out) => {
        for (let i = 0; i < out.length; i += 1) {
          out[i] = (1 + i) & 0xff;
        }
        return out;
      },
    }).next();

    const gen = createMongoIdGenerator({
      reserved: [firstExpected],
      nowSeconds: () => timestampSeconds,
      getRandomBytes: fakeRandomBytes,
    });

    const generated = new Set<string>();
    for (let i = 0; i < 20; i += 1) {
      const id = gen.next();
      expect(isValidMongoId(id)).toBe(true);
      expect(id).toBe(id.toLowerCase());
      expect(id).not.toBe(firstExpected);
      expect(generated.has(id)).toBe(false);
      generated.add(id);
    }
  });
});
