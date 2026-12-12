// RFC 8439 Poly1305: arithmetic modulo 2^130 - 5.
// Ten 13-bit limbs keep all products and accumulated sums exact in
// JavaScript Numbers, avoiding BigInt allocation in the hot loop.
const BASE = 8192;
const MASK = BASE - 1;
const ZERO = new Uint8Array(16);

function unpack(bytes: Uint8Array, start: number, length: number, out: Float64Array, marker: boolean): void {
  let acc = 0, bits = 0, limb = 0;
  for (let i = 0; i < length; i++) {
    acc |= bytes[start + i] << bits;
    bits += 8;
    if (bits >= 13) {
      out[limb++] += acc & MASK;
      acc >>>= 13;
      bits -= 13;
    }
  }
  if (marker) acc |= 1 << bits;
  if (limb < 10) out[limb] += acc;
}

// Internal streaming authenticator. A one-time key must never be reused.
class Poly1305 {
  private readonly r = new Float64Array(10);
  private readonly r5 = new Float64Array(10);
  private readonly h = new Float64Array(10);
  private readonly d = new Float64Array(10);
  private readonly s: Uint8Array;
  private readonly pending = new Uint8Array(16);
  private used = 0;

  constructor(key: Uint8Array) {
    if (key.length !== 32) throw new RangeError("Poly1305 requires a 32-byte one-time key");
    const clamped = Uint8Array.from(key.subarray(0, 16));
    clamped[3] &= 15; clamped[7] &= 15; clamped[11] &= 15; clamped[15] &= 15;
    clamped[4] &= 252; clamped[8] &= 252; clamped[12] &= 252;
    unpack(clamped, 0, 16, this.r, false);
    for (let i = 0; i < 10; i++) this.r5[i] = 5 * this.r[i];
    this.s = Uint8Array.from(key.subarray(16));
    clamped.fill(0);
  }

  private block(bytes: Uint8Array, offset: number, length: number): void {
    const { h, r, r5, d } = this;
    unpack(bytes, offset, length, h, true);

    // Wrap terms above bit 130 using 2^130 == 5 (mod p).
    for (let i = 0; i < 10; i++) {
      let sum = 0;
      for (let j = 0; j <= i; j++) sum += h[j] * r[i - j];
      for (let j = i + 1; j < 10; j++) sum += h[j] * r5[i + 10 - j];
      d[i] = sum;
    }

    let carry = 0;
    for (let i = 0; i < 10; i++) {
      const value = d[i] + carry;
      h[i] = value & MASK;
      carry = Math.floor(value / BASE);
    }
    h[0] += carry * 5;
    // Two fixed passes suffice: after the first, at most a single
    // carry can wrap into limb zero; the second resolves it.
    for (let pass = 0; pass < 2; pass++) {
      carry = 0;
      for (let i = 0; i < 10; i++) {
        const value = h[i] + carry;
        h[i] = value & MASK;
        carry = Math.floor(value / BASE);
      }
      h[0] += carry * 5;
    }
  }

  update(input: Uint8Array): void {
    let offset = 0;
    if (this.used) {
      const count = Math.min(16 - this.used, input.length);
      this.pending.set(input.subarray(0, count), this.used);
      this.used += count;
      offset = count;
      if (this.used === 16) {
        this.block(this.pending, 0, 16);
        this.used = 0;
      }
    }
    while (offset + 16 <= input.length) {
      this.block(input, offset, 16);
      offset += 16;
    }
    if (offset < input.length) {
      this.pending.set(input.subarray(offset));
      this.used = input.length - offset;
    }
  }

  finish(): Uint8Array {
    if (this.used) this.block(this.pending, 0, this.used);

    // Canonicalize h by selecting h - p if h >= p. Adding five and
    // checking the carry out of bit 130 implements this subtraction.
    const { h, d } = this;
    let carry = 5;
    for (let i = 0; i < 10; i++) {
      const value = h[i] + carry;
      d[i] = value & MASK;
      carry = value >>> 13;
    }
    const select = -carry;
    for (let i = 0; i < 10; i++) h[i] = (h[i] & ~select) | (d[i] & select);

    // Add s modulo 2^128, serializing the low 128 bits little-endian.
    const tag = new Uint8Array(16);
    let acc = 0, bits = 0, pos = 0;
    carry = 0;
    for (let i = 0; i < 10; i++) {
      acc |= h[i] << bits;
      bits += 13;
      while (bits >= 8 && pos < 16) {
        const value = (acc & 255) + this.s[pos] + carry;
        tag[pos++] = value;
        carry = value >>> 8;
        acc >>>= 8;
        bits -= 8;
      }
    }
    this.r.fill(0); this.r5.fill(0); h.fill(0); d.fill(0);
    this.s.fill(0); this.pending.fill(0);
    return tag;
  }
}

export function poly1305(key: Uint8Array, message: Uint8Array): Uint8Array {
  const mac = new Poly1305(key);
  mac.update(message);
  return mac.finish();
}

// RFC 8439 AEAD transcript: AAD || pad16 || ciphertext || pad16 ||
// LE64(aad.length) || LE64(ciphertext.length). No full transcript copy.
export function poly1305AeadTag(
  key: Uint8Array, aad: Uint8Array, ciphertext: Uint8Array,
): Uint8Array {
  const mac = new Poly1305(key);
  mac.update(aad);
  mac.update(ZERO.subarray(0, (16 - aad.length % 16) % 16));
  mac.update(ciphertext);
  mac.update(ZERO.subarray(0, (16 - ciphertext.length % 16) % 16));
  const lengths = new Uint8Array(16);
  const view = new DataView(lengths.buffer);
  view.setBigUint64(0, BigInt(aad.length), true);
  view.setBigUint64(8, BigInt(ciphertext.length), true);
  mac.update(lengths);
  return mac.finish();
}
