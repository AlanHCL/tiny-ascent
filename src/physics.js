// Character movement in wall space. No rendering here, so it can be tested in Node.

export const GRAVITY = 2.5;
export const WALK_SPEED = 0.45;
export const RUN_SPEED = 0.75;
export const JUMP_SPEED = 1.05; // about 22 cm of jump height
export const GLIDE_FALL = 0.22;
export const GLIDE_AFTER = 0.12; // drop below the take-off point before the canopy opens
export const DOOR_TIME = 0.7;
export const ATTACK_TIME = 0.32;
export const ATTACK_HIT_AT = 0.1; // the moment in a swing when the axe lands
const HALF_FOOT = 0.015;
const COYOTE = 0.1;

export function createPlayer(level) {
  return {
    x: level.startX ?? level.width / 2, y: 0, vx: 0, vy: 0,
    grounded: true, platform: 0, facing: 1, running: false,
    takeoffY: 0, airTime: 0, gliding: false, jumping: false,
    door: null, won: false, upWasHeld: false, downWasHeld: false,
    attack: null, swings: 0, knock: 0, knockDir: 0, safe: 0,
  };
}

export function knockBack(s, direction) {
  s.knock = 0.3;
  s.knockDir = direction;
  s.safe = 1.3; // time to get away before being hit again
  s.vy = 0.55;
  s.grounded = false;
  s.jumping = true;
  s.airTime = 0;
  s.attack = null;
}

const standsOn = (p, x) => x >= p.x0 - HALF_FOOT && x <= p.x1 + HALF_FOOT;

/** input: { move: -1..1, run: boolean, jump: boolean (held), jumpPressed: boolean, attackPressed: boolean, up: boolean, down: boolean } */
export function stepPlayer(s, input, level, dt) {
  const upPressed = input.up && !s.upWasHeld;
  s.upWasHeld = input.up;
  const downPressed = input.down && !s.downWasHeld;
  s.downWasHeld = input.down;
  s.safe = Math.max(0, s.safe - dt);
  if (s.attack) {
    s.attack.t += dt;
    if (s.attack.t >= ATTACK_TIME) s.attack = null;
  }
  if (input.attackPressed && !s.attack && !s.gliding && !s.door) s.attack = { t: 0, id: ++s.swings };

  if (s.door) {
    const d = s.door;
    const before = d.t;
    d.t += dt;
    if (before < DOOR_TIME / 2 && d.t >= DOOR_TIME / 2) {
      const exit = level.doors[d.to];
      s.x = exit.x;
      s.y = s.takeoffY = exit.y;
      s.platform = exit.platform;
      s.safe = 1; // a moment to get your bearings
    }
    if (d.t >= DOOR_TIME) s.door = null;
    return s;
  }

  const move = Math.max(-1, Math.min(1, input.move));
  if (Math.abs(move) > 0.1) s.facing = Math.sign(move);
  s.running = Boolean(input.run) && Math.abs(move) > 0.1;
  s.vx = Math.abs(move) > 0.1 ? move * (s.running ? RUN_SPEED : WALK_SPEED) : 0;

  if (s.knock > 0) {
    s.knock -= dt;
    s.vx = s.knockDir * 0.4;
    s.running = false;
  }

  if (s.grounded && upPressed) {
    const door = level.doors.find((d) => d.platform === s.platform && Math.abs(d.x - s.x) < 0.05);
    if (door) {
      s.door = { t: 0, from: door.id, to: door.to };
      s.x = door.x;
      s.vx = 0;
      return s;
    }
  }

  // Drop off the ledge he is standing on. The floor has nothing below it.
  if (downPressed && s.grounded && s.platform !== 0) {
    s.grounded = false;
    s.y -= 0.002;
    s.vy = 0;
    s.airTime = COYOTE;
  }

  if (input.jumpPressed && !s.gliding && (s.grounded || (!s.jumping && s.airTime < COYOTE))) {
    s.vy = JUMP_SPEED;
    s.grounded = false;
    s.jumping = true;
  }
  // Letting go early gives a shorter hop.
  if (s.jumping && s.knock <= 0 && !input.jump && s.vy > JUMP_SPEED * 0.45) s.vy = JUMP_SPEED * 0.45;

  // A tower has no ends: walking right round brings you back.
  s.x = level.wrap ? (s.x + s.vx * dt + level.width) % level.width
    : Math.max(0.02, Math.min(level.width - 0.02, s.x + s.vx * dt));

  if (s.grounded) {
    if (!standsOn(level.platforms[s.platform], s.x)) {
      s.grounded = false;
      s.airTime = 0;
      s.vy = 0;
    }
  }

  if (!s.grounded) {
    s.airTime += dt;
    const prevY = s.y;
    if (s.vy < 0 && s.takeoffY - s.y > GLIDE_AFTER) s.gliding = true;
    // The open canopy replaces gravity: ease towards a steady, gentle sink.
    if (s.gliding) s.vy += (-GLIDE_FALL - s.vy) * Math.min(1, dt * 14);
    else s.vy -= GRAVITY * dt;
    s.y += s.vy * dt;

    if (s.vy <= 0) {
      // Highest platform crossed during this step.
      let hit = null;
      for (const p of level.platforms) {
        if (p.y <= prevY + 1e-9 && p.y >= s.y && standsOn(p, s.x) && (!hit || p.y > hit.y)) hit = p;
      }
      if (hit) {
        s.y = s.takeoffY = hit.y;
        s.vy = 0;
        s.platform = hit.id;
        s.grounded = true;
        s.gliding = false;
        s.jumping = false;
        s.airTime = 0;
      }
    }
  }

  if (s.grounded && s.platform === level.goal.platform && Math.abs(s.x - level.goal.x) < 0.07) s.won = true;
  return s;
}
