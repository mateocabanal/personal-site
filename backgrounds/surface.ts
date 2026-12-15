// Shared by background producers, article demos and Writer's type checker.
export interface AsciiStyle {
  cellWidth: number;
  cellHeight: number;
  exposure: number;
  edgeStrength: number;
  glow: number;
  glowRadius: number;
}

export interface SceneMark {
  x: number; y: number; width: number; height: number;
  color: string; light: number; angle?: number;
}
export interface SpriteSurface {
  globalAlpha: number;
  clearRect(x: number, y: number, width: number, height: number): void;
  drawImage(sprite: HTMLCanvasElement, x: number, y: number, width?: number, height?: number): void;
  drawImage(sprite: HTMLCanvasElement, sx: number, sy: number, sw: number, sh: number, x: number, y: number, width: number, height: number): void;
}
export interface SceneSurface extends SpriteSurface {
  mark(mark: SceneMark): void;
  // Diffuse light behind the glyphs, in the same device pixels as marks.
  bloom?(x: number, y: number, radius: number, color: string, light: number): void;
  // Dense emitters can composite directly on the shared sub-cell lattice.
  samples?(paint: (image: ImageData, scaleX: number, scaleY: number) => void): void;
}

export interface PathStyle {
  color: string;
  light: number;
  width: number;
  fill?: boolean;
}
// Geometry producers can emit light, paths, or non-text geometry masks.
export interface RadianceSurface extends SceneSurface {
  samples: NonNullable<SceneSurface["samples"]>;
  path(data: string, material: PathStyle): void;
}
