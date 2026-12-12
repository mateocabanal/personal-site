// @command {"usage":"mcrypt <command> [options] [text]","description":"Encrypt, decrypt, hash, authenticate or generate keys locally. See mcrypt --help. Inline text stays in history.","completion":"custom","maxCommandLength":1400000}
import type { Command, InputOptions, ShellContext } from "../types.ts";
import { inputError } from "../input.ts";
import { complete, parseCommand } from "./mcrypt/cli.ts";
import { decodeBytes, inputLimit } from "./mcrypt/encoding.ts";
import {
  MAX_BYTES, MAX_PACKET_BYTES, MAX_PACKET_CHARS, MAX_PASSWORD_BYTES, checkPasswordLength, requestSecret,
} from "./mcrypt/worker-protocol.ts";
import type { McryptRequest } from "./mcrypt/worker-protocol.ts";

async function readInput(ctx: ShellContext, value: string | undefined, prompt: string, options: InputOptions) {
  if (value === undefined) return ctx.input(prompt, { ...options, secret: true });
  const error = inputError(value, options);
  if (error) throw new RangeError(error);
  return value;
}

async function readPassword(ctx: ShellContext, confirm = false) {
  const options = { secret: true, maxBytes: MAX_PASSWORD_BYTES };
  const value = await ctx.input("Password: ", options);
  if (confirm && value && value !== await ctx.input("Confirm password: ", options)) {
    throw new Error("Passwords do not match");
  }
  const password = new TextEncoder().encode(value);
  checkPasswordLength(password.length);
  return password;
}

type Job = Exclude<ReturnType<typeof parseCommand>, { operation: "help" }>;

async function prepare(job: Job, ctx: ShellContext): Promise<McryptRequest> {
  switch (job.operation) {
    case "random": return job;
    case "derive": return { ...job, password: await readPassword(ctx) };
    case "encrypt": {
      const { confirm, ...message } = job;
      const prompt = job.encoding === "utf8" ? "Plaintext (hidden): " : `Plaintext (${job.encoding}, hidden): `;
      const input = await readInput(ctx, job.input, prompt, {
        ...inputLimit(job.encoding, MAX_BYTES), multiline: job.encoding === "utf8",
      });
      return { ...message, input, password: await readPassword(ctx, confirm) };
    }
    case "decrypt": {
      const limit = job.encoding === "base64url"
        ? { maxLength: MAX_PACKET_CHARS } // includes the legacy mcrypt1. prefix
        : inputLimit(job.encoding, MAX_PACKET_BYTES);
      const input = await readInput(ctx, job.input, "Encrypted message: ", limit);
      return { ...job, input, password: await readPassword(ctx) };
    }
    case "hash": case "mac": {
      const input = await readInput(ctx, job.input, `Message (${job.encoding}, hidden): `, {
        ...inputLimit(job.encoding, MAX_BYTES), multiline: job.encoding === "utf8",
      });
      if (job.operation === "hash") return { ...job, input };
      const { keyFormat, ...mac } = job;
      const raw = await ctx.input(`MAC key (${keyFormat}, hidden): `, {
        secret: true, ...inputLimit(keyFormat, MAX_PASSWORD_BYTES),
      });
      const key = decodeBytes(raw, keyFormat, MAX_PASSWORD_BYTES);
      if (!key.length) throw new RangeError("MAC key must not be empty");
      return { ...mac, input, key };
    }
  }
}

// Keep this function at module scope so Lume's TypeScript pass rewrites
// the dynamic worker-client import to its published .js URL.
async function execute(args: string[], ctx: ShellContext) {
  ctx.signal.throwIfAborted();
  const job = parseCommand(args, ctx.parseArgs);
  if (job.operation === "help") return ctx.print(job.output);
  if (!globalThis.isSecureContext) {
    throw new Error("mcrypt requires HTTPS (or localhost). Open the secure site to run cryptographic operations.");
  }
  if (typeof Worker !== "function") {
    throw new Error("mcrypt requires Web Worker support. Other commands remain available.");
  }
  const request = await prepare(job, ctx);
  const secret = requestSecret(request);
  try {
    ctx.signal.throwIfAborted();
    // Keep help, completion and abandoned prompts free of worker downloads.
    ctx.progress("Loading mcrypt…");
    const { runMcrypt } = await import("./mcrypt/worker-client.ts");
    ctx.signal.throwIfAborted();
    const action = "password" in request ? "Deriving key" :
      request.operation === "hash" ? "Hashing" :
      request.operation === "mac" ? "Computing MAC" : "Generating random bytes";
    ctx.progress(action + "… (Ctrl+C to cancel)");
    const result = await runMcrypt(request, ctx.signal);
    ctx.signal.throwIfAborted();
    ctx.print(result);
  } finally {
    // Worker usually owns this buffer after transfer.
    if (secret?.byteLength) secret.fill(0);
  }
}

export default { execute, complete } satisfies Command;
