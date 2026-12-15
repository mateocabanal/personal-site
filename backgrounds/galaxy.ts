import type { Layer } from "./presets.ts";
import type { SceneSurface, Metrics, WeatherLayer } from "./types.ts";
import type { Disk } from "./scene.ts";
import {
  armAngle,
  foregroundProjector,
  galaxyProjector,
  galaxyView,
  nearPlane,
  rideArm,
  streamRadius,
} from "./galaxy-space.ts";
import { StarLight, starGlow, transmission } from "./galaxy-light.ts";
import { drawArmDust } from "./galaxy-arm.ts";
import { bulge, galaxyParticles } from "./galaxy-particles.ts";
export { galaxyParticles } from "./galaxy-particles.ts";

// Seeded 3D galaxy. Project each point into the shared radiance field.
// The animation clock belongs to engine.ts: seeking, pausing and
// reduced-motion handling are identical to the other site backgrounds.
const TAU = Math.PI * 2;
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const hash = (x: number) => {
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  return (x ^ (x >>> 16)) >>> 0;
};
const DEFAULT_GREEN = ["#45ab63", "#5ce185", "#85ffa3", "#c2ffcc"];
const DEFAULT_LAVENDER = ["#ab70d4", "#d191ef", "#f7b8ed", "#efdbff"];

function palette(color: string, defaults: string[]) {
  if (color.toLowerCase() === defaults[1]) return defaults;
  const rgb = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
  const mix = (f: number, target: number) =>
    "#" +
    rgb
      .map((v) =>
        Math.round(v + (target - v) * f)
          .toString(16)
          .padStart(2, "0"),
      )
      .join("");
  return [mix(0.24, 0), color, mix(0.22, 255), mix(0.65, 255)];
}
export function createGalaxyLayer(_initial: Layer): WeatherLayer {
  const lights = new StarLight();
  let dust = new Float32Array(0);
  let stream: Float32Array = new Float32Array(0);
  let seedKey = "",
    stars: Float32Array = new Float32Array(0),
    field: ReturnType<typeof galaxyParticles>["field"] = [],
    arms: Float32Array = new Float32Array(0);
  let colorKey = "",
    colors: string[][] = [];
  let boosts = new Float32Array(0);
  const disk: Disk = {
    positions: new Float64Array(0),
    light: new Float32Array(0),
    accent: new Uint8Array(0),
    pitch: 0,
    roll: 0,
    time: 0,
    pulses: [],
  };
  function draw(ctx: SceneSurface, l: Layer, t: number, { width, height, dpr }: Metrics) {
    const key = l.count + ":" + l.phase;
    if (key !== seedKey) {
      ({ stars, field, arms, stream, dust } = galaxyParticles(
        Math.round(l.count) * 250,
        42 + Math.round(l.phase * 1000),
      ));
      const count = stars.length / 5 + field.length;
      disk.positions = new Float64Array(count * 2);
      disk.light = new Float32Array(count);
      disk.accent = new Uint8Array(count);
      boosts = new Float32Array(count);
      disk.pulses.length = 0;
      seedKey = key;
    }
    const nextColors = l.color + ":" + l.glow;
    if (colorKey !== nextColors) {
      colors = [palette(l.color, DEFAULT_GREEN), palette(l.glow, DEFAULT_LAVENDER)];
      colorKey = nextColors;
    }
    const w = width / dpr,
      h = height / dpr;
    const glyphSize = Math.max(4, Math.min(l.glyphSize, w < 450 ? 8 : l.glyphSize));
    const ph = glyphSize * dpr;
    const time = t * l.speed,
      turn = (time * TAU) / l.rotationPeriod;
    const frame = disk.frame?.(w, h, t);
    const view = galaxyView(l, w, h, time, frame?.travel, frame?.look);
    const project = galaxyProjector(view);
    const { scale, roll, pitch } = view;
    const travel = frame?.travel ?? 0;
    lights.begin(view.range);
    const resolve = clamp((travel - 0.12) / 0.36, 0, 1);
    const detail = resolve * resolve * (3 - 2 * resolve);
    const visible = (x: number, y: number) => x >= -74 && x <= w + 74 && y >= -74 && y <= h + 74;
    const approach = clamp((travel - 0.39) / 0.5, 0, 1);
    const close = approach * approach * (3 - 2 * approach);
    function paint(
      dust: boolean,
      color: string,
      x: number,
      y: number,
      size: number,
      alpha: number,
      range: number,
      glow = 0,
    ) {
      if (alpha < 0.014) return;
      const diameter = Math.max(0.65 * dpr, ph * (size * (dust ? 0.11 : 0.33) + 1.5 * glow));
      lights.add(range, x, y, diameter, clamp(alpha * l.opacity, 0, 1), color, glow);
    }
    // Prompt contacts and the drawing surface share stable star identities.
    // An impact travels with its star even as the camera banks or zooms.
    disk.pitch = pitch;
    disk.roll = roll;
    disk.time = t;
    disk.light.fill(0);
    boosts.fill(0);
    for (let i = disk.pulses.length - 1; i >= 0; i--) {
      const { index, start } = disk.pulses[i],
        age = (t - start) / 0.52;
      if (age < 0 || age >= 1) {
        disk.pulses.splice(i, 1);
        continue;
      }
      boosts[index] = (1 - age) ** 2;
    }
    // Normalize to the preset's twinkle settings. Both controls can also
    // disable the larger, slower glows independently of prompt impacts.
    const glowTime = (time * l.twinkleRate) / 2.2;
    const frequency = l.twinkleRate > 0 ? Math.min(1.5, l.twinkle / 0.077) : 0;
    function star(
      index: number,
      x: number,
      y: number,
      speck: boolean,
      color: string,
      size: number,
      light: number,
      accent: boolean,
      range: number,
      seed: number,
      pool: number,
    ) {
      if (light < 0.014) return;
      disk.positions[index * 2] = x;
      disk.positions[index * 2 + 1] = y;
      disk.light[index] = light;
      disk.accent[index] = accent ? 1 : 0;
      // The camera sees far fewer stars inside an arm. Fade in a second
      // set of candidates there, without switching identities mid-glow.
      const rank = seed & 4095;
      const weight = rank < 4 * frequency ? 1 : rank < 80 * frequency ? pool : 0;
      const glow = weight && starGlow(seed, glowTime) * weight * Math.min(1, light * 5);
      const boost = boosts[index];
      const power = light + (1 - light) * Math.max(boost, glow);
      paint(speck, color, x * dpr, y * dpr, size * (1 + boost * 0.5), power, range, glow);
    }
    const waveSin = Math.sin(turn * 3),
      waveCos = Math.cos(turn * 3);
    const react = (0.32 + 0.2 * Math.abs(Math.sin(pitch))) * (1 - travel);
    // Space out the largest stars on smaller displays. The rest are
    // individual points, so even the brightest part of the core can orbit.
    const symbolFraction = clamp(scale / 3600, 0.03, 0.22);
    const density = clamp(scale / 550, 0.16, 1.3);
    const warm = l.color === DEFAULT_GREEN[1] && l.glow === DEFAULT_LAVENDER[1];
    const coreColors = ["#fffcda", "#ffe592", "#ffb367", "#ff948c", "#e9aeef"];
    const foreground = foregroundProjector(view, time, travel);
    for (let i = 0; i < field.length; i++) {
      const s = field[i];
      const p = foreground(s[0], s[1], hash(i + 1) / 0x100000000);
      if (!p || !visible(p.x, p.y)) continue;
      star(
        stars.length / 5 + i,
        p.x,
        p.y,
        s[2] <= 0.26,
        colors[s[3] ? 1 : 0][s[2] > 0.6 ? 3 : 1],
        (0.62 + 2.1 * s[2] ** 2) / p.fraction,
        p.fade * Math.min(1, s[2] / (0.38 + 0.64 * p.fraction)),
        s[3],
        p.range,
        hash(~i),
        1,
      );
    }
    if (detail) drawArmDust(dust, time, project, paint, w, h, dpr, colors, detail, close);
    for (let k = 0, j = 0; k < stars.length; k += 5, j += 3) {
      let x = stars[k],
        y = stars[k + 1],
        z = stars[k + 2];
      let light = stars[k + 3];
      const n = hash(k),
        arm = stream[j + 2];
      const flowing = frame && arm === rideArm;
      if (arm >= 0) {
        const r = streamRadius(stream[j], time);
        const scatter = stream[j + 1] * (flowing ? 1 - 0.85 * detail : 1);
        const angle = armAngle(arm, r) + scatter;
        x = r * Math.cos(angle);
        y = r * Math.sin(angle);
        if (flowing && n % 5 !== 0) z *= 1 - 0.47 * close;
        light *= Math.min(1, (r - 0.07) * 6, (1.04 - r) * 12);
      } else {
        const orbit = turn * stream[j + 1],
          c = Math.cos(orbit),
          s = Math.sin(orbit);
        x = stars[k] * c - stars[k + 1] * s;
        y = stars[k] * s + stars[k + 1] * c;
      }
      const weight = arms[j] * react * (flowing ? 1 - detail : 1);
      if (weight > 0) {
        const wave = arms[j + 1] * waveCos + arms[j + 2] * waveSin;
        const lag = arms[j + 2] * waveCos - arms[j + 1] * waveSin;
        const twist = l.armTwist * weight * wave,
          pulse = 1 + l.armPulse * weight * lag;
        const c = Math.cos(twist) * pulse,
          s = Math.sin(twist) * pulse;
        const xx = x * c - y * s;
        y = x * s + y * c;
        x = xx;
        z += l.armLift * weight * wave;
      }
      const point = project(x, y, z);
      if (!point) continue;
      const { x: px, y: py, range } = point;
      if (!visible(px, py)) continue;
      const ratio = Math.max(0.44, view.distance) / range;
      const size = clamp(ratio + (Math.sqrt(ratio) - ratio) * detail, 0.62, 1.8);
      const fade = clamp((range - nearPlane) / 0.008, 0, 1);
      const accent = stars[k + 4] > 0.5;
      // Resolve pinpoints on the chosen arm as they approach the camera.
      const symbol = (n >>> 8) / 0x1000000 < symbolFraction * (arm < 0 ? 0.58 : 1);
      const radius2 = x * x + y * y + z * z;
      const core = arm === bulge;
      const color =
        core && warm
          ? coreColors[Math.min(4, Math.floor(Math.sqrt(radius2) * 20))]
          : warm && arm >= 0 && n % 3 === 0
            ? accent
              ? "#a595ff"
              : "#6ffae0"
            : colors[accent ? 1 : 0][Math.min(3, Math.floor(stars[k + 3] * 9))];
      const sparkle = n % 100 < l.twinkle * 100 ? 0.84 + 0.16 * Math.sin(time * l.twinkleRate + n) : 1;
      const through = transmission(project.eye, x, y, z);
      const alpha = fade * sparkle * (1 - Math.exp(-light * size * 2.9)) * through;
      const flare = n % 277 === 0 && !core ? 2.2 : 1;
      const magnification = clamp((0.075 + (0.082 * (n % 127)) / 126) / range, 1, 5);
      const resolved = flowing ? detail : 0;
      const brightness = core ? 0.62 : arm < 0 ? 0.38 : (0.79 + stars[k + 3]) * (0.82 + 0.18 * size);
      const intensity = (symbol ? 1 : brightness * density) * (flowing ? 1 : 1 - close);
      // Scattered light from small groups of stars. Project the haze with
      // the group and attenuate it by the same dust as the emitting stars.
      if (detail < 1 && n % 31 === 0 && (core || arm >= 0)) {
        const radius = Math.min(h * 0.25, point.scale * (core ? 0.15 : 0.108));
        const energy = alpha * (1 - detail) * l.opacity * (core ? 0.024 : 0.108);
        ctx.bloom?.(px * dpr, py * dpr, radius * dpr, core && warm ? "#ff963d" : color, energy);
      }
      const diameter =
        (symbol ? 0.99 : core ? 0.53 : 0.55) * size * (1 - resolved) * flare +
        resolved * magnification * (0.17 + 1.06 * (((n >>> 9) % 61) / 60) ** 4);
      star(
        k / 5,
        px,
        py,
        false,
        color,
        diameter,
        Math.min(1, alpha * intensity * flare),
        accent,
        range,
        n,
        flowing ? close * close : 0,
      );
    }
    lights.paint(ctx, dpr);
    ctx.globalAlpha = 1;
  }
  return { draw, disk };
}
