// Browser-side assertions for _docs/ascii-browser-smoke.mjs.
import { acquireAsciiGPU } from "../backgrounds/ascii-gpu.ts";
import { createRenderer } from "../backgrounds/engine.ts";
import { BUILTINS, normalize, TYPES, type Preset } from "../backgrounds/presets.ts";
import { createRadianceRenderer } from "../backgrounds/radiance.ts";
import { createVectorLayer } from "../backgrounds/vectors.ts";
import { createWeatherLayer } from "../backgrounds/weather.ts";
import { galaxyLook } from "../backgrounds/galaxy-layout.ts";
import { mountASCII } from "../_includes/ascii/mount.ts";
import type { ASCIIFrame } from "#ascii";

const host = document.querySelector<HTMLElement>("#scene")!;
const options = { createWeatherLayer, createVectorLayer };
const canvas = () => host.querySelector<HTMLCanvasElement>("[data-renderer]")!;

function check(ok: unknown, message: string): asserts ok {
  if (!ok) throw Error(message);
}

// Copy synchronously before Chrome presents the WebGPU drawing buffer.
function pixels(source = canvas()) {
  const copy = document.createElement("canvas");
  copy.width = source.width;
  copy.height = source.height;
  const ctx = copy.getContext("2d")!;
  ctx.drawImage(source, 0, 0);
  return ctx.getImageData(0, 0, copy.width, copy.height).data;
}

function count(data: Uint8ClampedArray) {
  let visible = 0;
  for (let i = 3; i < data.length; i += 4) if (data[i]) visible++;
  return visible;
}

async function scene(name: string, preset: Preset, backend: string, time = 3) {
  const renderer = createRenderer(host, preset, options);
  renderer.play(false);
  try {
    if (!preset.layers.some((l) => l.enabled)) {
      check(!host.childElementCount, name + " allocated rendering surfaces");
      return 0;
    }
    await acquireAsciiGPU();
    renderer.seek(time);
    check(canvas()?.dataset.renderer === backend, name + " expected " + backend);
    const visible = count(pixels());
    check(visible > 0, name + " is blank");
    renderer.set(BUILTINS.still);
    check(!host.childElementCount, name + " left stale canvases on switch to still");
    return visible;
  } finally {
    renderer.destroy();
  }
}

async function geometry(cpu: boolean) {
  const renderer = createRadianceRenderer(host, { glow: 0, cellWidth: 4, cellHeight: 28 });
  const { surface } = renderer;
  // Odd dimensions, a mark rotating into view from the left, and a narrow
  // cell near the far edge. No clearRect should be needed after resize.
  renderer.resize({ width: 73, height: 57, dpr: 1 });
  surface.mark({ x: -4, y: 14, width: 2, height: 16, angle: Math.PI / 2, light: 1, color: "#ff0000" });
  surface.mark({ x: 66, y: 42, width: 4, height: 28, light: 1, color: "#00ff00" });
  renderer.present();
  const first = pixels();
  let left = 0,
    right = 0;
  for (let i = 0; i < first.length; i += 4) {
    if (!first[i + 3]) continue;
    const x = (i / 4) % 73,
      y = Math.floor(i / 4 / 73);
    if (x < 4 && y < 28 && first[i] > first[i + 1]) left++;
    else if (x >= 64 && x < 68 && y >= 28 && y < 56 && first[i + 1] > first[i]) right++;
    else throw Error("Unclipped or misplaced glyph at " + x + "," + y);
  }
  check(left && right, "Missing rotated or far-edge mark");
  const state = await acquireAsciiGPU();
  check(cpu ? !state : !!state, "Requested GPU backend unavailable or CPU mode ignored");
  renderer.present();
  const sharp = pixels();
  check(
    sharp.every((v, i) => i % 4 !== 3 || Math.abs(v - first[i]) <= 1),
    "Glyph masks differ between presenters",
  );
  renderer.style.glow = 0.8;
  renderer.present();
  if (cpu) {
    const halo = host.querySelector<HTMLCanvasElement>("[data-ascii-glow]")!;
    check(count(pixels(halo)) > 0 && halo.style.filter.includes("blur"), "Missing colored halo");
    check(
      pixels().every((v, i) => v === sharp[i]),
      "Glow modified the core",
    );
  } else {
    check(count(pixels()) > count(sharp), "GPU glow did not spread beyond the glyph");
  }
  const before = host.childElementCount;
  surface.bloom!(36, 28, 24, "#ff9900", .8);
  const glow = host.firstElementChild as HTMLCanvasElement;
  check(host.childElementCount === before + 1 && count(pixels(glow)) > 0, "Missing star light behind glyphs");
  surface.clearRect(0, 0, 73, 57);
  renderer.present();
  check(!count(pixels()), "Stale pixels after clear");
  check(!count(pixels(glow)), "Star left a halo after moving");
  renderer.dispose();
  check(!host.childElementCount, "Disposed presenter left a canvas attached");

  if (state) {
    const active = createRenderer(host, BUILTINS.tide, options);
    active.play(false);
    await Promise.resolve();
    check(canvas().dataset.renderer === "webgpu", "GPU did not attach");
    state.device.destroy();
    await state.device.lost;
    check(canvas().dataset.renderer === "canvas2d" && count(pixels()), "Device loss erased the paused scene");
    active.destroy();
  }
}

function pointerMotion() {
  const events = new AbortController();
  const look = galaxyLook(events.signal);
  const move = (pointerType: string) =>
    window.dispatchEvent(new PointerEvent("pointermove", { pointerType, clientX: innerWidth, clientY: 0 }));
  move("touch");
  check(look(1, false).x === 0, "Scrolling on touch moved the eye");
  move("mouse");
  const shifted = look(.1, false);
  check(shifted.x > 0 && shifted.x < 1 && shifted.y === -shifted.x, "Camera failed to ease toward mouse");
  check(look(0, false).x === shifted.x, "Paused viewpoint moved");
  check(look(.1, true).x === 0, "Reduced motion retained the mouse offset");
  window.dispatchEvent(new Event("blur"));
  events.abort();
  move("mouse");
  check(look(1, false).x === 0, "Mouse handler survived scene disposal");
}

async function article(backend: string) {
  const mask = document.createElement("canvas");
  mask.width = mask.height = 8;
  const ctx = mask.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(4, 0, 4, 8);
  const draws: ASCIIFrame[] = [];
  const dispose = mountASCII(host, {
    ascii: { glow: 0 },
    draw(frame) {
      draws.push(frame);
      const { width, height, surface } = frame;
      surface.mark({ x: width / 2, y: height / 2, width: 48, height: 48, color: "#92e9ac", light: 1 });
      surface.drawImage(mask, 4, 0, 4, 8, width - 50, height / 2, 36, 36);
    },
  });
  const tick = () => new Promise(requestAnimationFrame);
  try {
    await acquireAsciiGPU();
    await tick();
    check(draws.length === 1 && draws[0].time === 0, "Static demo ran extra frames");
    check(canvas().dataset.renderer === backend, "Article backend mismatch");
    host.style.width = "320px";
    await tick();
    await tick();
    const { width, height, dpr, redraw } = draws.at(-1)!;
    check(width === 320 && height === 600 && canvas().width === Math.round(width * dpr), "Article resize failed");
    redraw();
    const data = pixels();
    let center = 0, right = 0;
    for (let i = 3; i < data.length; i += 4) {
      if (!data[i]) continue;
      const x = (Math.floor(i / 4) % canvas().width) / dpr;
      if (Math.abs(x - width / 2) < 24) center++;
      if (x > width - 50) right++;
    }
    check(center && right, "Article mark or canvas crop misplaced");
    const count = draws.length;
    dispose();
    redraw();
    check(draws.length === count && !host.childElementCount, "Disposed article redrew");
  } finally {
    dispose();
    host.style.removeProperty("width");
  }
}

async function run(cpu: boolean) {
  pointerMotion();
  const backend = cpu ? "canvas2d" : "webgpu";
  const results: Record<string, number> = {};
  for (const [name, preset] of Object.entries(BUILTINS)) {
    results[name] = await scene(name, preset, backend, name === "rain" ? 2 : 3);
  }
  for (const [name, time] of [
    ["hail", 24],
    ["sleet", 47],
    ["snow", 60],
  ] as const) {
    results[name] = await scene(name, BUILTINS.rain, backend, time);
  }
  for (const type of TYPES) {
    const preset = normalize({ speed: 0, layers: [{ type, count: 24, rx: 650, ry: 400 }] });
    results["custom/" + type] = await scene(type, preset, backend);
  }
  await scene("disabled", normalize({ layers: [{ type: "galaxy", enabled: false }] }), backend);
  await article(backend);
  await geometry(cpu);
  return { backend, visiblePixels: results };
}

Object.assign(window, { run });
