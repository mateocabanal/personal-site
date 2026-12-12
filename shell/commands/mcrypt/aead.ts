import { chacha20, chacha20Block } from "./chacha20.ts";
import { poly1305AeadTag } from "./poly1305.ts";

const EMPTY = new Uint8Array(0);
export const TAG_LENGTH = 16;

export interface SealedMessage {
  ciphertext: Uint8Array;
  tag: Uint8Array;
}

// ChaCha20-Poly1305 as specified by RFC 8439. Counter zero yields the
// one-time Poly1305 key; plaintext encryption starts at counter one.
// Reusing a key/nonce pair invalidates the security of the construction.
export function seal(
  key: Uint8Array, nonce: Uint8Array, plaintext: Uint8Array, aad: Uint8Array = EMPTY,
): SealedMessage {
  const block = chacha20Block(key, nonce, 0);
  try {
    const ciphertext = chacha20(key, nonce, plaintext, 1);
    const tag = poly1305AeadTag(block.subarray(0, 32), aad, ciphertext);
    return { ciphertext, tag };
  } finally {
    block.fill(0);
  }
}

// Authenticate before decrypting. The comparison visits all tag bytes;
// JavaScript itself cannot provide a strict constant-time guarantee.
export function verifyTag(
  key: Uint8Array, nonce: Uint8Array, ciphertext: Uint8Array,
  tag: Uint8Array, aad: Uint8Array = EMPTY,
): void {
  if (tag.length !== TAG_LENGTH) throw new Error("Authentication failed");
  const block = chacha20Block(key, nonce, 0);
  try {
    const expected = poly1305AeadTag(block.subarray(0, 32), aad, ciphertext);
    let difference = 0;
    for (let i = 0; i < TAG_LENGTH; i++) difference |= expected[i] ^ tag[i];
    expected.fill(0);
    if (difference !== 0) throw new Error("Authentication failed");
  } finally {
    block.fill(0);
  }
}

export function open(
  key: Uint8Array, nonce: Uint8Array, ciphertext: Uint8Array,
  tag: Uint8Array, aad: Uint8Array = EMPTY,
): Uint8Array {
  verifyTag(key, nonce, ciphertext, tag, aad);
  return chacha20(key, nonce, ciphertext, 1);
}
