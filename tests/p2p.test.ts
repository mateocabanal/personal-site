import { createLocalDrive } from "../shell/local-drive.ts";
import { localOffer, saveLocalTransfer, checkLocalDestination } from "../shell/commands/p2p/local.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { parseArgs } from "../shell/arguments.ts";
import p2p from "../shell/commands/p2p.ts";
import { fetchTurn, stun, turnServers } from "../shell/commands/p2p/ice.ts";
import { newCode, pairing } from "../shell/commands/p2p/pairing.ts";
import { checkOffer, maxBytes, transfer } from "../shell/commands/p2p/transfer.ts";
import type { ShellContext } from "../shell/types.ts";

test("p2p help and completion work without a browser or a connection", async () => {
  const commands: string[] = [];
  const ctx = {
    parseArgs, row(name: string) { commands.push(name); }, print() {},
  } as unknown as ShellContext;
  await p2p.execute([], ctx);
  assert.deepEqual(commands, ["p2p send", "p2p receive"]);
  assert.deepEqual(p2p.complete({ args: [], prefix: "", token: "" }), ["send", "receive", "--help"]);
  assert.deepEqual(p2p.complete({ args: ["send"], prefix: "", token: "" }), ["--turn"]);
  await assert.rejects(p2p.execute(["receive", "extra"], ctx));
  await assert.rejects(p2p.execute(["send"], ctx), /WebRTC/);
});

test("private codes derive distinct routing IDs and bind proofs to both certificates", async () => {
  const code = newCode();
  assert.match(code, /^(?:[A-HJ-NP-Z2-9]{4}-){4}[A-HJ-NP-Z2-9]{4}$/);
  const a = await pairing(code);
  const b = await pairing(code.toLowerCase().replaceAll("-", " "));
  const other = await pairing(newCode());
  assert.equal(a.sender, b.sender);
  assert.equal(a.receiver, b.receiver);
  assert.notEqual(a.sender, a.receiver);
  assert.notEqual(a.sender, other.sender);
  const proof = await a.proof("left", "right");
  assert.ok(await b.verify(proof, "right", "left"));
  assert.ok(!await b.verify(proof, "left", "right"));
  assert.ok(!await b.verify(proof, "third", "left"));
  assert.ok(!await other.verify(proof, "right", "left"));
  await assert.rejects(pairing("wrong"), /Invalid transfer code/);
});

test("TURN prompts accept provider responses without echoing malformed credentials", () => {
  const turn = { urls: "turns:relay.example.org:443?transport=tcp", username: "test", credential: "temporary" };
  for (const input of [turn, [stun, turn], { iceServers: [stun, turn] }]) {
    assert.deepEqual(turnServers(JSON.stringify(input)), [{ ...turn, urls: [turn.urls] }]);
  }
  for (const input of ["temporary", "{}", JSON.stringify(stun), JSON.stringify({ ...turn, urls: "https://example.org" })]) {
    assert.throws(() => turnServers(input), { message: "Paste TURN server JSON with urls, username and credential." });
  }
});

test("the TURN endpoint receives no code, cookies or referrer and its response is not cached", async t => {
  const endpoint = "https://turn.example.org/ice";
  const relay = { urls: ["turn:relay.example.org:3478"], username: "test", credential: "temporary" };
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    assert.equal(url, endpoint);
    assert.equal(init.credentials, "omit");
    assert.equal(init.referrerPolicy, "no-referrer");
    assert.equal(init.cache, "no-store");
    assert.equal(init.body, undefined);
    return Response.json({ iceServers: [relay] });
  });
  assert.deepEqual(await fetchTurn(endpoint, new AbortController().signal), [relay]);
});

test("file offers have a bounded size and a plain filename", () => {
  const offer = { name: "Résumé.pdf", size: maxBytes };
  assert.deepEqual(checkOffer({ ...offer, mime: "text/html" }), offer);
  for (const size of [-1, maxBytes + 1, 0.9, NaN, "12"]) assert.throws(() => checkOffer({ ...offer, size }));
  for (const name of ["", "..", "a/b", "a\\b", "a\nb", "photo\u202egnp.exe"]) assert.throws(() => checkOffer({ ...offer, name }));
});

// Browser message events arrive in separate tasks. Run the actual protocol
// on both ends so that ordering, consent and acknowledgements are exercised.
class Channel extends EventTarget {
  ordered = true;
  get bufferedAmount() { return 0; }
  frames: (string | ArrayBuffer)[] = [];
  other!: Channel;
  send(frame: string | ArrayBuffer) {
    this.frames.push(frame);
    setImmediate(() => this.other.dispatchEvent(new MessageEvent("message", { data: frame })));
  }
  close() { this.dispatchEvent(new Event("close")); }
}

function link(channel: Channel, local: string, remote: string) {
  function description(byte: string) {
    return { sdp: "v=0\r\na=fingerprint:sha-256 " + Array(32).fill(byte).join(":") + "\r\n" };
  }
  return {
    dataChannel: channel as unknown as RTCDataChannel,
    peerConnection: {
      localDescription: description(local), remoteDescription: description(remote),
    } as RTCPeerConnection,
  };
}

async function exchange(size: number, accept = true, file?: File) {
  const a = new Channel(), b = new Channel();
  a.other = b;
  b.other = a;
  const pair = await pairing(newCode());
  const bytes = Uint8Array.from({ length: size }, (_, i) => i % 251);
  const sender = new AbortController();
  const receiver = new AbortController();
  const source = file ?? new File([bytes], "transfer.bin");
  const sent = transfer(link(a, "ab", "cd"), pair, source, {
    signal: sender.signal, progress() {}, async accept() { throw new Error("Unexpected prompt"); },
  });
  const received = transfer(link(b, "cd", "ab"), pair, undefined, {
    signal: receiver.signal, progress() {},
    async accept(offer) {
      assert.deepEqual(offer, { name: source.name, size: source.size });
      assert.equal(a.frames.length, 2, "only proof and metadata before consent");
      return accept;
    },
  });
  return { a, b, bytes, sent, received, sender, receiver };
}

test("empty and multi-chunk binary files round-trip, with an explicit receipt", async () => {
  for (const size of [0, 65537]) {
    const { sent, received, bytes, a, b } = await exchange(size);
    const [, file] = await Promise.all([sent, received]);
    assert.ok(file);
    assert.equal(file.name, "transfer.bin");
    assert.deepEqual(new Uint8Array(await file.arrayBuffer()), bytes);
    assert.equal(a.frames.at(-1), "done");
    assert.equal(b.frames.at(-1), "received");
  }
});

test("declining sends no file data and neither end reports success", async () => {
  const { sent, received, a } = await exchange(4096, false);
  await Promise.all([assert.rejects(sent, /declined/), assert.rejects(received, /declined/)]);
  assert.equal(a.frames.length, 2);
});

test("a stalled sender respects backpressure and cancellation", async () => {
  const { a, sent, received, sender, receiver } = await exchange(65536);
  Object.defineProperty(a, "bufferedAmount", { get() {
    setImmediate(() => { sender.abort(); receiver.abort(); });
    return 1024 * 1024;
  } });
  const stopped = Promise.all([assert.rejects(sent, { name: "AbortError" }), assert.rejects(received, { name: "AbortError" })]);
  await stopped;
  assert.equal(a.frames.length, 2);
});

test("truncated chunks never produce a file or a receipt", async () => {
  const { a, b, sent, received, sender } = await exchange(100);
  const send = a.send.bind(a);
  a.send = frame => send(frame instanceof ArrayBuffer && frame.byteLength === 100 ? frame.slice(1) : frame);
  await assert.rejects(received, /invalid file data/);
  assert.ok(!b.frames.includes("received"));
  sender.abort();
  await assert.rejects(sent, { name: "AbortError" });
});

function drive() {
  const store = new Map<string, string>();
  return createLocalDrive(() => ({
    getItem: k => store.get(k) ?? null,
    setItem: (k,v) => { store.set(k,v); },
  }));
}

test("p2p transfers a /local draft into another drive with exact text", async () => {
  const a = drive(), b = drive();
  const text = "\uFEFF# draft\r\nCafé 雪\n";
  a.mkdir("/local/drafts");
  a.write("/local/drafts/start.md", text);
  b.mkdir("/local/inbox");
  const file = localOffer(a, "/local/drafts/start.md");
  assert.equal(file.name, "start.md");
  const { sent, received } = await exchange(0, true, file);
  const [, incoming] = await Promise.all([sent, received]);
  assert.ok(incoming);
  await saveLocalTransfer(b, "/local/inbox/end.md", incoming);
  assert.equal(b.read("/local/inbox/end.md"), text);
  assert.equal(a.read("/local/drafts/start.md"), text);
});

test("local receive rejects wrong paths, existing files, oversized data and nontext", async () => {
  const d = drive();
  d.write("/local/existing", "original");
  for (const p of ["/posts/foo.md", "/local", "/local/missing/file", "/local/existing"]) {
    assert.throws(() => checkLocalDestination(d, p));
  }
  await assert.rejects(saveLocalTransfer(d, "/local/existing", new File(["new"], "foreign")), /exists|changed/);
  for (const content of [new Uint8Array([255,254]), String.fromCharCode(0), "x".repeat(2 * 1024 * 1024 + 1)]) {
    await assert.rejects(saveLocalTransfer(d, "/local/invalid", new File([content], "foreign")));
    assert.equal(d.read("/local/invalid"), undefined);
  }
  assert.equal(d.read("/local/existing"), "original");
});
