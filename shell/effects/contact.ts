import type { Disk, Scene, Track } from "../../backgrounds/scene.ts";
import type { Point } from "../../backgrounds/types.ts";
import type { Precipitation } from "../../backgrounds/fronts.ts";

// Resolve an attachment once per edit. Keep the identity of the selected
// particle or vertex as it moves, even when another one becomes closer.
export interface Contact {
  position(): Point;
  impact?(): void;
  edges?(): Point[];
  disk?: Disk;
  accent?: boolean;
  particle?: Track;
  precipitation?: Precipitation;
  duration?: number;
}
interface View {
  x: number;
  y: number;
  width: number;
  height: number;
}
export function glyphSeed(char: string, column: number) {
  let seed = column + 1;
  for (const c of char) seed = (Math.imul(seed, 31) + c.codePointAt(0)!) >>> 0;
  return seed;
}

function once(fn: () => void) {
  let done = false;
  return () => {
    if (!done) fn();
    done = true;
  };
}

function vector(scene: Scene, view: View, offset: number, used: Set<object | number>): Contact | undefined {
  const { x, y, width, height } = view;
  const sx = width/1600, sy = height/1000;
  const mesh = scene.terrain;
  let best = Infinity, target: Point | undefined, row = 0, col = 0;
  function consider(point: Point, j: number, i: number) {
    const px = point[0]*sx, py = point[1]*sy;
    const dx = px-x, dy = py-y;
    if (px < 6 || px > width-6 || py < 6 || py > height-6 || Math.abs(dx) > 145) return;
    if (dy < -142 || (!mesh && dy > 138) || Math.abs(dy) < 16) return;
    const score = (dx-offset)**2 + (dy-(mesh ? 65 : -58))**2 + (used.has(point) ? 5600 : 0);
    if (score < best) { best = score; target = point; row = j; col = i; }
  }
  if (mesh) mesh.rows.forEach((row, j) => row.forEach((p, i) => consider(p, j, i)));
  else scene.stars?.forEach((p, i) => consider(p, 0, i));
  if (!target) return;
  used.add(target);
  const relative = (p: Point): Point => [p[0]*sx-x, p[1]*sy-y];
  let center = target;
  if (!mesh) {
    const glint = scene.glints?.[col];
    return {
      position: () => relative(center),
      impact: glint && once(() => { glint.lit = glint.time; }),
    };
  }

  // The mesh recycles rows at the horizon. Bind to a world row, so a
  // crossing doesn't jump forward by one cell when the scroll wraps.
  const world = mesh.first + row;
  return {
    position() {
      const grid = scene.terrain!;
      center = grid.rows[world-grid.first]?.[col] ?? center;
      return relative(center);
    },
    edges() {
      const { rows, first } = scene.terrain!, j = world-first;
      return [rows[j]?.[col-1], rows[j]?.[col+1], rows[j-1]?.[col], rows[j+1]?.[col]]
        .filter(Boolean).map(relative);
    },
  };
}

function galaxy(disk: Disk, { x, y, width, height }: View, offset: number, used: Set<object | number>): Contact | undefined {
  const { positions, light, accent } = disk;
  let best = Infinity, index = -1;
  for (let i = 0; i < light.length; i++) {
    if (light[i] < .025) continue;
    const px = positions[2*i], py = positions[2*i+1];
    const dx = px-x, dy = py-y;
    if (px < 0 || px >= width || py < 0 || py >= height) continue;
    if (Math.abs(dy) < 19 || Math.abs(dx) > 128 || Math.abs(dy) > 124) continue;
    const score = (dx-offset)**2+(dy+44)**2-520*light[i]+(used.has(i) ? 1400 : 0);
    if (score < best) { best = score; index = i; }
  }
  if (index < 0) return;
  used.add(index);
  return {
    disk, accent: !!accent[index],
    position: () => [positions[2*index]-x, positions[2*index+1]-y],
    impact: once(() => {
      if (disk.pulses.some(p => p.index === index)) return;
      if (disk.pulses.length >= 6) disk.pulses.shift();
      disk.pulses.push({ index, start: disk.time });
    }),
  };
}

export function contactFor(name: string, scene: Scene, view: View, seed: number, used: Set<object | number>,
  reverse = false, delay = 0): Contact | undefined {
  const offset = 62*Math.sin(seed*17);
  if (name === "tide" || name === "terrain") return vector(scene, view, offset, used);
  if (name === "galaxy") {
    const disk = scene.weather[0]?.disk;
    if (disk) return galaxy(disk, view, offset, used);
    return;
  }
  const { x, y, width, height } = view;
  const rain = name === "rain";
  const precipitation = rain ? scene.weather[0]?.precipitation : undefined;
  const snow = precipitation === "snow";
  const falling = (rain && !snow) || name === "matrix";
  if (!rain && !falling && name !== "embers") return;
  const room = Math.max(9, Math.min(115, height-y-10));
  let best = Infinity, target: Track | undefined, toX = 0, toY = 0, duration: number | undefined;
  let nearest = Infinity, sample: Track | undefined;
  for (const layer of scene.weather) {
    if (!layer.tracks) continue;
    for (const p of layer.tracks) {
      const dx = p.x-x, dy = p.y-y;
      if (!falling) {
        if (!p.sprite || p.x < 4 || p.x > width-4 || p.y < 4 || p.y > height-4) continue;
        if (dx*dx+dy*dy < nearest) { nearest = dx*dx+dy*dy; sample = p; }
      }
      let score: number, tx = dx, ty = dy, flight: number | undefined;
      if (falling) {
        // Use the same trajectory as the rendered trail. Negative indices
        // project a future cell ahead of the current head.
        if (!p.cellX || !p.pitch) continue;
        const desired = rain && reverse ? dy+p.speed*delay :
          Math.min(room, p.landingY-y-p.pitch, Math.max(room*.55, dy + (reverse ? 0 : p.speed*(.24+delay))));
        const j = Math.round((dy-desired)/p.pitch);
        ty = dy-j*p.pitch;
        tx = dx+(p.cellX(j)-p.cellX(0))*p.scaleX;
        const intercept = dx-dy*p.slope;
        if (ty < 4 || ty+y > height-3 || Math.abs(tx) > 139 || x+tx < 3 || x+tx > width-3) continue;
        score = (intercept-offset*.16)**2 + (Math.abs(tx)>110 ? 1600 : 0);
        if (rain) {
          // One falling glyph per drop. Match its exact arrival time,
          // including staggered edits, before it reaches a ledge or puddle.
          if (p.speed <= 0 || y+ty >= p.landingY-2) continue;
          const arrival = (ty-dy)/p.speed-delay;
          if (!reverse && (arrival < .16 || arrival > .55)) continue;
          flight = reverse ? .39 : arrival/.68;
          score += .2*(ty-room*.7)**2;
        } else {
          flight = fallDuration(ty,p.speed);
          const head = dy+p.speed*((reverse ? 0 : .68*flight)+delay);
          const gap = Math.max(0, ty-head, head-ty-p.length*.55);
          score += gap*gap;
        }
      } else if (snow) {
        // A flake above a low prompt can still meet the returning letter.
        const landing = dy + (delay+(reverse ? 0 : .625))*p.speed;
        if (p.x < 5 || p.x > width-5 || p.y < 5 || y+landing > height-7 ||
          Math.abs(dx) > 113 || Math.abs(dy) > 123 || landing > 134 || Math.abs(landing) < 15) continue;
        const aim = room < 55 ? -46 : 57;
        score = (dx-offset*.7)**2 + (landing-aim)**2 - Math.min(p.size, 10)*220;
      } else {
        if (Math.abs(dx) > 121 || dy < -110 || dy > -12) continue;
        score = (dx-offset*.68)**2 + (dy+53)**2;
      }
      if (used.has(p)) score += falling ? 360 : 2600;
      if (score < best) { best = score; target = p; toX = tx; toY = ty; duration = flight; }
    }
  }
  // In an empty patch, borrow the local sprite without lighting a distant
  // particle or sending a letter across the whole screen.
  if (!target) {
    if (falling && rain) return { precipitation, position: () => [0,Math.min(room,101)] };
    if (!sample && !snow) return;
    const dy = snow && room >= 55 ? Math.min(70,room) : -Math.min(64,y-5);
    return { precipitation, particle: sample, position: () => [offset*.55,dy] };
  }
  const p = target;
  used.add(p);
  const trajectory = p.cellX;
  return {
    particle: p, duration, precipitation,
    position() {
      // A flake or spark can wrap to the other side of the screen.
      if (!falling && Math.abs(p.x-x-toX) < 45 && Math.abs(p.y-y-toY) < 45) {
        toX = p.x-x;
        toY = p.y-y;
      }
      return [toX, toY];
    },
    impact: once(() => {
      const gap = p.y-y-toY;
      if (rain && p.cellX !== trajectory) return;
      if (falling && (gap < -p.pitch || gap > p.length+p.pitch || Math.abs(p.x-x-toX-gap*p.slope) > p.pitch)) return;
      if (!falling && (Math.abs(p.x-x-toX)>45 || Math.abs(gap)>45)) return;
      p.lit = p.time;
    }),
  };
}

function fallDuration(dy: number, speed: number) {
  return Math.max(.42, Math.min(.84, 1.5*dy/speed));
}
