export const stun: RTCIceServer = { urls: ["stun:stun.l.google.com:19302", "stun:stun.cloudflare.com:3478"] };

export async function fetchTurn(endpoint: string, signal: AbortSignal) {
  const response = await fetch(endpoint, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]),
    cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer", redirect: "error",
  });
  if (!response.ok) throw new Error("TURN service unavailable.");
  return turnServers(await response.text());
}

// Accept a provider's RTCIceServer, array, or { iceServers } response.
// Never echo parser/constructor errors that could contain the pasted secret.
export function turnServers(text: string): RTCIceServer[] {
  const invalid = new Error("Paste TURN server JSON with urls, username and credential.");
  let config;
  try { config = JSON.parse(text); }
  catch { throw invalid; }
  const entries = config?.iceServers ?? config;
  const servers: RTCIceServer[] = [];
  for (const entry of Array.isArray(entries) ? entries : [entries]) {
    const urls = Array.isArray(entry?.urls) ? entry.urls : [entry?.urls];
    if (!urls.every((url: unknown) => typeof url === "string" && /^(?:stun|turns?):[^\s/@]+$/i.test(url))) throw invalid;
    const relay = urls.filter((url: string) => /^turns?:/i.test(url));
    if (!relay.length) continue;
    const { username, credential } = entry;
    if (typeof username !== "string" || !username || typeof credential !== "string" || !credential) throw invalid;
    servers.push({ urls: relay, username, credential });
  }
  if (!servers.length) throw invalid;
  return servers;
}

export function withTurn(servers: RTCIceServer[]) {
  const iceServers = [stun, ...servers];
  // Validate with this browser before PeerJS handles an incoming offer.
  try { new RTCPeerConnection({ iceServers }).close(); }
  catch { throw new Error("Invalid TURN server settings."); }
  return iceServers;
}
