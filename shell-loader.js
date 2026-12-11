const root = document.querySelector(".web-shell");

if (root) {
  const form = root.querySelector(":scope > .shell-form");
  const input = form.querySelector("input");
  const output = root.querySelector(":scope > .shell-output");
  const status = root.querySelector(":scope > .shell-status");
  let session;
  let submitting = false;
  let composing = false;
  let attempts = 0;

  // Use a real input for editing, and mirror its caret with a green cell.
  // No polling: measure only on input, selection, focus, scroll or resize.
  const cell = form.querySelector(".shell-input-cell");
  const measure = cell.querySelector(".shell-caret-measure");
  const cursor = cell.querySelector(".shell-cursor");
  let caretFrame = 0, previousCaret = "";
  function updateCursor() {
    if (caretFrame) cancelAnimationFrame(caretFrame);
    caretFrame = 0;
    const focused = document.activeElement === input;
    const collapsed = input.selectionStart === input.selectionEnd;
    const visible = !composing && !input.readOnly && collapsed;
    cell.classList.toggle("cursor-active", focused && visible);
    cell.classList.toggle("cursor-idle", !focused && visible);
    if (!visible) { previousCaret = ""; return; }
    const at = input.selectionStart ?? input.value.length;
    measure.textContent = input.value.slice(0, at);
    const advance = measure.getBoundingClientRect().width;
    const blockWidth = cursor.getBoundingClientRect().width;
    const right = Math.max(0, input.clientWidth - blockWidth);
    let x = advance - input.scrollLeft;
    // Programmatic history recall or a resized input may not scroll the
    // native field to its caret automatically. Keep both in the same cell.
    if (focused && (x < -0.5 || x > right + 0.5)) {
      input.scrollLeft += x < 0 ? x : x - right;
      x = advance - input.scrollLeft;
    }
    const char = Array.from(input.value.slice(at))[0] ?? "";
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
  scheduleCursor();

  function focusPrompt() {
    input.focus({ preventScroll: true });
    form.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" });
  }

  function load() {
    if (!session) {
      status.textContent = "loading commands…";
      const url = new URL("./site-shell.js", import.meta.url);
      if (attempts++) url.searchParams.set("retry", String(attempts));
      session = import(url.href)
        .then(module => module.mountShell(root))
        .then(shell => { status.textContent = ""; return shell; })
        .catch(error => {
          session = undefined;
          status.textContent = "could not load commands. press enter to retry.";
          throw error;
        });
    }
    return session;
  }

  input.addEventListener("focus", () => { load().catch(() => {}); });
  input.addEventListener("compositionstart", () => { composing = true; updateCursor(); });
  input.addEventListener("compositionend", () => { composing = false; scheduleCursor(); });
  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (submitting || composing || !input.value.trim()) return;
    const command = input.value;
    submitting = true;
    input.readOnly = true;
    updateCursor();
    input.focus({ preventScroll: true });
    try {
      const shell = await load();
      input.value = "";
      await shell.run(command);
    } catch {
      input.value = command;
    } finally {
      input.readOnly = false;
      submitting = false;
      scheduleCursor();
    }
  });

  root.addEventListener("click", event => {
    const button = event.target.closest("[data-shell-command]");
    if (!button) {
      // Home page clicks are handled below, including the outer margins.
      if (root.dataset.shellFocusPage !== "true" && (event.target === root || event.target === output) && !window.getSelection()?.toString()) input.focus({ preventScroll: true });
      return;
    }
    event.preventDefault();
    if (submitting) return;
    input.value = button.dataset.shellCommand;
    input.focus({ preventScroll: true });
    form.requestSubmit();
  });
  if (root.dataset.shellFocusPage === "true") {
    document.addEventListener("click", event => {
      if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
      if (event.target.closest("a, button, input, textarea, select, label, summary, [contenteditable], [role=button], [role=link]")) return;
      if (window.getSelection()?.toString()) return;
      focusPrompt();
    });
  }
  function focusFromHash() {
    if (location.hash === "#shell") input.focus({ preventScroll: true });
  }
  window.addEventListener("hashchange", focusFromHash);
  focusFromHash();
}
