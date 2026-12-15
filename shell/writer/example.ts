import { documentFile, newPost } from "./files.ts";

export function example(kind = "") {
  const today = new Date();
  const date = new Date(+today - today.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  if (kind === "3d") {
    return [documentFile("blog/cube.mdx", newPost("A cube in ASCII", date, "Drawing solid faces with perspective.") +
      `import { ASCII } from "#ascii"

export function Cube() {
  const vertices = [
    [-1,-1,-1], [1,-1,-1], [1,1,-1], [-1,1,-1],
    [-1,-1, 1], [1,-1, 1], [1,1, 1], [-1,1, 1]
  ]
  const faces = [
    [0,1,2,3], [4,5,6,7], [0,1,5,4],
    [2,3,7,6], [0,3,7,4], [1,2,6,5]
  ]

  function draw({ surface, time }) {
    surface.mesh({
      vertices, faces, color: "#92e9ac",
      yaw: 0.65 + time * 0.55,
      pitch: 0.54 + 0.16 * Math.sin(time),
      distance: 5
    })
  }

  return <ASCII height={300} animate label="Rotating cube" draw={draw} />
}

Select Run, then try changing the camera distance.

<Cube />
`)];
  }
  if (kind === "ascii") {
    return [documentFile("blog/ascii.mdx", newPost("ASCII motion", date, "Drawing a rotating square in MDX.") +
      `import { ASCII } from "#ascii"

export function Demo() {
  function draw({ surface, width, height, time }) {
    surface.mark({
      x: width / 2,
      y: height / 2,
      width: 100,
      height: 100,
      angle: time,
      color: "#92e9ac",
      light: 1
    })
  }

  return <ASCII height={300} animate label="Rotating green square" draw={draw} />
}

Select Run to start the animation. Try changing the width or color above.

<Demo />
`)];
  }
  return [
    documentFile("blog/cache.mdx", newPost("Cache lines", date, "How many lines does a buffer occupy?") +
      `import CacheLine from "../_includes/components/CacheLine.tsx"

## A 64-byte line

For a line-aligned 128-byte buffer, the answer is

<CacheLine bytes={128} />

Change the byte count above or edit the component with :bn.
Select Run to enable the button in the preview.
`),
    documentFile("_includes/components/CacheLine.tsx",
      `import { Client, useMount, useEventListener } from "#hooks";
import { lineCount } from "./cache.ts";

useMount("[data-cache]", root => {
  const button = document.createElement("button");
  const output = root.querySelector("output")!;
  let bytes = Number(root.dataset.cache);
  button.textContent = "+64 bytes";
  root.append(button);
  useEventListener(button, "click", () => {
    bytes += 64;
    output.textContent = lineCount(bytes) + " cache lines";
  });
  return () => button.remove();
});

export default function CacheLine({ bytes = 128 }: { bytes?: number }) {
  return (
    <div data-cache={bytes}>
      <output>{lineCount(bytes)} cache lines</output>
      <Client src="_includes/components/CacheLine.tsx" />
    </div>
  );
}
`),
    documentFile("_includes/components/cache.ts",
      "export const lineCount = (bytes: number) => Math.ceil(bytes / 64);\n"),
  ];
}
