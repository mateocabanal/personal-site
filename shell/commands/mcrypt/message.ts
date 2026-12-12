import { derivePasswordKey, deriveKey } from "./kdf.ts";
import { seal, open, verifyTag, TAG_LENGTH } from "./aead.ts";
import { decodeBytes, encodeBytes } from "./encoding.ts";
import type { DecryptOptions, EncryptOptions, Format } from "./worker-protocol.ts";
import {
  LEGACY_PREFIX, SALT_LENGTH, HEADER_LENGTH, MAX_BYTES,
  MAX_PACKET_BYTES, checkPasswordLength,
} from "./worker-protocol.ts";

// Compact packets carry salt || nonce || ciphertext || tag. The fixed v1
// profile is implicit, but its version byte remains authenticated in both
// encodings. Never silently change the parameters or key label for v1.
const VERSION = 1;
const KEY_LABEL = "mcrypt:kdf:v1:chacha20-poly1305";

function associatedData(header: Uint8Array, context?: string): Uint8Array {
  // The fixed-width prefix keeps the optional external context unambiguous.
  // Omitting it preserves the original v1 tag byte for byte.
  const extra = new TextEncoder().encode(context);
  const aad = new Uint8Array(1 + HEADER_LENGTH + extra.length);
  aad[0] = VERSION;
  aad.set(header, 1);
  aad.set(extra, 1 + HEADER_LENGTH);
  return aad;
}

function parsePacket(input: string, encoding: Format): Uint8Array {
  const fail = () => new Error("Invalid mcrypt message");
  // The dot in the legacy prefix cannot occur in compact base64url.
  const legacy = encoding === "base64url" && input.startsWith(LEGACY_PREFIX);
  const body = legacy ? input.slice(LEGACY_PREFIX.length) : input;
  let bytes: Uint8Array;
  try { bytes = decodeBytes(body, encoding, MAX_PACKET_BYTES + (legacy ? 1 : 0)); }
  catch { throw fail(); }
  if (legacy && bytes[0] !== VERSION) throw fail();
  const packet = legacy ? bytes.subarray(1) : bytes;
  if (packet.length < HEADER_LENGTH + TAG_LENGTH) throw fail();
  return packet;
}

function messageKey(password: Uint8Array, salt: Uint8Array): Uint8Array {
  checkPasswordLength(password.length);
  const master = derivePasswordKey(password, salt);
  try { return deriveKey(master, salt, 32, KEY_LABEL); }
  finally { master.fill(0); }
}

export function encryptMessage(
  input: string, password: Uint8Array, options: EncryptOptions = {},
): string {
  const plaintext = decodeBytes(input, options.encoding ?? "utf8", MAX_BYTES);
  const header = crypto.getRandomValues(new Uint8Array(HEADER_LENGTH));
  const salt = header.subarray(0, SALT_LENGTH);
  const nonce = header.subarray(SALT_LENGTH);
  let key: Uint8Array | undefined;
  try {
    key = messageKey(password, salt);
    const { ciphertext, tag } = seal(key, nonce, plaintext, associatedData(header, options.aad));
    const packet = new Uint8Array(header.length + ciphertext.length + tag.length);
    packet.set(header);
    packet.set(ciphertext, header.length);
    packet.set(tag, header.length + ciphertext.length);
    return encodeBytes(packet, options.format ?? "base64url");
  } finally {
    plaintext.fill(0);
    key?.fill(0);
  }
}

export function decryptMessage(
  input: string, password: Uint8Array, options: DecryptOptions = {},
): string {
  const packet = parsePacket(input, options.encoding ?? "base64url");
  const header = packet.subarray(0, HEADER_LENGTH);
  const salt = header.subarray(0, SALT_LENGTH);
  const nonce = header.subarray(SALT_LENGTH);
  const ciphertext = packet.subarray(HEADER_LENGTH, packet.length - TAG_LENGTH);
  const tag = packet.subarray(packet.length - TAG_LENGTH);
  const key = messageKey(password, salt);
  let plaintext: Uint8Array | undefined;
  try {
    const aad = associatedData(header, options.aad);
    if (options.verifyOnly) {
      verifyTag(key, nonce, ciphertext, tag, aad);
      return "Verified";
    }
    plaintext = open(key, nonce, ciphertext, tag, aad);
    if (options.format && options.format !== "utf8") return encodeBytes(plaintext, options.format);
    try {
      return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(plaintext);
    } catch {
      throw new Error("Plaintext is not valid UTF-8. Use --format hex or --format base64.");
    }
  } finally {
    key.fill(0);
    plaintext?.fill(0);
  }
}
