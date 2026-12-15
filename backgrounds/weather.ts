import type { Layer } from "./presets.ts";
import type { SceneSurface, Metrics, WeatherLayer } from "./types.ts";
interface RainParticle { key:number; phase:number; x:number; slant:number; }
// Streams keep their clock and prompt contacts. Each clock modulates
// intensity and size, leaving glyph selection to the shared classifier.
import { createSnowLayer } from "./snow.ts";
import { createRainLayer, rainWindAtSpawn } from "./rain.ts";
export { rainWindAtSpawn };
import { createGalaxyLayer } from "./galaxy.ts";
import { createTideLayer, createEmbersLayer } from "./pixels.ts";
import { exposure, phosphorChars, track, type Track } from "./scene.ts";
const TAU=Math.PI*2;
const clamp=(v: number,a: number,b: number)=>Math.max(a,Math.min(b,v));
const frac=(x: number)=>x-Math.floor(x);
const rand=(i: number)=>frac(Math.sin(i*127.1+17.7)*43758.5453123);
const round=Math.round;
export { WEATHER_TYPES } from "./presets.ts";

// Preserve the alphabets of saved ASCII stream presets.
const rainChars="|!1/\\$+x#:.;";
const rainTailChars=":.;'|/$+";

function cellClock(key: number,cell: number){
  const seed=key*31+cell*101;
  return {base:Math.floor(rand(seed+13)*65536),gate:rand(seed+39),
    rate:.65+rand(seed+49)*.8,phase:rand(seed+57)*2,
    step:[1,5,7,11][Math.floor(rand(seed+71)*4)]};
}
function character(clock: ReturnType<typeof cellClock>, time: number, strength: number, rate: number, alphabet: string){
  const tick=strength>0&&rate>0&&clock.gate<=strength?
    Math.floor(time*rate*clock.rate+clock.phase):0;
  const index=clock.base+tick*clock.step;
  return alphabet[((index%alphabet.length)+alphabet.length)%alphabet.length];
}
export function rainCharacter(key: number,cell: number,time: number,strength: number,rate: number,age=0){
  return character(cellClock(key,cell),time,strength,rate,age>.65?rainTailChars:rainChars);
}
export function rainTrajectory(l: Layer,p: RainParticle,time: number,pitchY: number,pitchX: number,velocity: number,tail: number){
  const top=-l.ry-pitchY;
  const rows=Math.ceil((2*l.ry+2*pitchY)/pitchY)+tail;
  // Keep the fractional distance all the way to the sprite sampler. A full
  // character can take several display frames to cross, even in heavy rain.
  const row=time*velocity/pitchY+p.phase*rows;
  const epoch=Math.floor(row/rows);
  const local=row-epoch*rows;
  // time is the layer's clock; convert the spawn instant to scene time
  // so all three depth planes respond to the same moving wind field.
  const spawnTime=l.speed===0?0:(epoch-p.phase)*rows*pitchY/(velocity*l.speed);
  const slant=rainWindAtSpawn(l,p,epoch,spawnTime);
  const pad=Math.abs(slant)*rows*pitchY+pitchX*2;
  const cols=Math.ceil((2*l.rx+2*pad)/pitchX);
  const start=-l.rx-pad+Math.floor(p.x*cols)*pitchX;
  const cellX=(j: number)=>start+(local-j)*pitchY*slant;
  return {epoch,spawnTime,slant,row:local,headY:top+local*pitchY,cellX};
}
// Seed particle locations, sizes, velocities and per-cell clocks once.
function seeds(l: Layer){
  const seed=Math.floor(l.phase*1000)*71;
  return Array.from({length:l.count},(_,i)=>{
    const key=i+seed;
    return {key,z:rand(key+18),speed:.72+.56*rand(key+3),length:.68+.65*rand(key+6),
      phase:rand(key+87),x:rand(key+105),slant:2*rand(key+53)-1,
      clocks:Array.from({length:49},(_,j)=>cellClock(key,j))};
  });
}
// Condensation uses a cached haze texture and individual beads.
function makeMist(color: string, seed: number) {
  const canvas=document.createElement("canvas");
  canvas.width=240;canvas.height=150;
  const ctx=canvas.getContext("2d")!;
  const image=ctx.createImageData(canvas.width,canvas.height);
  const rgb=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16));
  const smooth=(t: number)=>t*t*(3-2*t);
  const noise=(x: number,y: number)=>{
    const ix=Math.floor(x),iy=Math.floor(y),u=smooth(frac(x)),v=smooth(frac(y));
    const a=rand(ix+iy*193+seed),b=rand(ix+1+iy*193+seed);
    const c=rand(ix+(iy+1)*193+seed),d=rand(ix+1+(iy+1)*193+seed);
    return (a+(b-a)*u)*(1-v)+(c+(d-c)*u)*v;
  };
  for(let y=0;y<canvas.height;y++)for(let x=0;x<canvas.width;x++){
    const u=x/(canvas.width-1),v=y/(canvas.height-1);
    // Broad irregular patches and edge condensation, not a centered radial glow.
    const edge=Math.pow(Math.max(Math.abs(2*u-1),Math.abs(2*v-1)),3);
    const cloud=noise(u*5,v*3),streak=noise(u*22,v*1.5);
    const amount=.014+.058*cloud+.045*edge+.021*streak*edge;
    const i=(y*canvas.width+x)*4;
    image.data[i]=rgb[0];image.data[i+1]=rgb[1];image.data[i+2]=rgb[2];
    image.data[i+3]=round(255*amount);
  }
  ctx.putImageData(image,0,0);
  return canvas;
}
export function glassDrop(key: number,time: number,runoff: number) {
  // Most beads stay pinned to the pane. A few gather, creep down a
  // straight channel, then disappear as the water drains off the glass.
  const slides=rand(key+29)<runoff;
  const period=13+rand(key+31)*24;
  const cycle=time/period+rand(key+43);
  const age=frac(cycle);
  const epoch=Math.floor(cycle);
  const x=rand(key+19+epoch*(slides?113:0));
  const start=rand(key+23+epoch*(slides?97:0));
  const progress=slides?clamp((age-.22)/.78,0,1):0;
  const travel=slides?progress*progress*(.28+.60*rand(key+37)):0;
  const fade=slides?Math.min(1,age*12,(1-age)*9):.80+.20*Math.sin(time*.28+key);
  return {x,y:start+travel,travel,fade,slides,progress};
}
function createGlassLayer(_initial: Layer): WeatherLayer{
  let mist: HTMLCanvasElement|null=null,mistKey="",drops: {key:number;size:number}[]=[];
  let seedKey="";
  function draw(ctx: SceneSurface,l: Layer,t: number,metrics: Metrics){
    const {width,height,dpr}=metrics,sx=width/1600,sy=height/1000;
    const seed=Math.floor(l.phase*1000)*71;
    if(l.count+":"+seed!==seedKey){
      drops=Array.from({length:l.count},(_,i)=>({key:seed+i*17,size:.6+rand(seed+i*17+47)*.8}));
      seedKey=l.count+":"+seed;
    }
    if(l.mist>0){
      const mk=l.glow+":"+seed;
      if(mk!==mistKey){mist=makeMist(l.glow,seed);mistKey=mk}
      ctx.globalAlpha=l.mist*l.opacity;
      ctx.drawImage(mist!,0,0,width,height);
    }
    if(l.beads<=0){ctx.globalAlpha=1;return}
    const angle=l.rotation*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle);
    function paint(x: number, y: number, size: number, alpha: number) {
      if (alpha <= .001) return;
      const px=(l.x+x*c-y*s)*sx, py=(l.y+x*s+y*c)*sy;
      ctx.mark({x:px, y:py, width:size*.65, height:size, color:l.color, light:clamp(alpha,0,1)});
    }
    const time=t*l.speed;
    for(const drop of drops){
      const key=drop.key,bead=glassDrop(key,time,l.runoff);
      const x=(bead.x-.5)*2*l.rx,y=(bead.y-.5)*2*l.ry;
      const size=clamp(round(l.beadSize*drop.size*dpr),Math.max(2,round(2*dpr)),Math.max(2,round(20*dpr)));
      const alpha=l.opacity*l.beads*bead.fade*(.55+.45*rand(key+61));
      if(bead.slides&&bead.travel>0){
        const length=Math.min(l.trailLength,bead.travel*2*l.ry);
        const pitch=Math.max(7,size/sy*1.4),steps=Math.min(12,Math.floor(length/pitch));
        for(let j=steps;j>=1;j--){
          const fade=Math.pow(1-j/(steps+1),1.6);
          paint(x,y-j*pitch,Math.max(2,round(size*.7)),alpha*.42*fade);
        }
      }
      paint(x,y,size,alpha);
    }
    ctx.globalAlpha=1;
  }
  return {draw};
}

export function createWeatherLayer(initial: Layer): WeatherLayer{
  if(initial.type==="rain3d"&&initial.rainStyle==="pixel")return createRainLayer(initial);
  if(initial.type==="snow"||initial.rainStyle==="flurry")return createSnowLayer(initial);
  if(initial.type==="tide")return createTideLayer(initial);
  if(initial.type==="embers")return createEmbersLayer(initial);
  if(initial.type==="galaxy")return createGalaxyLayer(initial);
  if(initial.type==="glass")return createGlassLayer(initial);
  let particles=seeds(initial);
  const tracks: Track[]=[];
  let seedKey=initial.count+":"+initial.phase;
  function draw(ctx: SceneSurface,l: Layer,t: number,metrics: Metrics){
    const {width,height,dpr}=metrics,sx=width/1600,sy=height/1000;
    const nextSeed=l.count+":"+l.phase;
    if(nextSeed!==seedKey){particles=seeds(l);seedKey=nextSeed;tracks.length=0}
    const angle=l.rotation*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle);
    const originX=l.x,originY=l.y;
    const toX=(x: number,y: number)=>(originX+x*c-y*s)*sx;
    const toY=(x: number,y: number)=>(originY+x*s+y*c)*sy;
    const time=t*l.speed;
    const plane=.17+.83*l.depth*l.depth;
    const planeSize=l.glyphSize*(.52+.72*plane);
    const pitchY=Math.max(5,planeSize*1.12);
    const pitchX=pitchY*.65*sy/sx;
    const column=l.rainStyle==="column";
    // Pitch is relative to the viewport height. Keep the same number of
    // streams per character width on phones, using a stable seed prefix.
    const density=l.rainStyle?clamp(.85*width/height,.36,1):1;
    tracks.length=Math.ceil(particles.length*density);
    const sizeScale=l.rainStyle?Math.min(sy,1.1*dpr)*(.8+.2*density):sy;
    const rainSize=Math.max(round(5*dpr),round(planeSize*sizeScale));
    function paint(ch: string, x: number, y: number, alpha: number, head=false) {
      if (alpha <= .001) return;
      const pulse = .72 + .28*((ch.charCodeAt(0)*17%11)/10);
      const size = rainSize*(head ? .72 : .62);
      ctx.mark({
        x: toX(x,y), y: toY(x,y), width: size*(.62+.18*pulse), height: size,
        color: l.color, light: clamp(alpha*pulse,0,1),
      });
    }
    for(let i=0;i<tracks.length;i++){
      const p=particles[i], point=tracks[i]??=track();
      const z=clamp(l.depth+(p.z-.5)*2*l.depthSpread,.06,1);
      const perspective=.17+.83*z*z;
      const velocity=790*perspective*p.speed;
      point.speed=velocity*l.speed*sy/dpr;
      point.color=l.color;
      const tail=Math.min(48,Math.max(1,Math.floor(l.trailLength*perspective*p.length/pitchY)));
      const path=rainTrajectory(l,p,time,pitchY,pitchX,velocity,tail);
      const {cellX,slant}=path;
      const row=Math.floor(path.row), progress=column?path.row-row:0;
      const headY=column?-l.ry+(row-1)*pitchY:path.headY;
      const x=cellX(0);
      const light=exposure(point,toX(x,headY)/dpr,toY(x,headY)/dpr,t);
      point.slope=slant*sx/sy;
      point.cellX=cellX;
      point.scaleX=sx/dpr;
      point.size=rainSize/dpr;
      point.pitch=pitchY*sy/dpr;
      point.length=tail*point.pitch;
      const intensity=l.opacity*(.75+.25*z)+.44*light;
      // In a column a glyph belongs to its screen row. Passing the bright
      // tip to the next row never re-rolls all the letters in the wake.
      const clockAt=(j: number)=>p.clocks[column?(row-j+p.clocks.length)%p.clocks.length:j];
      for(let j=tail;j>=1;j--){
        const u=(j+progress)/(tail+1);
        const alpha=intensity*l.trailOpacity*Math.pow(1-u,1.35);
        const ch=character(clockAt(j),time,l.twinkle,l.twinkleRate,column?phosphorChars:u>.65?rainTailChars:rainChars);
        paint(ch,cellX(j),headY-j*pitchY,alpha);
      }
      point.char=character(clockAt(0),time,l.twinkle,l.twinkleRate,column?phosphorChars:rainChars);
      if(column){
        const pass=progress*progress*(3-2*progress);
        const next=character(clockAt(-1),time,l.twinkle,l.twinkleRate,phosphorChars);
        const afterglow=l.trailOpacity*Math.pow(tail/(tail+1),1.35);
        paint(next,x,headY+pitchY,intensity*pass,true);
        paint(point.char,x,headY,intensity*(1-pass*(1-afterglow)),true);
      }else paint(point.char,x,headY,intensity,true);
    }
    ctx.globalAlpha=1;
  }
  return {draw,tracks};
}
