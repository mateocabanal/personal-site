import type { Layer } from "./presets.ts";
import type { SceneSurface, Metrics, WeatherLayer } from "./types.ts";
import type { Disk } from "./scene.ts";
import { armAngle, galaxyProjector, galaxyView, nearPlane, rideArm, streamRadius } from "./galaxy-space.ts";
import { armDust, drawArmDust } from "./galaxy-arm.ts";
// Seeded 3D galaxy. Project each point into the shared radiance field.
// The animation clock belongs to engine.ts: seeking, pausing and
// reduced-motion handling are identical to the other site backgrounds.
const TAU=Math.PI*2;
const clamp=(v: number,min: number,max: number)=>Math.min(max,Math.max(min,v));
const hash=(x: number)=>{x=Math.imul(x^(x>>>16),0x45d9f3b);x=Math.imul(x^(x>>>16),0x45d9f3b);return(x^(x>>>16))>>>0};
const DEFAULT_GREEN=["#45ab63","#5ce185","#85ffa3","#c2ffcc"];
const DEFAULT_LAVENDER=["#ab70d4","#d191ef","#f7b8ed","#efdbff"];

export function galaxyParticles(count=25000,seed=42){
  const rnd=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296};
  const normal=()=>Math.sqrt(-2*Math.log(Math.max(1e-8,rnd())))*Math.cos(TAU*rnd());
  const stars=new Float32Array(count*5),arms=new Float32Array(count*3),stream=new Float32Array(count*3);
  for(let i=0;i<count;i++){
    const k=i*5,kind=rnd();let x,y,z,r,light,accent;
    if(kind<.12){
      x=normal()*.135;y=normal()*.135;z=normal()*.068;
      light=.26+.66*rnd()**2;accent=rnd()<.075;
    }else if(kind<.83){
      r=.07+.97*rnd()**.86;
      const arm=Math.floor(rnd()*4),scatter=normal()*(.10+.20*r),a=armAngle(arm,r)+scatter;
      stream[i*3]=r;stream[i*3+1]=scatter;stream[i*3+2]=arm;
      x=r*Math.cos(a);y=r*Math.sin(a);z=normal()*(.016+.026*(1-Math.min(1,r)));
      light=(.11+.55*rnd()**2)*(.55+.65*Math.exp(-1.8*r));
      accent=rnd()<(arm%2===1?.62:.05)*(r>.18?1:.25);
    }else{
      r=rnd()**.68*1.12;const a=TAU*rnd();
      x=r*Math.cos(a);y=r*Math.sin(a);z=normal()*(.025+.024*(1-Math.min(1,r)));
      light=(.04+.31*rnd()**3)*(.65+.5*Math.exp(-2*r));accent=rnd()<.13;
    }
    stars[k]=x;stars[k+1]=y;stars[k+2]=z;stars[k+3]=light;stars[k+4]=accent?1:0;
    // Free stars follow differential orbits. The inner bulge moves faster
    // than the diffuse outer disk without accumulating simulation state.
    const radius=Math.hypot(x,y),a=Math.atan2(y,x),phase=radius*7.0-2*a;
    if(!stream[i*3]){
      stream[i*3+1]=.68/(.14+radius);
      stream[i*3+2]=-1;
    }
    const weight=kind<.12?0:(kind<.83?1:.18)*clamp((radius-.10)/.75,0,1);
    arms[i*3]=weight;arms[i*3+1]=Math.sin(phase);arms[i*3+2]=Math.cos(phase);
  }
  const field=Array.from({length:780},(): [number,number,number,boolean]=>[rnd(),rnd(),.04+.36*rnd()**3,rnd()<.22]);
  return {stars,field,arms,stream,dust:armDust(Math.round(count*.8),rnd,normal)};
}
function palette(color: string,defaults: string[]){
  if(color.toLowerCase()===defaults[1])return defaults;
  const rgb=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16));
  const mix=(f: number,target: number)=>"#"+rgb.map(v=>Math.round(v+(target-v)*f).toString(16).padStart(2,"0")).join("");
  return [mix(.24,0),color,mix(.22,255),mix(.65,255)];
}
export function createGalaxyLayer(_initial: Layer): WeatherLayer{
  let dust = new Float32Array(0);
  let stream: Float32Array=new Float32Array(0);
  let seedKey="",stars: Float32Array=new Float32Array(0),field: ReturnType<typeof galaxyParticles>["field"]=[],arms: Float32Array=new Float32Array(0);
  let colorKey="",colors: string[][]=[];
  let boosts = new Float32Array(0);
  const disk: Disk = {
    positions: new Float64Array(0), light: new Float32Array(0), accent: new Uint8Array(0),
    pitch: 0, roll: 0, time: 0, pulses: [],
  };
  function draw(ctx: SceneSurface,l: Layer,t: number,{width,height,dpr}: Metrics){
    const key=l.count+":"+l.phase;
    if(key!==seedKey){
      ({stars,field,arms,stream,dust}=galaxyParticles(Math.round(l.count)*250,42+Math.round(l.phase*1000)));
      const count=stars.length/5+field.length;
      disk.positions=new Float64Array(count*2);
      disk.light=new Float32Array(count);
      disk.accent=new Uint8Array(count);
      boosts=new Float32Array(count);
      disk.pulses.length=0;
      seedKey=key;
    }
    const nextColors=l.color+":"+l.glow;
    if(colorKey!==nextColors){
      colors=[palette(l.color,DEFAULT_GREEN),palette(l.glow,DEFAULT_LAVENDER)];
      colorKey=nextColors;
    }
    const w=width/dpr,h=height/dpr;
    const glyphSize=Math.max(4,Math.min(l.glyphSize,w<450?8:l.glyphSize));
    const ph=glyphSize*dpr;
    const time=t*l.speed,turn=time*TAU/l.rotationPeriod;
    const frame=disk.frame?.(w,h,t);
    const view=galaxyView(l,w,h,time,frame?.travel);
    const project=galaxyProjector(view);
    const {eyeX,eyeY,scale,roll,pitch}=view;
    const travel=frame?.travel??0;
    const resolve=clamp(travel/.36,0,1);
    const detail=resolve*resolve*(3-2*resolve);
    const approach=clamp((travel-.39)/.5,0,1);
    const close=approach*approach*(3-2*approach);
    function paint(dust: boolean, color: string, x: number, y: number, size: number, alpha: number) {
      if (alpha < .014) return;
      const diameter = Math.max(.65*dpr, ph*size*(dust ? .11 : .33));
      ctx.mark({x, y, width:diameter, height:diameter, color, light:clamp(alpha*l.opacity,0,1)});
    }
    // Prompt contacts and the drawing surface share stable star identities.
    // An impact travels with its star even as the camera banks or zooms.
    disk.pitch=pitch;disk.roll=roll;disk.time=t;
    disk.light.fill(0);
    boosts.fill(0);
    for(let i=disk.pulses.length-1;i>=0;i--){
      const {index,start}=disk.pulses[i],age=(t-start)/.52;
      if(age<0||age>=1){disk.pulses.splice(i,1);continue}
      boosts[index]=(1-age)**2;
    }
    function star(index: number, x: number, y: number, speck: boolean, color: string,
      size: number, light: number, accent: boolean){
      if(light<.014)return;
      disk.positions[index*2]=x;disk.positions[index*2+1]=y;
      disk.light[index]=light;
      disk.accent[index]=accent?1:0;
      const boost=boosts[index];
      paint(speck,color,x*dpr,y*dpr,size*(1+boost*.5),light+boost*(1-light));
    }
    const waveSin=Math.sin(turn*3),waveCos=Math.cos(turn*3);
    const react=(.55+.45*Math.abs(Math.sin(pitch)))*(1-travel);
    // Space out the largest stars on smaller displays. The rest are
    // individual points, so even the brightest part of the core can orbit.
    const symbolFraction=clamp(scale/3200,.04,.22);
    for(let i=0;i<field.length;i++){
      const s=field[i],depth=.09+s[2]*.3;
      const x=((s[0]+1)*w-eyeX*scale*depth)%w;
      const y=((s[1]+1)*h-eyeY*scale*depth)%h;
      star(stars.length/5+i,x,y,s[2]<=.25,colors[s[3]?1:0][1],1,s[2],s[3]);
    }
    if(detail)drawArmDust(dust,time,project,paint,w,h,dpr,colors,detail,close);
    for(let k=0,j=0;k<stars.length;k+=5,j+=3){
      let x=stars[k],y=stars[k+1],z=stars[k+2];
      let light=stars[k+3];
      const n=hash(k),arm=stream[j+2];
      const flowing=frame && arm===rideArm;
      if(arm>=0){
        const r=streamRadius(stream[j],time);
        const scatter=stream[j+1]*(flowing ? .52-.40*detail : 1);
        const angle=armAngle(arm,r)+scatter;
        x=r*Math.cos(angle);y=r*Math.sin(angle);
        if(flowing)z*=(n%5===0 ? 1 : .4)*(1-.47*close);
        light*=Math.min(1,(r-.07)*25,(1.04-r)*25);
      }else{
        const orbit=turn*stream[j+1],c=Math.cos(orbit),s=Math.sin(orbit);
        x=stars[k]*c-stars[k+1]*s;
        y=stars[k]*s+stars[k+1]*c;
      }
      const weight=arms[j]*react*(flowing ? 1-detail : 1);
      if(weight>0){
        const wave=arms[j+1]*waveCos+arms[j+2]*waveSin;
        const lag=arms[j+2]*waveCos-arms[j+1]*waveSin;
        const twist=l.armTwist*weight*wave,pulse=1+l.armPulse*weight*lag;
        const c=Math.cos(twist)*pulse,s=Math.sin(twist)*pulse;
        const xx=x*c-y*s; y=x*s+y*c; x=xx;
        z+=l.armLift*weight*wave;
      }
      const point=project(x,y,z);
      if(!point)continue;
      const {x:px,y:py,range,depth}=point;
      const size=clamp(1+travel*(.48/range-1),.65,1.8);
      const fade=clamp((range-nearPlane)/.008,0,1);
      const accent=stars[k+4]>.5;
      if(px < -60 || px > w+60 || py < -60 || py > h+60)continue;
      // Resolve pinpoints on the chosen arm as they approach the camera.
      const symbol=(n>>>8)/0x1000000 < symbolFraction*(arm<0 ? .58 : 1);
      const kind=(n>>>4)%8;
      const speck=flowing ? kind===5 || kind===6 : !symbol;
      const color=colors[accent?1:0][Math.min(3,Math.floor(stars[k+3]*9))];
      const sparkle=n%100<l.twinkle*100 ? .84+.16*Math.sin(time*l.twinkleRate+n) : 1;
      const alpha=fade*sparkle*(1-Math.exp(-light*size*2.5));
      const magnification=clamp((.075+.082*(n%127)/126)/range,1,10);
      if(flowing){
        const resolved=symbol || speck ? 1 : detail**3;
        if(resolved<.5){
          star(k/5,px,py,true,color,1,alpha*(1-resolved),accent);
          paint(speck,color,px*dpr,py*dpr,magnification,alpha*resolved);
        }else{
          if(resolved<1)paint(true,color,px*dpr,py*dpr,1,alpha*(1-resolved));
          star(k/5,px,py,speck,color,magnification,alpha*resolved,accent);
        }
      }else{
        const intensity=(symbol?1:.82)*(1-close)*clamp(1-.12*depth,.5,1.2);
        star(k/5,px,py,speck,color,magnification,alpha*intensity,accent);
      }
    }
    ctx.globalAlpha=1;
  }
  return {draw,disk};
}
