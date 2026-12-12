import type { Layer } from "./presets.ts";

const TAU = Math.PI * 2;
export const rideArm = 3;
export const nearPlane = .0007;
const winding = 2.52;

// The distribution, moving stars and camera all use the same spiral.
export function armAngle(arm: number, radius: number) {
  return arm * Math.PI / 2 + winding * Math.log(radius + .09);
}

export function streamRadius(initial: number, time: number, start = .07, span = .97) {
  const offset = initial - start - time * .0035;
  return start + offset - span * Math.floor(offset / span);
}

export function galaxyView(l: Layer, w: number, h: number, time: number, travel?: number) {
  const turn = time * TAU / l.rotationPeriod;
  const tilt = l.tilt * Math.PI / 180;
  const bank = l.rotation * Math.PI / 180;
  const scale = Math.min(w * .475 * l.rx / 850, h * .74 * l.ry / 500);
  const x = w * l.x / 1600, y = h * l.y / 1000;
  if (travel === undefined) {
    // Preserve the preset's free rotation outside the terminal.
    return { x, y, scale, roll: bank, pitch: tilt - turn, spin: time * .003,
      eyeX: 0, eyeY: 0, focal: scale / .13, distance: 1 / .13 };
  }

  // Look back along the local tangent as the camera descends into the arm.
  // The banking, altitude and heading vary slowly even after the dive ends.
  const ride = travel * travel * (3 - 2 * travel);
  const orbit = time * .07;
  // Finish moving outward before reaching the most sensitive part of the zoom.
  const radius = .68 - .30 * (1 - travel) ** 3 + .018 * Math.sin(orbit) * ride;
  const tangent = armAngle(rideArm, radius) + Math.atan(winding * radius / (radius + .09));
  const yaw = .27 + .043 * Math.sin(orbit * 1.7);
  const overview = tilt * (.70 + .16 * Math.cos(turn));
  // An ultrawide lens sees less sky vertically. Limit the bank so the
  // distant bend never sweeps up through the middle of the terminal.
  const sway = Math.min(1, 1.6 * h / w) * ride;
  const pitch = overview + (Math.PI / 2 - overview) * ride + .032 * Math.sin(orbit * 2) * sway;
  const roll = bank * (1 - ride) + .065 * Math.sin(orbit * 1.3) * sway;
  const spin = .31 * Math.sin(turn) * (1 - ride) + (1.5 * Math.PI - yaw - tangent) * ride;
  const focal = Math.max((1.22 - .48 * ride) * w, .61 * h);
  const angle = armAngle(rideArm, radius) + spin;
  const u = Math.cos(angle) * radius, v = Math.sin(angle) * radius;
  const guideX = u * Math.cos(roll) - v * Math.cos(pitch) * Math.sin(roll);
  const guideY = u * Math.sin(roll) + v * Math.cos(pitch) * Math.cos(roll);
  const guideZ = v * Math.sin(pitch);

  // Move the eye in 3D, keeping the bend we are following below the text.
  // A logarithmic change in distance gives a steady apparent zoom.
  const far = focal / (scale * .73);
  // Fall through the outer strands and skim just above the midplane.
  // The eye ends within the arm's thickness, looking a short way ahead.
  const range = far * (.009 / far) ** travel;
  const anchorX = -w * (.07 + (.25 + .046 * Math.sin(orbit * 1.4)) * ride);
  const anchorY = h * (.30 - (.15 + .052 * Math.sin(orbit * 2.1)) * ride);
  return {
    x: x + w * .125 * ride, y: y + h * (.21 + .02 * Math.sin(orbit * 2.4)) * ride,
    scale, roll, pitch, spin, focal, distance: range - guideZ,
    eyeX: guideX - anchorX * range / focal,
    eyeY: guideY - anchorY * range / focal,
  };
}

// Project a point after the arm waves have displaced it. Reuse the result
// so the inner loop doesn't allocate an object for every star.
export function galaxyProjector(view: ReturnType<typeof galaxyView>) {
  const { spin, roll, pitch, distance, eyeX, eyeY, focal } = view;
  const cs = Math.cos(spin), ss = Math.sin(spin);
  const cr = Math.cos(roll), sr = Math.sin(roll);
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  const point = { x: 0, y: 0, depth: 0, range: 0 };
  return (x: number, y: number, z: number) => {
    const u = x * cs - y * ss, v = x * ss + y * cs;
    const vertical = v * cp - z * sp;
    point.depth = v * sp + z * cp;
    point.range = distance + point.depth;
    if (point.range <= nearPlane) return;
    const pixels = focal / point.range;
    point.x = view.x + (u * cr - vertical * sr - eyeX) * pixels;
    point.y = view.y + (u * sr + vertical * cr - eyeY) * pixels;
    return point;
  };
}
