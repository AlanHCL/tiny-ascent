// A headset can report several scans at once: other rooms, and older copies of this one.
// This keeps the room the player is standing in, with one of each surface. No DOM here.

const NEAR_EDGE = 0.35; // how far a wall may sit from the floor's outline
const SAME_WALL = 0.35; // parallel copies closer than this are one wall

const range = (values) => [Math.min(...values), Math.max(...values)];
const centre = (plane) => [0, 1, 2].map((i) => plane.points.reduce((sum, p) => sum + p[i], 0) / plane.points.length);
const shared = ([a0, a1], [b0, b1]) => Math.max(0, Math.min(a1, b1) - Math.max(a0, b0)) / Math.max(0.01, Math.min(a1 - a0, b1 - b0));

function inside([x, , z], polygon) {
  let odd = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, , zi] = polygon[i];
    const [xj, , zj] = polygon[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) odd = !odd;
  }
  return odd;
}

function toOutline([x, , z], polygon) {
  return Math.min(...polygon.map(([ax, , az], i) => {
    const [bx, , bz] = polygon[(i + 1) % polygon.length];
    const length = (bx - ax) ** 2 + (bz - az) ** 2;
    const t = length ? Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / length)) : 0;
    return Math.hypot(x - ax - (bx - ax) * t, z - az - (bz - az) * t);
  }));
}

function duplicates(a, b) {
  if (a.label !== b.label) return false;
  const upright = Math.abs(a.normal[1]) < 0.3;
  if (upright !== Math.abs(b.normal[1]) < 0.3) return false;
  if (!upright) {
    return Math.abs(centre(a)[1] - centre(b)[1]) < 0.15 &&
      [0, 2].every((i) => shared(range(a.points.map((p) => p[i])), range(b.points.map((p) => p[i]))) > 0.5);
  }
  const [nx, , nz] = a.normal;
  const len = Math.hypot(nx, nz);
  if (Math.abs(nx * b.normal[0] + nz * b.normal[2]) / len / Math.hypot(b.normal[0], b.normal[2]) < 0.95) return false;
  const apart = (p) => (p[0] * nx + p[2] * nz) / len;
  const along = (p) => (p[0] * nz - p[2] * nx) / len;
  return Math.abs(apart(centre(a)) - apart(centre(b))) < SAME_WALL &&
    shared(range(a.points.map(along)), range(b.points.map(along))) > 0.5 &&
    shared(range(a.points.map((p) => p[1])), range(b.points.map((p) => p[1]))) > 0.5;
}

/** Newest first, so that of two copies the most recently scanned one is kept. */
const newestFirst = (a, b) => (b.changed ?? 0) - (a.changed ?? 0);

export function tidyRoom(planes, head) {
  const floor = planes.filter((p) => p.label === 'floor' && inside(head, p.points)).sort(newestFirst)[0];
  const here = !floor ? planes : planes.filter((p) => {
    if (p === floor) return true;
    if (p.label === 'floor' || p.label === 'global mesh') return false;
    const middle = centre(p);
    const near = toOutline(middle, floor.points) < NEAR_EDGE;
    return p.label === 'wall' ? near : near || inside(middle, floor.points);
  });
  const kept = [];
  for (const plane of [...here].sort(newestFirst)) {
    if (!kept.some((other) => duplicates(other, plane))) kept.push(plane);
  }
  return kept;
}
