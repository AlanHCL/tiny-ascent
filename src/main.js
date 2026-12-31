import * as THREE from 'three';
import { generateLevel } from './level.js';
import { createPlayer, stepPlayer } from './physics.js';
import { DEMO_PLANES, wallFrame, wallFeatures, rayWall } from './room.js';
import { createCharacter } from './character.js';
import { buildLevel, createSign, PLATFORM_DEPTH } from './world.js';
import { readInput } from './input.js';
import { createMusic } from './music.js';
import { createEnemies, stepEnemies } from './enemies.js';
import { createAnimals } from './animals.js';

const $ = (id) => document.getElementById(id);
const VERSION = '7'; // shown on screen; raise it with each release
$('version').textContent = `Version ${VERSION}`;

// Fetches every file again, past the browser's cache, then reloads the page.
$('refresh').addEventListener('click', async () => {
  $('refresh').disabled = true;
  $('status').textContent = 'Downloading the latest version...';
  const loaded = performance.getEntriesByType('resource')
    .map((entry) => entry.name)
    .filter((url) => url.startsWith(location.origin));
  try {
    await Promise.all([location.href, ...loaded].map(async (url) => {
      const response = await fetch(url, { cache: 'reload' });
      if (!response.ok) throw new Error(`${response.status} for ${url}`);
    }));
    location.reload();
  } catch (e) {
    $('status').textContent = `Could not reload: ${e.message}`;
    $('refresh').disabled = false;
  }
});
const params = new URLSearchParams(location.search);
let seed = Number(params.get('seed')) || 1;

const music = createMusic();
const showMusic = () => { $('music').textContent = `Music: ${music.on ? 'on' : 'off'}`; };
addEventListener('pointerdown', () => music.start());
addEventListener('keydown', (e) => {
  music.start();
  if (e.code === 'KeyM') { music.toggle(); showMusic(); }
});
$('music').addEventListener('click', () => { music.toggle(); showMusic(); });

// The desktop view sits above the row of on-screen buttons.
const viewHeight = () => innerHeight - $('pad').offsetHeight;

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, viewHeight());
renderer.xr.enabled = true;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(50, innerWidth / viewHeight(), 0.02, 30);
scene.add(new THREE.HemisphereLight(0xeaf4ff, 0x4a4f63, 1.9));

const wallGroup = new THREE.Group(); // wall space
wallGroup.matrixAutoUpdate = false;
scene.add(wallGroup);
const character = createCharacter();
wallGroup.add(character.root);
const sign = createSign();
wallGroup.add(sign);

// The sun moves with the wall, so ledges and the climber cast soft shadows onto it.
const sun = new THREE.DirectionalLight(0xfff3e0, 1.9);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.radius = 3;
sun.shadow.bias = -0.0004;
wallGroup.add(sun, sun.target);
const shadowCatcher = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShadowMaterial({ opacity: 0.28 }));
shadowCatcher.receiveShadow = true;
wallGroup.add(shadowCatcher);

function lightWall({ width, height }) {
  sun.target.position.set(width / 2, height / 2, 0);
  sun.position.set(width / 2 - 0.5, height / 2 + 1.3, 1.5);
  const reach = Math.hypot(width, height) / 2 + 0.2;
  Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 0.1, far: 5 });
  sun.shadow.camera.updateProjectionMatrix();
  shadowCatcher.scale.set(width, height, 1);
  shadowCatcher.position.set(width / 2, height / 2, 0.0015);
}

let mode = 'preview'; // 'preview' | 'picking' | 'playing'
let frame = null;
let features = null;
let level = null;
let player = null;
let levelMesh = null;
let enemies = [];
let animals = null;
let best = 0;

function placeWall(newFrame, planes) {
  frame = newFrame;
  features = wallFeatures(frame, planes);
  wallGroup.matrix.makeBasis(
    new THREE.Vector3(...frame.right), new THREE.Vector3(0, 1, 0), new THREE.Vector3(...frame.normal),
  ).setPosition(...frame.origin);
  wallGroup.matrixWorldNeedsUpdate = true;
  lightWall(frame);
  newLevel();
}

function newLevel() {
  if (levelMesh) {
    wallGroup.remove(levelMesh);
    levelMesh.traverse((o) => o.geometry?.dispose());
  }
  level = generateLevel({ width: frame.width, height: frame.height, ...features, seed });
  levelMesh = buildLevel(level);
  wallGroup.add(levelMesh);
  sign.position.set(Math.min(frame.width - 0.32, Math.max(0.32, frame.width / 2)), frame.height + 0.12, 0.02);
  restart();
}

function restart() {
  player = createPlayer(level);
  enemies = createEnemies(level, seed);
  if (animals) wallGroup.remove(animals.root);
  animals = createAnimals(enemies);
  wallGroup.add(animals.root);
  best = 0;
}

// ---------- desktop preview ----------

const demoRoom = new THREE.Group();
{
  const add = (w, h, d, color, x, y, z) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color, roughness: 1 }));
    m.position.set(x, y, z);
    demoRoom.add(m);
  };
  add(3, 2.4, 0.04, 0xd9d2c5, 0, 1.2, -1.52); // wall
  add(3.4, 0.04, 2, 0x8b7765, 0, -0.02, -0.5); // floor
  add(0.8, 0.7, 0.01, 0x9fd3f0, 0.65, 1.35, -1.495); // window
  add(0.4, 0.4, 0.01, 0xa56f8f, -0.8, 1.55, -1.495); // picture
  add(0.7, 0.03, 0.45, 0x7a4f2b, -1.0, 0.535, -1.275); // table top
  for (const x of [-1.31, -0.69]) add(0.04, 0.52, 0.04, 0x5e3b1f, x, 0.26, -1.09);
}
scene.add(demoRoom);

let follow = params.has('follow');
addEventListener('keydown', (e) => { if (e.code === 'KeyC') follow = !follow; });

const focus = new THREE.Vector3(0, 1.22, -1.5);
const target = new THREE.Vector3();
function updatePreviewCamera(dt) {
  if (follow) target.set(player.x, player.y + 0.1, PLATFORM_DEPTH / 2).applyMatrix4(wallGroup.matrix);
  else target.set(0, 1.22, -1.5);
  focus.lerp(target, Math.min(1, dt * 4));
  // Far enough back to fit the whole wall whatever the window shape.
  const half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const fit = Math.max(1.52 / half, 1.6 / (half * camera.aspect));
  camera.position.set(focus.x, focus.y, focus.z + (follow ? 1.1 : fit));
  camera.lookAt(focus);
}

addEventListener('resize', () => {
  if (renderer.xr.isPresenting) return;
  camera.aspect = innerWidth / viewHeight();
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, viewHeight());
});

// ---------- headset ----------

const picker = new THREE.Group(); // wall outlines and pointer while choosing
scene.add(picker);
const prompt = createSign(0.7, 0.23);
scene.add(prompt);
prompt.visible = false;
const pointer = new THREE.Line(
  new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, -1)]),
  new THREE.LineBasicMaterial({ color: 0xffd23f }),
);
const controller = renderer.xr.getController(0);
const controller2 = renderer.xr.getController(1);
let activeController = controller;
for (const c of [controller, controller2]) {
  c.addEventListener('selectstart', () => { activeController = c; c.add(pointer); });
  scene.add(c);
}
controller.add(pointer);

let session = null;
let pickStarted = 0;
let captureAsked = false;
let scanNote = '';

// Opens the headset's Space Setup. Browsers allow this once per AR session.
function scanRoom() {
  if (!session.initiateRoomCapture) {
    scanNote = 'Rescan in Settings, Physical Space';
  } else if (captureAsked) {
    scanNote = 'To scan again, quit AR and restart it';
  } else {
    captureAsked = true;
    scanNote = '';
    session.initiateRoomCapture().then(
      () => { pickStarted = performance.now(); },
      (e) => {
        console.warn('Room capture failed', e);
        scanNote = 'Scan failed: use Settings, Physical Space';
      },
    );
  }
}

function startPicking() {
  mode = 'picking';
  scanNote = '';
  pickStarted = performance.now();
  wallGroup.visible = false;
  picker.visible = true;
  pointer.visible = true;
  prompt.visible = true;
}

function readPlanes(xrFrame) {
  const space = renderer.xr.getReferenceSpace();
  const planes = [];
  const m = new THREE.Matrix4();
  const v = new THREE.Vector3();
  for (const plane of xrFrame.detectedPlanes ?? []) {
    const pose = xrFrame.getPose(plane.planeSpace, space);
    if (!pose) continue;
    m.fromArray(pose.transform.matrix);
    planes.push({
      label: plane.semanticLabel ?? (plane.orientation === 'vertical' ? 'wall' : ''),
      points: plane.polygon.map((p) => v.set(p.x, p.y, p.z).applyMatrix4(m).toArray()),
      normal: new THREE.Vector3(0, 1, 0).transformDirection(m).toArray(),
    });
  }
  return planes;
}

/** A blank wall 1.8 m in front of the player, for when there is no usable scan. */
function virtualWall(head, forward) {
  const f = new THREE.Vector3(forward.x, 0, forward.z).normalize();
  const centre = new THREE.Vector3(head.x, 0, head.z).addScaledVector(f, 1.8);
  const right = new THREE.Vector3(-f.z, 0, f.x);
  const corner = (s, y) => centre.clone().addScaledVector(right, s * 1.2).setY(y).toArray();
  return {
    label: 'wall',
    normal: [-f.x, 0, -f.z],
    points: [corner(-1, 0), corner(1, 0), corner(1, 2.2), corner(-1, 2.2)],
  };
}

const outlineWall = new THREE.LineBasicMaterial({ color: 0x66ccff });
const outlineAimed = new THREE.LineBasicMaterial({ color: 0xffd23f });

function updatePicking(xrFrame, input) {
  const xrCamera = renderer.xr.getCamera();
  const head = new THREE.Vector3().setFromMatrixPosition(xrCamera.matrixWorld);
  const forward = new THREE.Vector3(0, 0, -1).transformDirection(xrCamera.matrixWorld);
  const planes = readPlanes(xrFrame);
  const walls = planes
    .filter((p) => p.label === 'wall')
    .map((p) => wallFrame(p, head.toArray()))
    .filter(Boolean);
  const waited = performance.now() - pickStarted;

  // With no scan yet, ask the headset to run Space Setup (allowed once per session).
  if (input.jumpPressed || (!planes.length && waited > 2500 && !captureAsked && session.initiateRoomCapture)) {
    scanRoom();
  }
  const fallback = !walls.length && waited > 4000;
  if (fallback) walls.push(wallFrame(virtualWall(head, forward), head.toArray()));

  const from = new THREE.Vector3().setFromMatrixPosition(activeController.matrixWorld);
  const dir = new THREE.Vector3(0, 0, -1).transformDirection(activeController.matrixWorld);
  let aimed = null;
  for (const w of walls) {
    const hit = rayWall(w, from.toArray(), dir.toArray());
    if (hit && (!aimed || hit.t < aimed.hit.t)) aimed = { wall: w, hit };
  }
  pointer.scale.z = aimed ? aimed.hit.t : 2;

  for (const line of picker.children) line.geometry.dispose();
  picker.clear();
  for (const w of walls) {
    const at = (x, y) => new THREE.Vector3(...w.origin)
      .addScaledVector(new THREE.Vector3(...w.right), x)
      .addScaledVector(new THREE.Vector3(...w.normal), 0.01)
      .setY(y);
    const points = [at(0, 0.01), at(w.width, 0.01), at(w.width, w.height), at(0, w.height)];
    picker.add(new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints(points), aimed?.wall === w ? outlineAimed : outlineWall,
    ));
  }

  prompt.position.copy(head).addScaledVector(forward, 1);
  prompt.lookAt(head);
  prompt.position.y -= 0.15;
  const message = fallback ? 'No scanned wall found\nAim at the outline and pull the trigger'
    : walls.length ? 'Choose a wall\nAim at it and pull the trigger'
      : 'Looking for your walls...';
  const seen = planes.filter((p) => p.label === 'wall').length;
  prompt.setText(`${message}\n${scanNote || 'A: scan the room again'}\nHeadset reports ${seen} walls, ${planes.length - seen} other surfaces (v${VERSION})`);

  if (input.selectPressed && aimed) {
    placeWall(aimed.wall, planes);
    mode = 'playing';
    wallGroup.visible = true;
    picker.visible = false;
    pointer.visible = false;
    prompt.visible = false;
  }
}

async function enterAR() {
  music.start(); // while we still have the click that allows sound
  try {
    session = await navigator.xr.requestSession('immersive-ar', {
      requiredFeatures: ['local-floor'],
      optionalFeatures: ['plane-detection'],
    });
    renderer.xr.setReferenceSpaceType('local-floor');
    await renderer.xr.setSession(session);
  } catch (e) {
    $('status').textContent = `Could not start AR: ${e.message}`;
    return;
  }
  demoRoom.visible = false;
  captureAsked = false;
  startPicking();
  session.addEventListener('end', () => {
    session = null;
    mode = 'preview';
    demoRoom.visible = true;
    wallGroup.visible = true;
    picker.visible = prompt.visible = pointer.visible = false;
    placeDemoWall();
  });
  // Recentring the headset moves the origin, so the wall has to be chosen again.
  renderer.xr.getReferenceSpace()?.addEventListener('reset', startPicking);
}

function placeDemoWall() {
  placeWall(wallFrame(DEMO_PLANES[0], [0, 1.5, 0]), DEMO_PLANES);
}

navigator.xr?.isSessionSupported('immersive-ar').then((ok) => {
  if (!ok) return;
  $('enter').hidden = false;
  $('enter').addEventListener('click', enterAR);
});

// ---------- loop ----------

placeDemoWall();

const FIXED = 1 / 120;
let previous = null;
let accumulator = 0;
let jumpQueued = false;
let attackQueued = false;

renderer.setAnimationLoop((now, xrFrame) => {
  const dt = previous === null ? FIXED : Math.min(0.05, (now - previous) / 1000);
  previous = now;
  const input = readInput(renderer.xr.isPresenting ? session : null);
  if (input.musicPressed) { music.toggle(); showMusic(); }
  music.update();

  if (mode === 'picking') {
    if (xrFrame) updatePicking(xrFrame, input);
  } else {
    if (input.repickPressed && session) startPicking();
    if (input.newLevelPressed) {
      seed++;
      newLevel();
    }
    if (input.restartPressed) restart();

    jumpQueued ||= input.jumpPressed;
    attackQueued ||= input.attackPressed;
    accumulator += dt;
    while (accumulator >= FIXED) {
      stepPlayer(player, { ...input, jumpPressed: jumpQueued, attackPressed: attackQueued }, level, FIXED);
      stepEnemies(enemies, player, FIXED);
      jumpQueued = false;
      attackQueued = false;
      accumulator -= FIXED;
    }

    levelMesh.wave(now / 1000);
    animals.update(dt, now / 1000);
    const inDoor = character.update(player, dt, now / 1000);
    character.root.position.set(player.x, player.y, PLATFORM_DEPTH * (0.55 - 0.45 * inDoor));

    best = Math.max(best, player.grounded ? player.y : 0);
    const controls = session ? 'Stick: move, up: door  A: jump\nGrip: run  Trigger: axe  B: restart  Y: walls'
      : 'Arrows: move, up: door  Space: jump  F: axe\nShift: run  R: restart  N: new level  C: camera';
    sign.setText(player.won
      ? `You reached the top!\n${session ? 'B: play again' : 'R: play again   N: new level'}`
      : `Height ${Math.round(best * 100)} / ${Math.round(level.goal.y * 100)} cm\n${controls}`);
  }

  if (!renderer.xr.isPresenting) updatePreviewCamera(dt);
  renderer.render(scene, camera);
});

// Read-only hook for automated tests.
window.tinyAscent = { get state() { return { mode, level, player, frame, features, enemies }; } };
