import { createRenderer } from "./animation-engine.js";
import { currentName,getPreset } from "./animation-presets.js";
const host=document.querySelector(".crt-aura");
if(host){
  const renderer=createRenderer(host,getPreset(currentName()));
  window.addEventListener("mateo:background",event=>renderer.set(event.detail.preset,{restart:true}));
  window.addEventListener("storage",event=>{if(event.key==="mateo.background.v1"||event.key==="mateo.animations.v1")renderer.set(getPreset(currentName()),{restart:true})});
}
