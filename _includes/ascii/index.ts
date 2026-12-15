import { jsx } from "@lumeland/ssx/jsx-runtime";
import { useUnmount } from "#hooks";
import { bindMount, scope, type Binding } from "../ui/bindings.ts";
import type { AsciiStyle, RadianceSurface } from "../../backgrounds/surface.ts";
import type { Camera } from "../../backgrounds/perspective.ts";
import { mountASCII } from "./mount.ts";

export { perspective, type Camera, type Projection } from "../../backgrounds/perspective.ts";
export type { AsciiStyle } from "../../backgrounds/surface.ts";

export interface Mesh extends Camera {
  vertices: readonly (readonly number[])[];
  faces: readonly (readonly number[])[];
  color?: string;
}

export interface ASCIIFrame {
  surface: Omit<RadianceSurface, "clearRect" | "samples" | "bloom"> & { mesh(model: Mesh): void };
  width: number;
  height: number;
  dpr: number;
  time: number;
  dt: number;
  redraw(): void;
}

export interface ASCIIProps {
  height?: number;
  label?: string;
  animate?: boolean;
  ascii?: Partial<AsciiStyle>;
  draw: (frame: ASCIIFrame) => void;
}

export function ASCII(props: ASCIIProps & { [scope]?: Binding[] }) {
  const bindings = props[scope];
  if (!bindings) throw new Error("Place <ASCII> inside an exported MDX or TSX component and render that component.");
  const { height = 300, label = "ASCII illustration" } = props;
  if (!Number.isFinite(height) || height <= 0) throw new Error("ASCII height must be a positive number.");
  if (typeof props.draw !== "function") throw new Error("ASCII needs a draw function.");
  return jsx("div", {
    role: "img", "aria-label": label,
    ...bindMount(bindings, "ASCII", host => {
      host.style.cssText = "position:relative;overflow:hidden;height:" + height + "px";
      useUnmount(mountASCII(host, props));
    }),
    // Reserve space in static HTML until the presenter takes over.
    children: jsx("canvas", { width: 1, height: Math.round(height), "aria-hidden": "true" }),
  });
}
