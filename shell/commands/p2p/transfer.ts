import { fingerprint, type Pairing } from "./pairing.ts";

export const maxBytes = 128 * 1024 * 1024;
const chunkSize = 16 * 1024;

interface Offer { name: string; size: number }

export function checkOffer(value: unknown): Offer {
  if (!value || typeof value !== "object") throw new Error("Invalid file offer.");
  const { name, size } = value as Partial<Offer>;
  if (typeof name !== "string" || !name.trim() || name.length > 255 || /^\.{1,2}$/.test(name) ||
      /[\\/:\p{Cc}\p{Bidi_Control}\u2028\u2029]/u.test(name)) {
    throw new Error("Use a plain filename without a path or control characters.");
  }
  if (typeof size !== "number" || !Number.isSafeInteger(size) || size < 0 || size > maxBytes) {
    throw new Error("Choose a file up to 128 MiB.");
  }
  return { name, size };
}

export function describe({ name, size }: Offer) {
  return name + " (" + size.toLocaleString() + " bytes)";
}

function parseOffer(frame: unknown) {
  if (typeof frame !== "string" || frame.length > 2048) throw new Error("Invalid file offer.");
  let value: unknown;
  try { value = JSON.parse(frame); }
  catch { throw new Error("Invalid file offer."); }
  return checkOffer(value);
}

export async function wait<T>(promise: Promise<T>, signal: AbortSignal, ms = 60_000) {
  signal.throwIfAborted();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let abort: () => void;
  const interrupted = new Promise<never>((_, reject) => {
    abort = () => reject(signal.reason);
    signal.addEventListener("abort", abort, { once: true });
    if (ms) timer = setTimeout(() => reject(new Error("Transfer timed out. Start a new transfer.")), ms);
  });
  try { return await Promise.race([promise, interrupted]); }
  finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", abort!);
  }
}

interface Link {
  dataChannel: RTCDataChannel;
  peerConnection: RTCPeerConnection;
}

interface Terminal {
  signal: AbortSignal;
  progress(message: string): void;
  accept(offer: Offer): Promise<boolean>;
}

export async function transfer(link: Link, pair: Pairing, file: File | undefined, terminal: Terminal) {
  const { dataChannel: channel, peerConnection: pc } = link;
  const { signal, progress } = terminal;
  const local = fingerprint(pc.localDescription), remote = fingerprint(pc.remoteDescription);
  if (local === remote || !channel.ordered) throw new Error("Invalid WebRTC connection.");
  channel.binaryType = "arraybuffer";

  function next(ms?: number) {
    return wait(new Promise<unknown>(resolve => {
      channel.addEventListener("message", event => resolve(event.data), { once: true, signal });
    }), signal, ms);
  }

  // Take turns during authentication. No file metadata goes over the link
  // until both sides have proved possession of the code.
  progress("Verifying peer…");
  if (file) channel.send(await pair.proof(local, remote));
  const proof = await next();
  if (!(proof instanceof ArrayBuffer) || proof.byteLength !== 32 || !await pair.verify(proof, local, remote)) {
    throw new Error("Transfer code verification failed.");
  }
  if (!file) channel.send(await pair.proof(local, remote));

  const offer = file ? checkOffer(file) : parseOffer(await next());
  let previous = -1;
  function update(bytes: number) {
    const percent = offer.size ? Math.floor(100 * bytes / offer.size) : 100;
    if (percent === previous) return;
    previous = percent;
    progress((file ? "Sending" : "Receiving") + " · " + percent + "%");
  }

  if (file) {
    channel.send(JSON.stringify(offer));
    progress("Waiting for the receiver to accept…");
    const reply = await next(120_000);
    if (reply === "decline") throw new Error("Receiver declined the file.");
    if (reply !== "accept") throw new Error("Invalid response to file offer.");
    channel.bufferedAmountLowThreshold = 256 * 1024;
    update(0);
    for (let offset = 0; offset < file.size; offset += chunkSize) {
      if (channel.bufferedAmount >= 1024 * 1024) {
        await wait(new Promise<void>(resolve => {
          channel.addEventListener("bufferedamountlow", () => resolve(), { once: true, signal });
        }), signal);
      }
      const chunk = await file.slice(offset, offset + chunkSize).arrayBuffer();
      signal.throwIfAborted();
      channel.send(chunk);
      update(offset + chunk.byteLength);
    }
    channel.send("done");
    progress("Waiting for receipt…");
    if (await next() !== "received") throw new Error("Peer did not confirm receipt.");
    return;
  }

  const accepted = await wait(terminal.accept(offer), signal, 120_000);
  if (!accepted) {
    channel.send("decline");
    await finish(channel);
    throw new Error("File declined.");
  }
  channel.send("accept");
  const chunks: ArrayBuffer[] = [];
  update(0);
  for (let offset = 0; offset < offer.size; offset += chunkSize) {
    const chunk = await next();
    if (!(chunk instanceof ArrayBuffer) || chunk.byteLength !== Math.min(chunkSize, offer.size - offset)) {
      throw new Error("Incomplete or invalid file data.");
    }
    chunks.push(chunk);
    update(offset + chunk.byteLength);
  }
  if (await next() !== "done") throw new Error("Invalid end of transfer.");
  const received = new File(chunks, offer.name, { type: "application/octet-stream" });
  channel.send("received");
  await finish(channel);
  return received;
}

// A graceful close drains the last reply before PeerJS tears down the
// underlying connection. A vanished peer must not hold up the download.
function finish(channel: RTCDataChannel) {
  return new Promise<void>(resolve => {
    const timer = setTimeout(resolve, 2000);
    channel.addEventListener("close", () => { clearTimeout(timer); resolve(); }, { once: true });
    channel.close();
  });
}
