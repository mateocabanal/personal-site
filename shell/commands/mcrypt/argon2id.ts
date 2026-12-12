import { blake2b } from "./blake2b.ts";

// RFC 9106, Argon2id v1.3. One 1024-byte block is represented by
// 256 uint32s (low, high pairs for each 64-bit word).
// The memory-intensive loop uses uint32 arithmetic instead of BigInt.
const WORDS = 256;
const U32 = 0x100000000;
const TYPE = 2;
const VERSION = 0x13;
const EMPTY = new Uint8Array(0);

export interface Argon2idOptions {
  memoryKiB?: number;
  passes?: number;
  parallelism?: number;
  outputLength?: number;
  secret?: Uint8Array;
  associatedData?: Uint8Array;
}

// Browser-oriented bounds to avoid accidental multi-GiB allocations.
export const ARGON2ID_DEFAULTS = Object.freeze({
  memoryKiB: 65536, passes: 3, parallelism: 4, outputLength: 32,
});

function concat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, b) => n + b.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

function le32(value: number): Uint8Array {
  const out = new Uint8Array(4);
  new DataView(out.buffer).setUint32(0, value, true);
  return out;
}

function sized(value: Uint8Array): Uint8Array {
  return concat(le32(value.length), value);
}

// RFC 9106 H': unlike SHAKE, this is based on repeated BLAKE2b.
function hPrime(input: Uint8Array, length: number): Uint8Array {
  const prefix = concat(le32(length), input);
  if (length <= 64) {
    const out = blake2b(prefix, length);
    prefix.fill(0);
    return out;
  }
  let v = blake2b(prefix, 64);
  prefix.fill(0);
  const out = new Uint8Array(length);
  let offset = 0;
  while (length - offset > 64) {
    out.set(v.subarray(0, 32), offset);
    offset += 32;
    if (length - offset > 64) {
      const next = blake2b(v, 64);
      v.fill(0);
      v = next;
    }
  }
  const last = blake2b(v, length - offset);
  out.set(last, offset);
  last.fill(0);
  v.fill(0);
  return out;
}

// High half of unsigned 32x32 multiplication, using exact 16-bit
// partial products. JS Number cannot hold an arbitrary 64-bit product.
function mulHigh(a: number, b: number): number {
  const al = a & 0xffff, ah = a >>> 16;
  const bl = b & 0xffff, bh = b >>> 16;
  const middle = ah * bl + al * bh + ((al * bl) >>> 16);
  return (ah * bh + Math.floor(middle / 65536)) >>> 0;
}

// BlaMka quarter-round with local register pairs. Keep the hot state in
// numeric registers and load/store each word once per round.
function gb(v: Uint32Array, a: number, b: number, c: number, d: number): void {
  let a0 = v[a], a1 = v[a + 1], b0 = v[b], b1 = v[b + 1];
  let c0 = v[c], c1 = v[c + 1], d0 = v[d], d1 = v[d + 1];
  let productLow: number, productHigh: number, low: number, lo: number, hi: number;
  productLow = Math.imul(a0, b0) >>> 0;
  productHigh = mulHigh(a0, b0);
  low = a0 + b0 + ((productLow << 1) >>> 0);
  a0 = low >>> 0;
  a1 = (a1 + b1 + ((productHigh << 1) >>> 0) + (productLow >>> 31) + Math.floor(low / U32)) >>> 0;
  lo = d0 ^ a0; hi = d1 ^ a1;
  d0 = hi >>> 0; d1 = lo >>> 0;
  productLow = Math.imul(c0, d0) >>> 0;
  productHigh = mulHigh(c0, d0);
  low = c0 + d0 + ((productLow << 1) >>> 0);
  c0 = low >>> 0;
  c1 = (c1 + d1 + ((productHigh << 1) >>> 0) + (productLow >>> 31) + Math.floor(low / U32)) >>> 0;
  lo = b0 ^ c0; hi = b1 ^ c1;
  b0 = ((lo >>> 24) | (hi << 8)) >>> 0;
  b1 = ((hi >>> 24) | (lo << 8)) >>> 0;
  productLow = Math.imul(a0, b0) >>> 0;
  productHigh = mulHigh(a0, b0);
  low = a0 + b0 + ((productLow << 1) >>> 0);
  a0 = low >>> 0;
  a1 = (a1 + b1 + ((productHigh << 1) >>> 0) + (productLow >>> 31) + Math.floor(low / U32)) >>> 0;
  lo = d0 ^ a0; hi = d1 ^ a1;
  d0 = ((lo >>> 16) | (hi << 16)) >>> 0;
  d1 = ((hi >>> 16) | (lo << 16)) >>> 0;
  productLow = Math.imul(c0, d0) >>> 0;
  productHigh = mulHigh(c0, d0);
  low = c0 + d0 + ((productLow << 1) >>> 0);
  c0 = low >>> 0;
  c1 = (c1 + d1 + ((productHigh << 1) >>> 0) + (productLow >>> 31) + Math.floor(low / U32)) >>> 0;
  lo = b0 ^ c0; hi = b1 ^ c1;
  b0 = ((lo << 1) | (hi >>> 31)) >>> 0;
  b1 = ((hi << 1) | (lo >>> 31)) >>> 0;
  v[a] = a0; v[a + 1] = a1; v[b] = b0; v[b + 1] = b1;
  v[c] = c0; v[c + 1] = c1; v[d] = d0; v[d + 1] = d1;
}

// Eight rows, followed by eight columns of two-word registers.
const PERMUTATION = [
  ...Array.from({ length: 8 }, (_, row) =>
    Array.from({ length: 16 }, (_, i) => 2 * (row * 16 + i))),
  ...Array.from({ length: 8 }, (_, col) =>
    Array.from({ length: 16 }, (_, i) => 2 * (Math.floor(i / 2) * 16 + col * 2 + i % 2))),
];

function permute(v: Uint32Array): void {
  for (const p of PERMUTATION) {
    gb(v,p[0],p[4],p[8],p[12]);
    gb(v,p[1],p[5],p[9],p[13]);
    gb(v,p[2],p[6],p[10],p[14]);
    gb(v,p[3],p[7],p[11],p[15]);
    gb(v,p[0],p[5],p[10],p[15]);
    gb(v,p[1],p[6],p[11],p[12]);
    gb(v,p[2],p[7],p[8],p[13]);
    gb(v,p[3],p[4],p[9],p[14]);
  }
}

// G(X,Y) = P(X xor Y) xor X xor Y. After the first pass,
// also XOR the old destination block. Scratch blocks are reused.
function compress(
  x: Uint32Array, xo: number,
  y: Uint32Array, yo: number,
  out: Uint32Array, oo: number,
  xorOld: boolean, r: Uint32Array, z: Uint32Array,
): void {
  for (let i = 0; i < WORDS; i++) {
    const value = x[xo + i] ^ y[yo + i];
    z[i] = value;
    r[i] = xorOld ? value ^ out[oo + i] : value;
  }
  permute(z);
  for (let i = 0; i < WORDS; i++) out[oo + i] = z[i] ^ r[i];
}

function checkInt(name: string, value: number, min: number, max: number): void {
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    throw new RangeError(name + " must be an integer in " + min + ".." + max);
  }
}

// Raw Argon2id; small costs are allowed for interoperability tests only.
// Call derivePasswordKey for the application's recommended profile.
export function argon2id(
  password: Uint8Array,
  salt: Uint8Array,
  options: Argon2idOptions = {},
): Uint8Array {
  const {
    memoryKiB = ARGON2ID_DEFAULTS.memoryKiB,
    passes = ARGON2ID_DEFAULTS.passes,
    parallelism = ARGON2ID_DEFAULTS.parallelism,
    outputLength = ARGON2ID_DEFAULTS.outputLength,
    secret = EMPTY,
    associatedData = EMPTY,
  } = options;

  checkInt("parallelism", parallelism, 1, 16);
  checkInt("memoryKiB", memoryKiB, 8 * parallelism, 262144);
  checkInt("passes", passes, 1, 10);
  checkInt("outputLength", outputLength, 4, 1024);
  checkInt("salt length", salt.length, 8, 0xffffffff);
  for (const field of [password, secret, associatedData]) {
    checkInt("input length", field.length, 0, 0xffffffff);
  }

  const segmentLength = Math.floor(memoryKiB / (4 * parallelism));
  const laneLength = segmentLength * 4;
  const blocks = laneLength * parallelism;
  const h0Input = concat(
    le32(parallelism), le32(outputLength), le32(memoryKiB),
    le32(passes), le32(VERSION), le32(TYPE),
    sized(password), sized(salt), sized(secret), sized(associatedData),
  );
  const h0 = blake2b(h0Input, 64);
  h0Input.fill(0);

  const memory = new Uint32Array(blocks * WORDS);
  const r = new Uint32Array(WORDS), z = new Uint32Array(WORDS);
  const zero = new Uint32Array(WORDS), addresses = new Uint32Array(WORDS);
  const addressInput = new Uint32Array(WORDS);
  const finalBlock = new Uint8Array(1024);
  const finalView = new DataView(finalBlock.buffer);

  try {
    // The first two blocks in each lane are derived from H0.
    for (let lane = 0; lane < parallelism; lane++) {
      for (let j = 0; j < 2; j++) {
        const seed = concat(h0, le32(j), le32(lane));
        const block = hPrime(seed, 1024);
        const view = new DataView(block.buffer, block.byteOffset, block.byteLength);
        const offset = (lane * laneLength + j) * WORDS;
        for (let k = 0; k < WORDS; k++) memory[offset + k] = view.getUint32(k * 4, true);
        block.fill(0);
        seed.fill(0);
      }
    }
    h0.fill(0);

    for (let pass = 0; pass < passes; pass++) {
      for (let slice = 0; slice < 4; slice++) {
        // Slices are synchronization barriers. Lanes are processed
        // sequentially here; they can run in parallel in native code.
        const independent = pass === 0 && slice < 2;
        for (let lane = 0; lane < parallelism; lane++) {
          const first = pass === 0 && slice === 0 ? 2 : 0;
          if (independent) {
            addressInput.fill(0);
            addressInput[0] = pass;
            addressInput[2] = lane;
            addressInput[4] = slice;
            addressInput[6] = blocks;
            addressInput[8] = passes;
            addressInput[10] = TYPE;
          }
          for (let i = first; i < segmentLength; i++) {
            const j = slice * segmentLength + i;
            const current = (lane * laneLength + j) * WORDS;
            const previous = (lane * laneLength + (j + laneLength - 1) % laneLength) * WORDS;
            let j1: number, j2: number;
            if (independent) {
              // Generate 128 pseudorandom addresses at a time.
              if (i === first || i % 128 === 0) {
                addressInput[12]++;
                compress(zero, 0, addressInput, 0, addresses, 0, false, r, z);
                compress(zero, 0, addresses, 0, addresses, 0, false, r, z);
              }
              const k = 2 * (i % 128);
              j1 = addresses[k];
              j2 = addresses[k + 1];
            } else {
              j1 = memory[previous];
              j2 = memory[previous + 1];
            }
            const refLane = pass === 0 && slice === 0 ? lane : j2 % parallelism;
            const same = refLane === lane;
            let area: number;
            if (pass === 0) {
              area = slice === 0 ? i - 1
                : slice * segmentLength + (same ? i - 1 : i === 0 ? -1 : 0);
            } else {
              area = laneLength - segmentLength + (same ? i - 1 : i === 0 ? -1 : 0);
            }
            const relative = area - 1 - mulHigh(area, mulHigh(j1, j1));
            const start = pass === 0 ? 0 : ((slice + 1) % 4) * segmentLength;
            const refIndex = (start + relative) % laneLength;
            const reference = (refLane * laneLength + refIndex) * WORDS;
            compress(memory, previous, memory, reference, memory, current, pass !== 0, r, z);
          }
        }
      }
    }

    // XOR the last block of every lane, then apply the final H'.
    for (let k = 0; k < WORDS; k++) {
      let word = 0;
      for (let lane = 0; lane < parallelism; lane++) {
        word ^= memory[((lane + 1) * laneLength - 1) * WORDS + k];
      }
      finalView.setUint32(k * 4, word, true);
    }
    return hPrime(finalBlock, outputLength);
  } finally {
    // Best-effort wiping: JS engines do not guarantee secure erasure.
    memory.fill(0);
    r.fill(0);
    z.fill(0);
    addressInput.fill(0);
    addresses.fill(0);
    finalBlock.fill(0);
    h0.fill(0);
  }
}
