import type { AsciiPresenter, Grid } from "./ascii.ts";

// The only GPU presentation path: draw one native-resolution glyph per
// classified cell, then add a color-preserving halo behind the sharp core.
const vertex = `
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  let p = array<vec2f,3>(vec2f(-1,-1),vec2f(3,-1),vec2f(-1,3));
  return vec4f(p[i],0,1);
}`;
const glyphShader =
  vertex +
  `
struct Grid { cell: vec2u, size: vec2u };
@group(0) @binding(0) var cells: texture_2d<f32>;
@group(0) @binding(1) var atlas: texture_2d<f32>;
@group(0) @binding(2) var<uniform> grid: Grid;
@fragment fn fs(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let p = vec2u(pos.xy);
  let cell = textureLoad(cells,vec2i(p/grid.cell),0);
  let glyph = u32(round(cell.a*255.0));
  let uv = p % grid.cell + vec2u(glyph*grid.cell.x,0);
  let mask = textureLoad(atlas,vec2i(uv),0).a;
  return vec4f(cell.rgb,max(max(cell.r,cell.g),cell.b))*mask;
}`;
// Keep the native core intact. Blur horizontally into a half-size texture,
// then filter it vertically while composing. A ring of widely spaced taps
// on the full-resolution core produces visible copies of letters at 2x.
const blur =
  vertex +
  `
struct Look { size: vec2f, radius: f32, strength: f32 };
@group(0) @binding(0) var inputImage: texture_2d<f32>;
@group(0) @binding(1) var linear: sampler;
@group(0) @binding(2) var<uniform> look: Look;
fn gaussian(uv: vec2f, axis: vec2f) -> vec4f {
  let sigma = max(look.radius, 0.01);
  let stride = max(2.0, sigma * 0.25);
  var total = textureSampleLevel(inputImage,linear,uv,0);
  var weights = 1.0;
  for (var i = 1.0; i <= 10.0 && i*stride <= 2.5*sigma; i += 1.0) {
    let d = i*stride;
    let weight = exp(-0.5*d*d/(sigma*sigma));
    let offset = axis*d/look.size;
    total += weight*(textureSampleLevel(inputImage,linear,uv-offset,0)
                    +textureSampleLevel(inputImage,linear,uv+offset,0));
    weights += 2.0*weight;
  }
  return total/weights;
}`;
const horizontalShader =
  blur +
  `
@fragment fn fs(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  return gaussian(pos.xy/ceil(look.size*.5),vec2f(1,0));
}`;
const glowShader =
  blur +
  `
@group(0) @binding(3) var core: texture_2d<f32>;
@fragment fn fs(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let sharp = textureLoad(core,vec2i(pos.xy),0);
  if (look.strength == 0.0) { return sharp; }
  let halo = gaussian(pos.xy/look.size,vec2f(0,1))*look.strength;
  return sharp+halo*(1.0-sharp.a);
}`;
interface State {
  device: GPUDevice;
  format: GPUTextureFormat;
  glyphs: GPURenderPipeline;
  horizontal: GPURenderPipeline;
  glow: GPURenderPipeline;
  sampler: GPUSampler;
  listeners: Set<() => void>;
  lost: boolean;
}
let shared: Promise<State | null> | undefined;
async function initialize(): Promise<State | null> {
  const adapter = await navigator.gpu?.requestAdapter({ powerPreference: "low-power" });
  if (!adapter) return null;
  const device = await adapter.requestDevice();
  try {
    const format = navigator.gpu.getPreferredCanvasFormat();
    const pipeline = async (code: string, target: GPUTextureFormat) => {
      const module = device.createShaderModule({ code });
      const errors = (await module.getCompilationInfo()).messages.filter((m) => m.type === "error");
      if (errors.length) throw Error(errors.map((e) => e.message).join("; "));
      return device.createRenderPipelineAsync({
        layout: "auto",
        vertex: { module, entryPoint: "vs" },
        fragment: { module, entryPoint: "fs", targets: [{ format: target }] },
        primitive: { topology: "triangle-list" },
      });
    };
    const [glyphs, horizontal, glow] = await Promise.all([
      pipeline(glyphShader, "rgba8unorm"),
      pipeline(horizontalShader, "rgba8unorm"),
      pipeline(glowShader, format),
    ]);
    const state: State = {
      device,
      format,
      glyphs,
      horizontal,
      glow,
      sampler: device.createSampler({
        magFilter: "linear",
        minFilter: "linear",
        addressModeU: "clamp-to-edge",
        addressModeV: "clamp-to-edge",
      }),
      listeners: new Set(),
      lost: false,
    };
    const fail = () => {
      if (state.lost) return;
      state.lost = true;
      for (const listener of [...state.listeners]) listener();
      state.listeners.clear();
      shared = undefined;
    };
    void device.lost.then(fail);
    device.addEventListener("uncapturederror", (event) => {
      event.preventDefault();
      console.warn("ASCII WebGPU error", event.error);
      fail();
    });
    return state;
  } catch (error) {
    device.destroy();
    throw error;
  }
}
export function acquireAsciiGPU() {
  return (shared ??= initialize().catch((error) => {
    console.warn("ASCII WebGPU unavailable", error);
    return null;
  }));
}

export function createAsciiGPU(canvas: HTMLCanvasElement, state: State, onFailure: () => void): AsciiPresenter {
  if (state.lost) throw Error("ASCII GPU device lost");
  const { device, format, glyphs, horizontal, glow, sampler } = state;
  const context = canvas.getContext("webgpu");
  if (!context) throw Error("No WebGPU canvas context");
  context.configure({ device, format, alphaMode: "premultiplied" });
  const gridUniform = device.createBuffer({
    size: 16,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  });
  const lookUniform = device.createBuffer({
    size: 16,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  });
  let grid: Grid,
    cellTexture: GPUTexture | undefined,
    atlasTexture: GPUTexture | undefined,
    core: GPUTexture | undefined;
  let intermediate: GPUTexture | undefined;
  let glyphBind: GPUBindGroup,
    horizontalBind: GPUBindGroup,
    glowBind: GPUBindGroup,
    disposed = false;
  const fail = () => {
    if (!disposed) onFailure();
  };
  state.listeners.add(fail);
  function freeTextures() {
    cellTexture?.destroy();
    atlasTexture?.destroy();
    core?.destroy();
    intermediate?.destroy();
  }
  const params = new Float32Array(4);
  function draw(
    encoder: GPUCommandEncoder,
    view: GPUTextureView,
    pipeline: GPURenderPipeline,
    bind: GPUBindGroup,
  ) {
    const pass = encoder.beginRenderPass({
      colorAttachments: [{ view, clearValue: { r: 0, g: 0, b: 0, a: 0 }, loadOp: "clear", storeOp: "store" }],
    });
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, bind);
    pass.draw(3);
    pass.end();
  }
  return {
    resize(next, atlas) {
      if (disposed || state.lost) throw Error("ASCII GPU unavailable");
      freeTextures();
      grid = next;
      const { width, height, columns, rows, cellWidth, cellHeight } = grid;
      canvas.width = width;
      canvas.height = height;
      cellTexture = device.createTexture({
        size: [columns, rows],
        format: "rgba8unorm",
        usage: GPUTextureUsage.COPY_DST | GPUTextureUsage.TEXTURE_BINDING,
      });
      atlasTexture = device.createTexture({
        size: [atlas.canvas.width, atlas.canvas.height],
        format: "rgba8unorm",
        usage: GPUTextureUsage.COPY_DST | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT,
      });
      device.queue.copyExternalImageToTexture({ source: atlas.canvas }, { texture: atlasTexture }, [
        atlas.canvas.width,
        atlas.canvas.height,
      ]);
      const target = (w: number, h: number) =>
        device.createTexture({
          size: [w, h],
          format: "rgba8unorm",
          usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
        });
      core = target(width, height);
      intermediate = target(Math.ceil(width / 2), Math.ceil(height / 2));
      device.queue.writeBuffer(gridUniform, 0, new Uint32Array([cellWidth, cellHeight, width, height]));
      glyphBind = device.createBindGroup({
        layout: glyphs.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: cellTexture.createView() },
          { binding: 1, resource: atlasTexture.createView() },
          { binding: 2, resource: { buffer: gridUniform } },
        ],
      });
      const look = [
        { binding: 1, resource: sampler },
        { binding: 2, resource: { buffer: lookUniform } },
      ];
      const sharp = core.createView();
      horizontalBind = device.createBindGroup({
        layout: horizontal.getBindGroupLayout(0),
        entries: [{ binding: 0, resource: sharp }, ...look],
      });
      glowBind = device.createBindGroup({
        layout: glow.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: intermediate.createView() },
          ...look,
          { binding: 3, resource: sharp },
        ],
      });
    },
    present(cells, style) {
      if (disposed || state.lost || !cellTexture || !core || !intermediate)
        throw Error("ASCII GPU unavailable");
      const { columns, rows, width, height, dpr } = grid;
      device.queue.writeTexture(
        { texture: cellTexture },
        cells,
        { bytesPerRow: columns * 4, rowsPerImage: rows },
        [columns, rows],
      );
      params[0] = width;
      params[1] = height;
      params[2] = style.glowRadius * dpr;
      params[3] = style.glow;
      device.queue.writeBuffer(lookUniform, 0, params);
      const encoder = device.createCommandEncoder();
      draw(encoder, core.createView(), glyphs, glyphBind);
      if (style.glow > 0) draw(encoder, intermediate.createView(), horizontal, horizontalBind);
      draw(encoder, context.getCurrentTexture().createView(), glow, glowBind);
      device.queue.submit([encoder.finish()]);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      state.listeners.delete(fail);
      freeTextures();
      gridUniform.destroy();
      lookUniform.destroy();
      context.unconfigure();
      canvas.remove();
    },
  };
}
