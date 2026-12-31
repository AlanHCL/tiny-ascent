import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateLevel, generateTower, STEP } from '../src/level.js';
import { createPlayer, stepPlayer } from '../src/physics.js';
import { createEnemies, stepEnemies, KINDS, THROW_EVERY, axeTarget } from '../src/enemies.js';
import { DEMO_PLANES, DEMO_ROOM, wallFrame, wallFeatures } from '../src/room.js';
import { packRoom, checkRoom, toCode, fromCode, savedWalls } from '../src/saved.js';
import { createHands } from '../src/hands.js';
import { floorHit, addCorner, markedPlanes } from '../src/marking.js';
import { chainWalls, makeStrip, locate, stripFeatures, sliceLevel } from '../src/strip.js';

const DT = 1 / 120;
const idle = { move: 0, jump: false, jumpPressed: false, up: false, down: false };

function demoWall() {
  const frame = wallFrame(DEMO_PLANES[0], [0, 1.5, 0]);
  return { frame, ...wallFeatures(frame, DEMO_PLANES) };
}

function run(player, level, input, until, limit = 12) {
  for (let t = 0; t < limit; t += DT) {
    stepPlayer(player, typeof input === 'function' ? input(t) : input, level, DT);
    if (until()) return true;
  }
  return false;
}

// The signed distance to x, going the short way round on a tower.
const toward = (level, x, from) => (level.wrap ? ((((x - from) % level.width) + 1.5 * level.width) % level.width) - level.width / 2 : x - from);

const walkTo = (player, level, x) => {
  const gap = () => toward(level, x, player.x);
  return run(player, level, () => ({ ...idle, move: Math.abs(gap()) < 0.004 ? 0 : Math.sign(gap()) }),
    () => Math.abs(gap()) < 0.004);
};

/** Plays the generated route using the real physics. */
function climb(level) {
  const player = createPlayer(level);
  for (const [i, leg] of level.path.entries()) {
    const from = level.platforms[leg.from];
    const to = level.platforms[leg.to];
    if (leg.type === 'door') {
      assert.ok(walkTo(player, level, level.doors[leg.door].x), `leg ${i}: walk to door`);
      stepPlayer(player, idle, level, DT);
      assert.ok(run(player, level, { ...idle, up: true }, () => !player.door), `leg ${i}: door`);
    } else {
      const dir = toward(level, (to.x0 + to.x1) / 2, (from.x0 + from.x1) / 2) > 0 ? 1 : -1;
      // On a tower, the next ledge may be just the other side of where the circle joins up.
      const near = toward(level, to.x0, from.x0) - (to.x0 - from.x0);
      const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
      const takeoff = from.kind === 'floor'
        ? (to.x0 + to.x1) / 2
        : clamp(dir > 0 ? near + to.x0 - 0.07 : near + to.x1 + 0.07, from.x0, from.x1);
      const landing = from.kind === 'floor' ? takeoff : dir > 0 ? to.x0 + 0.05 : to.x1 - 0.05;
      assert.ok(walkTo(player, level, takeoff), `leg ${i}: walk to take-off`);
      run(player, level, (t) => ({
        move: Math.abs(toward(level, landing, player.x)) < 0.004 ? 0 : Math.sign(toward(level, landing, player.x)),
        jump: true, jumpPressed: t === 0, up: false,
      }), () => player.grounded && player.platform === to.id, 1.5);
    }
    assert.equal(player.platform, to.id, `leg ${i} (${leg.type}) should end on platform ${to.id}`);
    assert.ok(player.grounded);
  }
  walkTo(player, level, level.goal.x);
  return player;
}

test('the scan becomes a wall with keep-clear areas and a furniture ledge', () => {
  const { frame, keepouts, ledges } = demoWall();
  assert.equal(Math.round(frame.width * 100), 300);
  assert.equal(frame.height, 2.4);
  assert.deepEqual(frame.right.map((v) => v + 0), [1, 0, 0]);
  assert.deepEqual(keepouts.map((k) => k.label), ['window', 'wall art']);
  assert.equal(ledges.length, 1);
  assert.equal(ledges[0].y, 0.55);
});

test('a wall faces the player whichever way the scan reports its normal', () => {
  const flipped = { ...DEMO_PLANES[0], normal: [0, 0, -1] };
  assert.deepEqual(wallFrame(flipped, [0, 1.5, 0]), wallFrame(DEMO_PLANES[0], [0, 1.5, 0]));
});

test('the demo wall can be climbed to the top on many seeds', () => {
  const wall = demoWall();
  for (let seed = 1; seed <= 200; seed++) {
    const level = generateLevel({ ...wall.frame, keepouts: wall.keepouts, ledges: wall.ledges, seed });
    assert.ok(level.goal.y > 2.4 - 0.25 - 2 * STEP, `seed ${seed}: goal only ${level.goal.y}`);
    assert.ok(level.doors.length >= 2, `seed ${seed}: no doors`);
    assert.ok(climb(level).won, `seed ${seed}: not won`);
  }
});

test('other wall sizes can be climbed too', () => {
  for (const [width, height] of [[0.8, 1.0], [1.2, 2.4], [2, 2.2], [5, 3]]) {
    for (let seed = 1; seed <= 40; seed++) {
      assert.ok(climb(generateLevel({ width, height, seed })).won, `${width}x${height} seed ${seed}`);
    }
  }
});

test('platforms stay off windows and pictures', () => {
  const { frame, keepouts, ledges } = demoWall();
  for (let seed = 1; seed <= 100; seed++) {
    const level = generateLevel({ ...frame, keepouts, ledges, seed });
    for (const p of level.platforms.filter((p) => p.kind === 'path' || p.kind === 'extra')) {
      for (const k of keepouts) {
        assert.ok(!(p.x0 < k.x1 && p.x1 > k.x0 && p.y > k.y0 && p.y < k.y1), `seed ${seed}`);
      }
    }
  }
});

test('holding run is faster than walking', () => {
  const level = { width: 5, goal: { platform: 0, x: 4.9, y: 0 }, doors: [], platforms: [{ id: 0, x0: 0, x1: 5, y: 0 }] };
  const distance = (runHeld) => {
    const player = { ...createPlayer(level), x: 1 };
    for (let t = 0; t < 1; t += DT) stepPlayer(player, { ...idle, move: 1, run: runHeld }, level, DT);
    return player.x - 1;
  };
  assert.ok(distance(true) > distance(false) * 1.5);
});

const arena = () => ({
  width: 2, goal: { platform: 0, x: 1.9, y: 0 }, doors: [], platforms: [{ id: 0, x0: 0, x1: 2, y: 0 }],
});
const animal = (type) => ({ type, platform: 0, y: 0, x: 1.1, min: 1.1, max: 1.1, dir: -1, hp: KINDS[type].hp, hurt: 0, dying: 0, dead: false, lastSwing: 0 });

function swingAt(player, level, enemies) {
  for (let t = 0; t < 1; t += DT) {
    stepPlayer(player, { ...idle, attackPressed: t === 0 }, level, DT);
    stepEnemies(enemies, player, DT);
  }
}

test('the axe kills a wolf in one swing and a bear in three', () => {
  for (const [type, needed] of [['wolf', 1], ['bear', 3]]) {
    const level = arena();
    const player = { ...createPlayer(level), x: 1.0, facing: 1, safe: 99 };
    const enemies = [animal(type)];
    for (let i = 1; i <= needed; i++) {
      assert.ok(!enemies[0].dead, `${type} died early`);
      player.x = 1.0;
      swingAt(player, level, enemies);
    }
    assert.ok(enemies[0].dead, type);
  }
});

test('swinging the wrong way misses', () => {
  const level = arena();
  const player = { ...createPlayer(level), x: 1.0, facing: -1, safe: 99 };
  const enemies = [animal('wolf')];
  swingAt(player, level, enemies);
  assert.equal(enemies[0].hp, 1);
});

test('touching an animal knocks the climber back', () => {
  const level = arena();
  const player = { ...createPlayer(level), x: 1.06 };
  stepEnemies([animal('wolf')], player, DT);
  assert.equal(player.grounded, false);
  assert.ok(run(player, level, idle, () => player.grounded));
  assert.ok(player.x < 1.0, `ended at ${player.x}`);
});

test('animals keep clear of the start, the flag and doorways', () => {
  const wall = demoWall();
  let bears = 0;
  for (let seed = 1; seed <= 100; seed++) {
    const level = generateLevel({ ...wall.frame, keepouts: wall.keepouts, ledges: wall.ledges, seed });
    const enemies = createEnemies(level, seed);
    assert.ok(enemies.length >= 2, `seed ${seed}`);
    for (const e of enemies) {
      bears += e.type === 'bear';
      assert.notEqual(e.platform, level.goal.platform);
      assert.ok(e.platform !== 0 || e.min - level.width / 2 > 0.5);
      for (const d of level.doors.filter((d) => d.platform === e.platform)) {
        assert.ok(Math.abs(e.x - d.x) > 0.1, `seed ${seed}: ${e.type} on a doorway`);
      }
    }
  }
  assert.ok(bears > 50);
});

test('every level has a Yeti near its highest doorway', () => {
  const wall = demoWall();
  for (let seed = 1; seed <= 200; seed++) {
    const level = generateLevel({ ...wall.frame, keepouts: wall.keepouts, ledges: wall.ledges, seed });
    const yetis = createEnemies(level, seed).filter((e) => e.type === 'yeti');
    assert.equal(yetis.length, 1, `seed ${seed}`);
    const top = Math.max(...level.doors.map((d) => d.y));
    assert.ok(Math.abs(yetis[0].y - top) < 0.6, `seed ${seed}: ${yetis[0].y} against ${top}`);
  }
});

const slope = () => ({
  width: 2, goal: { platform: 0, x: 1.9, y: 0 }, doors: [],
  platforms: [{ id: 0, x0: 0, x1: 2, y: 0 }, { id: 1, x0: 0.5, x1: 0.8, y: 0.5 }],
});
const throwing = (level, balls) => Object.assign([], { level, snowballs: balls });
const snowball = (x, y) => ({ x, y, vx: 0.24, vy: 0, age: 0, floorTime: 0 });

test('a snowball rolls along a ledge, drops off the end and rolls on below', () => {
  const level = slope();
  const balls = [snowball(0.55, 0.53)];
  const away = { ...createPlayer(level), x: 1.9 };
  const enemies = throwing(level, balls);
  const heights = new Set();
  for (let t = 0; t < 2.5; t += DT) {
    stepEnemies(enemies, away, DT);
    if (balls[0]?.vy === 0) heights.add(balls[0].y.toFixed(3));
  }
  assert.deepEqual([...heights], ['0.522', '0.022']);
});

test('a snowball knocks the climber over unless the axe smashes it', () => {
  const level = slope();
  for (const swinging of [false, true]) {
    const player = { ...createPlayer(level), x: 1.0, facing: -1 };
    const enemies = throwing(level, [snowball(0.8, 0.022)]);
    let knocked = false;
    for (let t = 0; t < 1; t += DT) {
      stepPlayer(player, { ...idle, attackPressed: swinging && !player.attack }, level, DT);
      stepEnemies(enemies, player, DT);
      knocked ||= player.knock > 0;
    }
    assert.equal(knocked, !swinging);
    assert.equal(enemies.snowballs.length, 0);
  }
});

test('the Yeti keeps throwing until he is beaten', () => {
  const level = generateLevel({ width: 3, height: 2.4, seed: 4 });
  const enemies = createEnemies(level, 4);
  const yeti = enemies.find((e) => e.type === 'yeti');
  const player = { ...createPlayer(level), safe: 999 };
  for (let t = 0; t < 4.1 + THROW_EVERY; t += DT) stepEnemies(enemies, player, DT);
  assert.ok(enemies.snowballs.length >= 1);
  yeti.dead = true;
  for (let t = 0; t < 20; t += DT) stepEnemies(enemies, player, DT);
  assert.equal(enemies.snowballs.length, 0);
});

test('down drops off a ledge but not through the floor', () => {
  const level = slope();
  const player = { ...createPlayer(level), x: 0.65, y: 0.5, takeoffY: 0.5, platform: 1 };
  stepPlayer(player, { ...idle, down: true }, level, DT);
  assert.equal(player.grounded, false);
  assert.ok(run(player, level, idle, () => player.grounded));
  assert.equal(player.platform, 0);
  stepPlayer(player, { ...idle, down: true }, level, DT);
  assert.equal(player.grounded, true);
});

function demoRoomStrip() {
  const frames = DEMO_ROOM.filter((p) => p.label === 'wall').map((p) => wallFrame(p, [0, 1.5, 0]));
  return makeStrip(chainWalls(frames[0], [...frames].reverse()));
}

test('the walls of a room are joined in order, going right', () => {
  const strip = demoRoomStrip();
  assert.deepEqual(strip.frames.map((f) => f.normal), [[0, 0, 1], [-1, 0, 0], [0, 0, -1], [1, 0, 0]]);
  assert.equal(Math.round(strip.width * 10), 120);
  assert.deepEqual(stripFeatures(strip, DEMO_ROOM).keepouts.map((k) => k.label), ['window', 'wall art', 'door', 'window']);
});

test('moving round a corner is continuous', () => {
  const strip = demoRoomStrip();
  let last = locate(strip, 0, 1, 0.05).position;
  for (let x = 0.002; x < strip.width; x += 0.002) {
    const { position } = locate(strip, x, 1, 0.05);
    assert.ok(Math.hypot(position[0] - last[0], position[2] - last[2]) < 0.0021, `jump at ${x}`);
    last = position;
  }
});

test('the route goes all round the room and can be climbed', () => {
  const strip = demoRoomStrip();
  const features = stripFeatures(strip, DEMO_ROOM);
  for (let seed = 1; seed <= 100; seed++) {
    const level = generateLevel({ width: strip.width, height: strip.height, ...features, seed, tour: true, seams: strip.seams });
    const route = level.path.map((leg) => level.platforms[leg.to]);
    for (let i = 0; i < 4; i++) {
      const from = strip.starts[i];
      assert.ok(route.some((p) => p.x0 >= from && p.x0 < from + 3), `seed ${seed}: nothing on wall ${i + 1}`);
      assert.ok(sliceLevel(level, strip, i).platforms.length > 1);
    }
    assert.ok(level.goal.x > strip.starts[3], `seed ${seed}: ends at ${level.goal.x}`);
    assert.ok(level.goal.y > 2.4 - 0.25 - 2 * STEP, `seed ${seed}: only reaches ${level.goal.y}`);
    for (const d of level.doors) assert.ok(strip.seams.every((s) => Math.abs(d.x - s) > 0.08), `seed ${seed}: cave on a corner`);
    assert.ok(climb(level).won, `seed ${seed}: not won`);
  }
});

test('a scanned room survives being saved and shared', () => {
  const room = packRoom(DEMO_ROOM, [0, 1.5, 0], DEMO_ROOM[0]);
  const loaded = fromCode(toCode(room));
  assert.deepEqual(loaded, room);
  const walls = savedWalls(loaded);
  assert.equal(walls.length, 4);
  assert.deepEqual(walls[0].normal, [0, 0, 1]);
  assert.equal(chainWalls(walls[0], walls).length, 4);
});

test('broken or hostile room data is refused', () => {
  const room = packRoom(DEMO_ROOM, [0, 1.5, 0], DEMO_ROOM[0]);
  assert.equal(fromCode('not a room'), null);
  for (const bad of [null, {}, { ...room, wall: 99 }, { ...room, head: [0, 'x', 0] }, { ...room, planes: Array(500).fill(room.planes[0]) }]) {
    assert.equal(checkRoom(bad), null);
  }
  assert.equal(packRoom(DEMO_ROOM, [0, 1.5, 0], { label: 'wall', points: [] }), null);
});

test('walls marked by hand make a room the game can use', () => {
  assert.deepEqual(floorHit([0, 1, 0], [0, -0.6, -0.8]).map((v) => Math.round(v * 100) / 100), [0, 0, -1.33]);
  assert.equal(floorHit([0, 1, 0], [0, 0, -1]), null);
  let corners = [];
  let closed = false;
  for (const p of [[-1.5, 0, -1.5], [1.5, 0, -1.5], [1.52, 0, -1.48], [1.5, 0, 1.5], [-1.5, 0, 1.5], [-1.4, 0, -1.45]]) {
    ({ corners, closed } = addCorner(corners, p));
  }
  assert.equal(closed, true);
  assert.equal(corners.length, 5); // the double press was ignored
  const planes = markedPlanes(corners, [0, 1.6, 0], 2.2);
  const frames = planes.map((p) => wallFrame(p, [0, 1.5, 0]));
  assert.equal(frames.length, 4);
  for (const [i, f] of frames.entries()) assert.ok(f.normal.every((v, k) => Math.abs(v - planes[i].normal[k]) < 1e-9));
  assert.equal(chainWalls(frames[0], frames).length, 4);
  assert.ok(packRoom(planes, [0, 1.6, 0], planes[0]));
});

test('every tower can be climbed, spiralling round and through the middle', () => {
  for (let seed = 1; seed <= 200; seed++) {
    const level = generateTower({ width: Math.PI * 0.9, height: 1.8, seed });
    assert.ok(level.goal.y > 1.3, `seed ${seed}: only reaches ${level.goal.y}`);
    assert.ok(level.doors.length >= 2, `seed ${seed}: no caves`);
    try {
      assert.ok(climb(level).won);
    } catch (e) {
      throw new Error(`seed ${seed}: ${e.message}`);
    }
  }
});

// A hand at (x, y): `gap` separates the thumb from the first finger, `middle` from the second.
// `lean` tips the fingers sideways.
const hand = (x, y, { gap = 0.08, middle = 0.09, lean = 0 } = {}) => ({
  thumb: [x, y, -0.4], index: [x + gap, y, -0.4], middle: [x + lean, y + middle, -0.4], wrist: [x, y - 0.08, -0.3],
});

test('palms together steer by leaning and jump with a flick', () => {
  const hands = createHands();
  const step = (left, right) => hands.update({ left, right }, [1, 0, 0], 1 / 72);
  const both = (y, lean = 0) => step(hand(-0.02, y, { lean }), hand(0.02, y, { lean }));
  assert.equal(step(hand(-0.2, 1, { lean: 0.1 }), hand(0.2, 1, { lean: 0.1 })).move, 0); // apart
  for (let i = 0; i < 30; i++) assert.equal(both(1).move, 0); // upright
  assert.ok(both(1, 0.08).move > 0 && !both(1, 0.08).run);
  assert.ok(both(1, -0.2).move < 0 && both(1, -0.2).run);
  assert.equal(both(1.002).jump, false); // a gentle movement
  assert.equal(both(1.03).jump, true);
  for (let i = 0; i < 60; i++) both(1.03);
  assert.equal(both(0.99).down, true);
});

test('one hand hidden by the other keeps steering without a false jump', () => {
  const hands = createHands();
  const step = (left, right) => hands.update({ left, right }, [1, 0, 0], 1 / 72);
  for (let i = 0; i < 30; i++) step(hand(-0.02, 1), hand(0.02, 1));
  const alone = step(null, hand(0.02, 1.02, { lean: 0.08 }));
  assert.ok(alone.move > 0 && !alone.jump && !alone.rightPinch);
  assert.equal(step(null, hand(0.4, 1, { lean: 0.08 })).move, 0); // it has left
});

test('apart, pinches mark and the middle finger opens the options', () => {
  const hands = createHands();
  const step = (left, right) => hands.update({ left, right }, [1, 0, 0], 1 / 72);
  assert.equal(step(null, hand(0.3, 1, { gap: 0.01 })).rightPinch, true);
  const options = step(hand(-0.3, 1, { middle: 0.008 }), null);
  assert.ok(options.menu && !options.leftPinch);
});

test('the axe target is found on either side and only in reach', () => {
  const wolf = { type: 'wolf', x: 0.9, y: 0, dead: false, dying: 0 };
  const enemies = Object.assign([wolf], { snowballs: [] });
  const player = { x: 1, y: 0, facing: 1 };
  assert.equal(axeTarget(enemies, player), -1);
  wolf.x = 1.1;
  assert.equal(axeTarget(enemies, player), 1);
  wolf.x = 1.4;
  assert.equal(axeTarget(enemies, player), 0);
});

test('falling opens the paraglider and lands gently', () => {
  const level = {
    width: 2, goal: { platform: 1, x: 0.2, y: 1 }, doors: [],
    platforms: [{ id: 0, x0: 0, x1: 2, y: 0 }, { id: 1, x0: 0.1, x1: 0.3, y: 1 }],
  };
  const player = { ...createPlayer(level), x: 0.25, y: 1, takeoffY: 1, platform: 1 };
  assert.ok(run(player, level, { ...idle, move: 1 }, () => player.gliding));
  let fastest = 0;
  let seconds = 0;
  assert.ok(run(player, level, idle, () => {
    seconds += DT;
    if (seconds > 0.5) fastest = Math.max(fastest, -player.vy);
    return player.grounded;
  }));
  assert.equal(player.y, 0);
  assert.equal(player.gliding, false);
  assert.ok(seconds > 3, `took ${seconds}s`);
  assert.ok(fastest < 0.25, `fell at ${fastest} m/s`);
});
