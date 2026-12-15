import type { Layer } from "./presets.ts";
import { exposure, track, type Track } from "./scene.ts";
import type { SceneSurface, SpriteSurface, WeatherLayer } from "./types.ts";
import { rainGlyph } from "./rain-glyphs.ts";
import { ease, frontAt, iceHop, intensityAt, type Front } from "./fronts.ts";

// Only the nearest plane touches the terminal. Cache the real border
// between layout changes, including when a command clears the banner.
export function followRainLedge(shell: HTMLElement, ...layers: WeatherLayer[]) {
  function measure() {
    const box = shell.querySelector(".terminal-banner")?.getBoundingClientRect();
    const ledge = box?.width && box.top>0 ? { left:box.left, right:box.right, y:box.top-1 } : undefined;
    for (const layer of layers) layer.ledge = ledge;
  }
  const resize = new ResizeObserver(measure);
  resize.observe(shell);
  const content = new MutationObserver(measure);
  content.observe(shell.querySelector(".shell-output") ?? shell, {childList:true, subtree:true});
  window.addEventListener("scroll", measure, {passive:true});
  window.addEventListener("resize", measure);
  measure();
  return () => {
    resize.disconnect();
    content.disconnect();
    window.removeEventListener("scroll", measure);
    window.removeEventListener("resize", measure);
  };
}

const { floor, max, min, round, sin } = Math;
const fract = (n: number) => n-floor(n);
const rand = (n: number) => fract(sin(n*127.1+17.7)*43758.5453123);

// A drop keeps the wind it met at cloud height. Nearby drops share the
// same gust even when the three planes have different fall speeds.
export function rainWindAtSpawn(l: Layer, p: {key: number; slant: number}, epoch: number, birth: number) {
  const base = l.wind+p.slant*l.turbulence*.12;
  if (!l.gustStrength && !l.gustSecondary && !l.gustJitter) return base;
  const gust = l.gustStrength*sin(birth*l.gustRate)+l.gustSecondary*sin(birth*l.gustSecondaryRate+1.15);
  const jitter = (rand(p.key+epoch*41+191)-.5)*2*l.gustJitter;
  return max(-.85, min(.85, base+gust+jitter));
}

function drop(key: number) {
  return {
    key, phase: rand(key+87), lane: rand(key+105), slant: 2*rand(key+53)-1,
    z: rand(key+18), pace: .86+.28*rand(key+3), ink: rand(key+6),
    pool: rand(key+72), size: .86+.27*rand(key+19),
  };
}

function markFor(ink: number, slope: number, intensity: number) {
  // A fine mist of punctuation lengthens into individual slashes and
  // vertical strokes as the shower strengthens.
  ink *= .49+.63*intensity;
  if (ink < .09) return ",";
  if (ink < .19) return ";";
  if (ink < .31) return ":";
  if (ink < .45) return "!";
  if (ink < .52) return "1";
  return slope < -.19 ? "/" : slope > .19 ? "\\" : "|";
}

// Choose a particle once at cloud height. The time slot includes a full
// fall at the slowest possible speed plus time for the impact to finish.
function forecast(l: Layer, f: ReturnType<typeof drop>, front: Front, epoch: number,
  birth: number, depth: number, base: number, ground: number) {
  const lane = fract(f.lane+epoch*.618034), key = f.key+epoch*157;
  const power = intensityAt(birth, lane, depth);
  const hail = front.kind === "hail", sleet = front.kind === "sleet";
  const speed = base*(hail ? 1.58+.18*power : sleet ? 1+.12*power : 1.06+.34*power);
  const wind = hail ? .43 : sleet ? .87 : .57+.57*power;
  const slope = wind*rainWindAtSpawn(l,f,epoch,birth);
  const char: Parameters<typeof rainGlyph>[0] = hail ? "o" : sleet ? (slope < 0 ? "'" : "`")
    : markFor(f.ink, slope, power);
  const density = hail ? .27+.35*power : sleet ? .3+.37*power : .07+.93*power**1.55;
  // Let the last drops finish their fall. Never borrow a drop that was
  // already in flight under the previous sky, even after a time seek.
  const arrival = birth+(ground+12)/(speed*l.speed);
  const opening = .52+.48*ease((birth-front.start)/1.7);
  const closing = ease((front.end-arrival+.24)/1.6);
  const active = birth >= front.start && rand(key+103) < density*opening*closing;
  return {
    birth, start:front.start, lane, active, power, speed, slope, char,
    chance: rand(key+43), caught: undefined as number | undefined,
  };
}

function across(lane: number, slope: number, y: number, span: number) {
  return fract(lane+y*slope/span)*span-20;
}

// Hail rebounds twice. Each hop loses both height and horizontal speed.
// A grain of sleet makes just one low skip on the wet surface.
function bounce(ctx: SceneSurface, glyph: HTMLCanvasElement, x: number, y: number, age: number,
  depth: number, wind: number, alpha: number, dpr: number, hail: boolean, spin: number, color: string) {
  const u = age/(hail ? .34+.18*depth : .15+.04*depth);
  if (u >= 1) return;
  const hop = iceHop(hail, u, depth, wind, spin);
  ctx.mark({x:(x+hop.x)*dpr,y:(y+hop.y)*dpr,
    width:Math.max(1,glyph.width*.55),height:Math.max(1,glyph.height*.55),
    color,light:alpha*hop.alpha});
}

// A brief crown of spray, followed by two broken arcs in perspective.
// The terminal border only catches the spray. The rings stay on the floor.
function impact(ctx: SpriteSurface, dot: HTMLCanvasElement, x: number, y: number, age: number,
  depth: number, wind: number, alpha: number, dpr: number, ledge: boolean) {
  const unit = max(1, round(dpr));
  function dash(dx: number, dy: number, width: number, light: number) {
    const w = max(unit, round(width*dpr));
    ctx.globalAlpha = alpha*light;
    ctx.drawImage(dot, round((x+dx)*dpr-w/2), round((y+dy)*dpr-unit/2), w, unit);
  }
  const v = age/.26;
  if (v < 1) {
    dash(0, 0, 1+8*v, 1-v);
    for (const side of [-1,1]) {
      dash(v*(side*(3+6*depth)+wind*6), -(3+depth*5+side*wind*2)*4*v*(1-v), 1+depth*(1-v), 1-v*v);
    }
  }
  if (ledge) return;
  function ring(u: number, strength: number, maxRadius: number) {
    const radius = maxRadius*u*(2-u);
    const light = strength*min(1,10*u)*(1-u);
    for (const side of [-1,1]) {
      dash(side*radius, 0, 1, light);
      dash(side*.73*radius, .16*radius, .44*radius, .85*light);
      dash(side*.73*radius, -.16*radius, .38*radius, .58*light);
      dash(0, side*.22*radius, .88*radius, (side>0 ? 1 : .56)*light);
    }
  }
  ring(age/.68, 1, 8+14*depth);
  if (depth>.8 && age>.16) ring((age-.16)/.52, .54, 6+9*depth);
}

export function createRainLayer(initial: Layer): WeatherLayer {
  // A second set of slots allows a downpour without recycling visible
  // drops. The idle slots have no sprite and cannot receive prompt edits.
  const drops = Array.from({length:initial.count*2}, (_,i) => drop(i+floor(initial.phase*1000)*71));
  const falls: ReturnType<typeof forecast>[] = [];
  const tracks: Track[] = [];
  const glyphs = new Map<string, HTMLCanvasElement>();
  const dot = document.createElement("canvas");
  dot.width = dot.height = 1;
  const ink = dot.getContext("2d")!;
  ink.fillStyle = initial.color;
  ink.fillRect(0, 0, 1, 1);
  let clock = 0;
  return {
    tracks,
    draw(ctx, l, time, {width,height,dpr}, scene) {
      const front = frontAt(time);
      this.precipitation = front.kind;
      if (time < clock || front.kind === "snow") falls.length = tracks.length = 0;
      clock = time;
      if (front.kind === "snow") return;
      const w = width/dpr, h = height/dpr;
      const density = min(1,max(.36,.85*w/h));
      const size = l.glyphSize*min(h/920,1.1)*(.8+.2*density);
      const span = w+40;
      const ledges = l.depth <= .8 ? [] : scene?.writer?.ledges ?? (this.ledge ? [this.ledge] : []);
      const fade = ease((front.end-time)/.46);
      tracks.length = falls.length = Math.ceil(drops.length*density);
      for (let i=0; i<tracks.length; i++) {
        const f = drops[i], p = tracks[i] ??= track();
        const z = min(1,max(.06,l.depth+(2*f.z-1)*l.depthSpread));
        const ground = h*(.77+.226*(.68*z+.32*f.pool));
        const base = min(1050,max(460,h))*(.25+.44*z)*f.pace;
        const cycle = (ground+12)/base+.68;
        const trip = time*l.speed/cycle+f.phase, epoch = floor(trip);
        const birth = l.speed ? (epoch-f.phase)*cycle/l.speed : 0;
        let fall = falls[i];
        const fresh = !fall || fall.birth !== birth || fall.start !== front.start;
        if (fresh) {
          fall = falls[i] = forecast(l,f,front,epoch,birth,z,base,ground);
          p.sprite = p.cellX = undefined;
          p.lit = -Infinity;
        }
        if (!fall.active) continue;
        const { lane, chance, slope, speed, power, char } = fall;
        const y = fract(trip)*cycle*speed-12;
        // Only catch a drop crossing the real border from above. A spent
        // drop cannot resume its fall when the user scrolls or clears.
        let stop = ground, target;
        if (chance < (scene?.writer ? .42 : .22)) for (const ledge of ledges) {
          if (ledge.y <= 6 || ledge.y >= stop || (!fresh && p.y >= ledge.y && fall.caught !== ledge.y)) continue;
          const hitX = across(lane,slope,ledge.y,span);
          if (hitX > ledge.left+3 && hitX < ledge.right-3) {
            stop = ledge.y;
            target = ledge;
          }
        }
        if (fall.caught !== undefined && stop !== fall.caught) continue;
        const light = exposure(p, across(lane,slope,y,span), y, time);
        const alpha = fade*min(1, l.opacity*(.61+.27*f.pace+.2*power)+light*.5);
        p.landingY = stop;
        p.speed = speed*l.speed;
        const age = (y-stop)/speed;
        if (age >= 0) {
          p.sprite = p.cellX = undefined;
          const caught = stop !== ground;
          if (target && fall.caught === undefined) {
            fall.caught = stop;
            if (front.kind === "rain" && age < .1) scene?.writer?.catchDrop(target, across(lane,slope,stop,span));
          }
          if (age >= .68) continue;
          if (front.kind === "rain") {
            if (caught || chance < .045+.12*z+.057*power || light) {
              impact(ctx, dot, across(lane,slope,stop,span), stop, age, z, slope,
                min(1,alpha*(.93+.55*power)), dpr, caught);
            }
            continue;
          }
        }
        const scale = front.kind === "rain" ? .76+.24*power : front.kind === "hail" ? .79 : .69;
        const px = max(5,round(size*f.size*scale*dpr));
        // Keep the compact bitmap for the prompt animation only.
        const key = char+px;
        let glyph = glyphs.get(key);
        if (!glyph) {
          glyph = rainGlyph(char,px,l.color);
          glyphs.set(key,glyph);
        }
        if (age >= 0) {
          bounce(ctx,glyph,across(lane,slope,stop,span),stop,age,z,slope,alpha,dpr,front.kind==="hail",f.slant,l.color);
          continue;
        }
        p.slope = slope;
        p.char = char;
        p.color = l.color;
        p.size = px/dpr;
        p.pitch = (glyph.height-2)/dpr;
        p.dpr = dpr;
        p.sprite = glyph;
        p.cellX ??= j => p.x-j*p.pitch*p.slope;
        const hail = front.kind === "hail", sleet = front.kind === "sleet";
        ctx.mark({
          x: p.x*dpr, y: p.y*dpr, width: Math.max(.7*dpr, px*(hail ? .42 : sleet ? .19 : .10)),
          height: px*(hail ? .45 : sleet ? .52 : .42+.55*f.ink),
          color: l.color, light: alpha, angle: hail ? 0 : -Math.atan(slope),
        });
      }
      ctx.globalAlpha = 1;
    },
  };
}
