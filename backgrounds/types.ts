import type { Layer } from "./presets.ts";
import type { TideSurface } from "./tide.ts";
import type { Disk, Scene, Track } from "./scene.ts";
import type { Precipitation } from "./fronts.ts";
export type Point = [number, number];
export type ProjectPoint = (x: number, y: number) => Point;
export interface Metrics { width: number; height: number; dpr: number; }
export interface SpriteSurface {
  globalAlpha: number;
  clearRect(x: number, y: number, width: number, height: number): void;
  drawImage(sprite: HTMLCanvasElement, x: number, y: number, width?: number, height?: number): void;
  drawImage(sprite: HTMLCanvasElement, sx: number, sy: number, sw: number, sh: number, x: number, y: number, width: number, height: number): void;
}
export interface WeatherLayer {
  precipitation?: Precipitation;
  tide?: TideSurface;
  ledge?: { left: number; right: number; y: number };
  drip?(ctx: SpriteSurface, time: number, metrics: Metrics): void;
  stir?(x: number, y: number, sweep?: boolean): void;
  tracks?: Track[];
  disk?: Disk;
  draw(ctx: SpriteSurface, layer: Layer, time: number, metrics: Metrics, scene?: Scene): void;
}
export interface Rim {
  scene?: Scene;
  offset: Float64Array;
  velocity: Float64Array;
  force: Float64Array;
  target: Float64Array;
  prev: Point[] | null;
  glyphAspect: number;
  lifeKey: string;
  lifeStep: number;
  life: Uint8Array;
  dead: Uint8Array;
}
