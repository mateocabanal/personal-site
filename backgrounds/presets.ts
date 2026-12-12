// Data only. No expressions, scripts or external assets are accepted in presets.
import { library } from "./library.ts";
export const TYPES = ["contour","wave","lissajous","rings","grid","particles","scanline","spiral","rain","radar","terrain","circuit","life","fractal","rain3d","snow","glass","galaxy","tide","embers"] as const;
export type LayerType = typeof TYPES[number];
export const WEATHER_TYPES = ["rain3d","snow","glass","galaxy","tide","embers"];
export const FIELDS = {
  x:[-1600,3200,1,800], y:[-1000,2000,1,500],
  rx:[10,2400,1,850], ry:[10,1600,1,500],
  rotation:[-360,360,1,0], speed:[-3,3,.01,1], phase:[0,6.283,.01,0],
  amplitude:[0,2,.01,1], frequency:[1,12,1,3], count:[1,160,1,3],
  driftX:[0,600,1,180], driftY:[0,400,1,120],
  width:[.2,12,.1,1.25], opacity:[0,1,.01,.7],
  halo:[0,1,.01,.55], haloBlur:[0,20,.5,3],
  bloom:[0,1,.01,.24], blur:[0,48,1,14], jelly:[0,4,.05,1],
  detailOpacity:[0,1,.01,.25], detailWidth:[.2,8,.1,1],
  depth:[.06,1,.01,.65], depthSpread:[0,.45,.01,.12],
  wind:[-.65,.65,.01,.10], turbulence:[0,2,.05,.5],
  gustStrength:[0,.65,.01,0], gustRate:[0,2,.01,.19],
  gustSecondary:[0,.4,.01,0], gustSecondaryRate:[0,3,.01,.47],
  gustJitter:[0,.25,.01,0],
  trailLength:[10,400,1,220], trailOpacity:[0,1,.01,.75], trailGlyphs:[0,20,1,0],
  twinkle:[0,1,.01,.65], twinkleRate:[0,3,.05,.45], glyphSize:[4,36,1,18], flakeSize:[.25,20,.05,4], focusBlur:[0,8,.1,0],
  mist:[0,1,.01,.45], beads:[0,1,.01,.65], runoff:[0,1,.01,.22], beadSize:[2,20,.1,6],
  tilt:[-90,90,1,65], rotationPeriod:[15,600,1,120],
  armTwist:[0,.5,.01,.18], armPulse:[0,.25,.01,.07], armLift:[0,.25,.005,.065],
  stiffness:[4,40,1,18], damping:[1,16,.1,3.8], coupling:[0,20,1,8],
} as const;
export type Field = keyof typeof FIELDS;
export interface Keyframe { t: number; v: number; }
export type Layer = Record<Field, number> & {
  type: LayerType; name: string; color: string; glow: string; enabled: boolean;
  rainStyle?: "pixel" | "column" | "flurry";
  keys: Partial<Record<Field, Keyframe[]>>;
};
export interface Preset { version: 1; background: string; speed: number; duration: number; layers: Layer[]; }
export const MAX_COUNTS = {contour:1,wave:12,lissajous:6,rings:20,grid:30,particles:100,scanline:12,spiral:6,rain:32,radar:48,terrain:22,circuit:28,life:64,fractal:9,rain3d:160,snow:160,glass:160,galaxy:160,tide:48,embers:160};
export const KEY_FIELDS: Field[] = ["x","y","rx","ry","rotation","opacity","amplitude","phase","speed","jelly","wind","trailLength","trailOpacity","turbulence","flakeSize","glyphSize","twinkle","twinkleRate","mist","beads","runoff","beadSize"];
const hex = (v: unknown,d: string) => typeof v === "string" && /^#[\da-f]{6}$/i.test(v) ? v : d;
const num = (v: unknown,min: number,max: number,d: number) => typeof v === "number" && Number.isFinite(v) ? Math.min(max,Math.max(min,v)) : d;
export const validName = (n: unknown): n is string => typeof n === "string" && /^[a-z0-9][a-z0-9-]{0,31}$/.test(n) && !["off","list","edit","tournament","reset","default","current"].includes(n);
export function layer(type: string = "contour", values: Partial<Layer> = {}): Layer {
  const result = {type:TYPES.includes(type as LayerType)?type as LayerType:"contour", name:String(values.name??type).slice(0,64), color:hex(values.color,"#a6ff8a"), glow:hex(values.glow,"#5bff43"), enabled:values.enabled!==false,keys:{}} as Layer;
  for(const k of Object.keys(FIELDS) as Field[]) { const [min,max,,d]=FIELDS[k]; result[k]=num(values[k],min,max,d); }
  result.count=Math.min(MAX_COUNTS[result.type],Math.round(result.count));result.frequency=Math.round(result.frequency);
  if(result.type==="rain3d" && (values.rainStyle==="pixel"||values.rainStyle==="column"||values.rainStyle==="flurry")) result.rainStyle=values.rainStyle;
  result.keys = {};
  for(const k of KEY_FIELDS) {
    const entries=values.keys?.[k];
    if(!Array.isArray(entries))continue;
    const [min,max,,d]=FIELDS[k];
    const keys=new Map<number, number>();
    for(const item of entries.slice(0,64)) if(item && typeof item.t==="number" && Number.isFinite(item.t) && typeof item.v==="number" && Number.isFinite(item.v)) keys.set(num(item.t,0,1,0),num(item.v,min,max,d));
    result.keys[k]=[...keys].sort((a,b)=>a[0]-b[0]).map(([t,v])=>({t,v}));
  }
  return result;
}
export function normalize(input: unknown): Preset {
  const data = input as Partial<Preset> | null | undefined;
  if(!data || !Array.isArray(data.layers) || data.layers.length>12) throw Error("Expected a preset with 0–12 layers.");
  if(data.version!==undefined && data.version!==1)throw Error("Unsupported preset version.");
  return {version:1,background:hex(data.background,"#030403"),speed:num(data.speed,0,3,1),duration:num(data.duration,2,120,20),layers:data.layers.map(l=>layer(l?.type,l??{}))};
}
const p=(layers: Layer[],overrides: Partial<Preset>={})=>normalize({layers,...overrides});
// Shared defaults for the depth-layered ASCII rain presets.
const rainScene=(layers: Layer[],background="#030608")=>normalize({version:1,background,layers,duration:30});
const rainLayer=(name: string,props: Partial<Layer>)=>layer("rain3d",{
  name,rx:900,ry:560,rainStyle:"column",wind:0,turbulence:0,focusBlur:0,
  twinkle:1,twinkleRate:2.7,halo:.12,bloom:.08,trailOpacity:.8,...props,
});
// The gust clock is common to all three planes. Closer drops swing farther.
const shower=(name: string,props: Partial<Layer>)=>rainLayer(name,{
  rainStyle:"pixel",wind:.08,gustRate:.47,gustSecondaryRate:.91,gustJitter:.022,
  twinkle:0,trailOpacity:0,halo:0,bloom:0,blur:0,...props,
});
const CROSSWIND = rainScene([
    shower("Fine drizzle",{count:156,depth:.22,depthSpread:.16,phase:.8,glyphSize:7,opacity:.39,gustStrength:.31,gustSecondary:.05,turbulence:.10,color:"#85a5b1"}),
    shower("Slanted shower",{count:130,depth:.59,depthSpread:.14,phase:3.1,glyphSize:12,opacity:.51,gustStrength:.37,gustSecondary:.06,turbulence:.14,color:"#b8d7e2"}),
    shower("Passing flurries",{
      rainStyle:"flurry", count:146, depth:.54, depthSpread:.45, phase:1.7,
      rx:800, ry:500, flakeSize:1, wind:.09, turbulence:.92, speed:.88,
      gustStrength:.48, gustSecondary:.16, twinkle:.72, twinkleRate:1.2,
      color:"#e1f7ff", glow:"#8dc7ec", opacity:.84, halo:.47, bloom:.28,
    }),
    shower("Near the sill",{count:48,depth:.91,depthSpread:.09,phase:5.3,glyphSize:18,opacity:.58,gustStrength:.42,gustSecondary:.07,turbulence:.12,color:"#dfedf4"}),
  ],"#000000");
const PHOSPHOR_STORM = rainScene([
    rainLayer("Distant phosphor",{count:80,depth:.28,depthSpread:.15,phase:.8,glyphSize:14,trailLength:260,opacity:.28,blur:2.5,speed:.8,color:"#8fdbab",glow:"#50b976"}),
    rainLayer("Mid phosphor",{count:50,depth:.65,depthSpread:.13,phase:2.3,glyphSize:18,trailLength:300,opacity:.48,blur:4,speed:.95,color:"#9ce8b4",glow:"#67de97"}),
    rainLayer("Foreground phosphor",{count:18,depth:.94,depthSpread:.06,phase:4.1,glyphSize:23,trailLength:390,opacity:.65,blur:5,width:1.8,speed:1.0,color:"#b7f6cc",glow:"#81e7ab"})
  ],"#030403");

// Curated background scenes. Edit these definitions or extend library.ts.
export const BUILTINS = {
  tide:p([
    layer("particles",{
      name:"Drifting stars",x:800,y:280,rx:900,ry:330,count:80,
      opacity:.42,amplitude:.7,width:1.4,halo:.25,bloom:.12,twinkle:.62,twinkleRate:.52,
    }),
    layer("tide",{
      name:"Rolling tide",count:34,y:647,width:1.05,opacity:.58,color:"#80dfa8",
      glow:"#63e4ac",halo:.52,haloBlur:2.4,
    }),
  ]),
  matrix:normalize(PHOSPHOR_STORM),
  rain:CROSSWIND,
  galaxy:p([layer("galaxy",{name:"Milky Way · ASCII galaxy",rx:850,ry:500,rotation:-32,tilt:65,rotationPeriod:120,armTwist:.18,armPulse:.07,armLift:.065,count:100,glyphSize:11,twinkle:.077,twinkleRate:2.2,opacity:1,color:"#5ce185",glow:"#d191ef",halo:0,bloom:0,blur:0})],{background:"#020503",duration:120}),
  terrain:p([layer("terrain",{name:"Perspective mountain range",x:800,y:700,rx:680,ry:490,count:22,amplitude:1.05,speed:.7,color:"#76dc85",glow:"#397e55",opacity:.43,halo:.12,bloom:.12,detailOpacity:.32,detailWidth:1})]),
  embers:p([layer("embers",{
    name:"Green embers",count:88,width:1,opacity:.74,color:"#c6ff8f",glow:"#4cde5b",
    trailLength:22,trailOpacity:.32,
  })]),
  still:p([])
};
const read=(key: string,fallback: unknown): unknown=>{try{return JSON.parse(localStorage.getItem(key)??"null")??fallback}catch{return fallback}};
const write=(key: string,v: unknown)=>{try{localStorage.setItem(key,JSON.stringify(v));return true}catch{return false}};
function safeLibrary(source: unknown): Record<string, Preset> {
  const out: Record<string, Preset> = Object.create(null);
  for(const [name,data] of Object.entries(source??{}).slice(0,40)) {
    if(!validName(name))continue;
    try{out[name]=normalize(data)}catch{}
  }
  return out;
}
export const published: Record<string, Preset> = {...BUILTINS,...safeLibrary(library.presets)};
export const defaultName = Object.hasOwn(published,library.default) ? library.default : "tide";
export function customPresets(){return safeLibrary(read("mateo.animations.v1",{}))}
export function allPresets(){return {...published,...customPresets()}}
export function names(){return Object.keys(allPresets())}
let sessionName: string | undefined;
export function currentName(){
  const name=sessionName??read("mateo.background.v1",defaultName);
  if(typeof name==="string"&&Object.hasOwn(allPresets(),name))return name;
  // Resolve retired built-ins only after checking for same-named custom scenes.
  if(name==="starfield")return "tide";
  return name==="snow" ? "rain" : defaultName;
}
export function getPreset(name: string){const all=allPresets();if(!Object.hasOwn(all,name))throw Error("Unknown preset: "+name);return normalize(all[name])}
export function savePreset(name: string,data: unknown){if(!validName(name))throw Error("Use a lowercase name (letters, digits, hyphens; max 32).");if(Object.hasOwn(published,name))throw Error("Built-in name is reserved; use a new name.");const custom=customPresets();if(!Object.hasOwn(custom,name)&&Object.keys(custom).length>=40)throw Error("Custom preset limit reached.");custom[name]=normalize(data);if(!write("mateo.animations.v1",custom))throw Error("Browser storage unavailable.");}
export function deletePreset(name: string){const active=currentName()===name;const custom=customPresets();delete custom[name];if(!write("mateo.animations.v1",custom))throw Error("Browser storage unavailable.");if(active)selectPreset(defaultName)}
export function selectPreset(name: string){if(name==="off")name="still";if(name==="reset"||name==="default")name=defaultName;const preset=getPreset(name);const stored=write("mateo.background.v1",name);sessionName=stored?undefined:name;window.dispatchEvent(new CustomEvent("mateo:background",{detail:{name,preset}}));return {name,stored}}
export function valueAt(l: Layer,k: Field,time: number,duration: number){const keys=l.keys?.[k];if(!keys?.length)return l[k];const t=((time%duration)+duration)%duration/duration;let a=keys[0],b=keys[0];if(t<keys[0].t){a=keys.at(-1)!;b={...keys[0],t:keys[0].t+1};return mix(a,b,t+1)}for(let i=1;i<keys.length;i++){if(t<=keys[i].t)return mix(keys[i-1],keys[i],t)}return mix(keys.at(-1)!,{...keys[0],t:keys[0].t+1},t)}
function mix(a: Keyframe,b: Keyframe,t: number){const f=b.t===a.t?0:(t-a.t)/(b.t-a.t);const s=f*f*(3-2*f);return a.v+(b.v-a.v)*s}
