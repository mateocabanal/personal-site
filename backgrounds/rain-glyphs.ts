// Five-bit rows in the near planes, three-bit rows for distant rain.
// Draw each glyph once at the backing resolution and move the whole stamp.
const cells = {
  "|":  [[4,4,4,4,4,4,4],     [2,2,2,2,2]],
  "!":  [[4,4,4,4,4,0,4],     [2,2,2,0,2]],
  "1":  [[4,12,4,4,4,4,14],   [2,6,2,2,7]],
  "/":  [[1,1,2,4,8,16,16],   [1,1,2,4,4]],
  "\\": [[16,16,8,4,2,1,1],   [4,4,2,1,1]],
  ":":  [[0,4,4,0,4,4,0],     [0,2,0,2,0]],
  ";":  [[0,4,4,0,4,4,8],     [0,2,0,2,4]],
  ",":  [[0,0,4,4,8,0,0],     [0,2,2,4,0]],
  "'":  [[0,0,6,6,4,8,0],     [0,1,3,2,0]],
  "`":  [[0,0,12,12,4,2,0],    [0,4,6,2,0]],
  "o":  [[0,14,31,31,30,12,0],[0,2,7,2,0]],
};

export function rainGlyph(char: keyof typeof cells, size: number, color: string) {
  const compact = size < 8;
  const rows = cells[char][compact ? 1 : 0];
  const columns = compact ? 3 : 5;
  const unit = Math.max(1, size/(compact ? 7 : 9.5));
  const sprite = document.createElement("canvas");
  sprite.width = Math.round(columns*unit)+2;
  sprite.height = Math.round(rows.length*unit)+2;
  const g = sprite.getContext("2d")!;
  g.fillStyle = color;
  for (let y = 0; y < rows.length; y++) {
    const top = Math.round(y*unit), bottom = Math.round((y+1)*unit);
    for (let x = 0; x < columns; x++) {
      if (!(rows[y] & (1 << (columns-1-x)))) continue;
      const left = Math.round(x*unit), right = Math.round((x+1)*unit);
      // A bright upper facet and a denser blue-grey underside on hail.
      if (char === "o") g.globalAlpha = x+y < columns ? 1 : x+y === columns ? .75 : .46;
      g.fillRect(1+left, 1+top, right-left, bottom-top);
    }
  }
  return sprite;
}
