// IETF ChaCha20, RFC 8439: 256-bit key, 96-bit nonce, 32-bit counter.
const CONSTANTS = [0x61707865, 0x3320646e, 0x79622d32, 0x6b206574];

function rotl(x: number, n: number): number {
  return (x << n) | (x >>> (32 - n));
}

function quarterRound(s: Uint32Array, a: number, b: number, c: number, d: number): void {
  let A = s[a], B = s[b], C = s[c], D = s[d];
  A = (A + B) | 0; D = rotl(D ^ A, 16);
  C = (C + D) | 0; B = rotl(B ^ C, 12);
  A = (A + B) | 0; D = rotl(D ^ A, 8);
  C = (C + D) | 0; B = rotl(B ^ C, 7);
  s[a] = A; s[b] = B; s[c] = C; s[d] = D;
}

function initialState(key: Uint8Array, nonce: Uint8Array, counter: number): Uint32Array {
  if (key.length !== 32 || nonce.length !== 12) {
    throw new RangeError("ChaCha20 requires a 32-byte key and 12-byte nonce");
  }
  if (!Number.isInteger(counter) || counter < 0 || counter > 0xffffffff) {
    throw new RangeError("Invalid ChaCha20 block counter");
  }
  const state = new Uint32Array(16);
  state.set(CONSTANTS);
  const k = new DataView(key.buffer, key.byteOffset, key.byteLength);
  const n = new DataView(nonce.buffer, nonce.byteOffset, nonce.byteLength);
  for (let i = 0; i < 8; i++) state[i + 4] = k.getUint32(i * 4, true);
  state[12] = counter;
  for (let i = 0; i < 3; i++) state[i + 13] = n.getUint32(i * 4, true);
  return state;
}

function generateBlock(state: Uint32Array, work: Uint32Array, output: DataView): void {
  work.set(state);
  for (let i = 0; i < 10; i++) {
    quarterRound(work, 0, 4, 8, 12);
    quarterRound(work, 1, 5, 9, 13);
    quarterRound(work, 2, 6, 10, 14);
    quarterRound(work, 3, 7, 11, 15);
    quarterRound(work, 0, 5, 10, 15);
    quarterRound(work, 1, 6, 11, 12);
    quarterRound(work, 2, 7, 8, 13);
    quarterRound(work, 3, 4, 9, 14);
  }
  for (let i = 0; i < 16; i++) output.setUint32(i * 4, work[i] + state[i], true);
}

export function chacha20Block(key: Uint8Array, nonce: Uint8Array, counter: number): Uint8Array {
  const state = initialState(key, nonce, counter);
  const work = new Uint32Array(16);
  const output = new Uint8Array(64);
  try {
    generateBlock(state, work, new DataView(output.buffer));
    return output;
  } finally {
    state.fill(0);
    work.fill(0);
  }
}

// Encryption and decryption are the same XOR operation. Never reuse
// a key/nonce pair across distinct messages. AEAD reserves counter zero.
export function chacha20(
  key: Uint8Array, nonce: Uint8Array, input: Uint8Array, counter = 1,
): Uint8Array {
  const state = initialState(key, nonce, counter);
  const blocks = Math.ceil(input.length / 64);
  if (blocks > 0x100000000 - counter) {
    state.fill(0);
    throw new RangeError("ChaCha20 counter would wrap");
  }
  const work = new Uint32Array(16);
  const block = new Uint8Array(64);
  const view = new DataView(block.buffer);
  const output = new Uint8Array(input.length);
  try {
    for (let offset = 0; offset < input.length; offset += 64) {
      generateBlock(state, work, view);
      const length = Math.min(64, input.length - offset);
      for (let i = 0; i < length; i++) output[offset + i] = input[offset + i] ^ block[i];
      state[12]++;
    }
    return output;
  } finally {
    state.fill(0);
    work.fill(0);
    block.fill(0);
  }
}
