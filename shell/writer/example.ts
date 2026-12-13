import { documentFile, newPost } from "./files.ts";

export function example() {
  const today = new Date();
  const date = new Date(+today - today.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  return [
    documentFile("blog/cache.mdx", newPost("Cache lines", date, "How many lines does a buffer occupy?") +
      `import CacheLine from "../_includes/components/CacheLine.tsx"

## A 64-byte line

For a line-aligned 128-byte buffer, the answer is

<CacheLine bytes={128} />

Change the byte count above or edit the component with :bn.
`),
    documentFile("_includes/components/CacheLine.tsx",
      `import { lineCount } from "./cache.ts";

export default function CacheLine({ bytes = 128 }: { bytes?: number }) {
  const count = lineCount(bytes);
  return (
    <details>
      <summary>{count} cache lines</summary>
      <code>{bytes} bytes / 64 bytes per line, rounded up</code>
    </details>
  );
}
`),
    documentFile("_includes/components/cache.ts",
      "export const lineCount = (bytes: number) => Math.ceil(bytes / 64);\n"),
  ];
}
