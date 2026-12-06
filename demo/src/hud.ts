// An optional frame-time readout for the demo: open the page with ?hud=1. It is how the phone numbers in
// docs/performance.md are read off a real phone. It measures requestAnimationFrame intervals over the last
// few seconds (a rolling window), so it says what the page does now, not an average since it opened.
// It is off by default and not part of the library. Its strip sits between the app bar and the viewer, so it takes a few
// pixels of the viewer's height and nothing is drawn over the viewer.

const WINDOW_MS = 5000;
const SLOW_MS = 33.4; // a missed frame at 30 fps

export interface FrameStats {
  frames: number;
  avg: number;
  p95: number;
  slowPercent: number;
}

/** Statistics over frame intervals in milliseconds. Empty input gives zeros. */
export function frameStats(intervals: readonly number[]): FrameStats {
  if (intervals.length === 0) return { frames: 0, avg: 0, p95: 0, slowPercent: 0 };
  const sorted = [...intervals].sort((a, b) => a - b);
  const sum = sorted.reduce((total, x) => total + x, 0);
  return {
    frames: sorted.length,
    avg: sum / sorted.length,
    p95: sorted[Math.min(sorted.length - 1, Math.floor(0.95 * sorted.length))] as number,
    slowPercent: (100 * sorted.filter((x) => x > SLOW_MS).length) / sorted.length,
  };
}

/** Show the readout as a strip right after `anchor` (the app bar): outside the viewer, so it covers nothing of it. */
export function startHud(anchor: Element): void {
  const box = document.createElement('div');
  box.id = 'demo-hud';
  box.setAttribute('aria-hidden', 'true');
  anchor.after(box);

  const samples: { at: number; dt: number }[] = [];
  let last = performance.now();
  let shown = 0;
  const tick = (now: number): void => {
    samples.push({ at: now, dt: now - last });
    last = now;
    while (samples.length > 0 && (samples[0] as { at: number }).at < now - WINDOW_MS) samples.shift();
    if (now - shown > 500) {
      shown = now;
      const s = frameStats(samples.map((x) => x.dt));
      box.textContent = `frame avg ${s.avg.toFixed(1)} ms · p95 ${s.p95.toFixed(1)} ms · >33 ms ${s.slowPercent.toFixed(1)} %`;
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
