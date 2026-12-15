import type { Layer, Preset } from "./presets.ts";
import type { WeatherLayer } from "./types.ts";
import type { AsciiStyle } from "./ascii.ts";
import { createRadianceRenderer } from "./radiance.ts";
import { normalize, KEY_FIELDS, valueAt, WEATHER_TYPES } from "./presets.ts";
import { canvasMetrics, watchViewport } from "./viewport.ts";
import { animationFrames } from "./frames.ts";
import { particlePath } from "./particles.ts";
import type { createVectorLayer } from "./vectors.ts";
import { scenes, type Scene } from "./scene.ts";

export interface RendererOptions {
  createVectorLayer?: typeof createVectorLayer;
  createWeatherLayer: (layer: Layer) => WeatherLayer;
  onFrame?: (time: number) => void;
  deferDraw?: boolean;
  ascii?: Partial<AsciiStyle>;
}

interface RenderItem {
  base: Layer;
  current: Layer;
  keys: (keyof Layer["keys"])[];
  weather?: WeatherLayer;
  vector?: ReturnType<typeof createVectorLayer>;
}

export function createRenderer(
  host: HTMLElement,
  initial: Preset,
  { createWeatherLayer, createVectorLayer, onFrame = () => {}, deferDraw = false, ascii }: RendererOptions,
) {
  let preset: Preset, scene: Scene, items: RenderItem[];
  let time = 0,
    playing = true,
    destroyed = false;
  let renderer: ReturnType<typeof createRadianceRenderer> | undefined;
  let metrics = { width: 0, height: 0, dpr: 1 };
  const frames = animationFrames(
    () => playing && preset.speed > 0 && items.length > 0,
    (elapsed, dt) => {
      const pace = scene.writer?.pace ?? 1;
      time += elapsed * pace;
      draw(dt * pace);
      scene.writer?.frame(scene, elapsed, time * preset.speed);
    },
  );

  function measure() {
    const w = host.clientWidth,
      h = host.clientHeight;
    if (!w || !h || !items.length) {
      metrics.width = 0;
      return;
    }
    metrics = canvasMetrics(w, h);
    renderer ??= createRadianceRenderer(host, ascii);
    renderer.resize(metrics);
  }

  function draw(dt = 0) {
    if (!renderer || !metrics.width) return;
    const { surface } = renderer;
    const t = time * preset.speed;
    surface.clearRect(0, 0, metrics.width, metrics.height);
    for (const { current: l, base, keys, weather, vector } of items) {
      for (const k of keys) l[k] = valueAt(base, k, time, preset.duration);
      if (weather) {
        weather.draw(surface, l, t, metrics, scene);
        continue;
      }
      const [d, secondary, detail] = vector
        ? vector.paths(l, t, dt, time)
        : [particlePath(l, t, (scene.stars ??= []), (scene.glints ??= []), scene.writer)];
      const fill = l.type === "life";
      if (detail) surface.path(detail, { color: l.color, light: l.detailOpacity, width: l.detailWidth, fill });
      // Only distinct secondary geometry contributes here. The compositor
      // generates the optical glow once from the final glyphs.
      if (secondary && secondary !== d && l.bloom > 0) {
        surface.path(secondary, { color: l.glow, light: l.bloom * l.opacity * 0.35, width: l.width, fill });
      }
      surface.path(d, { color: l.color, light: l.opacity, width: l.width, fill });
    }
    renderer.present();
    onFrame(time);
  }

  function set(next: Preset, { restart = false } = {}) {
    if (destroyed) return;
    preset = normalize(next);
    if (restart) time = 0;
    host.style.background = preset.background;
    scene = { weather: [] };
    scenes.set(host, scene);
    items = preset.layers
      .filter((l) => l.enabled)
      .map((base) => {
        const keys = KEY_FIELDS.filter((key) => base.keys[key]?.length);
        const item: RenderItem = { base, current: keys.length ? { ...base } : base, keys };
        if (WEATHER_TYPES.includes(base.type)) {
          item.weather = createWeatherLayer(base);
          scene.weather.push(item.weather);
        } else if (base.type !== "particles") {
          if (!createVectorLayer) throw Error("Missing vector renderer for " + base.type);
          item.vector = createVectorLayer(base, scene);
        }
        return item;
      });
    host.classList.toggle("weather-active", scene.weather.length > 0);
    // A static picture (speed zero) needs a frame. An empty scene needs
    // only the host background, including when switching off a running one.
    if (!items.length) {
      renderer?.dispose();
      renderer = undefined;
    }
    measure();
    frames.sync();
    if (!deferDraw || !frames.active) draw();
  }

  function seek(t: number) {
    time = Math.max(0, Number(t) || 0);
    for (const item of items) item.vector?.reset();
    draw();
  }
  function play(v: boolean) {
    playing = !!v;
    frames.sync();
  }
  function redrawIfPaused() {
    if (!destroyed && !frames.active) draw();
  }
  function remeasure() {
    if (destroyed) return;
    measure();
    redrawIfPaused();
  }
  function destroy() {
    destroyed = true;
    stopWatching();
    frames.destroy();
    host.classList.remove("weather-active");
    scenes.delete(host);
    renderer?.dispose();
    renderer = undefined;
  }
  set(initial);
  const stopWatching = watchViewport(host, remeasure);
  return {
    set,
    seek,
    play,
    destroy,
    redrawIfPaused,
    get time() {
      return time;
    },
    get playing() {
      return playing;
    },
  };
}
