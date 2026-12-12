import { kmac256 } from "./keccak.ts";
import { argon2id } from "./argon2id.ts";

// NIST SP 800-108 Rev. 1, Section 4.4: key expansion using KMAC.
// K_OUT = KMAC256(K_IN, Context, L, Label).
// The KMAC implementation already encodes L in bits.
//
// This application profile requires a high-entropy master key of at
// least 32 bytes and a nonempty label dedicated to each key's purpose.
// Key length alone cannot establish entropy. Do not pass a password
// or a raw, nonuniform key-agreement secret directly to this function.
//
// Context is public, e.g. a random per-message salt or a session ID.
// If combining multiple context fields, use unambiguous framing.
// Output lengths are in bytes. Keep labels unique across protocols,
// versions and purposes, e.g. "mcrypt:kdf:v1:encryption".
//
// Educational implementation: JavaScript BigInt is not guaranteed
// constant-time, and secret intermediates cannot be reliably erased.
export function deriveKey(
  masterKey: Uint8Array,
  context: Uint8Array,
  outputLength: number,
  label: string | Uint8Array
): Uint8Array {
  if (masterKey.length < 32) {
    throw new RangeError("KDF requires at least 32 bytes of high-entropy key material");
  }
  if (!Number.isSafeInteger(outputLength) || outputLength <= 0) {
    throw new RangeError("KDF output length must be a positive integer in bytes");
  }
  if (label.length === 0) {
    throw new RangeError("KDF requires a nonempty purpose label");
  }

  return kmac256(masterKey, context, outputLength, label);
}

// Versioned password-to-master-key profile (RFC 9106's second
// recommended option). Store the profile/version and random salt
// with any encrypted payload so that the key can be reconstructed.
export const PASSWORD_KDF_V1 = Object.freeze({
  algorithm: "argon2id",
  version: 0x13,
  memoryKiB: 65536,
  passes: 3,
  parallelism: 4,
  outputLength: 32,
} as const);

// Unlike deriveKey(), this function deliberately consumes memory and
// CPU. It is synchronous; invoke it in a worker in a browser UI.
// A 32-byte result is suitable as the input to deriveKey(), but its
// effective security is still limited by the password's entropy.
export function derivePasswordKey(
  password: Uint8Array,
  salt: Uint8Array
): Uint8Array {
  if (password.length === 0) {
    throw new RangeError("Password must not be empty");
  }
  if (salt.length < 16) {
    throw new RangeError("Password KDF requires at least 16 bytes of salt");
  }
  return argon2id(password, salt, PASSWORD_KDF_V1);
}
