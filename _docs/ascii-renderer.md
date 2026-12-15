# Unified ASCII background renderer

Every live background contributes geometry and light to the same scene. The
renderer selects characters after compositing all enabled layers. The initial
static Tide sky in the HTML gives way to this pipeline when the site loads.

```
simulation and interaction
  → marks, paths and masks in layer order
  → 3 × 3 samples per character cell
  → brightness, color and edge direction
  → pixel-aligned glyphs from a shared atlas
  → colored glow behind the sharp glyphs
```

## Article demos

Use the [MDX example](../README.md#ascii-in-mdx) or open `writer` and run
`:example ascii`. Writer shows the reserved space until you select **Run**.
The site activates the same code when the article loads.

Import `{ ASCII }` from `"#ascii"` inside your MDX or TSX module. Place the
element in an exported component and render that component in the article.
The compiler recognizes the JSX tag, including a named alias. Keep the
callback inside the component so the site only needs to serialize the
component's JSON props. No DOM IDs or client directive are needed.

- `height` defaults to 300 CSS pixels. Width follows the container. Use
  `label` to describe the figure for screen readers.
- `draw({ surface, width, height, time, dt, dpr, redraw })` runs once on
  mount and again on resize or pixel ratio changes. The component clears
  before drawing and presents the result afterward.
- `animate` adds a display frame loop. Both `time` and `dt` are in seconds.
  The clock pauses outside the viewport, in hidden tabs, and when the reader
  requests reduced motion or increased contrast. A still frame stays visible.
- For `surface.mark`, use CSS pixels for the center and dimensions, radians
  for `angle`, a CSS `color` and a `light` intensity from zero to one.
  The component handles pixel density. `dpr` reports the effective scale.
- `surface.path(data, { color, light, width, fill })` uses SVG path data in a
  1600 × 1000 viewBox. Stroke width is in CSS pixels. Use `fill: true` for solids.
- `surface.drawImage(canvas, x, y, width, height)` draws a canvas mask with
  optional destination dimensions in CSS pixels. The nine-argument form
  takes source crop coordinates in the source canvas's own pixels.
- Pass `ascii={{ cellWidth: 6, cellHeight: 10, glow: 0.4 }}` to adjust the
  look. TSX authors can import `type ASCIIFrame`, `type ASCIIProps` and
  `type AsciiStyle` from `"#ascii"`.

To update a static diagram from a button, keep the state in the enclosing
component and save the frame's `redraw` function. This repaints just the canvas.

```mdx
import { ASCII } from "#ascii"
import { Button } from "#ui"

export function Clock() {
  let high = false
  let redraw = () => {}

  function draw(frame) {
    redraw = frame.redraw
    const y = high ? 250 : 750
    frame.surface.path("M50 " + y + " H1550", {
      color: "#92e9ac", light: 1, width: 4
    })
  }

  function toggle() {
    high = !high
    redraw()
  }

  return <div>
    <ASCII height={140} label="Clock signal" draw={draw} />
    <Button onClick={toggle}>toggle signal</Button>
  </div>
}

<Clock />
```

## 3D in MDX

Open `writer`, type `:example 3d` and select **Run** for the full cube
example. Here is a smaller mesh with four triangular faces.

```mdx
import { ASCII } from "#ascii"

export function Tetrahedron() {
  const vertices = [[1,1,1], [1,-1,-1], [-1,1,-1], [-1,-1,1]]
  const faces = [[0,1,2], [0,3,1], [0,2,3], [1,3,2]]

  function draw({ surface, time }) {
    surface.mesh({ vertices, faces, pitch: 0.4, yaw: time, distance: 5 })
  }

  return <ASCII animate label="Rotating tetrahedron" draw={draw} />
}

<Tetrahedron />
```

Each vertex is an `[x, y, z]` triple. Each face lists zero-based vertex
indices around a convex, planar polygon. Faces are opaque with two-sided
flat shading. Use a hex `color` such as `"#92e9ac"`. Each `mesh` call clips
against the near plane, triangulates faces and compares reciprocal depth
per sample. Put intersecting geometry in one call to share the depth buffer.
Separate calls layer in drawing order.

For stars or custom geometry, import `{ perspective }` from `"#ascii"`.
Inside `draw(frame)`, create the camera once, then reuse it for every point.

```js
const project = perspective(frame, { pitch: 0.5, yaw: frame.time, distance: 4 })
const p = project(1, 0, -1)
if (p) {
  const size = 0.08 * p.scale
  frame.surface.mark({
    x: p.x, y: p.y, width: size, height: size, color: "#92e9ac", light: 1
  })
}
```

The positive axes point right, down and away from the eye. Angles are in
radians. Both APIs apply `spin` in the model plane, `yaw` around Y, `pitch`
around X, then `roll` in the image plane. The eye defaults to four world
units from the origin. Focal length `focal` defaults to the shorter frame
dimension in CSS pixels. The projector returns `undefined` at or behind
the near plane. Visible points include CSS coordinates, `scale` in pixels
per world unit and `range` along the viewing axis. Marks layer in draw order.

## Drawing a scene

Galaxy uses the same perspective camera. It projects the bulge, spiral
arms and close flyby particles into 512 depth bins and draws far to near.
A star behind the disk loses light where the sight line intersects a spiral
dust lane. The renderer places radial light profiles directly on the 3 × 3
sample grid. The shared classifier and both presenters then run as usual.

`backgrounds/engine.ts` manages preset changes, keyframes, timing, device pixel
ratio and prompt contacts. Its `ascii` option takes a `Partial<AsciiStyle>`.
Empty and fully disabled presets require only the background color. A preset
with enabled layers and speed zero still draws a static frame.

To use the lower-level API directly, create one renderer per host. Call
`resize` when the backing dimensions or device pixel ratio change. Draw all
layers before calling `present`. The following example draws a slanted drop.

```ts
import { createRadianceRenderer } from "./backgrounds/radiance.ts";

const renderer = createRadianceRenderer(host, { glow: 0.65 });
const { surface } = renderer;
renderer.resize({ width, height, dpr });

function draw(x: number, y: number, slope: number, intensity: number) {
  surface.clearRect(0, 0, width, height);
  surface.mark({
    x: x * dpr, y: y * dpr,
    width: 2 * dpr, height: 12 * dpr,
    angle: -Math.atan(slope), color: "#92e9ac", light: intensity,
  });
  renderer.present();
}

// Call renderer.dispose() when removing the scene.
```

- `mark` takes a center and dimensions in backing pixels, an optional angle
  in radians, a color and a light intensity from zero to one.
- `path` takes SVG path data in the 1600×1000 scene coordinates. The material
  sets `color`, `light`, stroke `width` in CSS pixels and optional `fill`.
- `drawImage` accepts geometric masks and textures with `globalAlpha`.
  Snowflakes, embers, mist and prompt drips use this path.
- `clearRect` resets the entire sampling buffer and mask opacity for the
  next frame. A resize that changes the backing grid also clears the buffer.

## Classification and presentation

`backgrounds/radiance.ts` rasterizes the scene into a small Canvas2D buffer.
`backgrounds/ascii.ts` combines average and peak luminance so faint stars
survive. It measures gradient coherence on the sample grid and corrects the
direction for the physical cell aspect ratio. Strong strokes retain their
direction even at high exposure. Points and flat regions use the density
ramp sorted by the measured ink coverage of the platform monospace font.

Both presenters use the same packed RGB and glyph indices. The Canvas2D
presenter in `backgrounds/ascii-canvas.ts` copies clipped atlas masks,
applies color with nearest-neighbor sampling and blurs a separate half-size
canvas. The WebGPU presenter in `backgrounds/ascii-gpu.ts` fetches exact
atlas texels and applies a separable Gaussian blur through a half-size
texture. Device loss restores the last classified frame on Canvas2D,
including when paused. Neither path needs a GPU readback in production.

Default cells measure 7×11 CSS pixels. Exposure defaults to 1.7, edge
coherence to 0.48, glow strength to 0.65 and glow radius to 2.4 CSS pixels.
The engine limits the backing surface to about 8.4 million pixels. The
classifier scales the cell pitch on large displays to target about 45,000
cells. Simulation and contact positions remain continuous between cells.
Legacy layer blur and halo fields are accepted in saved presets. The shared
style controls the final glow.

## Verification

Run `npm test` and `npm run build` from the repository root. For actual
presentation checks, use Chrome with a fresh temporary profile. Set
`CHROME_PATH` if Chrome is outside the default macOS application folder.

```sh
node _docs/ascii-browser-smoke.mjs --cpu
node _docs/ascii-browser-smoke.mjs
```

The second run requires working WebGPU. Both runs exercise the built-ins,
weather phases, all layer types, disabled scenes, rotated marks, odd backing
dimensions, clipped cells, glow and teardown. The WebGPU run also compares
the sharp masks with Canvas2D and simulates device loss on a paused scene.
