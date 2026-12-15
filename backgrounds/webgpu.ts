import type { SpriteSurface } from "./types.ts";
interface GPUState {
  device: GPUDevice; format: GPUTextureFormat; listeners: Set<()=>void>;
  lost: boolean; pipeline: GPURenderPipeline; sampler: GPUSampler;
}
interface AtlasPage { texture: GPUTexture; x:number; y:number; row:number; bind:GPUBindGroup; }
interface AtlasRegion { page:AtlasPage; u:number; v:number; uw:number; vh:number; }
export interface GPUSurface extends SpriteSurface {
  present():void; dispose():void; readonly instances:number; readonly atlasPages:number;
}
// WebGPU sprite batching for the existing cached ASCII glyphs.
// A shared device and pipeline are acquired lazily. The CPU only determines
// glyph positions/characters; the GPU draws premultiplied, cached sprites.
let shared: Promise<GPUState|null> | undefined;
const shader = `
struct VertexOut {
  @builtin(position) position: vec4f,
  @location(0) uv: vec2f,
  @location(1) opacity: f32,
}
@vertex
fn vs(@builtin(vertex_index) vertex: u32,
      @location(0) rect: vec4f,
      @location(1) region: vec4f,
      @location(2) opacity: f32) -> VertexOut {
  let corners = array<vec2f, 6>(
    vec2f(0.0,0.0), vec2f(1.0,0.0), vec2f(0.0,1.0),
    vec2f(0.0,1.0), vec2f(1.0,0.0), vec2f(1.0,1.0));
  let p = corners[vertex];
  var output: VertexOut;
  output.position = vec4f(rect.xy + p * rect.zw, 0.0, 1.0);
  output.uv = region.xy + p * region.zw;
  output.opacity = opacity;
  return output;
}
@group(0) @binding(0) var atlas: texture_2d<f32>;
@group(0) @binding(1) var linearSampler: sampler;
@fragment
fn fs(input: VertexOut) -> @location(0) vec4f {
  return textureSample(atlas, linearSampler, input.uv) * input.opacity;
}
`;

async function initialize(){
  const gpu=navigator.gpu;
  if(!gpu)return null;
  const adapter=await gpu.requestAdapter({powerPreference:"low-power"});
  if(!adapter)return null;
  const device=await adapter.requestDevice();
  const state = {device,format:gpu.getPreferredCanvasFormat(),listeners:new Set<()=>void>(),lost:false} as GPUState;
  const fail=()=>{
    if(state.lost)return;
    state.lost=true;
    for(const listener of [...state.listeners])listener();
    state.listeners.clear();
  };
  device.lost.then(fail);
  device.addEventListener("uncapturederror",event=>{
    // An unusable device should never blank the site's background.
    event.preventDefault();
    console.warn("WebGPU weather device error; using Canvas2D.",event.error);
    fail();
  });
  try{
    const module=device.createShaderModule({code:shader});
    const info=await module.getCompilationInfo();
    const errors=info.messages.filter(m=>m.type==="error");
    if(errors.length)throw Error(errors.map(m=>m.message).join("; "));
    state.pipeline=await device.createRenderPipelineAsync({
      layout:"auto",
      vertex:{module,entryPoint:"vs",buffers:[{
        arrayStride:36,stepMode:"instance",attributes:[
          {shaderLocation:0,offset:0,format:"float32x4"},
          {shaderLocation:1,offset:16,format:"float32x4"},
          {shaderLocation:2,offset:32,format:"float32"}
        ]
      }]},
      fragment:{module,entryPoint:"fs",targets:[{format:state.format,blend:{
        color:{srcFactor:"one",dstFactor:"one-minus-src-alpha",operation:"add"},
        alpha:{srcFactor:"one",dstFactor:"one-minus-src-alpha",operation:"add"}
      }}]},
      primitive:{topology:"triangle-list"}
    });
    state.sampler=device.createSampler({magFilter:"linear",minFilter:"linear",addressModeU:"clamp-to-edge",addressModeV:"clamp-to-edge"});
    if(state.lost){device.destroy();return null}
    return state;
  }catch(error){
    console.warn("WebGPU weather initialization failed; using Canvas2D.",error);
    device.destroy();
    return null;
  }
}
export function acquireGPU(){
  if(!shared)shared=initialize().catch(()=>null);
  return shared;
}

export function createGPUSurface(canvas: HTMLCanvasElement,state: GPUState,onFailure: ()=>void): GPUSurface{
  if(!state||state.lost)throw Error("WebGPU device unavailable");
  const {device,pipeline,sampler,format}=state;
  const context=canvas.getContext("webgpu");
  if(!context)throw Error("WebGPU canvas unavailable");
  context.configure({device,format,alphaMode:"premultiplied"});
  const atlasSize=Math.min(2048,device.limits.maxTextureDimension2D);
  const pages: AtlasPage[]=[];
  let sprites=new WeakMap<HTMLCanvasElement,AtlasRegion>(),data=new Float32Array(4096*9),buffer: GPUBuffer|null=null,bufferBytes=0;
  // Dimensions are stable throughout a frame. Most sprites in a row share
  // an atlas region, so avoid DOM reads and lookups for every water dot.
  let scaleX=0,scaleY=0,previous: HTMLCanvasElement|undefined,previousRegion: AtlasRegion;
  let count=0,batches: {page:AtlasPage;start:number;count:number}[]=[],failure: unknown=null,disposed=false;
  const fail=()=>{if(!disposed)onFailure()};
  state.listeners.add(fail);

  function newPage(){
    // A normal preset fits comfortably into a single page. Bound atlas
    // memory for arbitrary custom presets, then gracefully use Canvas2D.
    if(pages.length>=3)throw Error("WebGPU sprite atlas capacity exceeded");
    const texture=device.createTexture({
      size:[atlasSize,atlasSize,1],format:"rgba8unorm",
      usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST|GPUTextureUsage.RENDER_ATTACHMENT
    });
    const page={texture,x:1,y:1,row:0,bind:device.createBindGroup({
      layout:pipeline.getBindGroupLayout(0),
      entries:[{binding:0,resource:texture.createView()},{binding:1,resource:sampler}]
    })};
    pages.push(page);
    return page;
  }
  function region(sprite: HTMLCanvasElement){
    const cached=sprites.get(sprite);
    if(cached)return cached;
    const w=sprite.width,h=sprite.height;
    if(w+2>atlasSize||h+2>atlasSize)throw Error("Sprite exceeds WebGPU atlas limits");
    let page=pages.at(-1)??newPage();
    if(page.x+w+1>atlasSize){page.x=1;page.y+=page.row;page.row=0}
    if(page.y+h+1>atlasSize)page=newPage();
    const x=page.x,y=page.y;
    // Canvas sprites are uploaded only once; alpha is premultiplied so
    // linear sampling and blended overlaps cannot produce dark outlines.
    device.queue.copyExternalImageToTexture(
      {source:sprite},
      {texture:page.texture,origin:[x,y,0],premultipliedAlpha:true},
      [w,h,1]
    );
    const result={page,u:x/atlasSize,v:y/atlasSize,uw:w/atlasSize,vh:h/atlasSize};
    page.x+=w+2;page.row=Math.max(page.row,h+2);
    sprites.set(sprite,result);
    return result;
  }
  const surface: GPUSurface={
    globalAlpha:1,
    clearRect(){
      count=0;batches=[];failure=null;surface.globalAlpha=1;
      scaleX=2/canvas.width;
      scaleY=2/canvas.height;
    },
    drawImage(sprite: HTMLCanvasElement,x: number,y: number,w=sprite.width,h=sprite.height,dx?: number,dy?: number,dw?: number,dh?: number){
      if(failure||disposed)return;
      try{
        const opacity=surface.globalAlpha;
        if(opacity<=0||w<=0||h<=0)return;
        if(count>=131072)throw Error("WebGPU instance budget exceeded");
        if(sprite!==previous){
          previousRegion=region(sprite);
          previous=sprite;
        }
        const r=previousRegion;
        if((count+1)*9>data.length){const next=new Float32Array(data.length*2);next.set(data);data=next}
        const i=count*9;
        data[i]=(dx??x)*scaleX-1;data[i+1]=1-(dy??y)*scaleY;data[i+2]=(dw??w)*scaleX;data[i+3]=-(dh??h)*scaleY;
        // Match Canvas2D's nine-argument drawImage for a cell in a glyph strip.
        if(dx!==undefined){
          data[i+4]=r.u+x/atlasSize;data[i+5]=r.v+y/atlasSize;data[i+6]=w/atlasSize;data[i+7]=h/atlasSize;
        }else{
          data[i+4]=r.u;data[i+5]=r.v;data[i+6]=r.uw;data[i+7]=r.vh;
        }
        data[i+8]=opacity;
        // Preserve painter order across atlas pages. Usually this is one draw.
        const last=batches[batches.length-1];
        if(last&&last.page===r.page)last.count++;
        else batches.push({page:r.page,start:count,count:1});
        count++;
      }catch(error){failure=error}
    },
    present(){
      if(failure)throw failure;
      if(disposed||state.lost)throw Error("WebGPU surface unavailable");
      if(!canvas.width||!canvas.height)return;
      if(count){
        const bytes=count*36;
        if(bytes>bufferBytes){
          buffer?.destroy();
          bufferBytes=Math.max(65536,2**Math.ceil(Math.log2(bytes)));
          buffer=device.createBuffer({size:bufferBytes,usage:GPUBufferUsage.VERTEX|GPUBufferUsage.COPY_DST});
        }
        device.queue.writeBuffer(buffer!,0,data.subarray(0,count*9));
      }
      const encoder=device.createCommandEncoder();
      const pass=encoder.beginRenderPass({colorAttachments:[{
        view:context.getCurrentTexture().createView(),
        clearValue:{r:0,g:0,b:0,a:0},loadOp:"clear",storeOp:"store"
      }]});
      if(count){
        pass.setPipeline(pipeline);pass.setVertexBuffer(0,buffer);
        for(const batch of batches){pass.setBindGroup(0,batch.page.bind);pass.draw(6,batch.count,0,batch.start)}
      }
      pass.end();device.queue.submit([encoder.finish()]);
    },
    dispose(){
      if(disposed)return;
      disposed=true;state.listeners.delete(fail);
      previous=undefined;
      context.unconfigure();
      buffer?.destroy();
      for(const page of pages)page.texture.destroy();
      pages.length=0;sprites=new WeakMap();batches=[];
    },
    get instances(){return count},
    get atlasPages(){return pages.length}
  };
  return surface;
}
