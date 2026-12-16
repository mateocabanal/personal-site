// @command {"usage":"p2p [send|receive] [/local/file] [--turn]","description":"transfer one file between browsers with a private code. See p2p --help.","completion":"custom"}
import type { Command, ShellContext } from "../types.ts";
import { newCode, pairing } from "./p2p/pairing.ts";
import { fetchTurn, stun, turnServers, withTurn } from "./p2p/ice.ts";
import { checkLocalDestination, localOffer, saveLocalTransfer } from "./p2p/local.ts";
import { checkOffer, describe, transfer, wait } from "./p2p/transfer.ts";

function button(label: string, action: () => void) {
  const element = document.createElement("button");
  element.type = "button";
  element.textContent = "[ " + label + " ]";
  element.onclick = action;
  return element;
}

function chooseFile(controls: HTMLElement, session: AbortController) {
  return new Promise<File>((resolve, reject) => {
    const picker = document.createElement("input");
    picker.type = "file";
    picker.hidden = true;
    const choose = button("choose file", () => picker.click());
    controls.prepend(choose, picker);
    const cancel = () => reject(session.signal.reason);
    session.signal.addEventListener("abort", cancel, { once: true });
    picker.oncancel = () => session.abort();
    picker.onchange = () => {
      const file = picker.files?.[0];
      if (!file) return session.abort();
      session.signal.removeEventListener("abort", cancel);
      choose.remove();
      picker.remove();
      resolve(file);
    };
    // Lazy imports can outlive the browser's transient user activation.
    if (navigator.userActivation?.isActive) picker.click();
    else choose.focus();
  });
}

function showCode(controls: HTMLElement, code: string) {
  const text = document.createElement("span");
  text.textContent = code;
  const copy = button("copy code", async () => {
    try {
      await navigator.clipboard.writeText(code);
      copy.textContent = "[ copied ]";
    } catch {
      window.getSelection()?.selectAllChildren(text);
      copy.textContent = "[ copy manually ]";
    }
  });
  controls.prepend(text, copy);
  return () => { text.remove(); copy.remove(); };
}

function download(ctx: ShellContext, file: File) {
  const row = document.createElement("div");
  row.className = "shell-row";
  // Create a URL only on a deliberate click. Removing the row also releases
  // the file if the user clears the terminal without downloading.
  row.append(button("download " + file.name, () => {
    const link = document.createElement("a");
    link.download = file.name;
    link.href = URL.createObjectURL(file);
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30_000);
    row.remove();
  }));
  ctx.append(row);
}

async function execute(args: string[], ctx: ShellContext) {
  const [action] = args;
  if (!args.length || action === "--help" || action === "-h") {
    ctx.row("p2p send", "Choose a file and share its one-time code privately.", null, "p2p send");
    ctx.row("p2p receive", "Enter the code, accept the file, then click download.", null, "p2p receive");
    ctx.print("Without a path, use the file picker or download. With /local/file, send a saved draft or save received UTF-8 text to a new file.\nUp to 128 MiB in download mode. Keep both tabs open. Ctrl+C cancels.\n" +
      "Uses PeerJS Cloud signaling and public STUN. Peers and services may see your IP address.\n" +
      "Add --turn to enter temporary TURN server JSON for relay fallback on restrictive networks.");
    return;
  }
  const { subcommand, values, positionals } = ctx.parseArgs(args, {
    subcommands: ["send", "receive"], options: { turn: { type: "boolean" } }, maxPositionals: 1,
  });
  if (!globalThis.isSecureContext || typeof RTCPeerConnection !== "function" || !crypto.subtle) {
    throw new Error("p2p requires WebRTC and HTTPS (or localhost).");
  }

  const sending = subcommand === "send";
  const path = positionals.length ? ctx.path(positionals[0]) : undefined;
  if (path && !sending) checkLocalDestination(ctx.local, path);
  let file = path && sending ? localOffer(ctx.local, path) : undefined;

  const session = new AbortController();
  const prompt = document.activeElement;
  function focusPrompt() {
    if (prompt instanceof HTMLElement) prompt.focus({ preventScroll: true });
  }
  const cancel = () => session.abort();
  ctx.signal.throwIfAborted();
  ctx.signal.addEventListener("abort", cancel, { once: true });
  window.addEventListener("pagehide", cancel, { once: true });
  const controls = document.createElement("div");
  controls.className = "shell-row";
  controls.append(button("cancel", cancel));
  controls.onkeydown = event => {
    if (event.ctrlKey && event.key.toLowerCase() === "c" && !window.getSelection()?.toString()) cancel();
  };
  ctx.append(controls);
  try {
    let iceServers = [stun];
    if (values.turn) {
      const json = await wait(ctx.input("TURN JSON: ", {
        secret: true, multiline: true, maxLength: 16384,
      }), session.signal, 0);
      iceServers = withTurn(turnServers(json));
    }
    if (sending) {
      if (!file) {
        ctx.progress("Choose one file up to 128 MiB…");
        file = await chooseFile(controls, session);
      }
      focusPrompt();
      ctx.print("Offering " + describe(checkOffer(file)));
    }
    const code = sending ? newCode() : await wait(ctx.input("Transfer code: ", { secret: true }), session.signal, 0);
    const pair = await pairing(code);
    ctx.progress("Preparing WebRTC…");
    const { connect, turnEndpoint } = await import("./p2p/peer.ts");
    if (!values.turn && turnEndpoint) {
      try { iceServers = withTurn(await fetchTurn(turnEndpoint, session.signal)); }
      catch {
        session.signal.throwIfAborted();
        ctx.print("TURN unavailable. Trying a direct connection.");
      }
    }
    ctx.progress("Connecting to PeerJS Cloud…");
    let hideCode: (() => void) | undefined;
    const link = await connect(pair, sending, session, iceServers, () => {
      hideCode = showCode(controls, code);
      ctx.progress("Share this code privately. Run p2p receive on the other device within 5 minutes.");
    });
    hideCode?.();
    focusPrompt();
    const received = await transfer(link, pair, file, {
      signal: session.signal, progress: ctx.progress,
      async accept(offer) {
        ctx.print("Incoming file: " + describe(offer));
        return /^(y|yes)$/i.test((await ctx.input(path ? "Accept to " + path + "? [y/N] " : "Accept? [y/N] ")).trim());
      },
    });
    if (received) {
      ctx.print("Received " + describe(received));
      if (path) {
        try {
          // The sender can close immediately after the protocol acknowledges receipt.
          // Local persistence is now independent of the transport lifecycle.
          await saveLocalTransfer(ctx.local, path, received, ctx.signal);
          ctx.print("Saved · " + path);
          return;
        } catch (error) {
          ctx.signal.throwIfAborted();
          ctx.print((error as Error).message + " Download the received file instead.", "shell-error");
        }
      }
      download(ctx, received);
    } else if (file) ctx.print("Sent " + describe(file));
  } finally {
    ctx.signal.removeEventListener("abort", cancel);
    window.removeEventListener("pagehide", cancel);
    session.abort();
    controls.remove();
    focusPrompt();
  }
}

export default {
  execute,
  complete({ args }) {
    if (!args.length) return ["send", "receive", "--help"];
    return args.length === 1 && ["send", "receive"].includes(args[0]) ? ["--turn"] : [];
  },
} satisfies Command;
