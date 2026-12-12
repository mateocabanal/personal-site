import type { Layer } from "./presets.ts";
import type { Point, ProjectPoint, Rim } from "./types.ts";
// Distinct procedural primitives. Every scene is data-driven and seekable.
// No external textures, fonts, random state, or user-provided executable code.
const TAU=Math.PI*2;
const clamp=(v: number,a: number,b: number)=>Math.max(a,Math.min(b,v));
const frac=(x: number)=>x-Math.floor(x);
const rand=(i: number)=>frac(Math.sin(i*127.1+17.7)*43758.5453123);
const point=(p: Point)=>p.map(v=>v.toFixed(1)).join(" ");
const line=(a: Point,b: Point)=>"M"+point(a)+"L"+point(b);
const poly=(v: Point[])=>"M"+v.map(point).join("L");
const polygon=(v: Point[])=>poly(v)+"Z";
const glyphs=["111101101101111","010110010010111","111001111100111","111001111001111","101101111001001","111100111001111","111100111101111","111001010010010","111101111101111","111101111001111","010101111101101","110101110101110","111100100100111","110101101101110","111100110100111","111100110100100"];
export const EXTRA_TYPES=["rain","radar","terrain","circuit","life","fractal"];
export function pattern(l: Layer,t: number,at: ProjectPoint,rim: Rim): [string,string,string]{
  const time=t*l.speed, seed=Math.floor(l.phase*1000), A=l.amplitude;
  const n=l.count, f=l.frequency, rx=l.rx, ry=l.ry;
  let d="",detail="",glow="";
  const seg=(a: Point,b: Point)=>line(at(...a),at(...b));
  const circle=(x: number,y: number,r: number)=>polygon(Array.from({length:40},(_,i)=>at(x+Math.cos(i*TAU/40)*r,y+Math.sin(i*TAU/40)*r)));
  const rect=(x: number,y: number,w: number,h: number)=>polygon([at(x,y),at(x+w,y),at(x+w,y+h),at(x,y+h)]);
  if(l.type==="rain"){
    // Pixel glyphs stream down separate columns; the trail stays deliberately dim.
    const cols=Math.min(n,32), step=2*rx/cols, size=clamp(step*.31,8,25), pitch=size*1.65;
    for(let col=0;col<cols;col++){
      const key=col+seed*37, x=-rx+(col+.5)*step, tail=3+Math.floor(rand(key+9)*f)+Math.round(l.trailGlyphs*rand(key+67));
      const travel=2*ry+tail*pitch*(l.trailGlyphs>0?2:1), speed=(42+rand(key+6)*92)*(0.6+A*.65);
      const head=-ry-tail*pitch+frac((time*speed+rand(key+5)*travel)/travel)*travel;
      for(let j=0;j<tail;j++){
        const y=head-j*pitch;if(y < -ry-size||y>ry+size)continue;
        const glyph=glyphs[Math.floor(rand(key*19+j*31+Math.floor(time*2+j*.3)*11)*glyphs.length)];
        let g="";const px=size/5,py=size/6;
        for(let row=0;row<5;row++){for(let c=0;c<3;c++)if(glyph[row*3+c]==="1"){g+=seg([x+(c-1.5)*px*1.5,y+row*py*1.5],[x+(c-1.5)*px*1.5+px*.65,y+row*py*1.5])}}
        if(j===0)d+=g;else if(j<3)glow+=g;else detail+=g;
      }
    }
  }else if(l.type==="radar"){
    // Rotating range finder with a sweep, persistent blips, rings and bearing ticks.
    const radius=Math.min(rx,ry), angle=time*.48+ l.phase, sweep=angle%TAU;
    for(let i=1;i<=f;i++)detail+=circle(0,0,radius*i/f);
    for(let i=0;i<48;i++){const a=i*TAU/48,inner=radius-(i%4===0?18:8);detail+=seg([Math.cos(a)*inner,Math.sin(a)*inner],[Math.cos(a)*radius,Math.sin(a)*radius])}
    detail+=seg([-radius,0],[radius,0])+seg([0,-radius],[0,radius]);
    d+=seg([0,0],[Math.cos(sweep)*radius,Math.sin(sweep)*radius]);
    for(let i=1;i<=16;i++){const a=sweep-i*.012*(.5+A);glow+=seg([0,0],[Math.cos(a)*radius,Math.sin(a)*radius])}
    for(let i=0;i<n;i++){const a=rand(i+seed)*TAU,rad=Math.sqrt(rand(i+seed+200))*radius*.92,x=Math.cos(a)*rad,y=Math.sin(a)*rad;const age=frac((sweep-a)/TAU);if(age<.23)d+=circle(x,y,Math.max(2,8*(1-age/.23)));else if(age<.48)detail+=seg([x-2,y],[x+2,y])}
  }else if(l.type==="terrain"){
    // Perspective projection of a forward-moving, low-poly mountain range.
    const cols=24, rows=Math.min(n,22), travel=time*.6, offset=frac(travel), first=Math.floor(travel);
    const height=(x: number,z: number)=>{const ridge=.52+.48*Math.cos(z*.64+x*.37);const side=Math.pow(Math.min(1,Math.abs(x)/8),1.5);return side*(.35+ridge*.85)*(.65+.35*Math.sin(x*.72+z*.85))*A};
    const rowsV: Point[][]=[];
    const horizon=Math.max(1,rows-1);
    for(let j=0;j<=rows;j++){
      // New ridges emerge from the same distant line. Keep one row
      // beyond the viewer so it leaves the screen before being recycled.
      const z=Math.min(horizon,j-offset), scale=1.6/(1.6+z*.7);
      const u=clamp((horizon-z)/Math.min(5,horizon),0,1);
      const relief=u*u*(3-2*u);
      const world=first+j;
      const v=Array.from({length:cols+1},(_,i)=>{
        const x=(i-cols/2)*.95;
        return at(x*rx/5*scale, -ry*.38+ry*scale*(1.36-height(x,world)*1.2*relief));
      });
      rowsV.push(v);
      const line=poly(v);
      detail+=line;
      // The brighter contours travel with their vertices across a wrap.
      if((world+1)%5===0||j===rows)d+=line;
    }
    if(rim.scene)rim.scene.terrain={rows:rowsV,first};
    for(let i=0;i<=cols;i++)detail+=poly(rowsV.map(row=>row[i]));
    glow=d;
  }else if(l.type==="circuit"){
    // Orthogonal printed-circuit routing with pulses travelling along copper traces.
    const routes=Math.min(n,28), pitch=2*ry/routes;
    for(let i=0;i<routes;i++){
      const y=-ry+(i+.5)*pitch, key=i+seed*41, dir=i%2===0?1:-1;
      const start=-rx,end=rx, a=-rx+rx*(.22+.28*rand(key)), b=rx*(.12+.48*rand(key+92)), shift=dir*pitch*(.7+rand(key+18)*1.3)*A;
      const v: Point[]=[[start,y],[a-35,y],[a,y+shift],[b,y+shift],[b+35,y],[end,y]];
      detail+=poly(v.map(p=>at(...p)))+circle(start+12,y,5)+circle(end-12,y,5);
      const lengths=v.slice(1).map((p,j)=>Math.hypot(p[0]-v[j][0],p[1]-v[j][1])), total=lengths.reduce((x,y)=>x+y,0);
      function sample(s: number): Point {s=clamp(s,0,total);let j=0;while(j<lengths.length-1&&s>lengths[j])s-=lengths[j++];const u=s/(lengths[j]||1);return [v[j][0]+(v[j+1][0]-v[j][0])*u,v[j][1]+(v[j+1][1]-v[j][1])*u]}
      const dist=frac(time*(.045+rand(key+12)*.065)*f/3+rand(key+70))*total;
      const startD=Math.max(0,dist-60),endD=Math.min(total,dist+12),pulse=Array.from({length:6},(_,j)=>at(...sample(startD+(endD-startD)*j/5)));d+=poly(pulse);glow+=poly(pulse);
      if(i%5===0)detail+=rect(a-9,y+shift-9,18,18)
    }
  }else if(l.type==="life"){
    // Toroidal Conway's Game of Life. Deterministic generations also support scrubbing.
    const cols=clamp(n,12,64), rows=Math.max(8,Math.min(48,Math.round(cols*ry/rx))), density=.07+.16*A;
    const generation=Math.floor(Math.abs(time)*f*.65), epoch=Math.floor(generation/120), step=generation%120;
    const key=cols+":"+rows+":"+density+":"+seed+":"+epoch;
    if(rim.lifeKey!==key||rim.lifeStep>step||!rim.life){
      rim.lifeKey=key;rim.lifeStep=0;rim.life=Uint8Array.from({length:cols*rows},(_,i)=>rand(i+seed*113+epoch*1717)<density?1:0);rim.dead=new Uint8Array(cols*rows);
    }
    while(rim.lifeStep<step){const prev=rim.life,next=new Uint8Array(prev.length),dead=new Uint8Array(prev.length);for(let y=0;y<rows;y++)for(let x=0;x<cols;x++){let neighbors=0;for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++)if(dx||dy)neighbors+=prev[((y+dy+rows)%rows)*cols+(x+dx+cols)%cols];const i=y*cols+x;next[i]=(neighbors===3||(prev[i]&&neighbors===2))?1:0;dead[i]=prev[i]&&!next[i]?1:0}rim.life=next;rim.dead=dead;rim.lifeStep++}
    const dx=2*rx/cols,dy=2*ry/rows,sz=Math.min(dx,dy)*.63;
    for(let y=0;y<rows;y++)for(let x=0;x<cols;x++){const i=y*cols+x;if(!rim.life[i]&&!rim.dead[i])continue;const left=-rx+(x+.5)*dx-sz/2,top=-ry+(y+.5)*dy-sz/2;const r=rect(left,top,sz,sz);if(rim.life[i])d+=r;else detail+=r}
    glow=d;
  }else if(l.type==="fractal"){
    // Recursive branching tree with independent swaying branches.
    const depth=clamp(n,2,9), root=[0,ry*.88], len=Math.min(rx,ry)*.66;
    function branch(x: number,y: number,a: number,len: number,level: number,key: number){
      const wind=.055*A*Math.sin(time*.55+level*.65+key*.17);const angle=a+wind;
      const nx=x+Math.sin(angle)*len,ny=y-Math.cos(angle)*len;
      const path=seg([x,y],[nx,ny]);if(level>=depth-2)d+=path;else detail+=path;
      if(level>=depth)return;
      const spread=.20+f*.055, scale=.67+rand(key+seed)*.10;
      branch(nx,ny,angle-spread*(.8+.3*rand(key+7)),len*scale,level+1,key*2+1);
      branch(nx,ny,angle+spread*(.8+.3*rand(key+8)),len*scale,level+1,key*2+2);
    }
    branch(root[0],root[1],0,len,1,1);glow=d;
  }
  return [d,glow||d,detail];
}
