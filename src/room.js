// Turns detected room planes into a flat description of one wall.
// A plane is { label, points: [[x, y, z], ...] (world space, floor at y = 0), normal: [x, y, z] }.

const KEEP_CLEAR = new Set(['window', 'door', 'wall art', 'screen', 'wall_art', 'picture']);
const NOT_FURNITURE = new Set(['floor', 'ceiling', 'wall', 'global mesh', ...KEEP_CLEAR]);
export const MIN_WALL_WIDTH = 0.8;
export const MIN_WALL_HEIGHT = 1.0;

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const range = (values) => [Math.min(...values), Math.max(...values)];

const isVertical = (plane) => Math.abs(plane.normal[1]) < 0.3;

/** Frame of a wall as seen by someone standing at `viewer`, or null if it is too small. */
export function wallFrame(plane, viewer, minWidth = MIN_WALL_WIDTH) {
  if (!isVertical(plane)) return null;
  let [nx, , nz] = plane.normal;
  const len = Math.hypot(nx, nz);
  nx /= len;
  nz /= len;
  const centre = [0, 1, 2].map((i) => plane.points.reduce((sum, p) => sum + p[i], 0) / plane.points.length);
  if ((viewer[0] - centre[0]) * nx + (viewer[2] - centre[2]) * nz < 0) {
    nx = -nx;
    nz = -nz;
  }
  const normal = [nx + 0, 0, nz + 0]; // + 0 turns -0 into 0
  const right = [nz + 0, 0, 0 - nx]; // up x normal
  const [left, rightEnd] = range(plane.points.map((p) => dot(sub(p, centre), right)));
  const width = rightEnd - left;
  const height = Math.max(...plane.points.map((p) => p[1]));
  if (width < minWidth || height < MIN_WALL_HEIGHT) return null;
  const origin = [centre[0] + right[0] * left, 0, centre[2] + right[2] * left];
  return { origin, right, normal, width, height };
}

/** Coordinates of a world point relative to a wall: x along it, y up, d out into the room. */
export function toWall(frame, p) {
  const rel = sub(p, frame.origin);
  return { x: dot(rel, frame.right), y: rel[1], d: dot(rel, frame.normal) };
}

/** Where a ray meets the wall, or null. */
export function rayWall(frame, from, dir) {
  const denom = dot(dir, frame.normal);
  if (denom > -1e-4) return null;
  const t = dot(sub(frame.origin, from), frame.normal) / denom;
  if (t <= 0) return null;
  const hit = [0, 1, 2].map((i) => from[i] + dir[i] * t);
  const local = toWall(frame, hit);
  if (local.x < 0 || local.x > frame.width || local.y < 0 || local.y > frame.height) return null;
  return { t, ...local };
}

/** Things on or against this wall that the level has to work around or can use. */
export function wallFeatures(frame, planes) {
  const keepouts = [];
  const ledges = [];
  for (const plane of planes) {
    const local = plane.points.map((p) => toWall(frame, p));
    const [x0, x1] = range(local.map((p) => p.x));
    const [y0, y1] = range(local.map((p) => p.y));
    const [near, far] = range(local.map((p) => p.d));
    const cx0 = Math.max(0, x0);
    const cx1 = Math.min(frame.width, x1);
    if (cx1 - cx0 < 0.1) continue;

    const label = (plane.label || '').toLowerCase();
    if (KEEP_CLEAR.has(label)) {
      if (near > -0.3 && far < 0.3) keepouts.push({ x0: cx0, x1: cx1, y0, y1, label });
    } else if (!NOT_FURNITURE.has(label) && Math.abs(plane.normal[1]) > 0.8) {
      // A horizontal surface close enough to the wall to stand on.
      if (near < 0.3 && far > -0.1 && y1 > 0.1 && y1 < frame.height - 0.3) {
        ledges.push({ x0: cx0, x1: cx1, y: y1, label });
      }
    }
  }
  return { keepouts, ledges };
}

// A pretend room for the desktop preview, in the same format as the headset scan.
const vertical = (label, x0, x1, y0, y1) => ({
  label, normal: [0, 0, 1], points: [[x0, y0, -1.5], [x1, y0, -1.5], [x1, y1, -1.5], [x0, y1, -1.5]],
});
const flat = (label, x0, x1, y, z0, z1) => ({
  label, normal: [0, 1, 0], points: [[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]],
});

export const DEMO_PLANES = [
  vertical('wall', -1.5, 1.5, 0, 2.4),
  vertical('window', 0.25, 1.05, 1.0, 1.7),
  vertical('wall art', -1.0, -0.6, 1.35, 1.75),
  flat('table', -1.35, -0.65, 0.55, -1.5, -1.05),
];

// The other three sides of the pretend room, going round to the right from the first wall.
const side = (label, [ax, az], [bx, bz], y0, y1, normal) => ({
  label, normal, points: [[ax, y0, az], [bx, y0, bz], [bx, y1, bz], [ax, y1, az]],
});
export const DEMO_ROOM = [
  ...DEMO_PLANES,
  side('wall', [1.5, -1.5], [1.5, 1.5], 0, 2.4, [-1, 0, 0]),
  side('wall', [1.5, 1.5], [-1.5, 1.5], 0, 2.4, [0, 0, -1]),
  side('wall', [-1.5, 1.5], [-1.5, -1.5], 0, 2.4, [1, 0, 0]),
  side('door', [1.5, 0.1], [1.5, 0.9], 0, 1.9, [-1, 0, 0]),
  side('window', [0.6, 1.5], [-0.6, 1.5], 0.9, 1.7, [0, 0, -1]),
];
