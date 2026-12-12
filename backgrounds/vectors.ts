import type { Layer } from "./presets.ts";
import type { Scene } from "./scene.ts";
import type { Point, Rim } from "./types.ts";
import { EXTRA_TYPES, pattern } from "./patterns.ts";

const TAU=Math.PI*2, N=24;
const dirs=Array.from({length:N},(_,i)=>[Math.cos(i*TAU/N),Math.sin(i*TAU/N)]);
const clamp=(x: number,a: number,b: number)=>Math.max(a,Math.min(b,x));
const fmt=([x,y]: Point)=>x.toFixed(1)+" "+y.toFixed(1);
function spline(v: Point[],closed=true){let d="M"+fmt(v[0]);for(let i=0;i<v.length-(closed?0:1);i++){const p=v[closed?(i+v.length-1)%v.length:Math.max(0,i-1)],a=v[i],b=v[(i+1)%v.length],n=v[closed?(i+2)%v.length:Math.min(v.length-1,i+2)];d+="C"+fmt([a[0]+(b[0]-p[0])/6,a[1]+(b[1]-p[1])/6])+" "+fmt([b[0]-(n[0]-a[0])/6,b[1]-(n[1]-a[1])/6])+" "+fmt(b)}return d+(closed?"Z":"")}
function poly(v: Point[]){return "M"+v.map(fmt).join("L")}
function geometry(l: Layer,t: number,dt: number,rim: Rim,realTime: number): [string,string,string?]{
  const phase=l.phase, time=t*l.speed*.18, freq=l.frequency, A=l.amplitude;
  const cx=l.x+(l.type==="contour"?Math.sin(time*.31+phase)*l.driftX:0);
  const cy=l.y+(l.type==="contour"?Math.cos(time*.27+phase)*l.driftY:0);
  const r=l.rotation*Math.PI/180, c=Math.cos(r),s=Math.sin(r);
  const at=(x: number,y: number): Point=>[cx+x*c-y*s,cy+x*s+y*c];
  let d="",b="";
  if(EXTRA_TYPES.includes(l.type))return pattern(l,t,at,rim);
  if(l.type==="contour"){
    const v=dirs.map(([x,y],i)=>{const a=i*TAU/N, swell=1+A*(.11*Math.sin(freq*a+time*.57+phase)+.065*Math.sin((freq+2)*a-time*.43+phase*1.7)+.028*Math.cos((freq+4)*a+time*.71));return at(x*l.rx*swell,y*l.ry*swell)});
    d=spline(v);
    if(!rim.prev||!dt||!l.jelly){rim.prev=v;rim.offset.fill(0);rim.velocity.fill(0);return [d,d]}
    for(let i=0;i<N;i++){const [x,y]=dirs[i],nx=x*c-y*s,ny=x*s+y*c,a=i*TAU/N;const speed=((v[i][0]-rim.prev[i][0])*nx+(v[i][1]-rim.prev[i][1])*ny)/dt;rim.target[i]=l.jelly*(4*Math.sin(3*a+realTime*.78+phase)+2.5*Math.sin(5*a-realTime*1.09+phase*1.3)-clamp(speed*.1,-4,4))}
    const steps=Math.ceil(dt*120), step=dt/steps;
    for(let j=0;j<steps;j++){for(let i=0;i<N;i++)rim.force[i]=(rim.target[i]-rim.offset[i])*l.stiffness+(rim.offset[(i+N-1)%N]+rim.offset[(i+1)%N]-2*rim.offset[i])*l.coupling-rim.velocity[i]*l.damping;for(let i=0;i<N;i++){rim.velocity[i]+=rim.force[i]*step;rim.offset[i]+=rim.velocity[i]*step;const limit=12*l.jelly;if(Math.abs(rim.offset[i])>limit){rim.offset[i]=clamp(rim.offset[i],-limit,limit);rim.velocity[i]*=-.2}}}
    rim.prev=v;b=spline(v.map(([x,y],i)=>[x+(dirs[i][0]*c-dirs[i][1]*s)*rim.offset[i],y+(dirs[i][0]*s+dirs[i][1]*c)*rim.offset[i]]));
  }else if(l.type==="wave"||l.type==="scanline"){
    for(let j=0;j<Math.min(l.count,12);j++){const f=l.count===1?.5:j/(l.count-1), y=l.type==="scanline"?(((time*.6+phase/TAU+f)%1+1)%1-.5)*2*l.ry:(f-.5)*l.ry*2;const v=[],w=[];for(let i=0;i<=64;i++){const u=i/64,x=(u-.5)*2*l.rx;const dy=(l.type==="scanline"?.06:1)*l.ry*A*Math.sin(u*TAU*freq+time*4+phase+j*.8);v.push(at(x,y+dy));w.push(at(x,y+dy+5*l.jelly*Math.sin(u*TAU*4-realTime*1.3+j)))}d+=spline(v,false);b+=spline(w,false)}
  }else if(l.type==="lissajous"||l.type==="spiral"){
    for(let j=0;j<Math.min(l.count,6);j++){const v=[],w=[];for(let i=0;i<=144;i++){const u=i/144,a=u*TAU*(l.type==="spiral"?freq:1),f=l.type==="spiral"?u:1;const x=l.rx*f*Math.sin(a*(l.type==="spiral"?1:freq)+time+phase+j*.5), y=l.ry*f*Math.cos(a*(l.type==="spiral"?1:freq+1)+time*.7+A);v.push(at(x,y));w.push(at(x+5*l.jelly*Math.sin(a*3+realTime),y+5*l.jelly*Math.cos(a*5-realTime)))}d+=poly(v);b+=poly(w)}
  }else if(l.type==="rings"){
    for(let j=0;j<Math.min(l.count,20);j++){const f=((j/l.count+time*.15+phase/TAU)%1+1)%1;const v=[],w=[];for(let i=0;i<N;i++){const a=i*TAU/N,scale=Math.max(.02,f*(1+.06*A*Math.sin(freq*a-time*3)));v.push(at(Math.cos(a)*l.rx*scale,Math.sin(a)*l.ry*scale));const g=scale+.008*l.jelly*Math.sin(a*5-realTime*1.1);w.push(at(Math.cos(a)*l.rx*g,Math.sin(a)*l.ry*g))}d+=spline(v);b+=spline(w)}
  }else if(l.type==="grid"){
    const n=Math.min(l.count,30);for(let j=0;j<=n;j++){const f=j/n*2-1;const h=[],v=[];for(let i=0;i<=32;i++){const u=i/32*2-1,warp=A*30*Math.sin(u*freq+time*3+f*4);h.push(at(u*l.rx,f*l.ry+warp));v.push(at(f*l.rx+warp,u*l.ry))}d+=poly(h)+poly(v)}b=d;
  }
  return [d,b||d];
}
function rim(): Rim {return {glyphAspect:1,lifeKey:"",lifeStep:0,life:new Uint8Array(0),dead:new Uint8Array(0),offset:new Float64Array(N),velocity:new Float64Array(N),force:new Float64Array(N),target:new Float64Array(N),prev:null}}

// Only non-particle SVG layers need the geometry solver and its state.
export function createVectorLayer(layer: Layer, scene: Scene) {
  let state = rim();
  state.scene = scene;
  return {
    detail: EXTRA_TYPES.includes(layer.type),
    reset() { state = { ...rim(), scene }; },
    paths(current: Layer, t: number, dt: number, realTime: number, glyphAspect: number) {
      state.glyphAspect = glyphAspect;
      return geometry(current, t, dt, state, realTime);
    },
  };
}
