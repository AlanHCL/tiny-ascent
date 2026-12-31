// Several walls unrolled into one long strip. The game logic only ever sees the strip;
// this folds positions back round the corners of the room for drawing. No rendering here.

import { toWall, wallFeatures } from './room.js';
import { towerLocate } from './towershape.js';

const JOIN = 0.6; // walls whose ends are this close count as neighbours

const endOf = (frame) => [0, 1, 2].map((i) => frame.origin[i] + frame.right[i] * frame.width);
const apart = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);

/** The walls that follow on from `first`, going round to the viewer's right. */
export function chainWalls(first, frames) {
  const chain = [first];
  const left = new Set(frames.filter((f) => f !== first && apart(f.origin, first.origin) > 0.05));
  for (;;) {
    const end = endOf(chain.at(-1));
    let next = null;
    for (const f of left) if (apart(end, f.origin) < JOIN && (!next || apart(end, f.origin) < apart(end, next.origin))) next = f;
    if (!next) return chain;
    chain.push(next);
    left.delete(next);
  }
}

export function makeStrip(frames) {
  const starts = [];
  let width = 0;
  for (const f of frames) {
    starts.push(width);
    width += f.width;
  }
  return { frames, starts, width, height: Math.min(...frames.map((f) => f.height)), seams: starts.slice(1) };
}

export function wallIndexAt(strip, x) {
  let i = strip.frames.length - 1;
  while (i > 0 && x < strip.starts[i]) i--;
  return i;
}

/**
 * Where a strip position is in the room. `depth` is the distance out from the wall;
 * keeping at least that far from the corners makes movement round them continuous.
 */
export function locate(strip, x, y, depth) {
  if (strip.tower) return towerLocate(strip.tower, x, y, depth);
  const wall = wallIndexAt(strip, x);
  const f = strip.frames[wall];
  let u = x - strip.starts[wall];
  if (strip.frames.length > 1) {
    const near = wall > 0 ? depth : -Infinity;
    const far = wall < strip.frames.length - 1 ? f.width - depth : Infinity;
    u = Math.max(near, Math.min(far, u));
  }
  return {
    wall,
    position: [0, 1, 2].map((i) => f.origin[i] + f.right[i] * u + f.normal[i] * depth + (i === 1 ? y : 0)),
    yaw: Math.atan2(f.normal[0], f.normal[2]),
  };
}

/** Keep-clear areas and furniture from every wall, in strip coordinates. */
export function stripFeatures(strip, planes) {
  const keepouts = [];
  const ledges = [];
  strip.frames.forEach((frame, i) => {
    // Only things in front of this wall, not ones across the room behind its line.
    const mine = planes.filter((p) => p.points.some((point) => {
      const local = toWall(frame, point);
      return local.d < 0.5 && local.x > -0.05 && local.x < frame.width + 0.05;
    }));
    const found = wallFeatures(frame, mine);
    const shift = (item) => ({ ...item, x0: item.x0 + strip.starts[i], x1: item.x1 + strip.starts[i] });
    keepouts.push(...found.keepouts.map(shift));
    ledges.push(...found.ledges.map(shift));
  });
  return { keepouts, ledges };
}

/** The parts of a level that hang on one wall, in that wall's own coordinates. */
export function sliceLevel(level, strip, i) {
  const start = strip.starts[i];
  const end = start + strip.frames[i].width;
  const platforms = [];
  for (const p of level.platforms) {
    const x0 = Math.max(p.x0, start);
    const x1 = Math.min(p.x1, end);
    // A ledge that runs round a corner is drawn as a piece on each wall.
    if (x1 - x0 > 0.03) platforms.push({ ...p, x0: x0 - start, x1: x1 - start });
  }
  const here = (x) => wallIndexAt(strip, x) === i;
  return {
    platforms,
    doors: level.doors.filter((d) => here(d.x)).map((d) => ({ ...d, x: d.x - start })),
    goal: here(level.goal.x) ? { ...level.goal, x: level.goal.x - start } : null,
  };
}
