import type { SceneSurface, SpriteSurface } from "./surface.ts";
export type { SceneMark, SceneSurface, SpriteSurface } from "./surface.ts";
import type { Layer } from "./presets.ts";
import type { TideSurface } from "./tide.ts";
import type { Disk, Ledge, Scene, Track } from "./scene.ts";
import type { Precipitation } from "./fronts.ts";
export type Point = [number, number];
export type ProjectPoint = (x: number, y: number) => Point;
export interface Metrics { width: number; height: number; dpr: number; }
export interface WeatherLayer {
  precipitation?: Precipitation;
  tide?: TideSurface;
  ledge?: Ledge;
  drip?(ctx: SpriteSurface, time: number, metrics: Metrics): void;
  stir?(x: number, y: number, sweep?: boolean): void;
  tracks?: Track[];
  disk?: Disk;
  draw(ctx: SceneSurface, layer: Layer, time: number, metrics: Metrics, scene?: Scene): void;
}
export interface Rim {
  scene?: Scene;
  offset: Float64Array;
  velocity: Float64Array;
  force: Float64Array;
  target: Float64Array;
  prev: Point[] | null;
  lifeKey: string;
  lifeStep: number;
  life: Uint8Array;
  dead: Uint8Array;
}
