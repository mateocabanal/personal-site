import assert from "node:assert/strict";
import { argon2Sync, createHash, createHmac } from "node:crypto";
import { test, type TestContext } from "node:test";
import { parseArgs } from "../shell/arguments.ts";
import type { InputOptions, ShellContext } from "../shell/types.ts";
import mcrypt from "../shell/commands/mcrypt.ts";
import { parseCommand } from "../shell/commands/mcrypt/cli.ts";
import { executeRequest } from "../shell/commands/mcrypt/operations.ts";
import { kmac256 } from "../shell/commands/mcrypt/keccak.ts";
import { ENCODINGS, FORMATS, HASHES, MACS, MAX_BYTES, MAX_OUTPUT_BYTES, MAX_PASSWORD_BYTES, requestSecret } from "../shell/commands/mcrypt/worker-protocol.ts";
import type { McryptRequest, McryptResponse } from "../shell/commands/mcrypt/worker-protocol.ts";

function terminal(...answers: string[]) {
  const output: string[] = [];
  const progress: string[] = [];
  const prompts: InputOptions[] = [];
  const controller = new AbortController();
  const ctx = {
    signal: controller.signal, parseArgs,
    progress(text: string) { progress.push(text); },
    print(text: string) { output.push(text); },
    async input(_prompt: string, options: InputOptions) {
      prompts.push(options);
      assert.ok(options.secret);
      assert.ok(answers.length, "unexpected input prompt");
      return answers.shift()!;
    },
  } as ShellContext;
  return { output, progress, prompts, controller, async run(...args: string[]) {
    await mcrypt.execute(args, ctx);
    return output.at(-1)!;
  } };
}

// Exercise the real command, transfer list, worker dispatch and cleanup in Node.
function installWorker(t: TestContext) {
  const jobs: McryptRequest[] = [];
  let terminated = 0;
  class Worker {
    onmessage!: (event: { data: McryptResponse }) => void;
    postMessage(request: McryptRequest, transfer: ArrayBuffer[]) {
      const secret = requestSecret(request);
      const job = structuredClone(request, { transfer });
      if (secret) assert.equal(secret.byteLength, 0);
      jobs.push(job);
      void executeRequest(job).then(
        result => this.onmessage({ data: { ok: true, result } }),
        error => this.onmessage({ data: { ok: false, error: error.message } }),
      );
    }
    terminate() { terminated++; }
  }
  for (const [name, value] of Object.entries({ Worker, isSecureContext: true })) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { configurable: true, value });
    t.after(() => {
      if (previous) Object.defineProperty(globalThis, name, previous);
      else Reflect.deleteProperty(globalThis, name);
    });
  }
  t.after(() => {
    assert.equal(terminated, jobs.length);
    for (const job of jobs) assert.ok(!requestSecret(job)?.some(Boolean), "worker should clear secrets");
  });
  return jobs;
}

test("help, listing and completion require neither workers nor prompts", async () => {
  const { run, prompts, progress } = terminal();
  const help = await run("--help");
  assert.equal(await run(), help);
  assert.equal(await run("-h"), help);
  assert.match(help, /Inline arguments stay in history/);
  assert.equal(await run("help", "hash"), await run("hash", "-h"));
  assert.match(await run("decrypt", "--help"), /mcrypt decrypt/);
  assert.match(await run("encrypt", "-h"), /--confirm/);
  assert.match(await run("decrypt", "-h"), /--verify-only/);
  const list = await run("--list");
  for (const name of [...HASHES, ...MACS]) assert.ok(list.includes(name));
  assert.deepEqual(prompts, []);
  assert.deepEqual(progress, []);
  const complete = (args: string[], token = "") => mcrypt.complete({ args, token, prefix: "" });
  assert.ok(complete([]).includes("hash"));
  assert.ok(complete(["mac"]).includes("--key-format"));
  assert.deepEqual(complete(["mac", "-a"]), MACS);
  assert.deepEqual(complete(["hash", "--algorithm"]), HASHES);
  assert.deepEqual(complete(["encrypt", "-i"]), ENCODINGS);
  assert.deepEqual(complete(["encrypt", "-f"]), FORMATS);
  assert.deepEqual(complete(["decrypt", "-i"]), FORMATS);
  assert.deepEqual(complete(["decrypt", "-f"]), ENCODINGS);
  assert.ok(complete(["decrypt"]).includes("--aad"));
  assert.ok(complete(["encrypt"]).includes("--confirm"));
  assert.ok(complete(["hash"], "--format=b").includes("--format=base64url"));
  assert.deepEqual(complete(["hash", "--"]), []);
});

test("option validation precedes prompts and worker checks", async () => {
  const { run } = terminal();
  for (const [args, error] of [
    [["hash", "-a", "kmac128"], /algorithm/],
    [["hash", "--length=1"], /length/],
    [["hash", "-a", "blake2b", "-l65"], /1 to 64/],
    [["hash", "-a", "shake256", "-c", "label"], /custom/],
    [["mac", "--key-format", "unknown"], /key-format/],
    [["mac", "--key", "secret"], /unknown option/],
    [["mac", "--check", "z0"], /hex/],
    [["hash", "-f", "binary"], /format/],
    [["random", "extra"], /no positional/],
    [["random", "-l0"], /length/],
    [["random", "-l1.5"], /length/],
    [["random", "-l65537"], /length/],
    [["encrypt", "--format=utf8"], /format/],
    [["encrypt", "--verify-only"], /does not apply/],
    [["encrypt", "--aad="], /aad/],
    [["encrypt", "--password", "secret"], /unknown option/],
    [["decrypt", "--input=utf8"], /input/],
    [["decrypt", "--confirm"], /does not apply/],
    [["decrypt", "-fhex", "--verify-only"], /verify-only/],
    [["decrypt", "--unknown"], /unknown option/],
    [["derive"], /label/],
    [["derive", "--label=test", "--salt=01"], /salt/],
  ] as const) await assert.rejects(run(...args), error);
});

test("decrypt keeps dash-prefixed packets and -- escapes literal option text", () => {
  for (const prefix of ["-", "--", "-h", "--help"]) {
    const packet = prefix.padEnd(59, "A");
    const parsed = parseCommand(["decrypt", packet], parseArgs);
    assert.equal(parsed.operation, "decrypt");
    assert.equal(parsed.input, packet);
    assert.deepEqual(parseCommand(["decrypt", "--aad", "test", packet, "-fhex"], parseArgs),
      parseCommand(["decrypt", "--aad", "test", "-fhex", "--", packet], parseArgs));
  }
  assert.equal(parseCommand(["encrypt", "--", "--help"], parseArgs).input, "--help");
});

test("encrypt --confirm keeps both prompts hidden and stops a mismatch before worker startup", async t => {
  const jobs = installWorker(t);
  const { run, prompts, output, progress } = terminal("one", "two");
  await assert.rejects(run("encrypt", "--confirm", "hello"), /do not match/);
  assert.deepEqual(prompts, Array(2).fill({ secret: true, maxBytes: MAX_PASSWORD_BYTES }));
  assert.deepEqual([jobs, output, progress], [[], [], []]);
});

test("message flags round-trip arbitrary bytes and require matching authenticated data", async t => {
  installWorker(t);
  // Reference from Node argon2Sync, OpenSSL KMAC-256 and Node ChaCha20-Poly1305.
  // AAD is 01 || header[00..1b] || UTF-8("test 雪").
  t.mock.method(crypto, "getRandomValues", (bytes: Uint8Array) => {
    for (let i = 0; i < bytes.length; i++) bytes[i] = i;
    return bytes;
  });
  const password = "public test vector";
  const { run, prompts } = terminal("00ff80", password, password);
  const packet = await run("encrypt", "-i", "hex", "--format=base64", "--aad", "test 雪", "--confirm");
  assert.equal(packet, "AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaG/gkhUocXQ+Tbn26QeQzjhmTSd0=");
  assert.equal(prompts[0].maxLength, 2 * MAX_BYTES);
  assert.equal(prompts.length, 3);
  const args = ["decrypt", "-ibase64", "--aad=test 雪"];
  assert.equal(await terminal(packet, password).run(...args, "-fhex"), "00ff80");
  assert.equal(await terminal(password).run(...args, "--verify-only", packet), "Verified");
  await assert.rejects(terminal(password).run("decrypt", "-ibase64", "--aad=other", "--verify-only", packet),
    /Authentication failed/);
  await assert.rejects(terminal(password).run("decrypt", "-ibase64", "-fhex", packet), /Authentication failed/);
});

test("hash defaults to SHA-256 and supports empty, literal and hidden multiline inputs", async t => {
  const jobs = installWorker(t);
  const text = "雪\n🌊";
  const { run, prompts, progress, output } = terminal(text);
  const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
  assert.equal(await run("hash", ""), sha256(""));
  assert.deepEqual(progress, ["Loading mcrypt…", "Hashing… (Ctrl+C to cancel)"]);
  assert.deepEqual(output, [sha256("")]);
  assert.equal(await run("hash", "--", "-h"), sha256("-h"));
  assert.equal(await run("hash"), sha256(text));
  assert.deepEqual(prompts, [{ secret: true, multiline: true, maxBytes: MAX_BYTES }]);
  await assert.rejects(run("hash", "x".repeat(MAX_BYTES + 1)), /UTF-8 bytes/);
  assert.equal(jobs.length, 3);
});

test("cancelling a command during input never submits a worker job", async t => {
  const jobs = installWorker(t);
  const { run, output, controller } = terminal("cancelled");
  const pending = run("hash");
  controller.abort();
  await assert.rejects(pending, { name: "AbortError" });
  assert.deepEqual(output, []);
  assert.equal(jobs.length, 0);
});

test("hash algorithms and encodings match independent digests", async t => {
  installWorker(t);
  const { run } = terminal();
  const input = Buffer.from([0, 1, 2, 3]);
  for (const name of ["sha256", "sha384", "sha512", "sha3-224", "sha3-256", "sha3-384", "sha3-512", "blake2b"]) {
    const expected = createHash(name === "blake2b" ? "blake2b512" : name).update(input).digest("base64");
    assert.equal(await run("-a", name, "hash", "-ihex", "00010203", "-fbase64"), expected);
  }
  for (const name of ["shake128", "shake256", "cshake128", "cshake256"]) {
    const expected = createHash(name.replace(/^c/, ""), { outputLength: 137 }).update(input).digest("base64url");
    assert.equal(await run("hash", "-a" + name, "-l137", "-ibase64", "AAECAw==", "-fbase64url"), expected);
  }
  assert.equal(await run("hash", "-acshake128", "-c", "Email Signature", "-ibase64url", "AAECAw"),
    "c1c36925b6409a04f1b504fcbca9d82b4017277cb5ed2b2065fc1d3814d5aaf5");
  assert.equal(await run("hash", "-ablake2b", "-l32", "abc"),
    "bddd813c634239723171ef3fee98579b94964e3bb1cb3e427262c8c068d52319");
  const expected = createHash("sha256").update(input).digest("hex");
  assert.equal(await run("hash", "--algorithm=SHA-256", "-ihex", "00010203", "--check", expected.toUpperCase()), "Verified");
  await assert.rejects(run("hash", "-ihex", "00010203", "--check", expected.slice(0, -2)), /Verification failed/);
});

test("MAC prompts only for the key with inline input and checks complete tags", async t => {
  installWorker(t);
  for (const hash of ["sha256", "sha384", "sha512"]) {
    const { run } = terminal("test key", "test key", "another key");
    const args = ["mac", "-a", "hmac-" + hash, "hello", "-f", "base64url"];
    const tag = createHmac(hash, "test key").update("hello").digest("base64url");
    assert.equal(await run(...args), tag);
    assert.equal(await run(...args, "--check=" + tag), "Verified");
    await assert.rejects(run(...args, "--check=" + tag), /Verification failed/);
  }
  const key = Buffer.from(Array.from({ length: 32 }, (_, i) => 0x40 + i)).toString("hex");
  const sample = ["--key-format=hex", "-ihex", "00010203"];
  const custom = ["-c", "My Tagged Application", "-l64"];
  assert.equal(await terminal(key).run("mac", "-akmac128", ...sample),
    "e5780b0d3ea6f7d3a429c5706aa43a00fadbd7d49628839e3187243f456ee14e");
  assert.equal(await terminal(key).run("mac", "-akmacxof128", ...sample),
    "cd83740bbd92ccc8cf032b1481a0f4460e7ca9dd12b08a0c4031178bacd6ec35");
  assert.equal(await terminal(key).run("mac", "-akmac256", ...custom, ...sample),
    "20c570c31346f703c9ac36c61c03cb64c3970d0cfc787e9b79599d273a68d2f7f69d4cc3de9d104a351689f27cf6f5951f0103f33f4f24871024d9c27773a8dd");
  assert.equal(await terminal(key).run("mac", "-akmacxof256", ...custom, ...sample),
    "1755133f1534752aad0748f2c706fb5c784512cab835cd15676b16c0c6647fa96faa7af634a0bf8ff6df39374fa00fad9a39e322a7c92065a64eb1fb0801eb2b");
});

test("invalid encodings and empty keys are rejected", async t => {
  installWorker(t);
  await assert.rejects(terminal("").run("mac", "abc"), /empty/);
  await assert.rejects(terminal("gg").run("mac", "--key-format=hex", "abc"), /Invalid hex/);
  await assert.rejects(terminal("key").run("mac", "-ihex", "abc"), /Invalid hex/);
  await assert.rejects(terminal().run("hash", "-ibase64", "Zg"), /Invalid base64/);
  await assert.rejects(terminal().run("hash", "-ibase64url", "Zh"), /Invalid base64url/);
});

test("random returns the requested number of bytes and derive reproduces a labeled key", async t => {
  installWorker(t);
  t.mock.method(crypto, "getRandomValues", (bytes: Uint8Array) => bytes.fill(0xfb));
  assert.equal(await terminal().run("random", "-l3", "-fbase64url"), "-_v7");
  assert.equal(await terminal().run("random", "-l", String(MAX_OUTPUT_BYTES)), "fb".repeat(MAX_OUTPUT_BYTES));
  const salt = Buffer.alloc(16, 0xfb);
  const password = "sample password";
  const master = argon2Sync("argon2id", { message: password, nonce: salt, memory: 65536, passes: 3, parallelism: 4, tagLength: 32 });
  const key = kmac256(master, salt, 24, "mcrypt:derive:v1:sample");
  const expected = `salt: ${salt.toString("hex")}\nkey: ${Buffer.from(key).toString("base64")}`;
  const { run, progress, output } = terminal(password, password);
  const args = ["derive", "--label", "sample", "-l24", "-fbase64"];
  assert.equal(await run(...args), expected);
  assert.deepEqual(progress, ["Loading mcrypt…", "Deriving key… (Ctrl+C to cancel)"]);
  assert.deepEqual(output, [expected]);
  assert.equal(await run(...args, "--salt", salt.toString("hex")), expected);
});
