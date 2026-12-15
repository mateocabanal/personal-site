// World axes at rest: +x right, +y down, +z away from the viewer.
export interface Camera {
  pitch?: number;
  yaw?: number;
  roll?: number;
  spin?: number;
  distance?: number;
  focal?: number;
  near?: number;
  centerX?: number;
  centerY?: number;
  eyeX?: number;
  eyeY?: number;
}

export interface Projection {
  x: number;
  y: number;
  depth: number;
  range: number;
  scale: number;
}

// Bake the camera basis once per frame. An optional output object lets dense
// star fields project thousands of points without allocating per star.
export function perspective(
  { width, height }: { width: number; height: number },
  {
    pitch = 0,
    yaw = 0,
    roll = 0,
    spin = 0,
    distance = 4,
    near = 0.001,
    focal = Math.min(width, height),
    centerX = width / 2,
    centerY = height / 2,
    eyeX = 0,
    eyeY = 0,
  }: Camera = {},
) {
  const cs = Math.cos(spin),
    ss = Math.sin(spin);
  const cr = Math.cos(roll),
    sr = Math.sin(roll);
  const cp = Math.cos(pitch),
    sp = Math.sin(pitch);
  const cy = Math.cos(yaw),
    sy = Math.sin(yaw);
  // Rotate the object in its plane, turn about Y, incline about X, then bank.
  const vx = cp * ss + sp * sy * cs,
    vy = cp * cs - sp * sy * ss,
    vz = -sp * cy;
  const ux = cy * cs,
    uy = -cy * ss,
    uz = sy;
  const xx = cr * ux - sr * vx,
    xy = cr * uy - sr * vy,
    xz = cr * uz - sr * vz;
  const yx = sr * ux + cr * vx,
    yy = sr * uy + cr * vy,
    yz = sr * uz + cr * vz;
  const zx = sp * ss - cp * sy * cs,
    zy = sp * cs + cp * sy * ss,
    zz = cp * cy;
  function camera(x: number, y: number, z: number, out?: Projection) {
    const point = out ?? { x: 0, y: 0, range: 0, scale: 0, depth: 0 };
    point.x = xx * x + xy * y + xz * z - eyeX;
    point.y = yx * x + yy * y + yz * z - eyeY;
    point.depth = zx * x + zy * y + zz * z;
    point.range = distance + point.depth;
    return point;
  }
  function project(x: number, y: number, z: number, out?: Projection) {
    const p = camera(x, y, z, out);
    if (!(p.range > near && p.range > 0)) return;
    p.scale = focal / p.range;
    p.x = centerX + p.x * p.scale;
    p.y = centerY + p.y * p.scale;
    return p;
  }
  project.camera = camera;
  project.lens = { centerX, centerY, focal, near: Math.max(0.000001, near) };
  // Invert the rigid transform for sight lines through absorbing material.
  project.eye = {
    x: xx * eyeX + yx * eyeY - zx * distance,
    y: xy * eyeX + yy * eyeY - zy * distance,
    z: xz * eyeX + yz * eyeY - zz * distance,
  };
  return project;
}
