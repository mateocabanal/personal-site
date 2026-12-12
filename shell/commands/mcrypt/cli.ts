import { ArgumentError } from "../../arguments.ts";
import type { CompletionRequest, ShellContext } from "../../types.ts";
import { decodeBytes } from "./encoding.ts";
import {
  ENCODINGS, FORMATS, HASHES, MACS, MAX_OUTPUT_BYTES, checkDigestOptions, outputLength, SALT_LENGTH,
} from "./worker-protocol.ts";

const options = {
  help: { type: "boolean", short: "h" },
  list: { type: "boolean" },
  algorithm: { type: "string", short: "a" },
  format: { type: "string", short: "f" },
  input: { type: "string", short: "i" },
  length: { type: "number", short: "l" },
  custom: { type: "string", short: "c" },
  check: { type: "string" },
  "key-format": { type: "string" },
  label: { type: "string" },
  salt: { type: "string" },
  aad: { type: "string" },
  confirm: { type: "boolean" },
  "verify-only": { type: "boolean" },
} as const;
type Flag = keyof typeof options;
const digestFlags = ["algorithm", "input", "format", "length", "custom", "check"] as const;
const flags = {
  encrypt: ["input", "format", "aad", "confirm"],
  decrypt: ["input", "format", "aad", "verify-only"],
  hash: digestFlags,
  mac: [...digestFlags, "key-format"],
  random: ["length", "format"],
  derive: ["label", "salt", "length", "format"],
} as const satisfies Record<string, readonly Flag[]>;
type Operation = keyof typeof flags;
const operations = Object.keys(flags) as Operation[];

const descriptions: Record<Operation, string> = {
  encrypt: "Encrypt text or bytes with a password (ChaCha20-Poly1305).",
  decrypt: "Open a compact or legacy mcrypt1. message with a password.",
  hash: "Compute or check a digest (default sha256).",
  mac: "Create or check a tag with a hidden key (default hmac-sha256).",
  random: "Generate random bytes.",
  derive: "Derive a key with Argon2id and KMAC256. The key appears in scrollback.",
};

function algorithms(operation?: Operation) {
  const lines = [];
  if (!operation || operation === "hash") lines.push("hash  " + HASHES.join(", "));
  if (!operation || operation === "mac") lines.push("mac   " + MACS.join(", "));
  if (!operation) lines.push("encrypt/decrypt  ChaCha20-Poly1305 with Argon2id + KMAC256", "derive  Argon2id + KMAC256");
  return lines.join("\n");
}

function help(operation?: Operation) {
  const lines = [];
  if (!operation) {
    lines.push("mcrypt <command> [options] [text]", "");
    for (const name of operations) lines.push("  " + name.padEnd(9) + descriptions[name]);
    lines.push("", "  -h, --help        Show help, e.g. mcrypt hash --help",
      "      --list        List algorithms",
      "  -a, --algorithm   Select a hash or MAC",
      "  -i, --input       Select the input encoding",
      "  -f, --format      Select the output encoding",
      "  -l, --length      Set variable output length in bytes",
      "      --check       Compare a full digest or tag",
      "", "  mcrypt hash -a sha3-256 'hello world'", "  mcrypt random -l 16 -f base64url");
  } else {
    const usage = {
      encrypt: "[options] [text]", decrypt: "[options] [packet]", hash: "[options] [text]", mac: "[options] [text]",
      random: "[options]", derive: "--label <purpose> [options]",
    };
    lines.push(`mcrypt ${operation} ${usage[operation]}`, descriptions[operation], "");
    if (operation === "encrypt" || operation === "decrypt") {
      const plain = "utf8 (default), hex, base64 or base64url";
      const packet = "base64url (default), base64 or hex";
      const encrypt = operation === "encrypt";
      lines.push("  -i, --input FORMAT     " + (encrypt ? plain : packet),
        "  -f, --format FORMAT    " + (encrypt ? packet : plain),
        "      --aad TEXT         Public context. Supply the same text on both commands.",
        encrypt ? "      --confirm          Ask for the password twice."
          : "      --verify-only      Check authenticity without decrypting. Omit --format.",
        "", encrypt ? "Enter up to 1 MiB of data, then a password." : "Decrypted output appears in scrollback.",
        encrypt ? "  mcrypt encrypt --confirm --aad notes -f hex"
          : "  mcrypt decrypt --aad notes -i hex");
    }
    if (operation === "hash" || operation === "mac") {
      lines.push("  -a, --algorithm NAME   " + (operation === "hash" ? HASHES : MACS).join(", "),
        "  -i, --input FORMAT     utf8 (default), hex, base64 or base64url",
        "      --check VALUE      Verify the full digest or tag in the output format",
        "  -c, --custom TEXT      Customize " + (operation === "hash" ? "cSHAKE" : "KMAC or KMACXOF"));
      if (operation === "mac") lines.push("      --key-format FMT   Same choices as --input (default utf8)");
    }
    if (operation === "derive") lines.push(
      "      --label TEXT       Required purpose for this key",
      "      --salt HEX         16 bytes (32 hex digits). Random if omitted.",
      "      Reuse the salt, label, length and password to reproduce the key.");
    if (operation !== "encrypt" && operation !== "decrypt") {
      lines.push("  -f, --format FORMAT    hex (default), base64 or unpadded base64url",
        `  -l, --length BYTES     1–${MAX_OUTPUT_BYTES} bytes, default 32`);
      if (operation === "hash") lines.push("      SHAKE/cSHAKE or BLAKE2b only. BLAKE2b accepts 1–64, default 64.");
      if (operation === "mac") lines.push("      KMAC variants only. HMAC uses the full digest.");
    }
  }
  lines.push("", "Runs locally on HTTPS or localhost. Ctrl+C cancels.");
  if (operation !== "random" && operation !== "derive") {
    lines.push("Omit text for hidden input. Inline arguments stay in history.",
      "Use -- before text starting with a dash.");
  }
  return lines.join("\n");
}

function choice<T extends string>(name: string, value: string, choices: readonly T[]): T {
  const match = choices.find(item => item === value);
  if (!match) throw new ArgumentError(`Invalid ${name}. Choose ${choices.join(", ")}`);
  return match;
}

// A compact packet can start with "-h" or "--" and is at least 59 characters.
// Move only that argument behind -- so flags can still follow the packet.
function protectPacket(args: string[]) {
  const verb = args.indexOf("decrypt");
  if (verb < 0) return args;
  for (let i = verb + 1; i < args.length && args[i] !== "--"; i++) {
    if (/^-[\w-]{58,}$/.test(args[i])) {
      return [...args.slice(0, i), ...args.slice(i + 1), "--", args[i]];
    }
  }
  return args;
}

export function parseCommand(args: string[], parseArgs: ShellContext["parseArgs"]) {
  const { positionals, values } = parseArgs(protectPacket(args), { options, maxPositionals: 2 });
  const wantsHelp = positionals[0] === "help";
  if (wantsHelp) positionals.shift();
  const [name, input] = positionals;
  const operation = name === undefined ? undefined : choice("command", name, operations);
  if (values.help || wantsHelp || !args.length) return { operation: "help" as const, output: help(operation) };
  if (values.list && (!operation || operation === "hash" || operation === "mac")) {
    return { operation: "help" as const, output: algorithms(operation) };
  }
  if (!operation) throw new ArgumentError("Missing command. Try mcrypt --help");
  const allowed: readonly Flag[] = flags[operation];
  for (const flag of Object.keys(options) as Flag[]) {
    if (values[flag] !== undefined && values[flag] !== false && !allowed.includes(flag)) {
      throw new ArgumentError(`--${flag} does not apply to ${operation}`);
    }
  }
  if (values.aad === "") throw new ArgumentError("--aad requires nonempty text");
  if (operation === "encrypt") {
    const encoding = choice("--input", values.input ?? "utf8", ENCODINGS);
    const format = choice("--format", values.format ?? "base64url", FORMATS);
    return { operation, input, encoding, format, aad: values.aad, confirm: values.confirm };
  }
  if (operation === "decrypt") {
    const verifyOnly = values["verify-only"];
    if (verifyOnly && values.format !== undefined) throw new ArgumentError("--verify-only cannot be combined with --format");
    const encoding = choice("--input", values.input ?? "base64url", FORMATS);
    const format = choice("--format", values.format ?? "utf8", ENCODINGS);
    return { operation, input, encoding, format, aad: values.aad, verifyOnly };
  }
  const format = choice("--format", values.format ?? "hex", FORMATS);
  if (operation === "random" || operation === "derive") {
    if (input !== undefined) throw new ArgumentError(`${operation} takes no positional arguments`);
    const length = outputLength(values.length ?? 32);
    if (operation === "random") return { operation, length, format };
    const { label } = values;
    if (!label) throw new ArgumentError("derive requires a nonempty --label");
    if (values.salt !== undefined && !/^[a-f0-9]{32}$/i.test(values.salt)) {
      throw new ArgumentError("--salt must contain 32 hex digits");
    }
    const salt = values.salt === undefined ? undefined : decodeBytes(values.salt, "hex", SALT_LENGTH);
    return { operation, label, salt, length, format };
  }

  const nameOrDefault = (values.algorithm ?? (operation === "hash" ? "sha256" : "hmac-sha256"))
    .toLowerCase().replaceAll("_", "-").replace(/sha-(256|384|512)$/, "sha$1");
  const digest = operation === "hash"
    ? { operation, algorithm: choice("--algorithm", nameOrDefault, HASHES) }
    : { operation, algorithm: choice("--algorithm", nameOrDefault, MACS),
        keyFormat: choice("--key-format", values["key-format"] ?? "utf8", ENCODINGS) };
  const { length, custom } = values;
  checkDigestOptions(digest.algorithm, length, custom);
  const encoding = choice("--input", values.input ?? "utf8", ENCODINGS);
  const check = values.check === undefined ? undefined : decodeBytes(values.check, format, MAX_OUTPUT_BYTES);
  if (check?.length === 0) throw new ArgumentError("--check requires a digest or tag");
  return { ...digest, input, encoding, format, length, custom, check };
}

export function complete({ args, token }: CompletionRequest): string[] {
  if (args.includes("--")) return [];
  const operation = args.find((arg): arg is Operation => operations.includes(arg as Operation));
  if (args[0] === "help") return operation ? [] : operations;
  const choices = [
    ["--algorithm", "-a", operation === "hash" ? HASHES : operation === "mac" ? MACS : [...HASHES, ...MACS]],
    ["--format", "-f", operation === "decrypt" ? ENCODINGS : FORMATS],
    ["--input", "-i", operation === "decrypt" ? FORMATS : ENCODINGS],
    ["--key-format", "", ENCODINGS],
  ] as const;
  for (const [long, short, names] of choices) {
    if (args.at(-1) === long || (short && args.at(-1) === short)) return [...names];
    if (token.startsWith(long + "=")) return names.map(name => long + "=" + name);
  }
  if (!operation) return [...operations, "help", "--help", "--list"];
  const names = flags[operation].map(name => "--" + name);
  if (operation === "hash" || operation === "mac") names.push("--list");
  return [...names, "--help"];
}
