import { normalize, KEY_FIELDS, valueAt } from "./animation-presets.js";
import { EXTRA_TYPES, pattern } from "./animation-patterns.js";
import { WEATHER_TYPES, createWeatherLayer } from "./animation-weather.js";
const TAU=Math.PI*2, N=24;
const dirs=Array.from({length:N},(_,i)=>[Math.cos(i*TAU/N),Math.sin(i*TAU/N)]);
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const fmt=([x,y])=>x.toFixed(1)+" "+y.toFixed(1);
const NS="http://www.w3.org/2000/svg";
let uid=0;
function el(tag,attrs={},parent){const node=document.createElementNS(NS,tag);for(const [k,v] of Object.entries(attrs))node.setAttribute(k,String(v));parent?.append(node);return node}
function spline(v,closed=true){let d="M"+fmt(v[0]);for(let i=0;i<v.length-(closed?0:1);i++){const p=v[closed?(i+v.length-1)%v.length:Math.max(0,i-1)],a=v[i],b=v[(i+1)%v.length],n=v[closed?(i+2)%v.length:Math.min(v.length-1,i+2)];d+="C"+fmt([a[0]+(b[0]-p[0])/6,a[1]+(b[1]-p[1])/6])+" "+fmt([b[0]-(n[0]-a[0])/6,b[1]-(n[1]-a[1])/6])+" "+fmt(b)}return d+(closed?"Z":"")}
function poly(v){return "M"+v.map(fmt).join("L")}
function geometry(l,t,dt,rim,realTime){
  const phase=l.phase, time=t*l.speed*.18, freq=l.frequency, A=l.amplitude;
  const cx=l.x+(l.type==="contour"?Math.sin(time*.31+phase)*l.driftX:0);
  const cy=l.y+(l.type==="contour"?Math.cos(time*.27+phase)*l.driftY:0);
  const r=l.rotation*Math.PI/180, c=Math.cos(r),s=Math.sin(r);
  const at=(x,y)=>[cx+x*c-y*s,cy+x*s+y*c];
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
  }else if(l.type==="particles"){
    for(let i=0;i<l.count;i++){const x=(((Math.sin(i*127.1+1)*43758.5453)%1+1)%1-.5)*2*l.rx,y=(((Math.sin(i*311.7+3)*15347.351)%1+1)%1-.5)*2*l.ry;const q=at(x+Math.sin(time*(i%3+1)+i)*A*45,y+Math.cos(time*2+i)*A*45);d+="M"+fmt(q)+"l.1 .1"}b=d;
  }
  return [d,b||d];
}
function rim(){return {offset:new Float64Array(N),velocity:new Float64Array(N),force:new Float64Array(N),target:new Float64Array(N),prev:null}}
export function createRenderer(host, initial, {preview=false,onFrame=()=>{}}={}){
  const reduced=matchMedia("(prefers-reduced-motion: reduce)"), contrast=matchMedia("(prefers-contrast: more)");
  let preset,items=[],runs=[],raf=0,last=0,time=0,playing=true,destroyed=false,glyphAspect=1;
  let metrics={width:1,height:1,dpr:1};
  const styleSurface=node=>{node.style.cssText="position:absolute;inset:0;display:block;width:100%;height:100%;overflow:hidden;pointer-events:none"};
  function weatherCanvas(backend){
    const node=document.createElement("canvas");
    node.setAttribute("aria-hidden","true");node.dataset.animationWeather="";
    node.dataset.renderer=backend;
    node.width=metrics.width;node.height=metrics.height;
    styleSurface(node);
    return node;
  }
  function fallback(run,redraw=true){
    if(run.disposed||!run.gpu)return;
    const old=run.node,gpu=run.gpu;
    run.gpu=null;
    const node=weatherCanvas("canvas2d");
    run.node=node;run.ctx=node.getContext("2d");
    old.replaceWith(node);gpu.dispose();
    if(redraw&&!destroyed&&!raf)draw();
  }
  async function upgrade(run){
    if(!navigator.gpu)return;
    try{
      const {acquireGPU,createGPUSurface}=await import("./animation-webgpu.js");
      if(run.disposed||destroyed)return;
      const state=await acquireGPU();
      if(!state||state.lost||run.disposed||destroyed)return;
      const node=weatherCanvas("webgpu");
      const surface=createGPUSurface(node,state,()=>fallback(run));
      if(run.disposed||destroyed){surface.dispose();return}
      const old=run.node;
      run.node=node;run.ctx=surface;run.gpu=surface;
      old.replaceWith(node);
      // Draw immediately if playback is paused; otherwise the next RAF
      // presents the first GPU frame without resetting simulation time.
      if(!raf)draw();
    }catch(error){
      // Unsupported adapters, denied devices, or initialization failures
      // leave the original Canvas2D surface running.
      if(run.gpu)fallback(run);
    }
  }
  function disposeRuns(){
    for(const run of runs){
      run.disposed=true;run.gpu?.dispose();run.node.remove();
    }
  }
  function measure(){
    const w=host.clientWidth,h=host.clientHeight;if(!w||!h)return;
    glyphAspect=clamp(1.6*h/w,.5,4);
    const dpr=Math.min(devicePixelRatio||1,2,Math.sqrt(2300000/(w*h)));
    metrics={width:Math.max(1,Math.round(w*dpr)),height:Math.max(1,Math.round(h*dpr)),dpr};
    for(const run of runs)if(run.weather&&(run.node.width!==metrics.width||run.node.height!==metrics.height)){
      run.node.width=metrics.width;run.node.height=metrics.height;
    }
  }
  function draw(dt=0){
    for(const run of runs)if(run.weather)run.ctx.clearRect(0,0,metrics.width,metrics.height);
    for(let i=0;i<items.length;i++){
      const item=items[i],l={...preset.layers[i]};
      for(const k of KEY_FIELDS)l[k]=valueAt(l,k,time,preset.duration);
      if(item.weather){if(l.enabled)item.weather.draw(item.run.ctx,l,time*preset.speed,metrics);continue}
      item.group.style.display=l.enabled?"":"none";if(!l.enabled)continue;
      item.rim.glyphAspect=glyphAspect;
      const [d,b,detail=""]=geometry(l,time*preset.speed,dt,item.rim,time);
      item.core.setAttribute("d",d);item.bloom.setAttribute("d",b);item.detailPath?.setAttribute("d",detail);
      item.trace.style.opacity=l.opacity;item.halo.style.opacity=l.halo*l.opacity/.7;item.outer.style.opacity=l.bloom*l.opacity/.7;
      if(item.detail)item.detail.style.opacity=l.detailOpacity;
    }
    let retry=false;
    for(const run of runs)if(run.gpu){
      try{run.gpu.present()}
      catch(error){fallback(run,false);retry=true}
    }
    if(retry){draw(0);return}
    onFrame(time);
  }
  function stop(){if(raf)cancelAnimationFrame(raf);raf=0;last=0}
  function allowed(){return !destroyed&&playing&&!document.hidden&&!reduced.matches&&!contrast.matches&&preset.layers.some(l=>l.enabled)&&preset.speed>0}
  function tick(now){
    raf=0;if(!allowed())return;
    if(!last)last=now;
    const delta=now-last, interval=1000/preset.fps;
    if(delta>=interval-1.2){
      // Preserve real-time speed when a frame is late. The solver still receives a bounded dt.
      time+=Math.min(delta,250)/1000;last=now;draw(Math.min(delta,70)/1000);
    }
    raf=requestAnimationFrame(tick);
  }
  function sync(){stop();if(allowed())raf=requestAnimationFrame(tick)}
  function style(l,item){
    for(const [node,color,width,opacity,blur] of [[item.trace,l.color,l.width,l.opacity,.35],[item.halo,l.glow,l.width*2.4,l.halo,l.haloBlur],[item.outer,l.glow,l.width*5.6,l.bloom,l.blur]]){
      node.setAttribute("stroke",color);node.setAttribute("stroke-width",width);node.style.opacity=opacity;node.style.filter=blur?"blur("+blur+"px)":"none";
    }
  }
  function set(next,{restart=false}={}){
    preset=normalize(next);if(restart)time=0;
    host.classList.toggle("weather-active",preset.layers.some(l=>l.enabled&&WEATHER_TYPES.includes(l.type)));
    host.style.background=preset.background;
    const id="motion-"+(++uid)+"-";
    disposeRuns();host.replaceChildren();runs=[];items=[];
    // Contiguous weather layers share one canvas; interleaved vector layers
    // retain the same compositing order in the scene.
    for(let i=0;i<preset.layers.length;i++){
      const l=preset.layers[i],weather=WEATHER_TYPES.includes(l.type);
      let run=runs.at(-1);
      if(!run||run.weather!==weather){
        if(weather){
          const node=weatherCanvas("canvas2d");
          host.append(node);run={weather,node,ctx:node.getContext("2d"),gpu:null,disposed:false};
          void upgrade(run);
        }else{
          const node=el("svg",{viewBox:"0 0 1600 1000",preserveAspectRatio:"none","aria-hidden":"true",focusable:"false"});
          styleSurface(node);host.append(node);run={weather,node,defs:el("defs",{},node)};
        }
        runs.push(run);
      }
      if(weather){items.push({weather:createWeatherLayer(l),run});continue}
      const core=el("path",{id:id+i,"vector-effect":"non-scaling-stroke"},run.defs),bloom=el("path",{id:id+i+"-b","vector-effect":"non-scaling-stroke"},run.defs);
      const group=el("g",{fill:"none","stroke-linecap":"round","stroke-linejoin":"round"},run.node);
      const use=suffix=>el("use",{href:"#"+id+i+suffix},group);
      const item={group,core,bloom,outer:use("-b"),halo:use(""),trace:use(""),rim:rim()};
      if(EXTRA_TYPES.includes(l.type)){
        const detailPath=el("path",{id:id+i+"-detail","vector-effect":"non-scaling-stroke"},run.defs);
        const detail=el("use",{href:"#"+id+i+"-detail",stroke:l.color,"stroke-width":l.detailWidth},group);
        group.prepend(detail);item.detailPath=detailPath;item.detail=detail;
      }
      style(l,item);
      if(l.type==="life"){for(const node of [item.trace,item.halo,item.outer,item.detail]){node.setAttribute("fill",node===item.trace||node===item.detail?l.color:l.glow);node.setAttribute("stroke","none")}}
      items.push(item);
    }
    measure();draw();sync();
  }
  function seek(t){time=Math.max(0,Number(t)||0);for(const i of items)if(!i.weather)i.rim=rim();draw()}
  function play(v){playing=!!v;sync()}
  const resize=new ResizeObserver(()=>{measure();if(!raf&&!destroyed)draw()});
  function destroy(){destroyed=true;resize.disconnect();stop();host.classList.remove("weather-active");reduced.removeEventListener("change",sync);contrast.removeEventListener("change",sync);document.removeEventListener("visibilitychange",sync);disposeRuns()}
  reduced.addEventListener("change",sync);contrast.addEventListener("change",sync);document.addEventListener("visibilitychange",sync);set(initial);resize.observe(host);
  return {set,seek,play,destroy,get time(){return time},get playing(){return playing}};
}
