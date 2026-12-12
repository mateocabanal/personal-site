import { encodeBytes } from "./encoding.ts";
import { checkPasswordLength, outputLength, requestSecret, SALT_LENGTH } from "./worker-protocol.ts";
import type { McryptRequest } from "./worker-protocol.ts";

// Load only the worker modules needed by this invocation.
export async function executeRequest(request: McryptRequest): Promise<string> {
  try {
    switch (request.operation) {
      case "encrypt": case "decrypt": {
        const { encryptMessage, decryptMessage } = await import("./message.ts");
        return request.operation === "encrypt"
          ? encryptMessage(request.input, request.password, request)
          : decryptMessage(request.input, request.password, request);
      }
      case "hash": case "mac": {
        const { digest } = await import("./digest.ts");
        return await digest(request);
      }
      case "random": {
        const bytes = crypto.getRandomValues(new Uint8Array(outputLength(request.length)));
        try { return encodeBytes(bytes, request.format); }
        finally { bytes.fill(0); }
      }
      case "derive": {
        const { derivePasswordKey, deriveKey } = await import("./kdf.ts");
        const { password, label, format } = request;
        const length = outputLength(request.length);
        checkPasswordLength(password.length);
        const salt = request.salt ?? crypto.getRandomValues(new Uint8Array(SALT_LENGTH));
        if (salt.length !== SALT_LENGTH || !label) throw new Error("Invalid salt or label");
        const master = derivePasswordKey(password, salt);
        let key: Uint8Array | undefined;
        try {
          // Keep exported keys separate from all mcrypt message keys.
          key = deriveKey(master, salt, length, "mcrypt:derive:v1:" + label);
          return `salt: ${encodeBytes(salt, "hex")}\nkey: ${encodeBytes(key, format)}`;
        } finally {
          key?.fill(0);
          master.fill(0);
        }
      }
      default: throw new Error("Unknown mcrypt operation");
    }
  } finally {
    requestSecret(request)?.fill(0);
  }
}
