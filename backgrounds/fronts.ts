export type Precipitation = "rain" | "hail" | "sleet" | "snow";
export interface Front { kind: Precipitation; start: number; end: number; }

const { sin, cos, min, max } = Math;

// All planes, including the prompt, share one precipitation type. The
// lengths of passing showers vary from one trip through the cycle to the next.
export function frontAt(time: number): Front {
  const turn = Math.floor((time+5)/76);
  const start = turn*76-5;
  const hail = start+25+3*sin(turn*2.31);
  const shower = hail+8+1.5*sin(turn*1.39);
  const sleet = start+47+2*sin(turn*1.79);
  const snow = sleet+10+1.5*sin(turn*3.67);
  if (time < hail) return {kind:"rain", start, end:hail};
  if (time < shower) return {kind:"hail", start:hail, end:shower};
  if (time < sleet) return {kind:"rain", start:shower, end:sleet};
  if (time < snow) return {kind:"sleet", start:sleet, end:snow};
  return {kind:"snow", start:snow, end:start+76};
}

// Within a single front, bands of denser precipitation cross the window
// from left to right. Unequal periods keep the wind and squalls independent.
export function intensityAt(time: number, lane: number, depth: number) {
  const t = time - 4.4*(lane-.5) - 1.6*(depth-.5);
  const dt = t-13;
  const squall = .5+.5*cos(dt*.224+.45*sin(dt*.093)+.21*sin(dt*.19));
  const drizzle = .28+.14*cos(t*.5-.1)+.085*sin(t*.81+1.8)+.093*cos(.292*t);
  return min(1, max(.08, drizzle+.7*squall*squall));
}

export function ease(n: number) {
  const u = min(1, max(0, n));
  return u*u*(3-2*u);
}

// The same hop carries an ice pellet off the sill and a deleted character
// away from the pellet it meets. Sleet sticks after the first low skip.
export function iceHop(hail: boolean, progress: number, depth: number, wind: number, spin: number) {
  const t = hail ? progress*1.52 : progress;
  const u = t < 1 ? t : (t-1)/.52;
  const height = (hail ? 7+13*depth : 2+2*depth)*(t < 1 ? 1 : .26);
  const run = (wind*32+spin*10)*(hail ? 1 : .55);
  return {
    x: run*(t < 1 ? t : 1+.36*u),
    y: -height*4*u*(1-u),
    alpha: hail ? 1-ease((t-.75)/.77) : 1-t*t,
  };
}
