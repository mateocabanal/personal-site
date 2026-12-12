import { blake2b } from "./blake2b.ts";
import {
  sha3_224, sha3_256, sha3_384, sha3_512, shake128, shake256, cshake128, cshake256,
  kmac128, kmac256, kmacxof128, kmacxof256,
} from "./keccak.ts";
import { encodeBytes, decodeBytes } from "./encoding.ts";
import { MAX_BYTES, MAX_PASSWORD_BYTES, checkDigestOptions } from "./worker-protocol.ts";
import type { McryptRequest } from "./worker-protocol.ts";

type DigestRequest = Extract<McryptRequest, { operation: "hash" | "mac" }>;

const sha2 = { sha256: "SHA-256", sha384: "SHA-384", sha512: "SHA-512" };
const hmac = { "hmac-sha256": "SHA-256", "hmac-sha384": "SHA-384", "hmac-sha512": "SHA-512" };

async function compute(request: DigestRequest, input: Uint8Array<ArrayBuffer>): Promise<Uint8Array> {
  const { algorithm, length = 32, custom } = request;
  if (request.operation === "hash") {
    switch (algorithm) {
      case "sha256": case "sha384": case "sha512":
        return new Uint8Array(await crypto.subtle.digest(sha2[algorithm], input));
      case "sha3-224": return sha3_224(input);
      case "sha3-256": return sha3_256(input);
      case "sha3-384": return sha3_384(input);
      case "sha3-512": return sha3_512(input);
      case "blake2b": return blake2b(input, request.length);
      case "shake128": return shake128(input, length);
      case "shake256": return shake256(input, length);
      case "cshake128": return cshake128(input, length, "", custom);
      case "cshake256": return cshake256(input, length, "", custom);
    }
  } else {
    const { key } = request;
    if (!key.length || key.length > MAX_PASSWORD_BYTES) throw new RangeError("Invalid MAC key length");
    switch (algorithm) {
      case "hmac-sha256": case "hmac-sha384": case "hmac-sha512": {
        const signingKey = await crypto.subtle.importKey("raw", key,
          { name: "HMAC", hash: hmac[algorithm] }, false, ["sign"]);
        return new Uint8Array(await crypto.subtle.sign("HMAC", signingKey, input));
      }
      case "kmac128": return kmac128(key, input, length, custom);
      case "kmac256": return kmac256(key, input, length, custom);
      case "kmacxof128": return kmacxof128(key, input, length, custom);
      case "kmacxof256": return kmacxof256(key, input, length, custom);
    }
  }
  throw new Error("Unknown mcrypt algorithm");
}

export async function digest(request: DigestRequest): Promise<string> {
  checkDigestOptions(request.algorithm, request.length, request.custom);
  const input = decodeBytes(request.input, request.encoding, MAX_BYTES);
  let bytes: Uint8Array | undefined;
  try {
    bytes = await compute(request, input);
    const expected = request.check;
    if (!expected) return encodeBytes(bytes, request.format);
    // Visit the entire result even if the first byte differs. Never accept a prefix.
    let difference = bytes.length ^ expected.length;
    for (let i = 0; i < bytes.length; i++) difference |= bytes[i] ^ expected[i];
    if (difference) throw new Error("Verification failed");
    return "Verified";
  } finally {
    bytes?.fill(0);
    input.fill(0);
  }
}
