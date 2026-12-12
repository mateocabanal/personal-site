import assert from "node:assert/strict";
import { argon2Sync, createHash } from "node:crypto";
import { test } from "node:test";
import { blake2b } from "../shell/commands/mcrypt/blake2b.ts";
import { argon2id } from "../shell/commands/mcrypt/argon2id.ts";
import { derivePasswordKey, deriveKey, PASSWORD_KDF_V1 } from "../shell/commands/mcrypt/kdf.ts";

const hex = (bytes: Uint8Array) => Buffer.from(bytes).toString("hex");
const sequence = (length: number, seed = 0) =>
  Uint8Array.from({ length }, (_, i) => (i * 73 + seed) & 255);

test("BLAKE2b-512 matches Node crypto at block boundaries", () => {
  for (const length of [0, 1, 127, 128, 129, 255, 256, 257, 1024]) {
    const input = sequence(length);
    assert.equal(hex(blake2b(input)), createHash("blake2b512").update(input).digest("hex"));
  }
});

test("BLAKE2b variable-length output matches independent Python hashlib vectors", () => {
  assert.equal(hex(blake2b(new TextEncoder().encode("abc"), 32)),
    "bddd813c634239723171ef3fee98579b94964e3bb1cb3e427262c8c068d52319");
  assert.equal(hex(blake2b(Uint8Array.from({ length: 256 }, (_, i) => i), 17)),
    "66bbc572c635d727f376c754cd3ea02242");
  for (const length of [0, -1, 65, 1.5, NaN]) {
    assert.throws(() => blake2b(new Uint8Array(), length), RangeError);
  }
});

test("Argon2id RFC 9106 section 5.3 official vector", () => {
  const password = new Uint8Array(32).fill(1);
  const salt = new Uint8Array(16).fill(2);
  const secret = new Uint8Array(8).fill(3);
  const associatedData = new Uint8Array(12).fill(4);
  const actual = argon2id(password, salt, {
    memoryKiB: 32, passes: 3, parallelism: 4, outputLength: 32,
    secret, associatedData,
  });
  assert.equal(hex(actual), "0d640df58d78766c08c037a34a8b53c9d01ef0452d75b65eb52520e96b01e659");
  assert.deepEqual(password, new Uint8Array(32).fill(1));
  assert.deepEqual(salt, new Uint8Array(16).fill(2));
  assert.deepEqual(secret, new Uint8Array(8).fill(3));
  assert.deepEqual(associatedData, new Uint8Array(12).fill(4));
});

test("Argon2id matches native reference across cost, lane and tag boundaries", () => {
  const cases = [
    [8, 1, 1, 4], [17, 2, 2, 65], [36, 3, 3, 32],
    [511, 1, 1, 64], [512, 1, 1, 63], [513, 2, 1, 97],
    [1024, 2, 2, 32], [3073, 1, 3, 128], [4096, 3, 4, 32],
    [128, 2, 8, 33], [128, 1, 16, 65], [33, 2, 4, 32],
  ];
  for (const [memory, passes, parallelism, tagLength] of cases) {
    const message = sequence(23, memory);
    const nonce = sequence(16, passes);
    const secret = sequence(8, tagLength);
    const associatedData = sequence(23, parallelism);
    const native = argon2Sync("argon2id", {
      message, nonce, memory, passes, parallelism, tagLength, secret, associatedData,
    });
    const own = argon2id(message, nonce, {
      memoryKiB: memory, passes, parallelism, outputLength: tagLength, secret, associatedData,
    });
    assert.deepEqual(Buffer.from(own), native, JSON.stringify([memory, passes, parallelism, tagLength]));
  }
});

test("Argon2id separates salt, password, and parameters", () => {
  const password = sequence(24);
  const salt = sequence(16);
  const opts = { memoryKiB: 32, passes: 1, parallelism: 1, outputLength: 32 };
  const a = argon2id(password, salt, opts);
  assert.deepEqual(a, argon2id(password, salt, opts));
  assert.notDeepEqual(a, argon2id(sequence(24, 1), salt, opts));
  assert.notDeepEqual(a, argon2id(password, sequence(16, 1), opts));
  assert.notDeepEqual(a, argon2id(password, salt, { ...opts, passes: 2 }));
  assert.notDeepEqual(a, argon2id(password, salt, { ...opts, outputLength: 64 }).subarray(0, 32));
});

test("Password KDF V1 matches native reference at full cost; composes with KMAC", () => {
  const password = new TextEncoder().encode("a sample test password");
  const salt = sequence(16);
  const result = derivePasswordKey(password, salt);
  const native = argon2Sync("argon2id", {
    message: password, nonce: salt, memory: 65536,
    passes: 3, parallelism: 4, tagLength: 32,
  });
  assert.deepEqual(Buffer.from(result), native);
  assert.deepEqual(PASSWORD_KDF_V1, {
    algorithm: "argon2id", version: 0x13, memoryKiB: 65536,
    passes: 3, parallelism: 4, outputLength: 32,
  });
  const enc = deriveKey(result, salt, 32, "mcrypt:kdf:v1:encryption");
  const auth = deriveKey(result, salt, 32, "mcrypt:kdf:v1:authentication");
  assert.equal(enc.length, 32);
  assert.equal(auth.length, 32);
  assert.notDeepEqual(enc, auth);
});

test("Argon2id validates bounds and password profile rejects empty password/short salt", () => {
  const password = sequence(24);
  const salt = sequence(16);
  for (const opts of [
    { parallelism: 0 }, { parallelism: 17 }, { parallelism: 1.5 },
    { memoryKiB: 31 }, { memoryKiB: 262145 }, { memoryKiB: NaN },
    { passes: 0 }, { passes: 11 }, { passes: Infinity },
    { outputLength: 3 }, { outputLength: 1025 }, { outputLength: 1.5 },
  ]) {
    assert.throws(() => argon2id(password, salt, opts), RangeError);
  }
  assert.throws(() => argon2id(password, new Uint8Array(7)), RangeError);
  assert.throws(() => derivePasswordKey(new Uint8Array(), salt), RangeError);
  assert.throws(() => derivePasswordKey(password, new Uint8Array(15)), RangeError);
});
