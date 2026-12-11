// Seeded 3D ASCII galaxy. Uses the shared Canvas2D / WebGPU sprite surface.
// The animation clock belongs to animation-engine.js: seeking, pausing and
// reduced-motion handling are identical to the other site backgrounds.
const TAU=Math.PI*2;
const clamp=(v,min,max)=>Math.min(max,Math.max(min,v));
const GLYPHS=[".,`'",".,:+",",:;+","*+xo","*xo%","o%#&","%#@M"];
const hash=x=>{x=Math.imul(x^(x>>>16),0x45d9f3b);x=Math.imul(x^(x>>>16),0x45d9f3b);return(x^(x>>>16))>>>0};
const DEFAULT_GREEN=["#45ab63","#5ce185","#85ffa3","#c2ffcc"];
const DEFAULT_LAVENDER=["#ab70d4","#d191ef","#f7b8ed","#efdbff"];

export function galaxyParticles(count=25000,seed=42){
  const rnd=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296};
  const normal=()=>Math.sqrt(-2*Math.log(Math.max(1e-8,rnd())))*Math.cos(TAU*rnd());
  const stars=new Float32Array(count*5),arms=new Float32Array(count*3);
  for(let i=0;i<count;i++){
    const k=i*5,kind=rnd();let x,y,z,r,light,accent;
    if(kind<.12){
      x=normal()*.135;y=normal()*.135;z=normal()*.068;
      light=.26+.66*rnd()**2;accent=rnd()<.075;
    }else if(kind<.83){
      r=.07+.97*rnd()**.86;
      const arm=Math.floor(rnd()*4),a=arm*Math.PI/2+2.52*Math.log(r+.09)+normal()*(.10+.20*r);
      x=r*Math.cos(a);y=r*Math.sin(a);z=normal()*(.016+.026*(1-Math.min(1,r)));
      light=(.11+.55*rnd()**2)*(.55+.65*Math.exp(-1.8*r));
      accent=rnd()<(arm%2===1?.62:.05)*(r>.18?1:.25);
    }else{
      r=rnd()**.68*1.12;const a=TAU*rnd();
      x=r*Math.cos(a);y=r*Math.sin(a);z=normal()*(.025+.024*(1-Math.min(1,r)));
      light=(.04+.31*rnd()**3)*(.65+.5*Math.exp(-2*r));accent=rnd()<.13;
    }
    stars[k]=x;stars[k+1]=y;stars[k+2]=z;stars[k+3]=light;stars[k+4]=accent?1:0;
    // Only the disk reacts strongly; keep the stellar bulge coherent.
    // Precompute spatial phase so the arm wave travels smoothly along it.
    const radius=Math.hypot(x,y),a=Math.atan2(y,x),phase=radius*7.0-2*a;
    const weight=kind<.12?0:(kind<.83?1:.18)*clamp((radius-.10)/.75,0,1);
    arms[i*3]=weight;arms[i*3+1]=Math.sin(phase);arms[i*3+2]=Math.cos(phase);
  }
  const field=Array.from({length:780},()=>[rnd(),rnd(),.04+.36*rnd()**3,rnd()<.22]);
  return {stars,field,arms};
}
function palette(color,defaults){
  if(color.toLowerCase()===defaults[1])return defaults;
  const rgb=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16));
  const mix=(f,target)=>"#"+rgb.map(v=>Math.round(v+(target-v)*f).toString(16).padStart(2,"0")).join("");
  return [mix(.24,0),color,mix(.22,255),mix(.65,255)];
}
function sprite(ch,color){
  const canvas=document.createElement("canvas");
  canvas.width=24;canvas.height=36;
  const ctx=canvas.getContext("2d");
  ctx.font="29px monospace";ctx.textAlign="center";ctx.textBaseline="middle";
  ctx.fillStyle=color;ctx.fillText(ch,12,19);
  return canvas;
}
export function createGalaxyLayer(initial){
  let seedKey="",stars,field,arms,cols=0,rows=0,lum,pink;
  let colorKey="",colors,cache=new Map();
  function draw(ctx,l,t,{width,height,dpr}){
    const key=l.count+":"+l.phase;
    if(key!==seedKey){
      ({stars,field,arms}=galaxyParticles(Math.round(l.count)*250,42+Math.round(l.phase*1000)));
      seedKey=key;
    }
    const nextColors=l.color+":"+l.glow;
    if(colorKey!==nextColors){
      colors=[palette(l.color,DEFAULT_GREEN),palette(l.glow,DEFAULT_LAVENDER)];
      cache.clear();colorKey=nextColors;
    }
    // Keep grid density independent of device pixel ratio and preserve
    // the reference's aspect ratio on both desktop and mobile.
    const w=width/dpr,h=height/dpr;
    const ch=Math.max(4,Math.min(l.glyphSize,w<450?8:l.glyphSize)),cw=ch*.61;
    const c=Math.ceil(w/cw),r=Math.ceil(h/ch);
    if(c!==cols||r!==rows){cols=c;rows=r;lum=new Float32Array(c*r);pink=new Float32Array(c*r)}
    lum.fill(0);pink.fill(0);
    const add=(x,y,value,accent)=>{
      const ix=Math.floor(x/cw),iy=Math.floor(y/ch);
      if(ix<0||ix>=cols||iy<0||iy>=rows)return;
      const i=iy*cols+ix;lum[i]+=value;if(accent)pink[i]+=value;
    };
    // Rotate the actual 3D disk about its local X axis. Open toward a
    // face-on view first, rather than immediately collapsing edge-on.
    const time=t*l.speed,turn=time*TAU/l.rotationPeriod;
    const pitch=l.tilt*Math.PI/180-turn;
    const roll=l.rotation*Math.PI/180,cp=Math.cos(pitch),sp=Math.sin(pitch),cr=Math.cos(roll),sr=Math.sin(roll);
    const spin=time*.003,cs=Math.cos(spin),ss=Math.sin(spin);
    // Three traveling waves per axial revolution, coupled to the roll.
    const waveSin=Math.sin(turn*3),waveCos=Math.cos(turn*3);
    const react=.55+.45*Math.abs(sp);
    const scale=Math.min(w*.475*l.rx/850,h*.74*l.ry/500);
    const cx=w*l.x/1600,cy=h*l.y/1000;
    const density=Math.max(.36,Math.min(1.65,(scale/480)**2));
    for(const s of field)add(s[0]*w,s[1]*h,s[2],s[3]);
    for(let k=0,j=0;k<stars.length;k+=5,j+=3){
      let x=stars[k]*cs-stars[k+1]*ss,y=stars[k]*ss+stars[k+1]*cs,z=stars[k+2];
      const weight=arms[j]*react;
      if(weight>0){
        const wave=arms[j+1]*waveCos+arms[j+2]*waveSin;
        const lag=arms[j+2]*waveCos-arms[j+1]*waveSin;
        const twist=l.armTwist*weight*wave,pulse=1+l.armPulse*weight*lag;
        const c=Math.cos(twist)*pulse,s=Math.sin(twist)*pulse;
        const xx=x*c-y*s; y=x*s+y*c; x=xx;
        z+=l.armLift*weight*wave;
      }
      const yp=y*cp-z*sp,depth=y*sp+z*cp,p=1/(1+.13*depth);
      add(cx+(x*cr-yp*sr)*scale*p,cy+(x*sr+yp*cr)*scale*p,stars[k+3]*density*(1-.12*depth),stars[k+4]>.5);
    }
    const tick=Math.floor(time*l.twinkleRate);
    for(let i=0;i<lum.length;i++){
      if(lum[i]<.025)continue;
      const v=1-Math.exp(-lum[i]*.9),n=hash(i+129);
      const sparkle=n%100<l.twinkle*100;
      const group=GLYPHS[Math.min(6,Math.floor(v*7.25))];
      const glyph=group[hash(i+129+(sparkle?tick*7919:0))%group.length];
      const color=colors[pink[i]/lum[i]>.43?1:0][Math.min(3,Math.floor(v*4.25))];
      const id=glyph+color;let image=cache.get(id);
      if(!image){image=sprite(glyph,color);cache.set(id,image)}
      ctx.globalAlpha=clamp((.08+v*.78)*l.opacity*(sparkle?.82+.18*Math.sin(time*2.3+n):1),0,1);
      ctx.drawImage(image,(i%cols)*cw*dpr,Math.floor(i/cols)*ch*dpr,cw*dpr,ch*dpr);
    }
    ctx.globalAlpha=1;
  }
  return {draw};
}
