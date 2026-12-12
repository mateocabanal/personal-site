import assert from "node:assert/strict";
import { test } from "node:test";
import { deriveKey } from "../shell/commands/mcrypt/kdf.ts";

// Fixed public test key; never use this predictable value as a real key.
// Expected values generated independently with OpenSSL KMAC256.
const key = Uint8Array.from({ length: 32 }, (_, i) => i);
const context = Uint8Array.from(Buffer.from("00112233445566778899aabbccddeeff", "hex"));
const enc = "mcrypt:kdf:v1:encryption";
const auth = "mcrypt:kdf:v1:authentication";
const hex = (bytes: Uint8Array) => Buffer.from(bytes).toString("hex");

test("KMAC256 KDF matches independent OpenSSL reference vectors", () => {
  assert.equal(hex(deriveKey(key, context, 32, enc)),
    "5d3699c2c31e6ff137726625173b564f60ceed854d345e6418cd0d8456be5c1b");
  assert.equal(hex(deriveKey(key, context, 32, auth)),
    "82a9283185df84ec8ccc09add8ae7ca1dd4167fee83d6282dd7465cafd3e2b25");
  assert.equal(hex(deriveKey(key, context, 64, enc)),
    "79c96322c0259faf21a7b3ee7158eea5f316b0e8d923b2fa22215346bfa2eede0fb59c8f3c624d05c3a28a55c0b2564249e6a3070123a0bd06cc02e76c9d3e12");
  // 137 bytes spans two squeeze blocks of the KMAC256 sponge.
  assert.equal(hex(deriveKey(key, new Uint8Array(0), 137, "mcrypt:kdf:v1:test")),
    "1872e33be54045e6a4021f706dfbb3ad3d01b1bdcbc92ae12ba04a50b606ce5322f34bffa0964e43438b4980cbcfe2bb09ff0967bc0ca7077bc676c8c4740190573f1b2c9816d3723f981a82e31c9ebee401e552b4ee3c1f564d7a81148a69bf4e0bd15c88b6cb6dd87dc91d394652089c90ab34a1f26ac019fa23c8993c10b26da993e43f2b1be02b");
});

test("KDF is deterministic and separates labels, contexts, keys and lengths", () => {
  const result = deriveKey(key, context, 32, enc);
  assert.deepEqual(result, deriveKey(key, context, 32, enc));
  assert.notDeepEqual(result, deriveKey(key, context, 32, auth));
  assert.notDeepEqual(result, deriveKey(key, new Uint8Array(16), 32, enc));
  const otherKey = key.slice();
  otherKey[0] ^= 1;
  assert.notDeepEqual(result, deriveKey(otherKey, context, 32, enc));
  assert.notDeepEqual(result, deriveKey(key, context, 64, enc).subarray(0, 32));
});

test("KDF supports byte labels and does not modify caller buffers", () => {
  const label = new TextEncoder().encode(enc);
  const keyBefore = key.slice();
  const contextBefore = context.slice();
  const labelBefore = label.slice();
  const a = deriveKey(key, context, 32, label);
  const b = deriveKey(key, context, 32, enc);
  assert.deepEqual(a, b);
  a.fill(0);
  assert.notDeepEqual(a, b);
  assert.deepEqual(key, keyBefore);
  assert.deepEqual(context, contextBefore);
  assert.deepEqual(label, labelBefore);
});

test("KDF validates its application profile", () => {
  for (const length of [0, 1, 16, 31]) {
    assert.throws(() => deriveKey(new Uint8Array(length), context, 32, enc), RangeError);
  }
  for (const length of [0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => deriveKey(key, context, length, enc), RangeError);
  }
  for (const label of ["", new Uint8Array(0)]) {
    assert.throws(() => deriveKey(key, context, 32, label), RangeError);
  }
  assert.equal(deriveKey(new Uint8Array(64), context, 1, enc).length, 1);
});
