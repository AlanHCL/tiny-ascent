// Merges keyboard, Bluetooth/USB gamepad, on-screen keys and Quest controllers.

const keys = new Set();
addEventListener('keydown', (e) => {
  keys.add(e.code);
  if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => keys.clear());

const last = { jump: false, restart: false, repick: false, newLevel: false, select: false, music: false, attack: false };

export function readInput(session) {
  const held = {
    move: 0,
    run: keys.has('ShiftLeft') || keys.has('ShiftRight'),
    up: keys.has('ArrowUp') || keys.has('KeyW'),
    jump: keys.has('Space'),
    attack: keys.has('KeyF') || keys.has('KeyJ'),
    restart: keys.has('KeyR'),
    repick: false,
    newLevel: keys.has('KeyN'),
    select: false,
    music: false, // the M key is handled in main.js
  };
  if (keys.has('ArrowLeft') || keys.has('KeyA')) held.move -= 1;
  if (keys.has('ArrowRight') || keys.has('KeyD')) held.move += 1;

  const addStick = (x, y) => {
    if (Math.abs(x) > 0.2 && Math.abs(x) > Math.abs(held.move)) held.move = x;
    if (y < -0.6 && Math.abs(y) > Math.abs(x)) held.up = true;
  };
  const pressed = (pad, i) => Boolean(pad.buttons[i]?.pressed);

  if (session) {
    // xr-standard layout: 0 trigger, 1 grip, 3 stick click, 4 A/X, 5 B/Y, axes 2 and 3 are the stick.
    for (const source of session.inputSources) {
      const pad = source.gamepad;
      if (!pad) continue;
      addStick(pad.axes[2] ?? 0, pad.axes[3] ?? 0);
      held.jump ||= pressed(pad, 4);
      held.select ||= pressed(pad, 0);
      held.music ||= pressed(pad, 3);
      held.attack ||= pressed(pad, 0); // trigger
      held.run ||= pressed(pad, 1); // grip
      if (source.handedness === 'left') held.repick ||= pressed(pad, 5);
      else held.restart ||= pressed(pad, 5);
    }
  } else {
    for (const pad of navigator.getGamepads?.() ?? []) {
      if (!pad) continue;
      addStick(pad.axes[0] ?? 0, pad.axes[1] ?? 0);
      if (pressed(pad, 14)) held.move = -1;
      if (pressed(pad, 15)) held.move = 1;
      held.up ||= pressed(pad, 12);
      held.jump ||= pressed(pad, 0);
      held.restart ||= pressed(pad, 9);
      held.attack ||= pressed(pad, 2);
      held.run ||= pressed(pad, 5) || pressed(pad, 7);
      held.newLevel ||= pressed(pad, 3);
    }
  }

  const edges = {};
  for (const name of Object.keys(last)) {
    edges[name + 'Pressed'] = held[name] && !last[name];
    last[name] = held[name];
  }
  return { ...held, ...edges };
}
