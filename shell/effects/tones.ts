// Keep the terminal and cat phosphor green. Only the reflected light on
// fresh text, the flyback line and the edges of the cat borrows scene color.
const phosphor = { glow: "#9bff80", peak: "#eaffc6" };
const tones = new Map([
  ["rain", { glow: "#9abdcf", peak: "#dfedf4" }],
  ["matrix", { glow: "#67de97", peak: "#b7f6cc" }],
  ["galaxy", { glow: "#d191ef", peak: "#efdbff" }],
  ["terrain", { glow: "#76dc85", peak: "#c2ffcc" }],
  ["tide", { glow: "#80dfa8", peak: "#cbffed" }],
  ["embers", { glow: "#4cde5b", peak: "#c6ff8f" }],
]);

export const tonesFor = (name: string) => tones.get(name) ?? phosphor;
