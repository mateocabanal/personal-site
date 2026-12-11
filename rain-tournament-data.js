import { COLD_WINDOW, CROSSWIND, PHOSPHOR_STORM, layer, normalize } from "./animation-presets.js";
const scene=(layers,background="#030608")=>normalize({version:1,fps:60,background,layers,duration:30});
const rain=(name,props)=>layer("rain3d",{name,rx:900,ry:560,wind:0,turbulence:0,focusBlur:0,twinkle:1,twinkleRate:2.7,halo:.12,bloom:.08,trailOpacity:.8,...props});
const glass=(name,props)=>layer("glass",{name,rx:880,ry:560,mist:0,beads:.8,beadSize:6,runoff:.25,trailLength:100,opacity:.6,halo:.25,haloBlur:1.4,bloom:.12,blur:1.5,focusBlur:.1,color:"#c1dce3",glow:"#d4e9ee",...props});
export const CONTENDERS=[
  {id:"window",name:"Cold window",description:"Original baseline: cool vertical ASCII rain, very faint mist and beads on the pane.",preset:normalize(COLD_WINDOW)},
  {id:"drizzle",name:"Quiet drizzle",description:"Fine, abundant, slow-falling characters; short delicate tails and a few larger drops.",preset:scene([
    rain("Fine distant drizzle",{count:138,depth:.24,depthSpread:.14,phase:.25,glyphSize:8,trailLength:85,width:.75,opacity:.28,blur:1.8,speed:.45,color:"#99b9bf",glow:"#739da4"}),
    rain("Nearby drizzle",{count:55,depth:.57,depthSpread:.16,phase:2.2,glyphSize:11,trailLength:115,width:1,opacity:.42,blur:2.7,speed:.47,color:"#c5dadd",glow:"#9abcc5"}),
    glass("Tiny droplets",{count:46,phase:4.2,beadSize:4,runoff:.10,opacity:.4})
  ])},
  {id:"downpour",name:"Heavy downpour",description:"Dense silver shafts, fast close drops and long dissolving character trails.",preset:scene([
    rain("Rain curtain",{count:125,depth:.30,depthSpread:.18,phase:1.1,glyphSize:12,trailLength:310,opacity:.25,blur:3,speed:1.25,color:"#7e9ba8",glow:"#648997"}),
    rain("Heavy mid rain",{count:80,depth:.63,depthSpread:.16,phase:2.5,glyphSize:17,trailLength:365,opacity:.5,blur:4.5,speed:1.48,color:"#bfd0da",glow:"#91b3c1"}),
    rain("Near bursts",{count:34,depth:.94,depthSpread:.06,phase:4.4,glyphSize:23,trailLength:400,opacity:.66,blur:6,width:1.8,speed:1.65,color:"#e2eff5",glow:"#a9d1df"}),
  ],"#020406")},
  {id:"crosswind",name:"Wind against the pane",description:"Wind-driven diagonal ASCII cells, fast close drops and a calmer distant sheet; each path remains straight.",preset:normalize(CROSSWIND)},
  {id:"glass",name:"Condensation",description:"Focus on wet glass: lingering droplets and slowly descending rivulets, with gentle rain behind.",preset:scene([
    glass("Very faint chilled glass",{count:1,phase:5.1,mist:.08,beads:0,opacity:.7,glow:"#91a8b6"}),
    rain("Distant shower",{count:70,depth:.35,depthSpread:.15,phase:1.8,glyphSize:13,trailLength:185,opacity:.22,blur:3.4,speed:.58,color:"#91b2be",glow:"#759ba9"}),
    glass("Condensation beads",{count:104,phase:2.1,beadSize:5,beads:.88,runoff:.13,opacity:.57,focusBlur:.1}),
    glass("Slow glass rivulets",{count:20,phase:4.8,beadSize:10,runoff:1,trailLength:190,opacity:.75,beads:.95,width:1.4,halo:.55,haloBlur:2,bloom:.18,blur:2,focusBlur:.05,color:"#e5f3f7",glow:"#b7d8e4",speed:1.15})
  ],"#030608")},
  {id:"phosphor",name:"Phosphor storm",description:"Classic green CRT rain: sparse, long, brightly cycling ASCII streaks against black, without window fog.",preset:normalize(PHOSPHOR_STORM)}
];
// Fixed circle-method schedule: every pair appears once, with no repeated
// contender in any round. Swap sides by round and pair to avoid a fixed bias.
export function schedule(ids){
  if(ids.length<2||ids.length%2)throw Error("An even number of contenders is required.");
  const ring=[...ids],matches=[];
  for(let round=0;round<ids.length-1;round++){
    for(let i=0;i<ring.length/2;i++){
      const pair=[ring[i],ring[ring.length-1-i]];
      if((round+i)%2)pair.reverse();
      matches.push({round:round+1,a:pair[0],b:pair[1],id:[...pair].sort().join(":")});
    }
    ring.splice(1,0,ring.pop());
  }
  return matches;
}
export const MATCHES=schedule(CONTENDERS.map(c=>c.id));
export function standings(votes){
  const rows=Object.fromEntries(CONTENDERS.map(c=>[c.id,{id:c.id,played:0,wins:0,draws:0,losses:0,points:0}]));
  for(const m of MATCHES){
    const vote=votes[m.id];if(vote!=="draw"&&vote!==m.a&&vote!==m.b)continue;
    const a=rows[m.a],b=rows[m.b];a.played++;b.played++;
    if(vote==="draw"){a.draws++;b.draws++;a.points+=.5;b.points+=.5}
    else{const w=rows[vote],loser=vote===m.a?b:a;w.wins++;w.points++;loser.losses++}
  }
  const sorted=Object.values(rows).sort((a,b)=>b.points-a.points||b.wins-a.wins||a.id.localeCompare(b.id));
  let rank=0;
  return sorted.map((row,i)=>{if(!i||row.points!==sorted[i-1].points||row.wins!==sorted[i-1].wins)rank=i+1;return {...row,rank}});
}
