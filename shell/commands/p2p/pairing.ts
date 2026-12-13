// 100 random bits, in groups that can also be read over the phone.
const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export function newCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(20));
  return Array.from(bytes, b => alphabet[b & 31]).join("").match(/.{4}/g)!.join("-");
}

const encode = (text: string) => new TextEncoder().encode(text);

export async function pairing(input: string) {
  const code = input.replace(/[-\s]/g, "").toUpperCase();
  if (code.length !== 20 || [...code].some(c => !alphabet.includes(c))) {
    throw new Error("Invalid transfer code. Copy all five groups from the sender.");
  }
  const key = await crypto.subtle.importKey("raw", encode(code), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
  // The signaling service sees only opaque routing IDs. Bind each proof to
  // both WebRTC certificates so a proof cannot be forwarded to another link.
  async function id(role: string) {
    const tag = await crypto.subtle.sign("HMAC", key, encode("p2p/v1/id/" + role));
    return "p2p-" + Array.from(new Uint8Array(tag, 0, 16), b => b.toString(16).padStart(2, "0")).join("");
  }
  return {
    sender: await id("send"),
    receiver: await id("receive"),
    proof: (local: string, remote: string) =>
      crypto.subtle.sign("HMAC", key, encode("p2p/v1/link/" + local + "/" + remote)),
    verify: (tag: ArrayBuffer, local: string, remote: string) =>
      crypto.subtle.verify("HMAC", key, tag, encode("p2p/v1/link/" + remote + "/" + local)),
  };
}

export type Pairing = Awaited<ReturnType<typeof pairing>>;

export function fingerprint(description: RTCSessionDescriptionInit | null) {
  const match = description?.sdp?.match(/^a=fingerprint:sha-256 ((?:[\da-f]{2}:){31}[\da-f]{2})$/im);
  if (!match) throw new Error("Cannot verify the WebRTC certificate.");
  return match[1].toUpperCase();
}
