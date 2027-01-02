// Smooth random shapes for rock and snow. No rendering here.
import { makeRng } from './level.js';

/** Smooth random values from 0 to 1 over space. */
export function noise3(seed) {
  const rng = makeRng(seed);
  const table = Float32Array.from({ length: 4096 }, () => rng());
  const at = (i, j, k) => table[(Math.imul(i, 73856093) ^ Math.imul(j, 19349663) ^ Math.imul(k, 83492791)) >>> 7 & 4095];
  const ease = (t) => t * t * (3 - 2 * t);
  const mix = (a, b, t) => a + (b - a) * t;
  return (x, y, z = 0) => {
    const [i, j, k] = [Math.floor(x), Math.floor(y), Math.floor(z)];
    const [u, v, w] = [ease(x - i), ease(y - j), ease(z - k)];
    const layer = (n) => mix(mix(at(i, j, n), at(i + 1, j, n), u), mix(at(i, j + 1, n), at(i + 1, j + 1, n), u), v);
    return mix(layer(k), layer(k + 1), w);
  };
}

const clamp = (t) => Math.max(0, Math.min(1, t));
export const smooth = (from, to, t) => { const s = clamp((t - from) / (to - from)); return s * s * (3 - 2 * s); };

/**
 * How deep a cliff is cut back at a point, from 0 (proud) to 1 (deep): broad gullies,
 * sloping rock bands with a lip to each, and sharp cracks.
 */
export function cliff(seed) {
  const broad = noise3(seed);
  const fine = noise3(seed + 1);
  return (x, y, z = 0) => {
    const warp = broad(x * 2.3 + 9, y * 2.1, z * 2.3);
    const gully = Math.abs(broad(x * 3.1 + warp, y * 1.1, z * 3.1) - 0.5) * 2;
    const band = y * 5.2 + warp * 2.6 + (x + z) * 0.9;
    const part = band - Math.floor(band);
    const step = part < 0.68 ? (part / 0.68) ** 1.8 : 1 - smooth(0.68, 1, part); // leans out as it rises, then steps back
    const crack = 1 - smooth(0, 0.12, Math.abs(fine(x * 7 + warp * 3, y * 4.2, z * 7) - 0.5));
    return clamp(gully * 0.42 + (1 - step) * 0.26 + crack * 0.16 + fine(x * 15, y * 15, z * 15) * 0.16);
  };
}

/** 0 right beside a ledge or cave, rising to 1 further away, so that the rock meets them. */
export function clearOf(platforms, doors, width = Infinity) {
  const spots = [
    ...platforms.filter((p) => p.kind !== 'floor').map((p) => [(p.x0 + p.x1) / 2, (p.x1 - p.x0) / 2, p.y - 0.05, p.y + 0.01]),
    ...doors.map((d) => [d.x, 0.045, d.y, d.y + 0.14]),
  ];
  return (x, y) => {
    let nearest = 1;
    for (const [cx, half, y0, y1] of spots) {
      let dx = Math.abs(x - cx);
      if (width < Infinity) dx = Math.min(dx, width - dx);
      const gap = Math.hypot(Math.max(0, dx - half), Math.max(0, y0 - y, y - y1));
      if (gap < nearest) nearest = gap;
    }
    return smooth(-0.02, 0.13, nearest);
  };
}
