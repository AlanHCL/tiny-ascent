// Wolves and bears patrolling the ledges. No rendering here, so it can be tested in Node.

import { makeRng } from './level.js';
import { ATTACK_HIT_AT, knockBack } from './physics.js';

export const KINDS = {
  wolf: { hp: 1, half: 0.045, height: 0.085, speed: 0.09, charge: 0.2, room: 0.19 },
  bear: { hp: 3, half: 0.06, height: 0.13, speed: 0.05, charge: 0.11, room: 0.24 },
};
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

  // Ledges wide enough to hold an animal, well clear of the start, the flag and doorways.
  const hosts = level.platforms.filter((p) => p.id !== 0 && p.kind !== 'furniture' &&
    p.id !== level.goal.platform && p.y > 0.3 && p.x1 - p.x0 >= KINDS.wolf.room);
  for (let i = hosts.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [hosts[i], hosts[j]] = [hosts[j], hosts[i]];
  }
  const wanted = Math.round(level.platforms.length / 6);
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

export function stepEnemies(enemies, player, dt) {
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
