import type { Layer, Preset } from "./presets.ts";
import type { SpriteSurface, WeatherLayer } from "./types.ts";
import type { GPUSurface } from "./webgpu.ts";
interface WeatherRun { weather:true; node:HTMLCanvasElement; ctx:SpriteSurface; gpu:GPUSurface|null; disposed:boolean; }
interface VectorRun { weather:false; node:SVGSVGElement; defs:SVGDefsElement; }
type RenderRun = WeatherRun|VectorRun;
interface VectorItem { weather?:undefined; group:SVGGElement; core:SVGPathElement; bloom?:SVGPathElement; outer:SVGUseElement; halo:SVGUseElement; trace:SVGUseElement; vector?:ReturnType<typeof createVectorLayer>; detailPath?:SVGPathElement; detail?:SVGUseElement; }
type RenderItem = VectorItem|{weather:WeatherLayer;run:WeatherRun};
import { normalize, KEY_FIELDS, valueAt, WEATHER_TYPES } from "./presets.ts";
import { animationFrames } from "./frames.ts";
import { particlePath } from "./particles.ts";
import type { createVectorLayer } from "./vectors.ts";
import { scenes, type Scene } from "./scene.ts";
const clamp=(x: number,a: number,b: number)=>Math.max(a,Math.min(b,x));
const NS="http://www.w3.org/2000/svg";
let uid=0;
function el<K extends keyof SVGElementTagNameMap>(tag: K,attrs: Record<string,string|number>={},parent?: SVGElement): SVGElementTagNameMap[K]{const node=document.createElementNS(NS,tag);for(const [k,v] of Object.entries(attrs))node.setAttribute(k,String(v));parent?.append(node);return node}
export interface RendererOptions {
  createVectorLayer?: typeof createVectorLayer;
  createWeatherLayer: (layer: Layer) => WeatherLayer;
  onFrame?: (time: number) => void;
  deferDraw?: boolean;
}
export function createRenderer(host: HTMLElement, initial: Preset, {createWeatherLayer,createVectorLayer,onFrame=()=>{},deferDraw=false}: RendererOptions){
  let preset: Preset,items: RenderItem[]=[],runs: RenderRun[]=[],time=0,playing=true,destroyed=false,glyphAspect=1;
  let scene: Scene;
  // Normalize and allocate once per selection. Only layers with keyframes
  // need a mutable copy, and only keyed fields change between frames.
  let layers: { current: Layer; keys: (keyof Layer["keys"])[] }[];
  const frames=animationFrames(
    ()=>playing&&preset.speed>0&&preset.layers.some(l=>l.enabled),
    (elapsed,dt)=>{
      const pace = scene.writer?.pace ?? 1;
      time += elapsed*pace;
      draw(dt*pace);
      scene.writer?.frame(scene,elapsed,time*preset.speed);
    }
  );
  let metrics={width:0,height:0,dpr:1};
  const styleSurface=(node: HTMLElement|SVGElement)=>{node.style.cssText="position:absolute;inset:0;display:block;width:100%;height:100%;overflow:hidden;pointer-events:none"};
  function weatherCanvas(backend: "webgpu"|"canvas2d"){
    const node=document.createElement("canvas");
    node.setAttribute("aria-hidden","true");node.dataset.animationWeather="";
    node.dataset.renderer=backend;
    // A hidden pane has no metrics yet. WebGPU still needs a valid texture
    // size on configure, but draw() waits for the first real measurement.
    node.width=metrics.width||1;node.height=metrics.height||1;
    styleSurface(node);
    return node;
  }
  function fallback(run: WeatherRun,redraw=true){
    if(run.disposed||!run.gpu)return;
    const old=run.node,gpu=run.gpu;
    run.gpu=null;
    const node=weatherCanvas("canvas2d");
    run.node=node;run.ctx=node.getContext("2d")!;
    old.replaceWith(node);gpu.dispose();
    if(redraw&&!destroyed&&!frames.active)draw();
  }
  async function upgrade(run: WeatherRun){
    if(!navigator.gpu)return;
    try{
      const {acquireGPU,createGPUSurface}=await import("./webgpu.ts");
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
      if(!frames.active)draw();
    }catch(error){
      // Unsupported adapters, denied devices, or initialization failures
      // leave the original Canvas2D surface running.
      if(run.gpu)fallback(run);
    }
  }
  function disposeRuns(){
    scenes.delete(host);
    for(const run of runs){
      if(run.weather){run.disposed=true;run.gpu?.dispose()}run.node.remove();
    }
  }
  function measure(){
    const w=host.clientWidth,h=host.clientHeight;if(!w||!h)return;
    glyphAspect=clamp(1.6*h/w,.5,4);
    // Preserve native pixels for ASCII and pixel art, including at browser zoom.
    const sharp=preset.layers.some(l=>l.enabled&&(l.type==="galaxy"||l.type==="embers"||l.type==="snow"||l.rainStyle==="pixel"));
    const nativeDpr=window.devicePixelRatio||1;
    const dpr=sharp
      ?Math.min(nativeDpr,8192/w,8192/h,Math.sqrt(16777216/(w*h)))
      :Math.min(nativeDpr,2,Math.sqrt(2300000/(w*h)));
    metrics={width:Math.max(1,Math.round(w*dpr)),height:Math.max(1,Math.round(h*dpr)),dpr};
    for(const run of runs)if(run.weather&&(run.node.width!==metrics.width||run.node.height!==metrics.height)){
      run.node.width=metrics.width;run.node.height=metrics.height;
    }
  }
  function draw(dt=0){
    if(!metrics.width||!metrics.height)return;
    for(const run of runs)if(run.weather)run.ctx.clearRect(0,0,metrics.width,metrics.height);
    for(let i=0;i<items.length;i++){
      const item=items[i], base=preset.layers[i];
      if(!base.enabled)continue;
      const {current:l,keys}=layers[i];
      for(const k of keys)l[k]=valueAt(base,k,time,preset.duration);
      if(item.weather){item.weather.draw(item.run.ctx,l,time*preset.speed,metrics,scene);continue}
      if(item.vector){
        const [d,b,detail=""]=item.vector.paths(l,time*preset.speed,dt,time,glyphAspect);
        item.core.setAttribute("d",d);
        item.bloom!.setAttribute("d",b);
        item.detailPath?.setAttribute("d",detail);
      }else{
        // The three glow passes can all reference one live star path.
        item.core.setAttribute("d",particlePath(l,time*preset.speed,scene.stars ??= [],scene.glints ??= [],scene.writer));
      }
      if(l.keys.opacity){
        item.trace.style.opacity=String(l.opacity);
        item.halo.style.opacity=String(l.halo*l.opacity/.7);
        item.outer.style.opacity=String(l.bloom*l.opacity/.7);
      }
    }
    let retry=false;
    for(const run of runs)if(run.weather&&run.gpu){
      try{run.gpu.present()}
      catch(error){fallback(run,false);retry=true}
    }
    if(retry){draw(0);return}
    onFrame(time);
  }
  function style(l: Layer,item: VectorItem){
    for(const [node,color,width,opacity,blur] of [[item.trace,l.color,l.width,l.opacity,.35],[item.halo,l.glow,l.width*2.4,l.halo,l.haloBlur],[item.outer,l.glow,l.width*5.6,l.bloom,l.blur]] as const){
      node.setAttribute("stroke",color);node.setAttribute("stroke-width",String(width));node.style.opacity=String(opacity);node.style.filter=blur?"blur("+blur+"px)":"none";
    }
  }
  function set(next: Preset,{restart=false}={}){
    preset=normalize(next);if(restart)time=0;
    host.classList.toggle("weather-active",preset.layers.some(l=>l.enabled&&WEATHER_TYPES.includes(l.type)));
    host.style.background=preset.background;
    const id="motion-"+(++uid)+"-";
    disposeRuns();host.replaceChildren();runs=[];items=[];
    layers = preset.layers.map(layer => {
      const keys = KEY_FIELDS.filter(key => layer.keys[key]?.length);
      return { current: keys.length ? { ...layer } : layer, keys };
    });
    scene = { weather: [] };
    scenes.set(host,scene);
    // Contiguous weather layers share one canvas; interleaved vector layers
    // retain the same compositing order in the scene.
    for(let i=0;i<preset.layers.length;i++){
      const l=preset.layers[i],weather=WEATHER_TYPES.includes(l.type);
      let run=runs.at(-1);
      if(!run||run.weather!==weather){
        if(weather){
          const node=weatherCanvas("canvas2d");
          host.append(node);run={weather,node,ctx:node.getContext("2d")!,gpu:null,disposed:false};
          void upgrade(run);
        }else{
          const node=el("svg",{viewBox:"0 0 1600 1000",preserveAspectRatio:"none","aria-hidden":"true",focusable:"false"});
          styleSurface(node);host.append(node);run={weather,node,defs:el("defs",{},node)};
        }
        runs.push(run);
      }
      if(run.weather){
        const weather=createWeatherLayer(l);
        if(l.enabled)scene.weather.push(weather);
        items.push({weather,run});continue
      }
      if(l.type!=="particles"&&!createVectorLayer)throw Error("Missing vector renderer for "+l.type);
      const vector=l.type==="particles"?undefined:createVectorLayer!(l,scene);
      const core=el("path",{id:id+i,"vector-effect":"non-scaling-stroke"},run.defs);
      const bloom=vector?el("path",{id:id+i+"-b","vector-effect":"non-scaling-stroke"},run.defs):undefined;
      const group=el("g",{fill:"none","stroke-linecap":"round","stroke-linejoin":"round"},run.node);
      const use=(suffix: string)=>el("use",{href:"#"+id+i+suffix},group);
      const item: VectorItem={group,core,bloom,outer:use(bloom?"-b":""),halo:use(""),trace:use(""),vector};
      if(!l.enabled)group.style.display="none";
      if(vector?.detail){
        const detailPath=el("path",{id:id+i+"-detail","vector-effect":"non-scaling-stroke"},run.defs);
        const detail=el("use",{href:"#"+id+i+"-detail",stroke:l.color,"stroke-width":l.detailWidth},group);
        detail.style.opacity=String(l.detailOpacity);
        group.prepend(detail);item.detailPath=detailPath;item.detail=detail;
      }
      style(l,item);
      if(l.type==="life"){for(const node of [item.trace,item.halo,item.outer,item.detail]){if(!node)continue;node.setAttribute("fill",node===item.trace||node===item.detail?l.color:l.glow);node.setAttribute("stroke","none")}}
      items.push(item);
    }
    // A crossfade starts transparent. Let the first display frame draw the
    // incoming scene once, after its layout and renderer have been selected.
    measure();frames.sync();
    if(!deferDraw||!frames.active)draw();
  }
  function seek(t: number){time=Math.max(0,Number(t)||0);for(const i of items)if(!i.weather)i.vector?.reset();draw()}
  function play(v: boolean){playing=!!v;frames.sync()}
  function remeasure(){if(destroyed)return;measure();if(!frames.active)draw()}
  const resize=new ResizeObserver(remeasure);
  let resolution=matchMedia(`(resolution: ${window.devicePixelRatio||1}dppx)`);
  function resolutionChanged(){
    resolution.removeEventListener("change",resolutionChanged);
    resolution=matchMedia(`(resolution: ${window.devicePixelRatio||1}dppx)`);
    resolution.addEventListener("change",resolutionChanged);
    remeasure();
  }
  resolution.addEventListener("change",resolutionChanged);
  function destroy(){destroyed=true;resize.disconnect();resolution.removeEventListener("change",resolutionChanged);frames.destroy();host.classList.remove("weather-active");disposeRuns()}
  set(initial);resize.observe(host);
  function redrawIfPaused(){if(!destroyed&&!frames.active)draw()}
  return {set,seek,play,destroy,redrawIfPaused,get time(){return time},get playing(){return playing}};
}
