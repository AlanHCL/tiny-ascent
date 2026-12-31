// Merges keyboard, Bluetooth/USB gamepad, on-screen keys and Quest controllers.

const keys = new Set();
addEventListener('keydown', (e) => {
  keys.add(e.code);
  // Leave these keys alone on the menus, where they press buttons and scroll.
  if ((e.code === 'Space' || e.code.startsWith('Arrow')) && !e.target.closest?.('#splash, .sheet')) e.preventDefault();
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => keys.clear());

// On-screen buttons, for pointing at with a Quest controller, a mouse or a finger.
// Each stands for one or more keys. A click lasts at least `min` ms, so that one
// click on a jump button gives a full jump.
const screen = new Map(); // key code -> { down, until }
let wheel = { x: 0, y: 0, until: 0 };
let runLocked = false;

for (const button of document.querySelectorAll('.pad [data-keys]')) {
  const codes = button.dataset.keys.split(' ');
  const press = (down) => (e) => {
    e.preventDefault();
    // Keeps a held button held if the pointer drifts off it. Not essential.
    if (down) try { button.setPointerCapture(e.pointerId); } catch {}
    button.classList.toggle('held', down);
    for (const code of codes) {
      // Even a quick click walks a visible step.
      const min = code === 'Space' ? 450 : codes.includes('Space') ? 350 : /Left|Right/.test(code) ? 300 : 80;
      const state = screen.get(code) ?? { down: false, until: 0 };
      state.down = down;
      if (down) state.until = performance.now() + min;
      screen.set(code, state);
    }
  };
  button.addEventListener('pointerdown', press(true));
  button.addEventListener('pointerup', press(false));
  button.addEventListener('pointercancel', press(false));
  button.addEventListener('lostpointercapture', press(false));
  button.addEventListener('contextmenu', (e) => e.preventDefault());
}
document.getElementById('run')?.addEventListener('click', (e) => {
  runLocked = !runLocked;
  e.currentTarget.setAttribute('aria-pressed', runLocked);
});

// A thumbstick used as a scroll wheel by the browser also moves the climber.
addEventListener('wheel', (e) => {
  if (e.target.closest?.('#splash, #saved')) return; // let the panels scroll
  e.preventDefault();
  wheel = { x: e.deltaX, y: e.deltaY, until: performance.now() + 160 };
}, { passive: false });

function has(code) {
  const state = screen.get(code);
  return keys.has(code) || Boolean(state && (state.down || performance.now() < state.until));
}

const last = { leftPinch: false, rightPinch: false, jump: false, restart: false, newLevel: false, select: false, music: false, attack: false, run: false, menu: false, navUp: false, navDown: false };

/** `hands` is what hands.js made of the tracked hands, or null with controllers. */
export function readInput(session, hands = null) {
  const held = {
    move: 0,
    run: runLocked || has('ShiftLeft') || has('ShiftRight'),
    up: has('ArrowUp') || has('KeyW'),
    down: has('ArrowDown') || has('KeyS'),
    jump: has('Space'),
    attack: has('KeyF') || has('KeyJ'),
    restart: has('KeyR'),
    menu: false,
    navUp: false,
    navDown: false,
    newLevel: has('KeyN'),
    select: false,
    leftPinch: false,
    rightPinch: false,
    music: false, // the M key is handled in main.js
  };
  if (has('ArrowLeft') || has('KeyA')) held.move -= 1;
  if (has('ArrowRight') || has('KeyD')) held.move += 1;
  if (!session && performance.now() < wheel.until) {
    if (Math.abs(wheel.x) > Math.abs(wheel.y)) held.move = Math.sign(wheel.x);
    else if (wheel.y < 0) held.up = true;
  }

  const addStick = (x, y) => {
    if (Math.abs(x) > 0.2 && Math.abs(x) > Math.abs(held.move)) held.move = x;
    if (y < -0.6 && Math.abs(y) > Math.abs(x)) held.up = true;
    if (y > 0.85 && Math.abs(y) > Math.abs(x)) held.down = true; // a firm pull, to avoid accidents
  };
  const pressed = (pad, i) => Boolean(pad.buttons[i]?.pressed);

  if (session) {
    // xr-standard layout: 0 trigger, 1 grip, 3 stick click, 4 A/X, 5 B/Y, 7 the left menu button.
    // Axes 2 and 3 are the stick. Pushing it up does nothing in play, as that happens by accident.
    for (const source of session.inputSources) {
      const pad = source.gamepad;
      // A tracked hand reports its pinch as a trigger too; hands.js reads hands instead.
      if (!pad || source.hand) continue;
      const x = pad.axes[2] ?? 0;
      const y = pad.axes[3] ?? 0;
      if (Math.abs(x) > 0.2 && Math.abs(x) > Math.abs(held.move)) held.move = x;
      if (Math.abs(y) > Math.abs(x)) {
        held.navUp ||= y < -0.6;
        held.navDown ||= y > 0.6;
        held.down ||= y > 0.85; // a firm pull, to avoid accidents
      }
      held.jump ||= pressed(pad, 4);
      held.attack ||= pressed(pad, 0); // trigger
      held.run ||= pressed(pad, 1); // grip
      held.select ||= pressed(pad, 0);
      held.music ||= pressed(pad, 3);
      if (source.handedness === 'left') held.menu ||= pressed(pad, 7) || pressed(pad, 5); // menu, or Y
      else held.up ||= pressed(pad, 5); // B goes through a cave
    }
    if (hands) {
      if (Math.abs(hands.move) > Math.abs(held.move)) held.move = hands.move;
      for (const name of ['run', 'jump', 'attack', 'down', 'menu']) held[name] ||= hands[name];
      held.leftPinch = hands.leftPinch;
      held.rightPinch = hands.rightPinch;
      held.select ||= hands.leftPinch || hands.rightPinch;
    }
  } else {
    for (const pad of navigator.getGamepads?.() ?? []) {
      if (!pad) continue;
      addStick(pad.axes[0] ?? 0, pad.axes[1] ?? 0);
      if (pressed(pad, 14)) held.move = -1;
      if (pressed(pad, 15)) held.move = 1;
      held.up ||= pressed(pad, 12);
      held.down ||= pressed(pad, 13);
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
