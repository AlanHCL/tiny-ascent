// Wolves and bears patrolling the ledges, and a Yeti throwing snowballs. No rendering here, so it can be tested in Node.

import { makeRng } from './level.js';
import { ATTACK_HIT_AT, knockBack } from './physics.js';

export const KINDS = {
  wolf: { hp: 1, half: 0.045, height: 0.085, speed: 0.09, charge: 0.2, room: 0.19 },
  bear: { hp: 3, half: 0.06, height: 0.13, speed: 0.05, charge: 0.11, room: 0.24 },
  yeti: { hp: 5, half: 0.06, height: 0.18, speed: 0, charge: 0, room: 0.18 },
};
export const SNOWBALL_RADIUS = 0.022;
export const THROW_EVERY = 2.8;
export const WIND_UP = 0.6; // the Yeti raises his snowball this long before letting go
const MAX_SNOWBALLS = 8;
const BALL_GRAVITY = 1.6;
const ROLL_SPEED = 0.24;
export const DEATH_TIME = 0.6;
const AXE_REACH = 0.1;
const SAFE_FROM_DOOR = 0.11;

export function createEnemies(level, seed = 1) {
  const rng = makeRng(seed * 31 + 7);
  const enemies = [];
  const add = (type, platform, min, max) => {
    const x = min + rng() * (max - min);
    enemies.push({
      type, platform: platform.id, y: platform.y, x, min, max,
      dir: rng() < 0.5 ? -1 : 1, hp: KINDS[type].hp, hurt: 0, dying: 0, dead: false, lastSwing: 0,
    });
  };

  enemies.level = level;
  enemies.snowballs = [];
  const lair = level.platforms.find((p) => p.kind === 'lair');
  if (lair) {
    const x = (lair.x0 + lair.x1) / 2;
    add('yeti', lair, x, x);
    enemies.at(-1).throwIn = 4; // a moment's peace at the start
  }

  // Ledges wide enough to hold an animal, well clear of the start, the flag and doorways.
  const hosts = level.platforms.filter((p) => p.id !== 0 && p.kind !== 'furniture' && p.kind !== 'lair' &&
    p.id !== level.goal.platform && p.y > 0.3 && p.x1 - p.x0 >= KINDS.wolf.room);
  for (let i = hosts.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [hosts[i], hosts[j]] = [hosts[j], hosts[i]];
  }
  const wanted = Math.min(11, Math.round(level.platforms.length / 6)) + enemies.length;
  for (const p of hosts) {
    if (enemies.length >= wanted) break;
    // Try a bear first where there is room for one, otherwise a wolf.
    const types = p.x1 - p.x0 >= KINDS.bear.room && rng() < 0.7 ? ['bear', 'wolf'] : ['wolf'];
    for (const type of types) {
      let min = p.x0 + KINDS[type].half;
      let max = p.x1 - KINDS[type].half;
      for (const door of level.doors.filter((d) => d.platform === p.id)) {
        if (door.x < (p.x0 + p.x1) / 2) min = Math.max(min, door.x + SAFE_FROM_DOOR);
        else max = Math.min(max, door.x - SAFE_FROM_DOOR);
      }
      if (max >= min) {
        add(type, p, min, max);
        break;
      }
    }
  }
  // One wolf on the floor, away from where the climber starts.
  if (level.width > 1.6) add('wolf', level.platforms[0], level.width - 0.55, level.width - 0.1);
  return enemies;
}

function throwSnowball(yeti, player, balls) {
  if (balls.length >= MAX_SNOWBALLS) return;
  const vx = Math.max(-0.55, Math.min(0.55, (player.x - yeti.x) / 1.1));
  balls.push({ x: yeti.x + yeti.dir * 0.05, y: yeti.y + 0.19, vx: vx || yeti.dir * 0.2, vy: 0.3, age: 0, floorTime: 0 });
}

/** Snowballs arc down, roll along whatever they land on, and drop off the end. */
function stepSnowballs(balls, level, player, dt) {
  for (let i = balls.length - 1; i >= 0; i--) {
    const b = balls[i];
    const prevBottom = b.y - SNOWBALL_RADIUS;
    b.age += dt;
    b.vy -= BALL_GRAVITY * dt;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    if (b.x < SNOWBALL_RADIUS || b.x > level.width - SNOWBALL_RADIUS) {
      b.x = Math.max(SNOWBALL_RADIUS, Math.min(level.width - SNOWBALL_RADIUS, b.x));
      b.vx = -b.vx;
    }
    const bottom = b.y - SNOWBALL_RADIUS;
    if (b.vy <= 0) {
      let hit = null;
      for (const p of level.platforms) {
        if (p.y <= prevBottom + 1e-9 && p.y >= bottom && b.x >= p.x0 && b.x <= p.x1 && (!hit || p.y > hit.y)) hit = p;
      }
      if (hit) {
        b.y = hit.y + SNOWBALL_RADIUS;
        b.vy = 0;
        b.vx = (Math.sign(b.vx) || 1) * ROLL_SPEED;
        if (hit.id === 0) b.floorTime += dt;
      }
    }

    // The axe smashes a snowball; otherwise it knocks the climber over.
    const dx = player.x - b.x;
    const inPath = b.y > player.y - SNOWBALL_RADIUS && b.y < player.y + 0.14;
    const swing = player.attack;
    const ahead = -dx * player.facing;
    const smashed = swing && swing.t >= ATTACK_HIT_AT && inPath && ahead > -0.02 && ahead < AXE_REACH + SNOWBALL_RADIUS;
    let struck = false;
    if (!smashed && inPath && Math.abs(dx) < SNOWBALL_RADIUS + 0.016 && player.safe <= 0 && !player.door) {
      knockBack(player, Math.sign(b.vx) || 1);
      struck = true;
    }
    if (smashed || struck || b.floorTime > 1.5 || b.age > 14) balls.splice(i, 1);
  }
}

/**
 * Which way to swing the axe without being asked: -1 or 1 when an animal or snowball
 * is coming into reach, otherwise 0.
 */
export function axeTarget(enemies, player) {
  for (const b of enemies.snowballs ?? []) {
    const dx = b.x - player.x;
    if (b.y > player.y - SNOWBALL_RADIUS && b.y < player.y + 0.14 && Math.abs(dx) < AXE_REACH + 0.05) return Math.sign(dx) || player.facing;
  }
  for (const e of enemies) {
    if (e.dead || e.dying > 0) continue;
    const kind = KINDS[e.type];
    const dx = e.x - player.x;
    if (player.y < e.y + kind.height && player.y > e.y - 0.08 && Math.abs(dx) < AXE_REACH + kind.half) return Math.sign(dx) || player.facing;
  }
  return 0;
}

export function stepEnemies(enemies, player, dt) {
  stepSnowballs(enemies.snowballs ?? [], enemies.level, player, dt);
  for (const e of enemies) {
    if (e.dead) continue;
    if (e.dying > 0) {
      e.dying += dt;
      if (e.dying >= DEATH_TIME) e.dead = true;
      continue;
    }
    const kind = KINDS[e.type];
    e.hurt = Math.max(0, e.hurt - dt);
    const dx = player.x - e.x;
    const level = Math.abs(player.y - e.y) < 0.06;

    if (e.type === 'yeti') {
      e.dir = Math.sign(dx) || e.dir;
      e.throwIn -= dt;
      if (e.throwIn <= 0) {
        throwSnowball(e, player, enemies.snowballs);
        e.throwIn = THROW_EVERY;
      }
    }

    if (e.hurt === 0) {
      // Charge a climber on the same ledge, otherwise patrol.
      const alert = level && !player.door && player.x > e.min - 0.15 && player.x < e.max + 0.15;
      if (alert && Math.abs(dx) > 0.02) e.dir = Math.sign(dx);
      e.x += e.dir * (alert ? kind.charge : kind.speed) * dt;
      if (e.x >= e.max) { e.x = e.max; if (!alert) e.dir = -1; }
      if (e.x <= e.min) { e.x = e.min; if (!alert) e.dir = 1; }
    }

    // Did the axe connect? Each swing hits an animal once.
    const swing = player.attack;
    if (swing && swing.t >= ATTACK_HIT_AT && e.lastSwing !== swing.id) {
      const ahead = dx * -player.facing; // distance in the direction the climber faces
      const inHeight = player.y < e.y + kind.height && player.y > e.y - 0.08;
      if (inHeight && ahead > -0.02 && ahead < AXE_REACH + kind.half) {
        e.lastSwing = swing.id;
        e.hp--;
        e.hurt = 0.5;
        e.x = Math.max(e.min, Math.min(e.max, e.x + player.facing * 0.02));
        if (e.hp <= 0) e.dying = dt;
        continue;
      }
    }

    // Running into an animal knocks the climber off balance.
    const touching = Math.abs(dx) < kind.half + 0.012 && player.y < e.y + kind.height * 0.8 && player.y > e.y - 0.05;
    if (touching && e.hurt === 0 && player.safe <= 0 && !player.door) knockBack(player, Math.sign(dx) || -player.facing);
  }
}
