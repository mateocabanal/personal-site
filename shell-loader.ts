const root = document.querySelector<HTMLElement>(".web-shell");

if (root) {
  const shellVersion = root.dataset.shellVersion;
  const form = root.querySelector<HTMLFormElement>(":scope > .shell-form")!;
  const input = form.querySelector<HTMLInputElement>("input")!;
  const output = root.querySelector<HTMLElement>(":scope > .shell-output")!;
  const status = root.querySelector<HTMLElement>(":scope > .shell-status")!;
  type MountedShell = Awaited<ReturnType<typeof import("./site-shell.ts")["mountShell"]>>;
  let session: Promise<MountedShell> | undefined;
  let mounted: MountedShell | undefined;
  let submitting = false;
  let composing = false;
  let attempts = 0;

  // Use a real input for editing, and mirror its caret with a green cell.
  // No polling: measure only on input, selection, focus, scroll or resize.
  const cell = form.querySelector<HTMLElement>(".shell-input-cell")!;
  const measure = cell.querySelector<HTMLElement>(".shell-caret-measure")!;
  const cursor = cell.querySelector<HTMLElement>(".shell-cursor")!;
  let caretFrame = 0, previousCaret = "";
  function updateCursor() {
    if (caretFrame) cancelAnimationFrame(caretFrame);
    caretFrame = 0;
    // Use the native caret for secret prompts and long command lines.
    // Never mirror password text into the hidden measurement/caret DOM.
    if (input.hidden || input.type === "password" || input.value.length > 500) {
      cell.classList.remove("cursor-active", "cursor-idle");
      measure.textContent = "";
      cursor.textContent = "";
      previousCaret = "";
      return;
    }
    const focused = document.activeElement === input;
    const collapsed = input.selectionStart === input.selectionEnd;
    const visible = !composing && !input.readOnly && collapsed;
    cell.classList.toggle("cursor-active", focused && visible);
    cell.classList.toggle("cursor-idle", !focused && visible);
    if (!visible) { previousCaret = ""; return; }
    // The empty prompt already has a 1ch cursor at column zero in CSS.
    // Avoid forcing layout to measure it on load and after each command.
    if (!input.value) {
      cursor.style.left = cursor.style.width = "";
      measure.textContent = cursor.textContent = "";
      previousCaret = "";
      return;
    }
    const at = input.selectionStart ?? input.value.length;
    const prefix = input.value.slice(0, at);
    const char = Array.from(input.value.slice(at))[0] ?? "";
    measure.textContent = prefix;
    const advance = measure.getBoundingClientRect().width;
    // A font preview may be proportional. Measure the actual next glyph
    // rather than assuming every character has the width of zero (1ch).
    measure.textContent = prefix + (char || "0");
    const blockWidth = Math.max(1, measure.getBoundingClientRect().width - advance);
    cursor.style.width = blockWidth + "px";
    measure.textContent = prefix;
    const right = Math.max(0, input.clientWidth - blockWidth);
    let x = advance - input.scrollLeft;
    // Programmatic history recall or a resized input may not scroll the
    // native field to its caret automatically. Keep both in the same cell.
    if (focused && (x < -0.5 || x > right + 0.5)) {
      input.scrollLeft += x < 0 ? x : x - right;
      x = advance - input.scrollLeft;
    }
    cursor.style.left = Math.min(right, Math.max(0, x)) + "px";
    cursor.textContent = char;
    const signature = [focused, at, x, input.value].join(":");
    if (signature !== previousCaret) {
      previousCaret = signature;
      for (const animation of cursor.getAnimations?.() ?? []) animation.currentTime = 0;
    }
  }
  function scheduleCursor() {
    if (!caretFrame) caretFrame = requestAnimationFrame(updateCursor);
  }
  for (const event of ["input", "select", "selectionchange", "scroll", "focus", "blur", "keydown", "keyup", "pointerup"]) {
    input.addEventListener(event, scheduleCursor);
  }
  document.addEventListener("selectionchange", scheduleCursor);
  new ResizeObserver(scheduleCursor).observe(cell);
  document.fonts?.ready.then(scheduleCursor);
  document.fonts?.addEventListener("loadingdone", scheduleCursor);
  window.addEventListener("mateo:font", scheduleCursor);
  scheduleCursor();

  // Defer the optional visuals until interaction or the first catnap. A failed
  // effects download must never prevent native editing or command execution.
  let effects: Promise<void> | undefined;
  function loadEffects(idle = false) {
    effects ??= import("./shell/effects/index.ts")
      .then(module => module.mountEffects(form, input, cursor, idle))
      .catch(() => { effects = undefined; });
  }
  input.addEventListener("focus", () => loadEffects());
  window.setTimeout(() => loadEffects(true), 30_000);

  function focusPrompt() {
    (form.querySelector("textarea") ?? input).focus({ preventScroll: true });
    form.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" });
  }

  function load() {
    if (!session) {
      status.textContent = "loading commands…";
      const url = new URL("./site-shell.js", import.meta.url);
      if (shellVersion) url.searchParams.set("v", shellVersion);
      if (attempts++) url.searchParams.set("retry", String(attempts));
      session = import(url.href)
        .then(module => module.mountShell(root))
        .then(shell => { mounted = shell; status.textContent = ""; return shell; })
        .catch(error => {
          session = undefined;
          status.textContent = "could not load commands. press enter to retry.";
          throw error;
        });
    }
    return session;
  }

  input.addEventListener("focus", () => { load().catch(() => {}); });
  // A single-line control can discard line breaks before its input event.
  // Inspect the original insertion, including paste and drag-and-drop.
  function checkLine(event: Event, text: string | null | undefined) {
    if (!text || !/[\r\n]/.test(text)) return;
    event.preventDefault();
    status.textContent = submitting
      ? "This prompt accepts a single line."
      : "Commands must be one line. For multiline text, run mcrypt encrypt, mcrypt hash or mcrypt mac first.";
    status.scrollIntoView({ block: "nearest", behavior: "instant" });
  }
  input.addEventListener("paste", event => checkLine(event, event.clipboardData?.getData("text/plain")));
  input.addEventListener("drop", event => checkLine(event, event.dataTransfer?.getData("text/plain")));
  input.addEventListener("beforeinput", event => checkLine(event, event.data));
  form.addEventListener("compositionstart", () => { composing = true; updateCursor(); });
  form.addEventListener("compositionend", () => { composing = false; scheduleCursor(); });
  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (composing) return;
    // An active command can read a response using this same input. Do not
    // interpret the response as a command or reject an empty line.
    if (submitting) {
      mounted?.submitInput();
      return;
    }
    if (!input.value.trim()) return;
    const command = input.value;
    submitting = true;
    input.readOnly = true;
    // Include the first shell download as well as the command and its work.
    // Interactive questions temporarily take over this row.
    if (/^\s*(?:mcrypt|p2p)(?:\s|$)/.test(command)) form.dataset.shellWorking = "";
    updateCursor();
    input.focus({ preventScroll: true });
    try {
      const shell = await load();
      input.value = "";
      await shell.run(command);
    } catch {
      input.value = command;
    } finally {
      form.removeAttribute("data-shell-working");
      input.readOnly = false;
      submitting = false;
      scheduleCursor();
    }
  });

  root.addEventListener("click", event => {
    const button = (event.target as Element|null)?.closest<HTMLElement>("[data-shell-command]");
    if (!button) {
      // Home page clicks are handled below, including the outer margins.
      if (root.dataset.shellFocusPage !== "true" && (event.target === root || event.target === output) && !window.getSelection()?.toString()) focusPrompt();
      return;
    }
    event.preventDefault();
    if (submitting) return;
    input.value = button.dataset.shellCommand ?? "";
    input.focus({ preventScroll: true });
    form.requestSubmit();
  });
  if (root.dataset.shellFocusPage === "true") {
    document.addEventListener("click", event => {
      if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
      if ((event.target as Element|null)?.closest("a, button, input, textarea, select, label, summary, [contenteditable], [role=button], [role=link]")) return;
      if (window.getSelection()?.toString()) return;
      focusPrompt();
    });
  }
  function focusFromHash() {
    if (location.hash === "#shell") focusPrompt();
  }
  window.addEventListener("hashchange", focusFromHash);
  focusFromHash();
}
