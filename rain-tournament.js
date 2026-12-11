import {CONTENDERS,MATCHES,standings} from "./rain-tournament-data.js";
import {createRenderer} from "./animation-engine.js";
import {savePreset,selectPreset,allPresets} from "./animation-presets.js";
const $=id=>document.getElementById(id);
const byId=Object.fromEntries(CONTENDERS.map(c=>[c.id,c]));
const key="mateo.rain-tournament.v1";
function restore(){
  try{
    const raw=JSON.parse(localStorage.getItem(key)||"{}");
    const valid={};
    for(const m of MATCHES){const vote=raw[m.id];if(vote==="draw"||vote===m.a||vote===m.b)valid[m.id]=vote}
    return valid;
  }catch{return {}}
}
let votes=restore(),renderers=[],match,mode="compare",playing=true,overlay=true;
const count=()=>Object.keys(votes).length;
function persist(){try{localStorage.setItem(key,JSON.stringify(votes));return true}catch{return false}}
function status(text){$("rain-status").textContent=text}
function stop(){for(const r of renderers)r.destroy();renderers=[]}
function view(next){
  mode=next;
  $("pair").dataset.mode=mode;
  for(const [id,value] of [["compare","compare"],["view-A","A"],["view-B","B"]])$(id).setAttribute("aria-pressed",String(value===mode));
  renderers.forEach((r,i)=>r.play(playing&&(mode==="compare"||mode===(i===0?"A":"B"))));
}
function rows(){
  const body=$("results-body");body.replaceChildren();
  const sorted=standings(votes),leaders=sorted.filter(r=>r.rank===1);
  $("winner").textContent=leaders.length===1?byId[leaders[0].id].name+" wins with "+leaders[0].points+" points.":"Tied for first: "+leaders.map(r=>byId[r.id].name).join(", ")+".";
  for(const row of sorted){
    const c=byId[row.id],tr=document.createElement("tr"),td=document.createElement("td");
    const name=document.createElement("div");name.className="rain-result-name";name.textContent=row.rank+". "+c.name;
    const detail=document.createElement("div");detail.className="rain-result-detail";detail.textContent=c.description;
    td.append(name,detail);tr.append(td);
    for(const v of [row.wins,row.draws,row.losses,row.points]){const cell=document.createElement("td");cell.textContent=String(v);tr.append(cell)}
    const action=document.createElement("td"),button=document.createElement("button");button.type="button";button.textContent="Use";
    button.setAttribute("aria-label","Use "+c.name+" on site");
    button.onclick=()=>{
      try{
        let n="rain-"+c.id,existing=allPresets(),suffix=2;
        while(Object.hasOwn(existing,n))n="rain-"+c.id+"-"+suffix++;
        savePreset(n,c.preset);
        const selected=selectPreset(n);
        if(!selected.stored)throw Error("Preset saved, but could not persist selection.");
        status("Applied "+c.name+" as "+n+". Open the terminal or Animation Studio to see it.");
      }catch(error){status(error.message)}
    };
    action.append(button);tr.append(action);body.append(tr);
  }
}
function show(){
  stop();
  match=MATCHES.find(m=>!Object.hasOwn(votes,m.id));
  $("match-progress").value=count();$("progress-label").textContent=count()+" / "+MATCHES.length+" votes";
  $("undo-vote").disabled=count()===0;$("undo-final").disabled=count()===0;
  $("match-area").style.display=match?"":"none";$("results-area").style.display=match?"none":"";
  if(!match){$("match-label").textContent="Tournament complete";$("match-caption").textContent="Names revealed. Compare your final standings below.";rows();return}
  $("match-label").textContent="Round "+match.round+" of 5 · Match "+(count()+1)+" of "+MATCHES.length;
  $("match-caption").textContent="Judge both live animations. Names are hidden until the tournament ends.";
  playing=true;$("pause").textContent="Pause";
  $("pair").dataset.mode="compare";
  renderers=[createRenderer($("scene-A"),byId[match.a].preset,{preview:true}),createRenderer($("scene-B"),byId[match.b].preset,{preview:true})];
  view("compare");
}
function vote(value){
  if(!match)return;
  votes[match.id]=value==="draw"?"draw":value==="A"?match.a:match.b;
  const stored=persist();show();status(stored?"Vote saved.":"Vote saved for this session only (storage unavailable).");
}
function undo(){
  const last=[...MATCHES].reverse().find(m=>Object.hasOwn(votes,m.id));if(!last)return;
  delete votes[last.id];persist();show();status("Last vote undone.");
}
$("vote-A").onclick=()=>vote("A");$("vote-B").onclick=()=>vote("B");$("draw-vote").onclick=()=>vote("draw");
$("undo-vote").onclick=undo;$("undo-final").onclick=undo;
$("compare").onclick=()=>view("compare");
for(const side of ["A","B"]){$("view-"+side).onclick=()=>view(side);$("solo-"+side).onclick=()=>view(mode===side?"compare":side)}
$("overlay-toggle").onclick=()=>{overlay=!overlay;$("pair").dataset.overlay=overlay?"on":"off";$("overlay-toggle").setAttribute("aria-pressed",String(overlay));$("overlay-toggle").textContent="Terminal "+(overlay?"on":"off")};
$("pause").onclick=()=>{playing=!playing;$("pause").textContent=playing?"Pause":"Play";view(mode)};
$("replay").onclick=()=>{for(const r of renderers)r.seek(0)};
$("reset-votes").onclick=()=>{if(count()&&!confirm("Clear all rain tournament votes and start again?"))return;votes={};persist();show();status("Tournament restarted.")};
$("export-results").onclick=()=>{
  const results={version:1,contenders:CONTENDERS.map(({id,name,description})=>({id,name,description})),votes,standings:standings(votes)};
  const url=URL.createObjectURL(new Blob([JSON.stringify(results,null,2)],{type:"application/json"}));
  const a=document.createElement("a");a.href=url;a.download="rain-tournament-results.json";document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
};
show();
