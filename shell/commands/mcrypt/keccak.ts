
const STATE_SIZE = 25;
const ROUNDS = 24;
const MASK_64 = 0xffff_ffff_ffff_ffffn;

const RHO_OFFSETS = [
  0, 1, 62, 28, 27,
  36, 44, 6, 55, 20,
  3, 10, 43, 25, 39,
  41, 45, 15, 21, 8,
  18, 2, 61, 56, 14,
] as const;

const ROUND_CONSTANTS = [
  0x0000000000000001n,
  0x0000000000008082n,
  0x800000000000808An,
  0x8000000080008000n,
  0x000000000000808Bn,
  0x0000000080000001n,
  0x8000000080008081n,
  0x8000000000008009n,
  0x000000000000008An,
  0x0000000000000088n,
  0x0000000080008009n,
  0x000000008000000An,
  0x000000008000808Bn,
  0x800000000000008Bn,
  0x8000000000008089n,
  0x8000000000008003n,
  0x8000000000008002n,
  0x8000000000000080n,
  0x000000000000800An,
  0x800000008000000An,
  0x8000000080008081n,
  0x8000000000008080n,
  0x0000000080000001n,
  0x8000000080008008n,
] as const;

type State = BigUint64Array;

// Utilities

function index(x: number, y: number): number {
  return x + 5 * y;
}

function rotl64(value: bigint, bitsn: number): bigint {
  const bits = BigInt(bitsn % 64);
  return ((value << bits) | (value >> (64n - bits))) & MASK_64;
}

// Round transformations
function theta(state: State): void {
  const c = new BigUint64Array(5);
  const d = new BigUint64Array(5);

  // Column parity
  for (let x = 0; x < 5; x++) {
    c[x] = state[x] ^ state[x + 5] ^ state[x + 10]
      ^ state[x + 15] ^ state[x + 20];
  }

  // Neighbour Mixing
  for (let x = 0; x < 5; x++) {
    const left = (x + 4) % 5;
    const right = (x + 1) % 5;
    d[x] = c[left] ^ rotl64(c[right], 1);
  }

  // Apply mixing
  for (let x = 0; x < 5; x++) {
    for (let y = 0; y < 5; y++) {
      state[x + (y * 5)] ^= d[x];
    }
  }
}

function rho(state: State): void {
  for (let x = 0; x < 25; x++) {
    state[x] = rotl64(state[x], RHO_OFFSETS[x]);
  }
}

function pi(state: State): void {
  const b = new BigUint64Array(25);

  for (let x = 0; x < 5; x++) {
    for (let y = 0; y < 5; y++) {
      // Calculate the destination coordinates.
      let newX = y;
      let newY = (2 * x + 3 * y) % 5;

      // Copy the original lane to its destination.
      b[index(newX, newY)] = state[index(x, y)];
    }
  }

  state.set(b);
}

function chi(state: State): void {
  const b = new BigUint64Array(25);

  for (let x = 0; x < 5; x++) {
    for (let y = 0; y < 5; y++) {
      let first = (x + 1) % 5;
      let second = (x + 2) % 5;

      b[index(x, y)] = state[index(x, y)]
        ^ (~state[index(first, y)] & state[index(second, y)]);
    }
  }

  state.set(b);
}

function iota(state: State, round: number): void {
  state[0] ^= ROUND_CONSTANTS[round];
}

// Public permutation

export function keccakF1600(state: State): void {
  if (state.length !== STATE_SIZE) {
    throw new RangeError("Invalid Keccak state size");
  }

  for (let round = 0; round < ROUNDS; round++) {
    theta(state);
    rho(state);
    pi(state);
    chi(state);
    iota(state, round);
  }
}


function readLaneLE(
  bytes: Uint8Array,
  offset: number
): bigint {
  let lane = 0n;

  for (let i = 0; i < 8; i++) {
    const byte = BigInt(bytes[offset + i]);
    const shift = BigInt(i * 8);
    const positioned = byte << shift;

    lane |= positioned;
  }

  return lane;
}

function writeLaneLE(
  lane: bigint,
  bytes: Uint8Array,
  offset: number
): void {
  for (let i = 0; i < 8; i++) {
    let b = (lane >> BigInt(i * 8)) & 0xffn;
    bytes[offset + i] = Number(b);
  }
}

// Sponge construction (byte-aligned messages).
// The delimited suffix already includes the opening bit of pad10*1.
type Suffix = 0x01 | 0x04 | 0x06 | 0x1f;

function pad(
  input: Uint8Array,
  rate: number,
  suffix: Suffix
): Uint8Array {
  // Even an exact multiple of the rate needs an extra padding block.
  const blockCount = Math.floor(input.length / rate) + 1;
  const padded = new Uint8Array(rate * blockCount);

  padded.set(input);
  padded[input.length] = suffix;
  // OR preserves the suffix if both markers occupy the same byte.
  padded[padded.length - 1] |= 0x80;

  return padded;
}

function absorb(state: State, padded: Uint8Array, rate: number): void {
  const rateLanes = rate / 8;

  for (let offset = 0; offset < padded.length; offset += rate) {
    // Only the rate lanes receive message bytes directly.
    for (let lane = 0; lane < rateLanes; lane++) {
      state[lane] ^= readLaneLE(padded, offset + lane * 8);
    }

    // Mix the entire state, including the hidden capacity.
    keccakF1600(state);
  }
}

function squeeze(state: State, rate: number, outputLength: number): Uint8Array {
  const output = new Uint8Array(outputLength);
  const block = new Uint8Array(rate);

  for (let offset = 0; offset < output.length; offset += rate) {
    // The first output block comes directly from the final absorbed state.
    for (let lane = 0; lane < rate / 8; lane++) {
      writeLaneLE(state[lane], block, lane * 8);
    }

    const count = Math.min(rate, output.length - offset);
    output.set(block.subarray(0, count), offset);

    // Only permute again if the caller needs more output.
    if (offset + count < output.length) {
      keccakF1600(state);
    }
  }

  return output;
}

function sponge(
  input: Uint8Array,
  rate: number,
  suffix: Suffix,
  outputLength: number
): Uint8Array {
  if (!Number.isSafeInteger(rate) || rate <= 0 || rate >= STATE_SIZE * 8 || rate % 8 !== 0) {
    throw new RangeError("Invalid sponge rate in bytes");
  }
  if (!Number.isSafeInteger(outputLength) || outputLength < 0) {
    throw new RangeError("Invalid sponge output length in bytes");
  }

  const state = new BigUint64Array(STATE_SIZE);
  absorb(state, pad(input, rate, suffix), rate);
  return squeeze(state, rate, outputLength);
}

// FIPS 202: rates and output lengths in bytes.
// This educational BigInt implementation is not guaranteed constant-time.
export function sha3_224(input: Uint8Array): Uint8Array {
  return sponge(input, 144, 0x06, 28);
}

export function sha3_256(input: Uint8Array): Uint8Array {
  return sponge(input, 136, 0x06, 32);
}

export function sha3_384(input: Uint8Array): Uint8Array {
  return sponge(input, 104, 0x06, 48);
}

export function sha3_512(input: Uint8Array): Uint8Array {
  return sponge(input, 72, 0x06, 64);
}

export function shake128(input: Uint8Array, outputLength: number): Uint8Array {
  return sponge(input, 168, 0x1f, outputLength);
}

export function shake256(input: Uint8Array, outputLength: number): Uint8Array {
  return sponge(input, 136, 0x1f, outputLength);
}

// SP 800-185 encoding: the integer value is big-endian, with a
// one-byte length prefix or suffix. String lengths are measured in bits.
function integerBytes(value: bigint): Uint8Array {
  if (value < 0n || value >= (1n << 2040n)) {
    throw new RangeError("Integer outside SP 800-185 encoding range");
  }

  const bytes: number[] = [];
  do {
    bytes.push(Number(value & 0xffn));
    value >>= 8n;
  } while (value !== 0n);

  return Uint8Array.from(bytes.reverse());
}

function concatBytes(...parts: Uint8Array[]): Uint8Array {
  const output = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    output.set(part, offset);
    offset += part.length;
  }
  return output;
}

function leftEncode(value: bigint): Uint8Array {
  const bytes = integerBytes(value);
  return concatBytes(Uint8Array.of(bytes.length), bytes);
}

function rightEncode(value: bigint): Uint8Array {
  const bytes = integerBytes(value);
  return concatBytes(bytes, Uint8Array.of(bytes.length));
}

function encodeString(input: Uint8Array): Uint8Array {
  return concatBytes(leftEncode(BigInt(input.length) * 8n), input);
}

// Unlike sponge padding, bytepad adds only zero bytes and does not
// append an extra block when the encoded input is already aligned.
function bytepad(input: Uint8Array, rate: number): Uint8Array {
  const encoded = concatBytes(leftEncode(BigInt(rate)), input);
  const output = new Uint8Array(Math.ceil(encoded.length / rate) * rate);
  output.set(encoded);
  return output;
}

type Label = string | Uint8Array;

function labelBytes(label: Label): Uint8Array {
  return typeof label === "string" ? new TextEncoder().encode(label) : label;
}

function validateOutputLength(outputLength: number): void {
  if (!Number.isSafeInteger(outputLength) || outputLength < 0) {
    throw new RangeError("Invalid sponge output length in bytes");
  }
}

// cSHAKE is identical to SHAKE when both labels are empty. Otherwise,
// the encoded labels form an aligned prefix and the suffix is 0x04.
function cshake(
  input: Uint8Array,
  rate: number,
  outputLength: number,
  functionName: Label,
  customization: Label
): Uint8Array {
  validateOutputLength(outputLength);
  const n = labelBytes(functionName);
  const s = labelBytes(customization);

  if (n.length === 0 && s.length === 0) {
    return sponge(input, rate, 0x1f, outputLength);
  }

  const prefix = bytepad(concatBytes(encodeString(n), encodeString(s)), rate);
  return sponge(concatBytes(prefix, input), rate, 0x04, outputLength);
}

// Application-specific labels belong in customization. Function names
// are reserved for standardized functions built from cSHAKE.
export function cshake128(
  input: Uint8Array,
  outputLength: number,
  functionName: Label = "",
  customization: Label = ""
): Uint8Array {
  return cshake(input, 168, outputLength, functionName, customization);
}

export function cshake256(
  input: Uint8Array,
  outputLength: number,
  functionName: Label = "",
  customization: Label = ""
): Uint8Array {
  return cshake(input, 136, outputLength, functionName, customization);
}

// KMAC binds the key and requested bit length to the input. KMACXOF
// instead encodes zero so shorter outputs are prefixes of longer ones.
// Use high-entropy keys; this is not a password-stretching algorithm.
// JavaScript BigInt is not guaranteed constant-time or securely erasable.
function kmac(
  key: Uint8Array,
  input: Uint8Array,
  rate: number,
  outputLength: number,
  customization: Label,
  xof: boolean
): Uint8Array {
  validateOutputLength(outputLength);
  const keyPrefix = bytepad(encodeString(key), rate);
  const length = rightEncode(xof ? 0n : BigInt(outputLength) * 8n);
  return cshake(concatBytes(keyPrefix, input, length), rate, outputLength, "KMAC", customization);
}

export function kmac128(
  key: Uint8Array,
  input: Uint8Array,
  outputLength: number,
  customization: Label = ""
): Uint8Array {
  return kmac(key, input, 168, outputLength, customization, false);
}

export function kmac256(
  key: Uint8Array,
  input: Uint8Array,
  outputLength: number,
  customization: Label = ""
): Uint8Array {
  return kmac(key, input, 136, outputLength, customization, false);
}

export function kmacxof128(
  key: Uint8Array,
  input: Uint8Array,
  outputLength: number,
  customization: Label = ""
): Uint8Array {
  return kmac(key, input, 168, outputLength, customization, true);
}

export function kmacxof256(
  key: Uint8Array,
  input: Uint8Array,
  outputLength: number,
  customization: Label = ""
): Uint8Array {
  return kmac(key, input, 136, outputLength, customization, true);
}
