import { Peer, type DataConnection } from "peerjs";
import type { Pairing } from "./pairing.ts";

const label = "p2p-v1";
export const turnEndpoint = process.env.P2P_TURN_ENDPOINT;

// Override PeerJS's retired TURN defaults. Never include file metadata or
// the code in signaling, even when a TURN relay is configured.
export function connect(pair: Pairing, sending: boolean, session: AbortController, iceServers: RTCIceServer[], waiting: () => void) {
  const { signal } = session;
  signal.throwIfAborted();
  const peer = new Peer(sending ? pair.sender : pair.receiver, { secure: true, config: { iceServers } });
  return new Promise<DataConnection>((resolve, reject) => {
    const fail = (message: string) => session.abort(new Error(message));
    let active: DataConnection | undefined;
    let timer = setTimeout(() => fail("PeerJS Cloud did not respond. Try again later."), 15_000);
    signal.addEventListener("abort", () => {
      clearTimeout(timer);
      reject(signal.reason);
      peer.destroy();
    }, { once: true });

    function attach(connection: DataConnection) {
      active = connection;
      clearTimeout(timer);
      const retry = iceServers.length > 1 ? "Check the TURN settings." : "Try again with --turn on restrictive networks.";
      timer = setTimeout(() => fail("WebRTC connection timed out. " + retry), 30_000);
      connection.on("error", () => fail("WebRTC connection failed. " + retry));
      connection.on("close", () => fail("Peer disconnected before the transfer finished."));
      connection.once("open", () => {
        clearTimeout(timer);
        peer.disconnect();
        resolve(connection);
      });
    }

    peer.on("error", error => {
      if (error.type === "peer-unavailable") fail("Sender unavailable. Check the code and keep the sender tab open.");
      else if (error.type === "unavailable-id") fail("Code already in use. Start a new transfer.");
      else if (error.type === "webrtc") fail("Could not establish a WebRTC connection.");
      else fail("Cannot reach PeerJS Cloud. Check your connection and try again.");
    });
    peer.on("call", call => call.close());
    peer.on("connection", connection => {
      if (!sending || active || connection.peer !== pair.receiver ||
          connection.label !== label || connection.serialization !== "raw" || !connection.reliable) {
        connection.close();
        return;
      }
      attach(connection);
    });
    peer.once("open", () => {
      if (sending) {
        clearTimeout(timer);
        timer = setTimeout(() => fail("Transfer code expired. Run p2p send again."), 300_000);
        waiting();
      } else {
        attach(peer.connect(pair.sender, { label, serialization: "raw", reliable: true }));
      }
    });
  });
}
