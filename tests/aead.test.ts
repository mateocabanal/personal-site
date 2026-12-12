import assert from "node:assert/strict";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { test } from "node:test";
import { chacha20, chacha20Block } from "../shell/commands/mcrypt/chacha20.ts";
import { poly1305 } from "../shell/commands/mcrypt/poly1305.ts";
import { seal, open } from "../shell/commands/mcrypt/aead.ts";
import { encryptMessage, decryptMessage } from "../shell/commands/mcrypt/message.ts";

const b = (hex: string) => Buffer.from(hex, "hex");
const hex = (bytes: Uint8Array) => Buffer.from(bytes).toString("hex");

test("RFC 8439 ChaCha20 block and counter boundaries", () => {
  const key = Uint8Array.from({ length: 32 }, (_, i) => i);
  const nonce = b("000000090000004a00000000");
  assert.equal(hex(chacha20Block(key, nonce, 1)),
    "10f1e7e4d13b5915500fdd1fa32071c4c7d1f4c733c068030422aa9ac3d46c4ed2826446079faa0914c2d705d98b02a2b5129cd1de164eb9cbd083e8a2503c4e");
  assert.equal(chacha20(key, nonce, new Uint8Array(64), 0xffffffff).length, 64);
  assert.throws(() => chacha20(key, nonce, new Uint8Array(65), 0xffffffff), RangeError);
  assert.throws(() => chacha20Block(new Uint8Array(31), nonce, 0), RangeError);
  assert.throws(() => chacha20Block(key, new Uint8Array(11), 0), RangeError);
  assert.throws(() => chacha20Block(key, nonce, -1), RangeError);
});

test("RFC 8439 Poly1305 known answer and key immutability", () => {
  const key = b("85d6be7857556d337f4452fe42d506a80103808afb0db2fd4abff6af4149f51b");
  const before = Buffer.from(key);
  assert.equal(hex(poly1305(key, Buffer.from("Cryptographic Forum Research Group"))),
    "a8061dc1305136c6c22b8baf0c0127a9");
  assert.deepEqual(key, before);
  assert.deepEqual(Buffer.from(poly1305(key, new Uint8Array())), key.subarray(16));
});

function le(input: Uint8Array): bigint {
  let n = 0n;
  for (let i = input.length - 1; i >= 0; i--) n = (n << 8n) | BigInt(input[i]);
  return n;
}

function referencePoly(key: Uint8Array, message: Uint8Array): Uint8Array {
  const p = (1n << 130n) - 5n;
  const r = le(key.subarray(0, 16)) & 0x0ffffffc0ffffffc0ffffffc0fffffffn;
  let h = 0n;
  for (let offset = 0; offset < message.length; offset += 16) {
    const block = message.subarray(offset, offset + 16);
    h = ((h + le(block) + (1n << BigInt(8 * block.length))) * r) % p;
  }
  let t = (h + le(key.subarray(16))) & ((1n << 128n) - 1n);
  const result = new Uint8Array(16);
  for (let i = 0; i < 16; i++) { result[i] = Number(t & 255n); t >>= 8n; }
  return result;
}

test("Optimized Poly1305 matches independent BigInt arithmetic", () => {
  for (let i = 0; i < 300; i++) {
    const key = randomBytes(32), message = randomBytes(i * 3);
    const before = Buffer.from(key);
    assert.deepEqual(poly1305(key, message), referencePoly(key, message));
    assert.deepEqual(key, before);
  }
  const key = new Uint8Array(32).fill(255);
  const message = new Uint8Array(65537).fill(255);
  assert.deepEqual(poly1305(key, message), referencePoly(key, message));
});

test("RFC 8439 section 2.8.2 ChaCha20-Poly1305 AEAD known answer", () => {
  const key = Uint8Array.from({ length: 32 }, (_, i) => i + 128);
  const nonce = b("070000004041424344454647");
  const aad = b("50515253c0c1c2c3c4c5c6c7");
  const plaintext = Buffer.from("Ladies and Gentlemen of the class of '99: If I could offer you only one tip for the future, sunscreen would be it.");
  const result = seal(key, nonce, plaintext, aad);
  assert.equal(hex(result.ciphertext),
    "d31a8d34648e60db7b86afbc53ef7ec2a4aded51296e08fea9e2b5a736ee62d63dbea45e8ca9671282fafb69da92728b1a71de0a9e060b2905d6a5b67ecd3b3692ddbd7f2d778b8c9803aee328091b58fab324e4fad675945585808b4831d7bc3ff4def08e4b7a9de576d26586cec64b6116");
  assert.equal(hex(result.tag), "1ae10b594f09e26a7e902ecbd0600691");
  assert.deepEqual(Buffer.from(open(key, nonce, result.ciphertext, result.tag, aad)), plaintext);
});

test("AEAD interoperates with native Node crypto across block boundaries", () => {
  for (const length of [...Array.from({ length: 150 }, (_, i) => i * 3), 63, 64, 65, 1024 * 1024]) {
    const key = randomBytes(32), nonce = randomBytes(12);
    const message = randomBytes(length), aad = randomBytes(length % 37);
    const before = Buffer.from(key);
    const cipher = createCipheriv("chacha20-poly1305", key, nonce, { authTagLength: 16 });
    cipher.setAAD(aad);
    const expected = Buffer.concat([cipher.update(message), cipher.final()]);
    const actual = seal(key, nonce, message, aad);
    assert.deepEqual(Buffer.from(actual.ciphertext), expected);
    assert.deepEqual(Buffer.from(actual.tag), cipher.getAuthTag());
    assert.deepEqual(Buffer.from(open(key, nonce, actual.ciphertext, actual.tag, aad)), message);
    const decipher = createDecipheriv("chacha20-poly1305", key, nonce, { authTagLength: 16 });
    decipher.setAAD(aad);
    decipher.setAuthTag(actual.tag);
    assert.deepEqual(Buffer.concat([decipher.update(actual.ciphertext), decipher.final()]), message);
    assert.deepEqual(key, before);
  }
});

test("AEAD rejects changes to the key, nonce, AAD, ciphertext and tag", () => {
  const key = randomBytes(32), nonce = randomBytes(12), aad = randomBytes(29);
  const plaintext = randomBytes(65);
  const { ciphertext, tag } = seal(key, nonce, plaintext, aad);
  const flipped = (x: Uint8Array) => { const y = Uint8Array.from(x); y[0] ^= 1; return y; };
  assert.throws(() => open(flipped(key), nonce, ciphertext, tag, aad), /Authentication failed/);
  assert.throws(() => open(key, flipped(nonce), ciphertext, tag, aad), /Authentication failed/);
  assert.throws(() => open(key, nonce, flipped(ciphertext), tag, aad), /Authentication failed/);
  assert.throws(() => open(key, nonce, ciphertext, flipped(tag), aad), /Authentication failed/);
  assert.throws(() => open(key, nonce, ciphertext, tag, flipped(aad)), /Authentication failed/);
  assert.throws(() => open(key, nonce, ciphertext, tag.subarray(1), aad), /Authentication failed/);
});

test("compact mcrypt packet round-trips Unicode with the full password KDF", () => {
  const password = new TextEncoder().encode("test passphrase");
  const original = password.slice();
  const message = "Unicode test: 雪 🌌 café";
  const packet = encryptMessage(message, password);
  assert.match(packet, /^[A-Za-z0-9_-]+$/);
  const bytes = Buffer.from(packet, "base64url");
  assert.equal(bytes.length, 16 + 12 + new TextEncoder().encode(message).length + 16);
  assert.equal(decryptMessage(packet, password), message);
  assert.deepEqual(password, original);
  const tampered = Buffer.from(bytes);
  tampered[tampered.length - 1] ^= 1;
  assert.throws(() => decryptMessage(tampered.toString("base64url"), password), /Authentication failed/);
});

test("mcrypt rejects malformed packets and passwords before expensive derivation", () => {
  const password = new Uint8Array(32).fill(1);
  for (const packet of [
    "", "mcrypt1.", "mcrypt1.a", "mcrypt1.@@@", "mcrypt2.aaaa",
    "mcrypt1." + Buffer.alloc(45, 2).toString("base64url"),
    Buffer.alloc(43).toString("base64url"), "A".repeat(58) + "B",
    "A".repeat(59) + "=", "A".repeat(1398162),
  ]) {
    assert.throws(() => decryptMessage(packet, password), /Invalid mcrypt message/);
  }
  assert.throws(() => encryptMessage("hello", new Uint8Array()), /Password/);
  assert.throws(() => encryptMessage("hello", new Uint8Array(4097)), /Password/);
  assert.throws(() => encryptMessage("x".repeat(1024 * 1024 + 1), password), RangeError);
});
