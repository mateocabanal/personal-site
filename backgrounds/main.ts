import { createRenderer, type RendererOptions } from "./engine.ts";
import { BUILTINS, currentName, getPreset, WEATHER_TYPES, type Preset } from "./presets.ts";
import { createTideLayer } from "./pixels.ts";
import { scenes, type WriterMotion } from "./scene.ts";

const selectionKey = "mateo.background.v1";
const customKey = "mateo.animations.v1";

function mount(host: HTMLElement) {
  let cleanup: (() => void) | undefined;
  let active: { name: string; pane: HTMLDivElement; renderer: ReturnType<typeof createRenderer> } | undefined;
  let finishFade: (() => void) | undefined;
  let revision = 0;
  let writer: WriterMotion | undefined;
  host.addEventListener("mateo:writer", event => {
    writer = (event as CustomEvent<WriterMotion | null>).detail ?? undefined;
    const scene = scenes.get(host);
    if (scene) scene.writer = writer;
  });

  function show(name: string, scene: Preset, options: RendererOptions) {
    finishFade?.();
    const previous = active;
    const pane = document.createElement("div");
    // The renderer measures synchronously. A stale stylesheet must never
    // leave a zero-height pane stretching one pixel over the entire screen.
    pane.style.cssText = "position:absolute;inset:0";
    if (previous) host.append(pane);
    else host.replaceChildren(pane);
    const renderer = createRenderer(pane, scene, {
      ...options,
      deferDraw: !!previous,
    });
    active = { name, pane, renderer };
    // Prompt effects always use the incoming scene, even during the blend.
    if (previous) scenes.get(previous.pane)!.writer = undefined;
    const current = scenes.get(pane)!;
    current.writer = writer;
    scenes.set(host, current);
    if (previous) {
      const release = () => {
        if (finishFade !== release) return;
        finishFade = undefined;
        previous.renderer.destroy();
        previous.pane.remove();
      };
      finishFade = release;
      const fade = !document.hidden && pane.getAnimations?.()[0];
      if (fade) void fade.finished.then(release, release);
      else release();
    }
    return renderer;
  }

  async function select(selection?: { name: string; preset: Preset }) {
    const token = ++revision;
    const name = selection?.name ?? currentName();
    if (active?.name === name && Object.hasOwn(BUILTINS, name)) return;
    const scene = selection?.preset ?? getPreset(name);
    // Tide mounts synchronously. Load additional renderers only when a
    // selected scene actually uses them, including mixed, saved presets.
    const options: RendererOptions = { createWeatherLayer: createTideLayer };
    if (scene.layers.some(l => l.enabled && l.type !== "tide" && WEATHER_TYPES.includes(l.type))) {
      options.createWeatherLayer = (await import("./weather.ts")).createWeatherLayer;
    }
    if (scene.layers.some(l => l.enabled && l.type !== "particles" && !WEATHER_TYPES.includes(l.type))) {
      options.createVectorLayer = (await import("./vectors.ts")).createVectorLayer;
    }
    const layout = name === "galaxy" ? await import("./galaxy-layout.ts") : undefined;
    if (layout) options.ascii = layout.galaxyStyle;
    if (token !== revision) return;
    cleanup?.();
    cleanup = undefined;
    const renderer = show(name, scene, options);
    host.dataset.preset = scene.speed && scene.layers.some(l => l.enabled) ? name : "still";
    if (layout) {
      const disk = scenes.get(host)?.weather[0]?.disk;
      const shell = document.querySelector<HTMLElement>(".web-shell");
      if (disk && shell) {
        const follow = layout.followTerminal(shell, renderer.redrawIfPaused);
        disk.frame = follow.frame;
        cleanup = follow.destroy;
        renderer.redrawIfPaused();
      }
    }
    if (host.dataset.preset === "rain") {
      const weather = scenes.get(host)?.weather;
      const shell = document.querySelector<HTMLElement>(".web-shell");
      if (weather && shell) {
        const { followRainLedge } = await import("./rain.ts");
        if (active?.renderer === renderer) cleanup = followRainLedge(shell, ...weather);
      }
    }
    if (host.dataset.preset === "tide") {
      const layer = scenes.get(host)?.weather.find(l => l.tide);
      const form = document.querySelector<HTMLFormElement>(".shell-form");
      // Start even before the first focus, without loading the shell or
      // creating an independent animation loop for the prompt.
      if (layer?.tide && form) {
        const { createPromptDrip } = await import("../shell/effects/drip.ts");
        if (active?.renderer === renderer) layer.drip = createPromptDrip(form, layer.tide);
      }
    }
  }

  void select();
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) finishFade?.();
  });
  window.addEventListener("mateo:background", event => {
    void select((event as CustomEvent<{ name: string; preset: Preset }>).detail);
  });
  window.addEventListener("storage", event => {
    if (event.key === selectionKey || event.key === customKey || event.key === null) void select();
  });
}

const host = document.querySelector<HTMLElement>(".crt-aura");
if (host) mount(host);
