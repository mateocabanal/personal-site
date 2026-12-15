export const galaxyStyle = { cellWidth: 5, cellHeight: 8, exposure: 1.44, edgeStrength: .95, glow: .96, glowRadius: 4 };

type Box = Pick<DOMRect, "top" | "bottom" | "right">;
export interface GalaxyFrame {
  travel: number;
  look?: { x: number; y: number };
}

// Measure the visible transcript in horizontal bands. Farthest line ends
// matter within their own band, so a single long line barely moves the view.
export function readingDepth(column: Pick<DOMRect, "left" | "width">, height: number, boxes: Box[]) {
  const bands = new Float32Array(96);
  if (!column.width || !height) return 0;
  for (const box of boxes) {
    if (box.bottom <= 0 || box.top >= height || box.right <= column.left) continue;
    const fraction = Math.min(1, (box.right - column.left) / column.width);
    const start = Math.max(0, Math.floor((box.top - 5) * bands.length / height));
    const end = Math.min(bands.length, Math.ceil((box.bottom + 5) * bands.length / height));
    for (let i = start; i < end; i++) bands[i] = Math.max(bands[i], fraction);
  }
  let used = 0, occupied = 0;
  for (const extent of bands) if (extent) {
    used += .52 + .48 * extent;
    occupied++;
  }
  const coverage = (used / bands.length - .19) / .59;
  // A screenful of short lines should also reach the low-angle view.
  const full = (occupied / bands.length - .48) / .42;
  return Math.max(0, Math.min(1, Math.max(coverage, full)));
}

// A critically damped spring with a speed limit. Reversing direction keeps
// the current velocity, even during a burst of commands or a long scroll.
export function galaxyCamera() {
  const rate = .72, speed = .055;
  let value: number | undefined, velocity = 0;
  return (target: number, elapsed: number, instant = false): GalaxyFrame => {
    const dt = Math.min(.05, Math.max(0, elapsed));
    if (instant || value === undefined) {
      value = target;
      velocity = 0;
      return { travel: value };
    }
    const decay = Math.exp(-rate * dt);
    const delta = value - target;
    if (Math.abs(delta) > 2 * speed / rate) {
      const cruise = -Math.sign(delta) * speed;
      const diff = velocity - cruise;
      value += cruise * dt + diff * (1 - decay * decay) / (2 * rate);
      velocity = cruise + diff * decay * decay;
    } else {
      const step = (velocity + rate * delta) * dt;
      value = target + (delta + step) * decay;
      velocity = (velocity - rate * step) * decay;
    }
    return { travel: value };
  };
}

// Move the eye on the scene clock. Input never requests a draw by itself,
// so a paused or reduced-motion view stays still.
export function galaxyLook(signal: AbortSignal) {
  let x = 0, y = 0, targetX = 0, targetY = 0;
  function center() {
    targetX = targetY = 0;
  }
  window.addEventListener("pointermove", event => {
    if (event.pointerType !== "mouse") return;
    targetX = 2 * event.clientX / window.innerWidth - 1;
    targetY = 2 * event.clientY / window.innerHeight - 1;
  }, { signal, passive: true });
  document.documentElement.addEventListener("pointerleave", center, { signal });
  window.addEventListener("blur", center, { signal });
  return (elapsed: number, reduced: boolean) => {
    const blend = 1 - Math.exp(-4 * Math.max(0, elapsed));
    x = reduced ? 0 : x + (targetX - x) * blend;
    y = reduced ? 0 : y + (targetY - y) * blend;
    return { x, y };
  };
}

function transcript(output: Element) {
  const blocks = ".terminal-banner, .article-body pre, .katex, img";
  const boxes = Array.from(output.querySelectorAll(blocks), node => node.getBoundingClientRect());
  const walker = document.createTreeWalker(output, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  while (walker.nextNode()) {
    const node = walker.currentNode;
    if (!node.nodeValue?.trim() || node.parentElement?.closest(blocks)) continue;
    if (node.parentElement?.tagName === "PRE") {
      // Pre-wrapped command listings use runs of spaces to align columns.
      for (const run of node.nodeValue.matchAll(/\S+(?: {1,2}\S+)*/g)) {
        range.setStart(node, run.index!);
        range.setEnd(node, run.index! + run[0].length);
        boxes.push(...range.getClientRects());
      }
    } else {
      range.selectNodeContents(node);
      for (const rect of range.getClientRects()) if (rect.width) boxes.push(rect);
    }
  }
  return boxes;
}

export function followTerminal(shell: HTMLElement, redraw: () => void) {
  const output = shell.querySelector(".shell-output")!;
  const form = shell.querySelector(".shell-form")!;
  const input = form.querySelector<HTMLInputElement>("input")!;
  const meter = document.createElement("canvas").getContext("2d")!;
  const status = shell.querySelector(".shell-status")!;
  let boxes: DOMRect[] | undefined, scroll = 0;
  const camera = galaxyCamera();
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  let target: number | undefined;
  let last = 0, raf = 0, dirty = true;
  function frame(_width: number, height: number, time: number) {
    if (dirty || target === undefined) {
      if (!boxes) {
        boxes = transcript(output);
        scroll = window.scrollY;
      }
      const dy = scroll - window.scrollY;
      const visible: Box[] = [];
      for (const box of boxes) {
        if (box.top + dy < height && box.bottom + dy > 0) {
          visible.push({ right: box.right, top: box.top + dy, bottom: box.bottom + dy });
        }
      }
      const prompt = form.getBoundingClientRect();
      // Leave enough space for a typical command without chasing each key.
      // Interactive and secret inputs always reserve the entire row.
      if (!form.hasAttribute("data-shell-reading") && !input.hidden && input.type === "text" && input.value.length <= 500) {
        const font = getComputedStyle(input);
        meter.font = font.fontSize + " " + font.fontFamily;
        meter.fontKerning = "none";
        const room = Math.max(160, meter.measureText(input.value).width + 24);
        prompt.width = Math.min(prompt.width, input.getBoundingClientRect().left - prompt.left + room);
      }
      visible.push(prompt);
      if (status.textContent) visible.push(status.getBoundingClientRect());
      // Leave room for the banner and startup listings before diving.
      const next = readingDepth(shell.getBoundingClientRect(), height, visible) ** 2;
      if (target === undefined || Math.abs(next - target) > .015 || next === 0 || next === 1) target = next;
      dirty = false;
    }
    const elapsed = time - last;
    last = time;
    const view = camera(target, elapsed, reduced.matches);
    view.look = look(elapsed, reduced.matches);
    return view;
  }
  function invalidate() {
    dirty = true;
    if (!raf) raf = requestAnimationFrame(() => { raf = 0; redraw(); });
  }
  function reflow() {
    boxes = undefined;
    invalidate();
  }
  const events = new AbortController();
  const { signal } = events;
  const look = galaxyLook(signal);
  window.addEventListener("scroll", invalidate, { signal });
  window.addEventListener("resize", () => { target = undefined; reflow(); }, { signal });
  input.addEventListener("input", invalidate, { signal });
  input.addEventListener("mateo:recall", invalidate, { signal });
  window.addEventListener("mateo:font", reflow, { signal });
  reduced.addEventListener("change", invalidate, { signal });
  document.fonts.addEventListener("loadingdone", reflow, { signal });
  const resize = new ResizeObserver(reflow);
  for (const node of [output, form, status]) resize.observe(node);
  const changes = new MutationObserver(reflow);
  changes.observe(output, { childList: true, characterData: true, subtree: true });
  return {
    frame,
    destroy() {
      events.abort();
      resize.disconnect();
      changes.disconnect();
      cancelAnimationFrame(raf);
    },
  };
}
