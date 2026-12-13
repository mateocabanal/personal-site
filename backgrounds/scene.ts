import type { Point, WeatherLayer } from "./types.ts";
import type { GalaxyFrame } from "./galaxy-layout.ts";

// The prompt borrows the renderer's current geometry, never a second clock
// or a copy of the rendered frame. SVG points use the 1600 x 1000 viewBox.
// Projected star and sprite coordinates are in CSS pixels on both backends.
export interface Scene {
  writer?: WriterMotion;
  stars?: Point[];
  glints?: Glint[];
  terrain?: { rows: Point[][]; first: number };
  weather: WeatherLayer[];
}
export interface Ledge { left: number; right: number; y: number }

// Writer is a separately bundled command. The live renderer lends it the
// current scene and clock only while its dialog is open.
export interface WriterMotion {
  pace: number;
  swell: number;
  starlight: number;
  focus?: { x: number; y: number; strength: number };
  ledges: Ledge[];
  catchDrop(ledge: Ledge, x: number): void;
  frame(scene: Scene, elapsed: number, time: number): void;
}
export const scenes = new WeakMap<HTMLElement, Scene>();
export const phosphorChars = "01|7/ACFx+:$";
export interface Glint { light: number; lit: number; time: number; }

export interface Disk {
  frame?: (width: number, height: number, time: number) => GalaxyFrame;
  positions: Float64Array;
  roll: number;
  pitch: number;
  light: Float32Array;
  accent: Uint8Array;
  time: number;
  pulses: { index: number; start: number }[];
}

// Stable identity across frames lets a letter follow a moving particle.
// A new trip across the screen must never inherit the previous one's light.
export function track() {
  return {
    x: 0, y: 0, size: 0, slope: 0, pitch: 0, length: 0, speed: 0, landingY: Infinity,
    color: "", char: "", time: 0, lit: -Infinity,
    cellX: undefined as ((row: number) => number) | undefined, scaleX: 1,
    sprite: undefined as HTMLCanvasElement | undefined, dpr: 1,
  };
}
export type Track = ReturnType<typeof track>;

export function afterglow(age: number) {
  return age < 0 || age >= .48 ? 0 : (1 - age/.48) ** 2;
}

export function exposure(p: Track, x: number, y: number, time: number) {
  if (Math.abs(p.y - y) > 240 || time < p.time) p.lit = -Infinity;
  p.x = x;
  p.y = y;
  p.time = time;
  return afterglow(time - p.lit);
}
