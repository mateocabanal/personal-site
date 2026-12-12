import type { Encoding, Format } from "./worker-protocol.ts";
import type { InputOptions } from "../../types.ts";

export function inputLimit(encoding: Encoding, bytes: number): InputOptions {
  switch (encoding) {
    case "utf8": return { maxBytes: bytes };
    case "hex": return { maxLength: bytes * 2 };
    case "base64": return { maxLength: Math.ceil(bytes / 3) * 4 };
    case "base64url": return { maxLength: Math.ceil(bytes * 4 / 3) };
  }
}

export function encodeBytes(bytes: Uint8Array, format: Format): string {
  if (format === "hex") return Array.from(bytes, value => value.toString(16).padStart(2, "0")).join("");
  let binary = "";
  for (let i = 0; i < bytes.length; i += 8192) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  }
  const encoded = btoa(binary);
  return format === "base64" ? encoded : encoded.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function decodeBytes(value: string, encoding: Encoding, maxBytes: number): Uint8Array<ArrayBuffer> {
  const overflow = () => new RangeError(`Input exceeds ${maxBytes} bytes`);
  const invalid = () => new Error(`Invalid ${encoding} input`);
  if (value.length > (inputLimit(encoding, maxBytes).maxLength ?? maxBytes)) throw overflow();
  let bytes: Uint8Array<ArrayBuffer>;
  if (encoding === "utf8") {
    bytes = new TextEncoder().encode(value);
  } else if (encoding === "hex") {
    if (value.length % 2 || /[^0-9a-f]/i.test(value)) throw invalid();
    bytes = new Uint8Array(value.length / 2);
    for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(value.slice(i * 2, i * 2 + 2), 16);
  } else {
    const body = encoding === "base64url" ? value.replace(/-/g, "+").replace(/_/g, "/") : value;
    let decoded: string;
    try { decoded = atob(body); }
    catch { throw invalid(); }
    bytes = Uint8Array.from(decoded, c => c.charCodeAt(0));
    // atob accepts whitespace, missing padding and nonzero trailing bits.
    if (encodeBytes(bytes, encoding) !== value) {
      bytes.fill(0);
      throw invalid();
    }
  }
  if (bytes.length > maxBytes) {
    bytes.fill(0);
    throw overflow();
  }
  return bytes;
}
