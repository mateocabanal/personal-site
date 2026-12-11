// Cached ASCII glyphs. Weather runs on Canvas2D, with no per-frame SVG or blur.
// A cell is always a character, rather than a stroke of a larger glyph.
import { createGalaxyLayer } from "./animation-galaxy.js";
const TAU=Math.PI*2;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const frac=x=>x-Math.floor(x);
const rand=i=>frac(Math.sin(i*127.1+17.7)*43758.5453123);
const round=Math.round;
export const WEATHER_TYPES=["rain3d","snow","glass","galaxy"];

// A six-spoke, thirteen-cell asterisk. Every cell remains occupied.
export const SNOW_CELLS=[
  [0,0],[0,-1],[0,-2],[0,1],[0,2],
  [-1,-1],[-2,-2],[1,1],[2,2],
  [1,-1],[2,-2],[-1,1],[-2,2],
];
const SNOW_CHARS=["/",String.fromCharCode(92),"$","*","+","x","o","#","%","=","@","|","-"];
const RAIN_CHARS=["|","!","1","/",String.fromCharCode(92),"$","+","x","#",":",".",";"];
const RAIN_TAIL_CHARS=[":",".",";","'","|","/","$","+"];

function cellClock(key,cell){
  const seed=key*31+cell*101;
  return {base:Math.floor(rand(seed+13)*65536),gate:rand(seed+39),
    rate:.65+rand(seed+49)*.8,phase:rand(seed+57)*2,
    step:[1,5,7,11][Math.floor(rand(seed+71)*4)]};
}
function character(clock, time, strength, rate, alphabet){
  const tick=strength>0&&rate>0&&clock.gate<=strength?
    Math.floor(time*rate*clock.rate+clock.phase):0;
  const index=clock.base+tick*clock.step;
  return alphabet[((index%alphabet.length)+alphabet.length)%alphabet.length];
}
export function snowCharacter(key,cell,time,strength,rate){
  return character(cellClock(key,cell),time,strength,rate,SNOW_CHARS);
}
export function rainCharacter(key,cell,time,strength,rate,age=0){
  return character(cellClock(key,cell),time,strength,rate,age>.65?RAIN_TAIL_CHARS:RAIN_CHARS);
}
// Wind is sampled at the start of a drop's lifetime, not at the current
// frame. Deriving the epoch from time keeps scrubbing deterministic.
export function rainWindAtSpawn(l,p,epoch,spawnTime){
  const base=l.wind+p.slant*l.turbulence*.12;
  if(!l.gustStrength&&!l.gustSecondary&&!l.gustJitter)return base;
  const gust=l.gustStrength*Math.sin(spawnTime*l.gustRate)
    +l.gustSecondary*Math.sin(spawnTime*l.gustSecondaryRate+1.15);
  const jitter=(rand(p.key+epoch*41+191)-.5)*2*l.gustJitter;
  return clamp(base+gust+jitter,-.85,.85);
}
export function rainTrajectory(l,p,time,pitchY,pitchX,velocity,tail){
  const top=-l.ry-pitchY;
  const rows=Math.ceil((2*l.ry+2*pitchY)/pitchY)+tail;
  const row=Math.floor(time*velocity/pitchY+p.phase*rows);
  const epoch=Math.floor(row/rows);
  const local=row-epoch*rows;
  // time is the layer's clock; convert the spawn instant to scene time
  // so all three depth planes respond to the same moving wind field.
  const spawnTime=l.speed===0?0:(epoch-p.phase)*rows*pitchY/(velocity*l.speed);
  const slant=rainWindAtSpawn(l,p,epoch,spawnTime);
  const pad=Math.abs(slant)*rows*pitchY+pitchX*2;
  const cols=Math.ceil((2*l.rx+2*pad)/pitchX);
  const start=-l.rx-pad+Math.floor(p.x*cols)*pitchX;
  const cellX=j=>start+round((local-j)*pitchY*slant/pitchX)*pitchX;
  return {epoch,spawnTime,slant,headY:top+local*pitchY,cellX};
}
export function rainTailBlur(maxBlur,band,dpr=1){
  return Math.max(0,maxBlur)*dpr*[.10,.25,.45,.70,1][clamp(band,0,4)];
}

// Seed particle locations, sizes, velocities and per-cell clocks once.
function seeds(l){
  const seed=Math.floor(l.phase*1000)*71;
  const rain=l.type==="rain3d";
  return Array.from({length:l.count},(_,i)=>{
    const key=i+seed;
    return {key,z:rand(key+18),speed:.72+.56*rand(key+3),length:.68+.65*rand(key+6),
      phase:rand(key+87),x:rand(key+105),slant:2*rand(key+53)-1,
      omega:.85*(1+rand(key+51)*.7),angle:rand(key+38)*TAU,size:.78+.44*rand(key+25),
      clocks:Array.from({length:rain?49:SNOW_CELLS.length},(_,j)=>cellClock(key,j))};
  });
}
function spriteCanvas(size){
  const canvas=document.createElement("canvas");
  canvas.width=canvas.height=size;
  return canvas;
}
function makeSprite(ch,size,weight,color,glow,blur,halo,bloom,haloBlur,crisp,bloomRadius){
  const padding=crisp?2:Math.ceil(3*Math.max(blur,haloBlur*.5,bloomRadius??0,1)+2);
  const side=Math.ceil(size*1.35)+padding*2;
  const raw=spriteCanvas(side),ctx=raw.getContext("2d");
  // Rasterize very small snow characters at higher resolution before
  // downsampling. This preserves their coverage instead of relying on
  // a browser to hint a one- or two-pixel font directly.
  const scale=bloomRadius!==null&&size<6?Math.ceil(8/size):1;
  const source=scale===1?raw:spriteCanvas(side*scale);
  const glyph=scale===1?ctx:source.getContext("2d");
  glyph.scale(scale,scale);
  glyph.font=weight+" "+size+"px monospace";
  glyph.textAlign="center";glyph.textBaseline="alphabetic";
  glyph.fillStyle=color;
  const m=glyph.measureText(ch);
  glyph.fillText(ch,side/2,side/2+(m.actualBoundingBoxAscent-m.actualBoundingBoxDescent)/2);
  if(scale>1){ctx.imageSmoothingQuality="high";ctx.drawImage(source,0,0,side,side)}
  if(crisp || blur===0&&halo===0&&bloom===0)return raw;
  const canvas=spriteCanvas(side),out=canvas.getContext("2d");
  if(bloom>0||halo>0){
    const tint=spriteCanvas(side),t=tint.getContext("2d");
    t.drawImage(raw,0,0);t.globalCompositeOperation="source-in";
    t.fillStyle=glow;t.fillRect(0,0,side,side);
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
function makeMist(color, seed) {
  const canvas=document.createElement("canvas");
  canvas.width=240;canvas.height=150;
  const ctx=canvas.getContext("2d");
  const image=ctx.createImageData(canvas.width,canvas.height);
  const rgb=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16));
  const smooth=t=>t*t*(3-2*t);
  const noise=(x,y)=>{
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
export function glassDrop(key,time,runoff) {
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
function createGlassLayer(initial){
  let cache=new Map(),signature="",mist=null,mistKey="",drops=[];
  let seedKey="";
  function draw(ctx,l,t,metrics){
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
      ctx.drawImage(mist,0,0,width,height);
    }
    if(l.beads<=0){ctx.globalAlpha=1;return}
    const angle=l.rotation*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle);
    const weight=l.width>=1.4?700:l.width>=1?600:400;
    function paint(ch,x,y,size,alpha){
      const px=(l.x+x*c-y*s)*sx,py=(l.y+x*s+y*c)*sy;
      const b=round(l.focusBlur*dpr*4)/4;
      const radius=size+3*Math.max(l.blur*dpr,l.haloBlur*dpr*.5,b,1)+3;
      if(alpha<=.001||px+radius<0||py+radius<0||px-radius>width||py-radius>height)return;
      const id=ch+":"+size+":"+b;
      let sprite=cache.get(id);
      if(!sprite){
        sprite=makeSprite(ch,size,weight,l.color,l.glow,b,l.halo,l.bloom,l.haloBlur*dpr,false,Math.max(.35,l.blur*dpr));
        if(cache.size>=192)cache.delete(cache.keys().next().value);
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

export function createWeatherLayer(initial){
  if(initial.type==="galaxy")return createGalaxyLayer(initial);
  if(initial.type==="glass")return createGlassLayer(initial);
  let cache=new Map(),signature="",particles=seeds(initial);
  let seedKey=initial.count+":"+initial.phase;
  function draw(ctx,l,t,metrics){
    const {width,height,dpr}=metrics,sx=width/1600,sy=height/1000;
    const rain=l.type==="rain3d",nextSeed=l.count+":"+l.phase;
    if(nextSeed!==seedKey){particles=seeds(l);seedKey=nextSeed}
    const sig=[l.type,l.color,l.glow,l.width,l.halo,l.haloBlur,l.bloom,l.blur,l.focusBlur,dpr].join(":");
    if(sig!==signature){cache.clear();signature=sig}
    const angle=l.rotation*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle);
    const originX=l.x,originY=l.y;
    const toX=(x,y)=>(originX+x*c-y*s)*sx;
    const toY=(x,y)=>(originY+x*s+y*c)*sy;
    const time=t*l.speed;
    const plane=.17+.83*l.depth*l.depth;
    const planeSize=l.glyphSize*(.52+.72*plane);
    const pitchY=Math.max(5,planeSize*1.12);
    const pitchX=pitchY*.65*sy/sx;
    const rainSize=Math.max(round(5*dpr),round(planeSize*sy));
    const weight=l.width>=1.4?700:l.width>=1?600:400;
    const haloBlur=l.haloBlur*dpr;
    function paint(ch,x,y,size,blur,alpha,head=false){
      if(alpha<=.001)return;
      const px=toX(x,y),py=toY(x,y),b=round(blur*4)/4;
      const bloomRadius=rain?null:Math.max(.35,l.blur*dpr);
      const pad=head?2:Math.ceil(3*Math.max(b,haloBlur*.5,bloomRadius??0,1)+2);
      const radius=size*.7+pad;
      if(px+radius<0||px-radius>width||py+radius<0||py-radius>height)return;
      const id=ch+":"+size+":"+b+":"+head;
      let sprite=cache.get(id);
      if(!sprite){
        sprite=makeSprite(ch,size,weight,l.color,l.glow,b,head?0:l.halo,head?0:l.bloom,head?0:haloBlur,head,bloomRadius);
        // Bound each cache without invalidating the other, already cached glyphs.
        if(cache.size>=512)cache.delete(cache.keys().next().value);
        cache.set(id,sprite);
      }
      ctx.globalAlpha=clamp(alpha,0,1);
      ctx.drawImage(sprite,round(px-sprite.width/2),round(py-sprite.height/2));
    }
    for(const p of particles){
      const z=clamp(l.depth+(p.z-.5)*2*l.depthSpread,.06,1);
      const perspective=.17+.83*z*z;
      const velocity=(rain?790:76)*perspective*p.speed;
      if(rain){
        // Preserve the straight, quantized character-pixel path.
        const tail=Math.min(48,Math.max(1,Math.floor(l.trailLength*perspective*p.length/pitchY)));
        const {headY,cellX}=rainTrajectory(l,p,time,pitchY,pitchX,velocity,tail);
        const intensity=l.opacity*(.75+.25*z);
        // Every cell has a different clock; the geometry, speed and fading
        // stay the same when the character changes.
        for(let j=tail;j>=1;j--){
          const u=j/tail,band=Math.min(4,Math.floor((j-1)/tail*5));
          const blur=rainTailBlur(l.blur,band,dpr);
          const alpha=intensity*l.trailOpacity*Math.pow(1-u*.90,1.35);
          const ch=character(p.clocks[j],time,l.twinkle,l.twinkleRate,u>.65?RAIN_TAIL_CHARS:RAIN_CHARS);
          paint(ch,cellX(j),headY-j*pitchY,rainSize,blur,alpha);
        }
        // No blur, halo or bloom is baked into head sprites.
        paint(character(p.clocks[0],time,l.twinkle,l.twinkleRate,RAIN_CHARS),cellX(0),headY,rainSize,0,intensity,true);
      }else{
        const gust=l.turbulence*42*perspective;
        const drift=gust*(Math.sin(time*p.omega+p.angle)+.28*Math.sin(time*p.omega*1.7+p.angle*2));
        const pad=Math.max(45,gust*2+22),spanX=2*(l.rx+pad),spanY=2*l.ry+80;
        const y=-l.ry-40+frac((time*velocity+p.phase*spanY)/spanY)*spanY;
        const x=-l.rx-pad+frac((p.x*spanX+time*velocity*l.wind+drift)/spanX)*spanX;
        const size=2*l.flakeSize*(.52+.58*perspective)*p.size;
        // Equal horizontal and vertical screen-space spacing keeps the
        // entire asterisk silhouette intact, even on a narrow viewport.
        const cell=clamp(round(size*sy*.86),Math.max(1,round(dpr)),Math.max(1,round(24*dpr)));
        const intensity=l.opacity*(.72+.28*z);
        for(let j=0;j<SNOW_CELLS.length;j++){
          const [dx,dy]=SNOW_CELLS[j];
          const ch=character(p.clocks[j],time,l.twinkle,l.twinkleRate,SNOW_CHARS);
          paint(ch,x+dx*cell/sx,y+dy*cell/sy,cell,l.focusBlur*dpr,intensity);
        }
      }
    }
    ctx.globalAlpha=1;
  }
  return {draw};
}
