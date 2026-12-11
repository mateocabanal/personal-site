// Data only. No expressions, scripts or external assets are accepted in presets.
import { library } from "./animation-library.js";
export const TYPES = ["contour","wave","lissajous","rings","grid","particles","scanline","spiral","rain","radar","terrain","circuit","life","fractal","rain3d","snow","glass","galaxy"];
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
};
export const MAX_COUNTS = {contour:1,wave:12,lissajous:6,rings:20,grid:30,particles:100,scanline:12,spiral:6,rain:32,radar:48,terrain:22,circuit:28,life:64,fractal:9,rain3d:160,snow:160,glass:160,galaxy:160};
export const KEY_FIELDS = ["x","y","rx","ry","rotation","opacity","amplitude","phase","speed","jelly","wind","trailLength","trailOpacity","turbulence","flakeSize","glyphSize","twinkle","twinkleRate","mist","beads","runoff","beadSize"];
export const TYPE_FIELDS = {
  contour:["rx","ry","driftX","driftY","amplitude","frequency","jelly","stiffness","damping","coupling"],
  wave:["rx","ry","amplitude","frequency","count","jelly"],
  lissajous:["rx","ry","frequency","count","amplitude","jelly"],
  rings:["rx","ry","count","amplitude","jelly"],
  grid:["rx","ry","count","amplitude","frequency"],
  particles:["rx","ry","count","amplitude"],
  scanline:["rx","ry","count","amplitude","frequency","jelly"],
  spiral:["rx","ry","count","frequency","amplitude","jelly"],
  rain:["rx","ry","count","frequency","amplitude","trailGlyphs"],
  rain3d:["rx","ry","count","depth","depthSpread","wind","turbulence","gustStrength","gustRate","gustSecondary","gustSecondaryRate","gustJitter","trailLength","trailOpacity","glyphSize","twinkle","twinkleRate"],
  snow:["rx","ry","count","depth","depthSpread","wind","turbulence","flakeSize","focusBlur","twinkle","twinkleRate"],
  glass:["rx","ry","count","mist","beads","beadSize","runoff","trailLength","focusBlur"],
  galaxy:["rx","ry","count","tilt","rotationPeriod","armTwist","armPulse","armLift","glyphSize","twinkle","twinkleRate"],
  radar:["rx","ry","count","frequency","amplitude"],
  terrain:["rx","ry","count","amplitude"],
  circuit:["rx","ry","count","frequency","amplitude"],
  life:["rx","ry","count","frequency","amplitude"],
  fractal:["rx","ry","count","frequency","amplitude"],
};
const hex = (v,d) => typeof v === "string" && /^#[\da-f]{6}$/i.test(v) ? v : d;
const num = (v,min,max,d) => typeof v === "number" && Number.isFinite(v) ? Math.min(max,Math.max(min,v)) : d;
export const validName = n => typeof n === "string" && /^[a-z0-9][a-z0-9-]{0,31}$/.test(n) && !["off","list","edit","tournament","reset","default","current"].includes(n);
export function layer(type="contour", values={}) {
  const result = {type:TYPES.includes(type)?type:"contour", name:String(values.name??type).slice(0,64), color:hex(values.color,"#a6ff8a"), glow:hex(values.glow,"#5bff43"), enabled:values.enabled!==false};
  for(const [k,[min,max,,d]] of Object.entries(FIELDS)) result[k]=num(values[k],min,max,d);
  result.count=Math.min(MAX_COUNTS[result.type],Math.round(result.count));result.frequency=Math.round(result.frequency);
  result.keys = {};
  for(const k of KEY_FIELDS) {
    const entries=values.keys?.[k];
    if(!Array.isArray(entries))continue;
    const [min,max,,d]=FIELDS[k];
    const keys=new Map();
    for(const item of entries.slice(0,64)) if(item && typeof item.t==="number" && Number.isFinite(item.t) && typeof item.v==="number" && Number.isFinite(item.v)) keys.set(num(item.t,0,1,0),num(item.v,min,max,d));
    result.keys[k]=[...keys].sort((a,b)=>a[0]-b[0]).map(([t,v])=>({t,v}));
  }
  return result;
}
export function normalize(data) {
  if(!data || !Array.isArray(data.layers) || data.layers.length>12) throw Error("Expected a preset with 0–12 layers.");
  if(data.version!==undefined && data.version!==1)throw Error("Unsupported preset version.");
  return {version:1,background:hex(data.background,"#030403"),fps:Math.round(num(data.fps,12,60,30)),speed:num(data.speed,0,3,1),duration:num(data.duration,2,120,20),layers:data.layers.map(l=>layer(l?.type,l??{}))};
}
const p=(layers,overrides={})=>normalize({layers,...overrides});
// Original tournament recipes are kept separate from the promoted presets,
// so old votes still refer to exactly the same contenders.
const tournamentScene=(layers,background="#030608")=>normalize({version:1,fps:60,background,layers,duration:30});
const tournamentRain=(name,props)=>layer("rain3d",{name,rx:900,ry:560,wind:0,turbulence:0,focusBlur:0,twinkle:1,twinkleRate:2.7,halo:.12,bloom:.08,trailOpacity:.8,...props});
export const COLD_WINDOW = p([
    layer("glass",{name:"Cold window haze",rx:900,ry:560,count:1,phase:5.7,mist:.16,beads:0,opacity:.72,color:"#7e9da6",glow:"#71909a",speed:.4}),
    layer("rain3d",{name:"Far rain",rx:900,ry:560,count:76,depth:.28,depthSpread:.15,phase:.8,wind:0,turbulence:0,trailLength:270,trailOpacity:.76,glyphSize:16,width:.85,opacity:.28,halo:.10,bloom:.05,blur:2.6,focusBlur:0,twinkle:1,twinkleRate:2.7,color:"#8aa6ad",glow:"#648e9a",speed:.82}),
    layer("rain3d",{name:"Mid rain",rx:900,ry:560,count:55,depth:.65,depthSpread:.13,phase:2.3,wind:0,turbulence:0,trailLength:270,trailOpacity:.86,glyphSize:18,width:1.25,opacity:.43,halo:.15,bloom:.08,blur:4,focusBlur:0,twinkle:1,twinkleRate:2.7,color:"#a0bfc6",glow:"#7faeb9",speed:.90}),
    layer("rain3d",{name:"Foreground rain",rx:900,ry:560,count:25,depth:.94,depthSpread:.06,phase:4.1,wind:0,turbulence:0,trailLength:340,trailOpacity:.84,glyphSize:23,width:1.8,opacity:.55,halo:.20,bloom:.10,blur:5,focusBlur:0,twinkle:1,twinkleRate:2.7,color:"#c6dfe3",glow:"#a4c6cd",speed:.95}),
    layer("glass",{name:"Water on the glass",rx:850,ry:540,count:72,phase:1.9,mist:0,beads:.8,beadSize:6.2,runoff:.23,trailLength:115,opacity:.58,width:1.1,halo:.25,haloBlur:1.4,bloom:.12,blur:1.5,focusBlur:.15,color:"#bfd1d7",glow:"#d2e7ee",speed:.85})
  ],{fps:60,background:"#030608"});
export const CROSSWIND = tournamentScene([
    tournamentRain("Windy distance",{count:90,depth:.30,depthSpread:.16,phase:.8,glyphSize:12,trailLength:195,wind:.24,turbulence:.12,opacity:.29,blur:2.4,speed:.83,color:"#85a5b1",glow:"#7594ab"}),
    tournamentRain("Slanted shower",{count:68,depth:.68,depthSpread:.13,phase:3.1,glyphSize:17,trailLength:300,wind:.36,turbulence:.18,opacity:.51,blur:4.2,speed:1.18,color:"#b8d7e2",glow:"#9abdcf"}),
    tournamentRain("Wind close up",{count:19,depth:.94,depthSpread:.06,phase:5.3,glyphSize:25,trailLength:360,wind:.40,turbulence:.14,opacity:.67,blur:5.5,speed:1.36,width:1.6,color:"#dfedf4",glow:"#acc9dc"}),
  ],"#03060b");
export const PHOSPHOR_STORM = tournamentScene([
    tournamentRain("Distant phosphor",{count:80,depth:.28,depthSpread:.15,phase:.8,glyphSize:14,trailLength:260,opacity:.28,blur:2.5,speed:.8,color:"#8fdbab",glow:"#50b976"}),
    tournamentRain("Mid phosphor",{count:50,depth:.65,depthSpread:.13,phase:2.3,glyphSize:18,trailLength:300,opacity:.48,blur:4,speed:.95,color:"#9ce8b4",glow:"#67de97"}),
    tournamentRain("Foreground phosphor",{count:18,depth:.94,depthSpread:.06,phase:4.1,glyphSize:23,trailLength:390,opacity:.65,blur:5,width:1.8,speed:1.0,color:"#b7f6cc",glow:"#81e7ab"})
  ],"#030403");
// Shared gust timing across all depth planes; larger swings closer to the pane.
// Wind changes sign, with enough time for older streaks to leave the pane.
const gusts=[
  {wind:.035,gustStrength:.46,gustRate:.47,gustSecondary:.05,gustSecondaryRate:.91,gustJitter:.025},
  {wind:.035,gustStrength:.57,gustRate:.47,gustSecondary:.08,gustSecondaryRate:.91,gustJitter:.025},
  {wind:.035,gustStrength:.65,gustRate:.47,gustSecondary:.10,gustSecondaryRate:.91,gustJitter:.025},
];
const dynamicCrosswind=()=>normalize({...CROSSWIND,background:"#000000",layers:CROSSWIND.layers.map((l,i)=>({...l,...gusts[i]}))});

// Three independently editable depth planes for each weather preset.
export const BUILTINS = {
  starfield:p([layer("particles",{rx:900,ry:600,count:80,opacity:.42,amplitude:.7,width:1.4,halo:.25,bloom:.12})]),
  matrix:normalize(PHOSPHOR_STORM),
  rain:dynamicCrosswind(),
  galaxy:p([layer("galaxy",{name:"Milky Way · ASCII galaxy",rx:850,ry:500,rotation:-32,tilt:65,rotationPeriod:120,armTwist:.18,armPulse:.07,armLift:.065,count:100,glyphSize:11,twinkle:.077,twinkleRate:2.2,opacity:.58,color:"#5ce185",glow:"#d191ef",halo:0,bloom:0,blur:0})],{fps:60,background:"#020503",duration:120}),
  snow:p([
    layer("snow",{name:"Distant snow",rx:860,ry:530,count:42,depth:.28,depthSpread:.15,phase:1.1,wind:.12,turbulence:.8,flakeSize:.75,twinkle:1,twinkleRate:.85,focusBlur:0,width:.85,opacity:.48,color:"#e7f4eb",glow:"#ffffff",halo:.62,haloBlur:.6,bloom:.40,blur:.7,speed:.75}),
    layer("snow",{name:"Midground snow",rx:860,ry:530,count:25,depth:.62,depthSpread:.13,phase:3.4,wind:.12,turbulence:1.1,flakeSize:1.1,twinkle:1,twinkleRate:.85,focusBlur:.05,width:1.15,opacity:.66,color:"#f6fff9",glow:"#ffffff",halo:.78,haloBlur:.85,bloom:.55,blur:1,speed:.75}),
    layer("snow",{name:"Near snow",rx:880,ry:550,count:8,depth:.95,depthSpread:.06,phase:5.2,wind:.12,turbulence:1.25,flakeSize:1.6,twinkle:1,twinkleRate:.85,focusBlur:.1,width:1.5,opacity:.80,color:"#ffffff",glow:"#ffffff",halo:.92,haloBlur:1.1,bloom:.68,blur:1.35,speed:.75})
  ],{fps:60}),
  terrain:p([layer("terrain",{name:"Perspective mountain range",x:800,y:700,rx:680,ry:490,count:22,amplitude:1.05,speed:.7,color:"#76dc85",glow:"#397e55",opacity:.43,halo:.12,bloom:.12,detailOpacity:.32,detailWidth:1})],{fps:24}),
  still:p([])
};
const read=(key,fallback)=>{try{return JSON.parse(localStorage.getItem(key))??fallback}catch{return fallback}};
const write=(key,v)=>{try{localStorage.setItem(key,JSON.stringify(v));return true}catch{return false}};
function safeLibrary(source) {
  const out=Object.create(null);
  for(const [name,data] of Object.entries(source??{}).slice(0,40)) {
    if(!validName(name))continue;
    try{out[name]=normalize(data)}catch{}
  }
  return out;
}
export const published = {...BUILTINS,...safeLibrary(library.presets)};
export const defaultName = Object.hasOwn(published,library.default) ? library.default : "starfield";
export function customPresets(){return safeLibrary(read("mateo.animations.v1",{}))}
export function allPresets(){return {...published,...customPresets()}}
export function names(){return Object.keys(allPresets())}
let sessionName;
export function currentName(){const name=sessionName??read("mateo.background.v1",defaultName);return Object.hasOwn(allPresets(),name)?name:defaultName}
export function getPreset(name){const all=allPresets();if(!Object.hasOwn(all,name))throw Error("Unknown preset: "+name);return normalize(all[name])}
export function savePreset(name,data){if(!validName(name))throw Error("Use a lowercase name (letters, digits, hyphens; max 32).");if(Object.hasOwn(published,name))throw Error("Built-in name is reserved; use a new name.");const custom=customPresets();if(!Object.hasOwn(custom,name)&&Object.keys(custom).length>=40)throw Error("Custom preset limit reached.");custom[name]=normalize(data);if(!write("mateo.animations.v1",custom))throw Error("Browser storage unavailable. Export JSON instead.");}
export function deletePreset(name){const active=currentName()===name;const custom=customPresets();delete custom[name];if(!write("mateo.animations.v1",custom))throw Error("Browser storage unavailable.");if(active)selectPreset(defaultName)}
export function selectPreset(name){if(name==="off")name="still";if(name==="reset"||name==="default")name=defaultName;const preset=getPreset(name);const stored=write("mateo.background.v1",name);sessionName=stored?undefined:name;window.dispatchEvent(new CustomEvent("mateo:background",{detail:{name,preset}}));return {name,stored}}
export function valueAt(l,k,time,duration){const keys=l.keys?.[k];if(!keys?.length)return l[k];const t=((time%duration)+duration)%duration/duration;let a=keys[0],b=keys[0];if(t<keys[0].t){a=keys.at(-1);b={...keys[0],t:keys[0].t+1};return mix(a,b,t+1)}for(let i=1;i<keys.length;i++){if(t<=keys[i].t)return mix(keys[i-1],keys[i],t)}return mix(keys.at(-1),{...keys[0],t:keys[0].t+1},t)}
function mix(a,b,t){const f=b.t===a.t?0:(t-a.t)/(b.t-a.t);const s=f*f*(3-2*f);return a.v+(b.v-a.v)*s}
