import { perspective } from "./perspective.ts";
import type { Layer } from "./presets.ts";

const TAU = Math.PI * 2;
export const rideArm = 3;
export const nearPlane = 0.0007;
const winding = 2.52;

// The distribution, moving stars and camera all use the same spiral.
export function armAngle(arm: number, radius: number) {
  return (arm * Math.PI) / 2 + winding * Math.log(radius + 0.09);
}

export function streamRadius(initial: number, time: number, start = 0.07, span = 0.97) {
  const offset = initial - start - time * 0.0035;
  return start + offset - span * Math.floor(offset / span);
}

export function galaxyView(l: Layer, w: number, h: number, time: number, travel?: number) {
  const turn = (time * TAU) / l.rotationPeriod;
  const tilt = (l.tilt * Math.PI) / 180;
  const bank = (l.rotation * Math.PI) / 180;
  const scale = Math.min((w * 0.475 * l.rx) / 850, (h * 0.74 * l.ry) / 500);
  const x = (w * l.x) / 1600,
    y = (h * l.y) / 1000;
  if (travel === undefined) {
    // Preserve the preset's free rotation outside the terminal.
    return {
      width: w,
      height: h,
      x,
      y,
      scale,
      roll: bank,
      pitch: tilt - turn,
      spin: time * 0.003,
      eyeX: 0,
      eyeY: 0,
      focal: scale / 0.13,
      distance: 1 / 0.13,
    };
  }

  // Look back along the local tangent as the camera descends into the arm.
  // The banking, altitude and heading vary slowly even after the dive ends.
  const ride = travel * travel * (3 - 2 * travel);
  const orbit = time * 0.07;
  // Finish moving outward before reaching the most sensitive part of the zoom.
  const radius = 0.68 - 0.3 * (1 - travel) ** 3 + 0.018 * Math.sin(orbit) * ride;
  const tangent = armAngle(rideArm, radius) + Math.atan((winding * radius) / (radius + 0.09));
  const yaw = 0.27 + 0.043 * Math.sin(orbit * 1.7);
  const portrait = Math.max(0, Math.min(1, 2 - (2 * w) / h));
  const overview = tilt * (0.89 - 0.12 * portrait + 0.125 * Math.cos(turn * 1.55 + 0.87));
  // An ultrawide lens sees less sky vertically. Limit the bank so the
  // distant bend never sweeps up through the middle of the terminal.
  const sway = Math.min(1, (1.6 * h) / w) * ride;
  const pitch = overview + (Math.PI / 2 - overview) * ride + 0.032 * Math.sin(orbit * 2) * sway;
  const roll =
    (bank * (0.56 + 0.42 * portrait) + 0.11 * Math.sin(turn * 1.3)) * (1 - ride) +
    0.065 * Math.sin(orbit * 1.3) * sway;
  const spin = (-0.46 + 1.8 * Math.sin(turn * 0.84)) * (1 - ride) + (1.5 * Math.PI - yaw - tangent) * ride;
  const focal = Math.max((0.94 - 0.2 * ride) * w, 0.61 * h);
  const angle = armAngle(rideArm, radius) + spin;
  const u = Math.cos(angle) * radius,
    v = Math.sin(angle) * radius;
  const guideX = u * Math.cos(roll) - v * Math.cos(pitch) * Math.sin(roll);
  const guideY = u * Math.sin(roll) + v * Math.cos(pitch) * Math.cos(roll);
  const guideZ = v * Math.sin(pitch);

  // Move the eye in 3D, keeping the bend we are following below the text.
  // A logarithmic change in distance gives a steady apparent zoom.
  const far = focal / (scale * (0.739 + 0.04 * portrait));
  // Fall through the outer strands and skim just above the midplane.
  // The eye ends within the arm's thickness, looking a short way ahead.
  const range = far * (0.009 / far) ** (travel ** 1.35);
  // Keep the nucleus in frame on short transcripts. Only transfer the
  // camera target to the spiral after the wide shot has established it.
  const pan = Math.min(1, travel / 0.58);
  const focus = pan * pan * (3 - 2 * pan);
  const wideX = w * 0.08 * (1 - portrait) * (1 - focus);
  const wideY = h * (0.185 + 0.057 * portrait) * (1 - focus);
  const anchorX = w * (-0.07 * focus - (0.25 + 0.046 * Math.sin(orbit * 1.4)) * ride);
  // Approach from above the dust sheet before levelling off in the arm.
  const arc = 0.11 * Math.sin(Math.PI * travel) ** 2;
  const anchorY = h * (0.3 * focus - arc - (0.15 + 0.052 * Math.sin(orbit * 2.1)) * ride);
  return {
    width: w,
    height: h,
    x: x + wideX + w * 0.125 * ride,
    y: y + wideY + h * (0.21 + 0.02 * Math.sin(orbit * 2.4)) * ride,
    scale,
    roll,
    pitch,
    spin,
    focal,
    distance: range - guideZ * focus,
    eyeX: guideX * focus - (anchorX * range) / focal,
    eyeY: guideY * focus - (anchorY * range) / focal,
  };
}

export function galaxyProjector(view: ReturnType<typeof galaxyView>) {
  const project = perspective(view, { ...view, centerX: view.x, centerY: view.y, near: nearPlane });
  const point = { x: 0, y: 0, depth: 0, range: 0, scale: 0 };
  const sample = (x: number, y: number, z: number) => project(x, y, z, point);
  sample.eye = project.eye;
  return sample;
}
