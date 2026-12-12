// Both renderers follow the display clock. Reset the timestamp when resuming
// so a hidden tab or a motion preference change never advances the scene.
export function animationFrames(enabled: () => boolean, draw: (elapsed: number, dt: number) => void) {
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const contrast = matchMedia("(prefers-contrast: more)");
  let raf: number | undefined, last: number | undefined;
  let disposed = false;

  function allowed() {
    return !disposed && !document.hidden && !reduced.matches && !contrast.matches && enabled();
  }
  function stop() {
    if (raf !== undefined) cancelAnimationFrame(raf);
    raf = last = undefined;
  }
  function tick(now: number) {
    if (!allowed()) return stop();
    const delta = now - (last ?? now);
    last = now;
    raf = requestAnimationFrame(tick);
    // Bound long stalls and keep the physics timestep stable.
    draw(Math.min(delta, 250) / 1000, Math.min(delta, 70) / 1000);
  }
  function sync() {
    stop();
    if (allowed()) raf = requestAnimationFrame(tick);
  }
  function destroy() {
    disposed = true;
    stop();
    reduced.removeEventListener("change", sync);
    contrast.removeEventListener("change", sync);
    document.removeEventListener("visibilitychange", sync);
  }
  reduced.addEventListener("change", sync);
  contrast.addEventListener("change", sync);
  document.addEventListener("visibilitychange", sync);
  return { sync, destroy, get active() { return raf !== undefined; } };
}
