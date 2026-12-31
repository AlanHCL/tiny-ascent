// Level generator. Everything is in "wall space", in metres:
// x runs along the wall from its left end, y is height above the floor.

export const STEP = 0.17; // height between rows of platforms
export const DOOR_W = 0.09;
export const DOOR_H = 0.19;
const HEADROOM = 0.17;
const MIN_GAP = 0.04;
const MAX_GAP = 0.11;

export function makeRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const overlaps = (a, b) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;

/** `tour` makes a route that travels the whole width once; `seams` are corners to keep doorways off. */
export function generateLevel({ width, height, keepouts = [], ledges = [], seed = 1, tour = false, seams = [] }) {
  const rng = makeRng(seed);
  const between = (lo, hi) => lo + rng() * (hi - lo);

  // Real furniture: its top is a ledge and its body is off limits.
  const blocked = keepouts.concat(ledges.map((l) => ({ x0: l.x0, x1: l.x1, y0: 0.01, y1: l.y })));

  const platforms = [{ id: 0, x0: 0, x1: width, y: 0, kind: 'floor' }];
  const addPlatform = (p) => {
    const platform = { id: platforms.length, ...p };
    platforms.push(platform);
    return platform;
  };
  for (const l of ledges) addPlatform({ x0: l.x0, x1: l.x1, y: l.y, kind: 'furniture' });

  const doors = [];
  const path = [];
  const topY = height - 0.25;

  const isClear = (x0, x1, y, headroom = HEADROOM) =>
    x0 >= 0.02 && x1 <= width - 0.02 &&
    !blocked.some((k) => overlaps({ x0, x1, y0: y - 0.03, y1: y + headroom }, k));

  const offCorner = (x, room = 0.09) => seams.every((s) => Math.abs(x - s) > room);

  /** A ledge for the Yeti, as close as possible to the highest doorway. */
  function addLair() {
    const top = doors.reduce((best, d) => (!best || d.y > best.y ? d : best), null);
    if (!top) return null;
    const w = 0.18;
    let best = null;
    for (let y = STEP; y <= topY + 1e-6; y += STEP) {
      for (let x0 = 0.03; x0 + w <= width - 0.03; x0 += 0.03) {
        const x1 = x0 + w;
        if (!isClear(x0, x1, y) || !offCorner(x0 + w / 2, 0.14)) continue;
        // Keep a clear space round him: no ledges or doorways through his body.
        // ...and nothing one row below, or a jump from there would land the climber on him.
        const space = { x0: x0 - 0.05, x1: x1 + 0.05, y0: y - STEP - 0.02, y1: y + 0.22 };
        const busy = platforms.some((p) => p.id !== 0 && overlaps(space, { x0: p.x0, x1: p.x1, y0: p.y - 0.01, y1: p.y + 0.01 })) ||
          doors.some((d) => overlaps(space, { x0: d.x - DOOR_W / 2, x1: d.x + DOOR_W / 2, y0: d.y, y1: d.y + DOOR_H }));
        if (busy) continue;
        const distance = Math.hypot(x0 + w / 2 - top.x, (y - top.y) * 2);
        if (!best || distance < best.distance) best = { x0, x1, y, distance };
      }
    }
    return best && addPlatform({ x0: best.x0, x1: best.x1, y: best.y, kind: 'lair' });
  }

  function tryJump(cur, dir) {
    const y = cur.y + STEP;
    for (let i = 0; i < 12; i++) {
      const w = between(0.18, 0.36);
      let x0;
      if (cur.kind === 'floor') x0 = between(0.05, width - w - 0.05);
      else {
        const gap = between(MIN_GAP, MAX_GAP);
        x0 = dir > 0 ? cur.x1 + gap : cur.x0 - gap - w;
      }
      if (isClear(x0, x0 + w, y)) return { x0, x1: x0 + w, y, kind: 'path' };
    }
    return null;
  }

  function tryDoor(cur) {
    if (cur.kind === 'floor') return null;
    // The entrance goes at the end of the platform away from its exit door.
    const exit = doors.find((d) => d.platform === cur.id);
    const mid = (cur.x0 + cur.x1) / 2;
    const entryX = exit
      ? (exit.x < mid ? cur.x1 - 0.06 : cur.x0 + 0.06)
      : (rng() < 0.5 ? cur.x0 + 0.06 : cur.x1 - 0.06);
    if (exit && Math.abs(exit.x - entryX) < DOOR_W + 0.02) return null;
    if (!offCorner(entryX) || !isClear(entryX - DOOR_W / 2, entryX + DOOR_W / 2, cur.y, DOOR_H + 0.01)) return null;

    for (let i = 0; i < 40; i++) {
      const rows = cur.y + 2 * STEP <= topY && i < 30 ? 2 : 1;
      const y = cur.y + rows * STEP;
      const w = between(0.32, 0.4);
      const x0 = between(0.03, width - w - 0.03);
      const far = Math.abs(x0 + w / 2 - mid) > Math.min(0.7, width * 0.3);
      if ((far || i > 20) && offCorner(x0 + 0.06) && offCorner(x0 + w - 0.06) && isClear(x0, x0 + w, y, DOOR_H + 0.01)) {
        return { entryX, next: { x0, x1: x0 + w, y, kind: 'path' } };
      }
    }
    return null;
  }

  function addDoorPair(from, door, exitX) {
    const next = addPlatform(door.next);
    const pair = doors.length / 2;
    doors.push({ id: doors.length, pair, x: door.entryX, y: from.y, platform: from.id, to: doors.length + 1 });
    doors.push({ id: doors.length, pair, x: exitX, y: next.y, platform: next.id, to: doors.length - 1 });
    path.push({ type: 'door', from: from.id, to: next.id, door: doors.length - 2 });
    return next;
  }

  /** The next ledge to the right, climbing no faster than the route needs to. */
  function tryHop(cur, wantY) {
    const up = cur.y + STEP;
    const rise = up <= wantY + STEP / 2 && up <= topY + 1e-6;
    const heights = rise ? [up, cur.y] : [cur.y, up, cur.y - STEP];
    for (const y of heights) {
      if (y < STEP - 1e-6 || y > topY + 1e-6) continue;
      for (let i = 0; i < 10; i++) {
        const w = between(0.2, 0.36);
        const x0 = cur.x1 + between(MIN_GAP, MAX_GAP);
        if (isClear(x0, x0 + w, y)) return { x0, x1: x0 + w, y, kind: 'path' };
      }
    }
    return null;
  }

  /** A cave that carries the climber on to the right, past anything in the way. */
  function tryCaveOn(cur, wantY) {
    const mid = (cur.x0 + cur.x1) / 2;
    const exit = doors.find((d) => d.platform === cur.id);
    const entryX = cur.x1 - 0.06;
    if (cur.kind === 'floor' || (exit && Math.abs(exit.x - entryX) < DOOR_W + 0.02) || (exit && exit.x > mid)) return null;
    if (!offCorner(entryX) || !isClear(entryX - DOOR_W / 2, entryX + DOOR_W / 2, cur.y, DOOR_H + 0.01)) return null;
    for (let i = 0; i < 80; i++) {
      const rows = Math.floor(rng() * 3);
      const y = Math.min(topY - ((topY - cur.y) % STEP), cur.y + rows * STEP);
      if (i < 50 && y > wantY + 2 * STEP) continue;
      const w = between(0.32, 0.4);
      const x0 = cur.x1 + between(0.15, i < 40 ? 0.9 : 2.5);
      if (offCorner(x0 + 0.06) && isClear(x0, x0 + w, y, DOOR_H + 0.01)) {
        return { entryX, next: { x0, x1: x0 + w, y, kind: 'path' } };
      }
    }
    return null;
  }

  let cur = platforms[0];
  let dir = rng() < 0.5 ? -1 : 1;
  let sinceDoor = 0;
  let doorEvery = 3;

  if (tour) {
    for (let x0 = 0.3; x0 < width / 2; x0 += 0.1) {
      if (!isClear(x0, x0 + 0.3, STEP)) continue;
      const first = addPlatform({ x0, x1: x0 + 0.3, y: STEP, kind: 'path' });
      path.push({ type: 'jump', from: 0, to: first.id });
      cur = first;
      break;
    }
    while (cur.kind !== 'floor' && cur.x1 < width - 0.55) {
      const wantY = topY * Math.min(1, cur.x1 / (width - 0.8));
      let door = sinceDoor >= doorEvery ? tryCaveOn(cur, wantY) : null;
      const hop = door ? null : tryHop(cur, wantY);
      if (!door && !hop) door = tryCaveOn(cur, wantY);
      if (door) {
        cur = addDoorPair(cur, door, door.next.x0 + 0.06);
        sinceDoor = 0;
        doorEvery = 4 + Math.floor(rng() * 4);
      } else if (hop) {
        const next = addPlatform(hop);
        path.push({ type: 'jump', from: cur.id, to: next.id });
        cur = next;
        sinceDoor++;
      } else break;
    }
    dir = -1;
  }

  // Climb to the top, zigzagging (after a tour, only whatever height is left).
  while (cur.y + STEP <= topY + 1e-6) {
    let door = sinceDoor >= doorEvery ? tryDoor(cur) : null;
    let jump = null;
    if (!door) {
      jump = tryJump(cur, dir);
      if (!jump) {
        dir = -dir;
        jump = tryJump(cur, dir);
      }
      if (!jump) door = tryDoor(cur);
    }
    if (door) {
      const next = addDoorPair(cur, door, rng() < 0.5 ? door.next.x0 + 0.06 : door.next.x1 - 0.06);
      const nextMid = (next.x0 + next.x1) / 2;
      cur = next;
      dir = nextMid < width / 2 ? 1 : -1;
      sinceDoor = 0;
      doorEvery = 3 + Math.floor(rng() * 3);
    } else if (jump) {
      const next = addPlatform(jump);
      path.push({ type: 'jump', from: cur.id, to: next.id });
      cur = next;
      sinceDoor++;
    } else break;
  }

  const goal = { platform: cur.id, x: (cur.x0 + cur.x1) / 2, y: cur.y };

  const lair = addLair();

  // Side platforms for exploring and for catching a glide.
  const extras = Math.round(width * height * (tour ? 1.4 : 2.5));
  for (let i = 0, added = 0; i < extras * 8 && added < extras; i++) {
    const y = STEP * (1 + Math.floor(rng() * Math.max(1, Math.floor(topY / STEP) - 1)));
    const w = between(0.14, 0.26);
    const x0 = between(0.03, width - w - 0.03);
    if ((!tour && y >= goal.y) || !isClear(x0, x0 + w, y)) continue;
    // Nothing through the Yeti's head.
    if (lair && y >= lair.y && y < lair.y + 0.25 && x0 < lair.x1 + 0.03 && x0 + w > lair.x0 - 0.03) continue;
    const crowded = platforms.some((p) => p.id !== 0 && Math.abs(p.y - y) < STEP * 0.9 && x0 < p.x1 + 0.14 && x0 + w > p.x0 - 0.14);
    const hidesDoor = doors.some((d) => overlaps(
      { x0, x1: x0 + w, y0: y - 0.03, y1: y + 0.02 },
      { x0: d.x - DOOR_W, x1: d.x + DOOR_W, y0: d.y, y1: d.y + DOOR_H },
    ));
    // Nothing just above a level jump on the route, where it would catch the climber.
    const catches = path.some((leg) => {
      const from = platforms[leg.from];
      const to = platforms[leg.to];
      return leg.type === 'jump' && from.y === to.y && y > to.y && y < to.y + STEP * 1.5 &&
        x0 < Math.max(from.x1, to.x1) + 0.05 && x0 + w > Math.min(from.x0, to.x0) - 0.05;
    });
    if (crowded || hidesDoor || catches) continue;
    addPlatform({ x0, x1: x0 + w, y, kind: 'extra' });
    added++;
  }

  return { width, height, platforms, doors, path, goal, startX: tour ? 0.2 : width / 2 };
}

/**
 * A route that spirals up a tower. x runs round it and wraps (0 and `width` are the same
 * place), height rises as you go right, and caves tunnel through to the far side.
 */
export function generateTower({ width, height, seed = 1 }) {
  const rng = makeRng(seed);
  const between = (lo, hi) => lo + rng() * (hi - lo);
  const topY = height - 0.25;
  const platforms = [{ id: 0, x0: 0, x1: width, y: 0, kind: 'floor' }];
  const doors = [];
  const path = [];
  const add = (p) => {
    const platform = { id: platforms.length, ...p };
    platforms.push(platform);
    return platform;
  };
  const wrapped = (x) => ((x % width) + width) % width;
  const gapBetween = (a, b) => Math.max(a.x0 - b.x1, b.x0 - a.x1);
  const crowds = (x0, x1, y, rows = 0.9) => platforms.some((p) =>
    p.id !== 0 && Math.abs(p.y - y) < STEP * rows && gapBetween(p, { x0, x1 }) < 0.08);

  /** The next ledge to the right, one row up or level. Ledges never cross the x = 0 line. */
  function jumpFrom(cur, rise) {
    const y = cur.y + (rise ? STEP : 0);
    for (let i = 0; i < 20; i++) {
      let w = between(0.2, 0.32);
      let x0 = cur.x1 + between(0.05, 0.1);
      if (x0 >= width - 0.02) x0 = Math.max(0.02, x0 - width);
      else if (x0 + w > width - 0.02) {
        if (width - 0.02 - x0 >= 0.16) w = width - 0.02 - x0;
        else if (width - cur.x1 + 0.02 <= 0.14) x0 = 0.02;
        else return null;
      }
      if (!crowds(x0, x0 + w, y)) return { x0, x1: x0 + w, y, kind: 'path' };
    }
    return null;
  }

  /** A cave through the middle: in on this side, out on the other. */
  function caveFrom(cur) {
    const exit = doors.find((d) => d.platform === cur.id);
    const entryX = cur.x1 - 0.06;
    if (cur.id === 0 || (exit && entryX - exit.x < DOOR_W + 0.02)) return null;
    const far = wrapped((cur.x0 + cur.x1) / 2 + width / 2);
    for (let i = 0; i < 40; i++) {
      const w = between(0.32, 0.4);
      const x0 = Math.max(0.02, Math.min(width - w - 0.02, far - w / 2 + between(-0.02, 0.02) * (1 + i / 4)));
      const y = Math.min(cur.y + (i < 25 && cur.y + 2 * STEP <= topY ? 2 : 1) * STEP, topY);
      if (y > cur.y + 1e-6 && !crowds(x0, x0 + w, y, 1.9)) return { entryX, next: { x0, x1: x0 + w, y, kind: 'path' } };
    }
    return null;
  }

  let cur = add({ x0: 0.35, x1: 0.65, y: STEP, kind: 'path' });
  path.push({ type: 'jump', from: 0, to: cur.id });
  let sinceCave = 0;
  let caveEvery = 3;
  let jumps = 0;
  while (cur.y + STEP <= topY + 1e-6) {
    let cave = sinceCave >= caveEvery ? caveFrom(cur) : null;
    // Two jumps up, then one on the level, so the spiral winds further round.
    const hop = cave ? null : jumpFrom(cur, jumps % 3 !== 2) ?? jumpFrom(cur, true);
    if (!cave && !hop) cave = caveFrom(cur);
    if (cave) {
      const from = cur;
      cur = add(cave.next);
      const pair = doors.length / 2;
      doors.push({ id: doors.length, pair, x: cave.entryX, y: from.y, platform: from.id, to: doors.length + 1 });
      doors.push({ id: doors.length, pair, x: cur.x0 + 0.06, y: cur.y, platform: cur.id, to: doors.length - 1 });
      path.push({ type: 'door', from: from.id, to: cur.id, door: doors.length - 2 });
      sinceCave = 0;
      caveEvery = 3 + Math.floor(rng() * 3);
    } else if (hop) {
      const next = add(hop);
      path.push({ type: 'jump', from: cur.id, to: next.id });
      cur = next;
      sinceCave++;
      jumps++;
    } else break;
  }
  const goal = { platform: cur.id, x: (cur.x0 + cur.x1) / 2, y: cur.y };

  const doorIn = (x0, x1, y0, y1) => doors.some((d) => overlaps(
    { x0, x1, y0, y1 }, { x0: d.x - DOOR_W, x1: d.x + DOOR_W, y0: d.y, y1: d.y + DOOR_H },
  ));
  // Nothing just above a level jump, where it would catch the climber.
  const catches = (x0, x1, y) => path.some((leg) => {
    const from = platforms[leg.from];
    const to = platforms[leg.to];
    return leg.type === 'jump' && from.y === to.y && y > to.y && y < to.y + STEP * 1.5 &&
      gapBetween({ x0, x1 }, { x0: Math.min(from.x0, to.x0), x1: Math.max(from.x1, to.x1) }) < 0.05;
  });

  // The Yeti, high up and across the mountain from the summit, with room around him.
  lair: for (let y = goal.y - STEP; y >= 3 * STEP; y -= STEP) {
    for (let off = 0; off < width / 2; off += 0.04) {
      for (const side of [1, -1]) {
        const x0 = wrapped(goal.x + width / 2 + side * off) - 0.09;
        const x1 = x0 + 0.18;
        if (x0 < 0.02 || x1 > width - 0.02) continue;
        if (crowds(x0 - 0.05, x1 + 0.05, y, 1.3) || doorIn(x0 - 0.05, x1 + 0.05, y - STEP, y + 0.22)) continue;
        add({ x0, x1, y, kind: 'lair' });
        break lair;
      }
    }
  }
  const lair = platforms.find((p) => p.kind === 'lair');

  // Side ledges for exploring and for catching a glide.
  for (let i = 0, added = 0; i < 160 && added < 9; i++) {
    const y = STEP * (1 + Math.floor(rng() * Math.max(1, Math.round(topY / STEP) - 1)));
    const w = between(0.14, 0.24);
    const x0 = between(0.02, width - w - 0.02);
    if (y >= goal.y || crowds(x0 - 0.05, x0 + w + 0.05, y) || catches(x0, x0 + w, y)) continue;
    if (doorIn(x0, x0 + w, y - 0.03, y + 0.02)) continue;
    if (lair && y >= lair.y - STEP && y < lair.y + 0.25 && gapBetween(lair, { x0, x1: x0 + w }) < 0.05) continue;
    add({ x0, x1: x0 + w, y, kind: 'extra' });
    added++;
  }

  return { width, height, platforms, doors, path, goal, startX: 0.2, wrap: true };
}
