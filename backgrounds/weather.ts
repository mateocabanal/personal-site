import type { Layer } from "./presets.ts";
import type { SpriteSurface, Metrics, WeatherLayer } from "./types.ts";
interface RainParticle { key:number; phase:number; x:number; slant:number; }
// Cached ASCII glyphs. Weather runs on Canvas2D, with no per-frame SVG or blur.
// A cell is always a character, rather than a stroke of a larger glyph.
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
export function rainTailBlur(maxBlur: number,band: number,dpr=1){
  return Math.max(0,maxBlur)*dpr*[.10,.25,.45,.70,1][clamp(band,0,4)];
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
function spriteCanvas(size: number, count=1){
  const canvas=document.createElement("canvas");
  canvas.width=size*count;canvas.height=size;
  return canvas;
}
function makeSprite(chars: string,size: number,weight: number,color: string,glow: string,blur: number,halo: number,bloom: number,haloBlur: number,crisp: boolean,bloomRadius: number|null){
  const padding=crisp?2:Math.ceil(3*Math.max(blur,haloBlur*.5,bloomRadius??0,1)+2);
  const side=Math.ceil(size*1.35)+padding*2;
  const raw=spriteCanvas(side,chars.length),ctx=raw.getContext("2d")!;
  // Rasterize very small glass characters at higher resolution before
  // downsampling. This preserves their coverage instead of relying on
  // a browser to hint a one- or two-pixel font directly.
  const scale=bloomRadius!==null&&size<6?Math.ceil(8/size):1;
  const source=scale===1?raw:spriteCanvas(side*scale,chars.length);
  const glyph=scale===1?ctx:source.getContext("2d")!;
  glyph.scale(scale,scale);
  glyph.font=weight+" "+size+"px monospace";
  glyph.textAlign="center";glyph.textBaseline="alphabetic";
  glyph.fillStyle=color;
  for(let i=0;i<chars.length;i++){
    const m=glyph.measureText(chars[i]);
    glyph.fillText(chars[i],(i+.5)*side,side/2+(m.actualBoundingBoxAscent-m.actualBoundingBoxDescent)/2);
  }
  if(scale>1){ctx.imageSmoothingQuality="high";ctx.drawImage(source,0,0,raw.width,side)}
  if(crisp || blur===0&&halo===0&&bloom===0)return raw;
  const canvas=spriteCanvas(side,chars.length),out=canvas.getContext("2d")!;
  if(bloom>0||halo>0){
    const tint=spriteCanvas(side,chars.length),t=tint.getContext("2d")!;
    t.drawImage(raw,0,0);t.globalCompositeOperation="source-in";
    t.fillStyle=glow;t.fillRect(0,0,raw.width,side);
    if(bloom>0){
      out.globalAlpha=clamp(bloom,0,1)*.45;
      out.filter="blur("+(bloomRadius??Math.max(.35,blur*1.15))+"px)";
      out.drawImage(tint,0,0);
    }
    if(halo>0){
      out.globalAlpha=clamp(halo,0,1)*.45;
      out.filter="blur("+Math.max(.25,haloBlur*.5,blur*.6)+"px)";
      out.drawImage(tint,0,0);
    }
  }
  out.globalAlpha=1;out.filter=blur>0?"blur("+blur+"px)":"none";
  out.drawImage(raw,0,0);
  return canvas;
}
// Condensation is a separate, editable depth plane. A small cached haze
// texture and a glyph atlas give the impression of wet glass without
// filtering or redrawing the entire scene with expensive blur.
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
  let cache=new Map<string,HTMLCanvasElement>(),signature="",mist: HTMLCanvasElement|null=null,mistKey="",drops: {key:number;size:number}[]=[];
  let seedKey="";
  function draw(ctx: SpriteSurface,l: Layer,t: number,metrics: Metrics){
    const {width,height,dpr}=metrics,sx=width/1600,sy=height/1000;
    const sig=[l.color,l.glow,l.width,l.halo,l.haloBlur,l.bloom,l.blur,l.focusBlur,dpr].join(":");
    if(sig!==signature){cache.clear();signature=sig}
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
    const weight=l.width>=1.4?700:l.width>=1?600:400;
    function paint(ch: string,x: number,y: number,size: number,alpha: number){
      const px=(l.x+x*c-y*s)*sx,py=(l.y+x*s+y*c)*sy;
      const b=round(l.focusBlur*dpr*4)/4;
      const radius=size+3*Math.max(l.blur*dpr,l.haloBlur*dpr*.5,b,1)+3;
      if(alpha<=.001||px+radius<0||py+radius<0||px-radius>width||py-radius>height)return;
      const id=ch+":"+size+":"+b;
      let sprite=cache.get(id);
      if(!sprite){
        sprite=makeSprite(ch,size,weight,l.color,l.glow,b,l.halo,l.bloom,l.haloBlur*dpr,false,Math.max(.35,l.blur*dpr));
        if(cache.size>=192)cache.delete(cache.keys().next().value!);
        cache.set(id,sprite);
      }
      ctx.globalAlpha=clamp(alpha,0,1);
      ctx.drawImage(sprite,round(px-sprite.width/2),round(py-sprite.height/2));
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
          paint(j%3===0?":":".",x,y-j*pitch,Math.max(2,round(size*.7)),alpha*.42*fade);
        }
      }
      const ch=drop.size>1.18?"o":drop.size>.88?"'":".";
      paint(ch,x,y,size,alpha);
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
  let cache=new Map<string,HTMLCanvasElement>(),signature="",particles=seeds(initial);
  const tracks: Track[]=[];
  let seedKey=initial.count+":"+initial.phase;
  function draw(ctx: SpriteSurface,l: Layer,t: number,metrics: Metrics){
    const {width,height,dpr}=metrics,sx=width/1600,sy=height/1000;
    const nextSeed=l.count+":"+l.phase;
    if(nextSeed!==seedKey){particles=seeds(l);seedKey=nextSeed;tracks.length=0}
    const sig=[l.type,l.color,l.glow,l.width,l.halo,l.haloBlur,l.bloom,l.blur,l.focusBlur,dpr].join(":");
    if(sig!==signature){cache.clear();signature=sig}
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
    const weight=l.width>=1.4?700:l.width>=1?600:400;
    const haloBlur=l.haloBlur*dpr;
    function paint(ch: string,x: number,y: number,blur: number,alpha: number,head=false){
      if(alpha<=.001)return;
      const px=toX(x,y),py=toY(x,y),b=round(blur*4)/4;
      const pad=head?2:Math.ceil(3*Math.max(b,haloBlur*.5,1)+2);
      const radius=rainSize*.7+pad;
      if(px+radius<0||px-radius>width||py+radius<0||py-radius>height)return;
      // Rasterize, blur and upload each Matrix alphabet once per depth.
      // Oversized custom glyphs still fit individually in the 2048px atlas.
      const chars=column && Math.ceil(radius*2)*phosphorChars.length+2<=2048 ? phosphorChars : ch;
      const id=chars+":"+rainSize+":"+b+":"+head;
      let sprite=cache.get(id);
      if(!sprite){
        sprite=makeSprite(chars,rainSize,weight,l.color,l.glow,b,head?0:l.halo,head?0:l.bloom,head?0:haloBlur,head,null);
        // Bound each cache without invalidating the other, already cached glyphs.
        if(cache.size>=512)cache.delete(cache.keys().next().value!);
        cache.set(id,sprite);
      }
      ctx.globalAlpha=clamp(alpha,0,1);
      const side=sprite.height, left=px-side/2, top=py-side/2;
      if(column)ctx.drawImage(sprite,chars.indexOf(ch)*side,0,side,side,round(left),round(top),side,side);
      else ctx.drawImage(sprite,left,top);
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
        const u=(j+progress)/(tail+1),band=Math.min(4,Math.floor((j-1)/tail*5));
        const blur=rainTailBlur(l.blur,band,dpr);
        const alpha=intensity*l.trailOpacity*Math.pow(1-u,1.35);
        const ch=character(clockAt(j),time,l.twinkle,l.twinkleRate,column?phosphorChars:u>.65?rainTailChars:rainChars);
        paint(ch,cellX(j),headY-j*pitchY,blur,alpha);
      }
      // No blur, halo or bloom is baked into head sprites.
      point.char=character(clockAt(0),time,l.twinkle,l.twinkleRate,column?phosphorChars:rainChars);
      if(column){
        const pass=progress*progress*(3-2*progress);
        const next=character(clockAt(-1),time,l.twinkle,l.twinkleRate,phosphorChars);
        const afterglow=l.trailOpacity*Math.pow(tail/(tail+1),1.35);
        paint(next,x,headY+pitchY,0,intensity*pass,true);
        paint(point.char,x,headY,0,intensity*(1-pass*(1-afterglow)),true);
      }else paint(point.char,x,headY,0,intensity,true);
    }
    ctx.globalAlpha=1;
  }
  return {draw,tracks};
}
