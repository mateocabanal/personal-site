import assert from "node:assert/strict";
import { test } from "node:test";
import { inputError } from "../shell/input.ts";
import { decryptMessage, encryptMessage } from "../shell/commands/mcrypt/message.ts";
import { MAX_BYTES, MAX_PACKET_CHARS, MAX_PASSWORD_BYTES } from "../shell/commands/mcrypt/worker-protocol.ts";

test("prompt limits accept whole UTF-8 messages and reject overflow without truncation", () => {
  for (const maxBytes of [MAX_BYTES, MAX_PASSWORD_BYTES]) {
    const limit = { maxBytes };
    for (const full of ["x".repeat(maxBytes), "雪".repeat((maxBytes - 1) / 3) + "x", "🌌".repeat(maxBytes / 4)]) {
      assert.equal(Buffer.byteLength(full), maxBytes);
      assert.equal(inputError(full, limit), undefined);
      assert.match(inputError(full + "x", limit)!, /UTF-8 bytes/);
    }
  }
  assert.equal(inputError("alpha\nbeta", { maxBytes: 10 }), undefined);
  assert.match(inputError("alpha\nbeta", { maxBytes: 9 })!, /UTF-8 bytes/);
  assert.equal(inputError("x".repeat(500), {}), undefined);
  assert.match(inputError("x".repeat(501), {})!, /500/);
});

test("the encrypted message prompt fits maximum-size compact and legacy packets", () => {
  const packet = "mcrypt1." + Buffer.alloc(29 + 1024 * 1024 + 16).toString("base64url");
  const compact = Buffer.alloc(28 + 1024 * 1024 + 16).toString("base64url");
  const limit = { maxLength: MAX_PACKET_CHARS };
  assert.equal(MAX_PACKET_CHARS, 1398170);
  assert.equal(compact.length, 1398160);
  assert.equal(inputError(compact, limit), undefined);
  assert.equal(inputError(packet, limit), undefined);
  assert.match(inputError(packet + "A", limit)!, /1398170/);
});

// Generated independently with Node's argon2Sync, OpenSSL KMAC-256 and
// Node's chacha20-poly1305. Each header is 01 || salt[16] || nonce[12].
// Salt and nonce are successive bytes starting at 00, 20, 40 respectively.
const vectors = [
  {
    plaintext: "Hello, 雪!",
    packet: "mcrypt1.AQABAgMEBQYHCAkKCwwNDg8QERITFBUWFxgZGhuwvmkcbes2UY_D8AyCCDOiKnkOor8P5-DtSKw",
  },
  {
    plaintext: "",
    packet: "mcrypt1.ASAhIiMkJSYnKCkqKywtLi8wMTIzNDU2Nzg5Ojtm-PXgJz0J7vPyBrIW9eJT",
  },
  {
    plaintext: "\uFEFFalpha\r\nbeta 🌊e\u0301\u0000",
    packet: "mcrypt1.AUBBQkNERUZHSElKS0xNTk9QUVJTVFVWV1hZWluoBMIH_eCgYC6tYiwKFr4Phfysxb-fNZrSQvULU73EyKF4DE9UCBk",
  },
];

test("mcrypt1 decrypts independent v1 packets verbatim", () => {
  const password = new TextEncoder().encode("public test vector");
  for (const { plaintext, packet } of vectors) {
    assert.equal(decryptMessage(packet, password), plaintext);
  }
});

test("compact output omits both identifiers and preserves the reference ciphertext and tag", t => {
  const { plaintext } = vectors[0];
  t.mock.method(crypto, "getRandomValues", (bytes: Uint8Array) => {
    assert.equal(bytes.length, 28);
    for (let i = 0; i < bytes.length; i++) bytes[i] = i;
    return bytes;
  });
  const compact = "AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaG7C-aRxt6zZRj8PwDIIIM6IqeQ6ivw_n4O1IrA";
  const password = new TextEncoder().encode("public test vector");
  assert.equal(encryptMessage(plaintext, password), compact);
  assert.equal(decryptMessage(compact, password), plaintext);
});

test("the shortest compact packet carries an empty plaintext", () => {
  const packet = "ICEiIyQlJicoKSorLC0uLzAxMjM0NTY3ODk6O2b49eAnPQnu8_IGshb14lM";
  assert.equal(Buffer.from(packet, "base64url").length, 44);
  assert.equal(decryptMessage(packet, new TextEncoder().encode("public test vector")), "");
});
