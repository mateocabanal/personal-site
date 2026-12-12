// Public v1 framing and input limits shared by the UI and the worker.
export const LEGACY_PREFIX = "mcrypt1.";
export const SALT_LENGTH = 16;
export const HEADER_LENGTH = SALT_LENGTH + 12; // salt and nonce
export const MAX_BYTES = 1024 * 1024;
export const MAX_PASSWORD_BYTES = 4096;
// The prompt must still fit legacy packets with an explicit version byte.
export const MAX_PACKET_BYTES = HEADER_LENGTH + MAX_BYTES + 16; // includes the Poly1305 tag
export const MAX_COMPACT_CHARS = Math.ceil(MAX_PACKET_BYTES * 4 / 3);
export const MAX_PACKET_CHARS = LEGACY_PREFIX.length + Math.ceil((1 + MAX_PACKET_BYTES) * 4 / 3);

export function checkPasswordLength(length: number) {
  if (!length || length > MAX_PASSWORD_BYTES) {
    throw new RangeError(`Password must contain 1–${MAX_PASSWORD_BYTES} UTF-8 bytes`);
  }
}

// The command can list algorithms and validate requests without loading crypto.
export const HASHES = [
  "sha256", "sha384", "sha512", "sha3-224", "sha3-256", "sha3-384", "sha3-512",
  "blake2b", "shake128", "shake256", "cshake128", "cshake256",
] as const;
export const MACS = [
  "hmac-sha256", "hmac-sha384", "hmac-sha512", "kmac128", "kmac256", "kmacxof128", "kmacxof256",
] as const;
export const FORMATS = ["hex", "base64", "base64url"] as const;
export const ENCODINGS = ["utf8", ...FORMATS] as const;
export type Format = typeof FORMATS[number];
export type Encoding = typeof ENCODINGS[number];
export type Hash = typeof HASHES[number];
export type Mac = typeof MACS[number];
export const MAX_OUTPUT_BYTES = 65536;

export function outputLength(length: number, max = MAX_OUTPUT_BYTES): number {
  if (!Number.isSafeInteger(length) || length < 1 || length > max) {
    throw new RangeError(`--length must be an integer from 1 to ${max} bytes`);
  }
  return length;
}

// Validate before prompting and again before accepting work in the worker.
export function checkDigestOptions(algorithm: Hash | Mac, length?: number, custom?: string) {
  const cshake = algorithm.startsWith("cshake");
  const kmac = algorithm.startsWith("kmac");
  if (custom !== undefined && !cshake && !kmac) {
    throw new RangeError("--custom requires cSHAKE or KMAC");
  }
  if (length === undefined) return;
  if (algorithm === "blake2b") outputLength(length, 64);
  else if (cshake || kmac || algorithm.startsWith("shake")) outputLength(length);
  else throw new RangeError("--length requires BLAKE2b, SHAKE, cSHAKE or KMAC");
}

type Secret = Uint8Array<ArrayBuffer>;
type Digest = {
  input: string;
  encoding: Encoding;
  format: Format;
  length?: number;
  custom?: string;
  check?: Uint8Array;
};

export interface EncryptOptions {
  encoding?: Encoding;
  format?: Format;
  aad?: string;
}

export interface DecryptOptions {
  encoding?: Format;
  format?: Encoding;
  aad?: string;
  verifyOnly?: boolean;
}

export type McryptRequest =
  | (EncryptOptions & { operation: "encrypt"; input: string; password: Secret })
  | (DecryptOptions & { operation: "decrypt"; input: string; password: Secret })
  | (Digest & { operation: "hash"; algorithm: Hash })
  | (Digest & { operation: "mac"; algorithm: Mac; key: Secret })
  | { operation: "random"; length: number; format: Format }
  | { operation: "derive"; password: Secret; label: string; salt?: Uint8Array; length: number; format: Format };

export function requestSecret(request: McryptRequest): Secret | undefined {
  if ("password" in request) return request.password;
  if ("key" in request) return request.key;
}

export type McryptResponse =
  | { ok: true; result: string }
  | { ok: false; error: string };
