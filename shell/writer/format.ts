// Every format action is one transaction, so formatting a visual selection takes one undo.
const ticks = "`".repeat(3);
export const formats = {
  heading: ["H2", "## ", "Heading", ""],
  bold: ["Bold", "**", "bold", "**"],
  italic: ["Italic", "_", "italic", "_"],
  code: ["Code", "`", "code", "`"],
  link: ["Link", "[", "label", "](https://)"],
  quote: ["Quote", "> ", "Quote", ""],
  list: ["List", "- ", "Item", ""],
  block: ["Code block", ticks + "rust\n", "// code", "\n" + ticks],
  table: ["Table", "| ", "Column", " | Value |\n| --- | --- |\n| Item | 0 |"],
  image: ["Image", "![", "description", "](/images/example.png)"],
  math: ["Equation", ticks + "math\n", "E = mc^2", "\n" + ticks],
  strike: ["Strike", "~~", "text", "~~"],
  sub: ["H3", "### ", "Subheading", ""],
  numbered: ["Numbered list", "1. ", "Item", ""],
  rule: ["Divider", "---", "", ""],
  note: ["Footnote", "^[", "Footnote text", "]"],
} as const;
export type Format = keyof typeof formats;

export function formatting(text: string, from: number, to: number, type: Format, option?: string) {
  const [, prefixText, sample, suffixText] = formats[type];
  const left = type === "block" && option !== undefined ? ticks + option + "\n" : prefixText;
  const right = (type === "link" || type === "image") && option ? "](" + option + ")" : suffixText;
  const prefix = ["heading", "sub", "list", "numbered", "quote"].includes(type);
  const block = ["block", "math", "table", "rule"].includes(type);
  if (to > from && text[to - 1] === "\n") to--;
  if (prefix) {
    from = from ? text.lastIndexOf("\n", from - 1) + 1 : 0;
    const end = text.indexOf("\n", to);
    to = end < 0 ? text.length : end;
  } else if (block && from === to) {
    // A normal-mode cursor rests on a character, not after it.
    const end = text.indexOf("\n", from);
    from = to = end < 0 ? text.length : end;
  }
  const selected = text.slice(from, to);
  const before = block && from && text[from - 1] !== "\n" ? "\n\n" : "";
  const after = block && text[to] !== "\n" ? "\n" : "";
  const start = from + before.length;
  if (prefix && selected) {
    const lines = selected.split("\n");
    const remove = lines.every(line => type === "numbered" ? /^\d+\. /.test(line) : line.startsWith(left));
    const insert = lines.map((line, i) => {
      if (remove) return type === "numbered" ? line.replace(/^\d+\. /, "") : line.slice(left.length);
      if (type === "numbered") return (i + 1) + ". " + line;
      if (type === "heading" || type === "sub") line = line.replace(/^#{1,6} /, "");
      return left + line;
    }).join("\n");
    return { changes: { from, to, insert }, selection: { anchor: from + insert.length } };
  }
  const value = selected || sample;
  const insert = before + left + value + right + after;
  const anchor = start + left.length;
  return { changes: { from, to, insert }, selection: {
    anchor: selected ? start + left.length + value.length + right.length : anchor,
    head: selected ? undefined : anchor + value.length,
  } };
}
