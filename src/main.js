import * as THREE from 'three';
import { generateLevel, generateTower } from './level.js';
import { createPlayer, stepPlayer } from './physics.js';
import { DEMO_PLANES, DEMO_ROOM, wallFrame, rayWall } from './room.js';
import { chainWalls, makeStrip, locate, stripFeatures, sliceLevel } from './strip.js';
import { createCharacter } from './character.js';
import { createScenery } from './scenery.js';
import { buildRockFace } from './rockface.js';
import { createCelebration } from './celebration.js';
import { buildLevel, createSign, PLATFORM_DEPTH } from './world.js';
import { readInput } from './input.js';
import { createMusic } from './music.js';
import { createEnemies, stepEnemies } from './enemies.js';
import { createAnimals } from './animals.js';
import { packRoom, savedWalls } from './saved.js';
import { createRoomPanel, loadRoom, saveRoom, photoFor, takeRoomFromLink, isPhone, isHeadset, prefersMine, preferMine } from './myroom.js';
import { createRoomView } from './roomview.js';
import { createMenu } from './menu.js';
import { tidyRoom } from './tidy.js';
import { towerStrip, towerAngle, towerRadius } from './towershape.js';
import { buildMountain, bend } from './tower.js';
import { floorHit, addCorner, markedPlanes, HEIGHTS } from './marking.js';

const $ = (id) => document.getElementById(id);
const VERSION = '23'; // shown on screen; raise it with each release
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

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.xr.enabled = true;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.02, 30);
scene.add(new THREE.HemisphereLight(0xeaf4ff, 0x4a4f63, 1.9));

const stage = new THREE.Group(); // everything that belongs to the game
scene.add(stage);
const wallGroups = new THREE.Group(); // one per wall, each in that wall's own coordinates
stage.add(wallGroups);
const character = createCharacter();
stage.add(character.root);
const sign = createSign();
stage.add(sign);
const celebration = createCelebration();
stage.add(celebration.root);
let celebrated = false;

function endCelebration() {
  celebrated = false;
  celebration.stop();
  $('won').hidden = true;
}

// The sun follows the climber from wall to wall, casting soft shadows onto the one he is on.
const sun = new THREE.DirectionalLight(0xfff3e0, 1.9);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.radius = 3;
sun.shadow.bias = -0.0004;
stage.add(sun, sun.target);
const shadowMaterial = new THREE.ShadowMaterial({ opacity: 0.28 });
let litWall = -1;

function lightWall(index) {
  if (strip.tower) {
    // The sun comes round with the climber, so that his side of the mountain is lit.
    index = Math.round(player.x * 8);
    if (index === litWall) return;
    litWall = index;
    const { center, height } = strip.tower;
    const angle = towerAngle(strip.tower, index / 8) - 0.35;
    sun.target.position.set(center[0], height / 2, center[2]);
    sun.position.set(center[0] + Math.sin(angle) * 1.6, height / 2 + 1.3, center[2] + Math.cos(angle) * 1.6);
    Object.assign(sun.shadow.camera, { left: -1.3, right: 1.3, top: 1.3, bottom: -1.3, near: 0.1, far: 5 });
    sun.shadow.camera.updateProjectionMatrix();
    return;
  }
  if (index === litWall) return;
  litWall = index;
  const { origin, right, normal, width, height } = strip.frames[index];
  const at = (x, y, z) => new THREE.Vector3(...origin)
    .addScaledVector(new THREE.Vector3(...right), x)
    .addScaledVector(new THREE.Vector3(...normal), z)
    .setY(y);
  sun.target.position.copy(at(width / 2, height / 2, 0));
  sun.position.copy(at(width / 2 - 0.5, height / 2 + 1.3, 1.5));
  const reach = Math.hypot(width, height) / 2 + 0.2;
  Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 0.1, far: 5 });
  sun.shadow.camera.updateProjectionMatrix();
}

/** Puts an object at a position on the strip, facing out from whichever wall that is. */
function place(object, x, y, depth) {
  const spot = locate(strip, x, y, depth);
  object.position.set(...spot.position);
  object.rotation.y = spot.yaw;
  return spot.wall;
}

let mode = 'preview'; // 'preview' | 'picking' | 'marking' | 'playing'
let strip = null;
let features = null;
let allAround = params.get('walls') === 'all';
let chosen = null; // the wall picked, its neighbours and the scan, so the option can be changed
let level = null;
let player = null;
let levelMeshes = [];
let enemies = [];
let animals = null;
let best = 0;

function placeWall(first, others, planes) {
  chosen = { first, others, planes };
  strip = makeStrip(allAround ? chainWalls(first, others) : [first]);
  features = stripFeatures(strip, planes);
  newLevel();
}

let mountain = false;

function newLevel() {
  for (const group of wallGroups.children) group.traverse((o) => o.geometry?.dispose());
  wallGroups.clear();
  const size = { width: strip.width, height: strip.height, seed };
  level = strip.tower ? generateTower(size)
    : generateLevel({ ...size, ...features, tour: strip.frames.length > 1, seams: strip.seams });
  // On the web page the walls are mountain faces, apart from any you have added a photo of.
  mountain = !session && !strip.tower;
  if (mountain) {
    demoRoom.visible = demoSides.visible = false;
    for (const mesh of roomView?.children ?? []) mesh.visible = mesh.userData.photo === true;
  }
  levelMeshes = strip.tower ? buildTowerMeshes() : strip.frames.map((f, i) => {
    const group = new THREE.Group();
    group.matrixAutoUpdate = false;
    group.matrix.makeBasis(
      new THREE.Vector3(...f.right), new THREE.Vector3(0, 1, 0), new THREE.Vector3(...f.normal),
    ).setPosition(...f.origin);
    const slice = sliceLevel(level, strip, i);
    const mesh = buildLevel(slice);
    const catcher = new THREE.Mesh(new THREE.PlaneGeometry(f.width, f.height), shadowMaterial);
    catcher.position.set(f.width / 2, f.height / 2, 0.0015);
    catcher.receiveShadow = true;
    group.add(mesh, catcher);
    if (mountain && !(f.key && photoFor(f.key))) {
      catcher.visible = false; // the rock takes the shadows itself
      const joined = strip.frames.length > 1;
      group.add(buildRockFace(f.width, f.height, slice.platforms.filter((p) => p.kind === 'furniture'), PLATFORM_DEPTH,
        { joined, seed: i * 17 }));
    }
    wallGroups.add(group);
    return mesh;
  });
  litWall = -1;
  const first = strip.frames[0].width;
  if (strip.tower) sign.position.set(strip.tower.center[0], strip.height + 0.65, strip.tower.center[2]);
  else place(sign, Math.min(first - 0.32, Math.max(0.32, first / 2)), strip.height + 0.12, 0.02);
  restart();
}

/** The mountain, its ledges and caves wrapped round it, and the flag on top. */
function buildTowerMeshes() {
  const ledges = bend(buildLevel({ platforms: level.platforms, doors: level.doors, goal: null }), strip.tower);
  const flag = buildLevel({ platforms: [], doors: [], goal: { x: 0, y: 0 } });
  place(flag, level.goal.x, level.goal.y, 0);
  wallGroups.add(buildMountain(strip.tower), ledges, flag);
  return [flag];
}

/** Puts a tower on the floor at `spot`, its start facing `viewer`. */
function placeTower(spot, viewer) {
  strip = towerStrip(spot, viewer);
  features = { keepouts: [], ledges: [] };
  newLevel();
}

function restart() {
  endCelebration();
  player = createPlayer(level);
  enemies = createEnemies(level, seed);
  if (animals) stage.remove(animals.root);
  animals = createAnimals(enemies, place);
  stage.add(animals.root);
  best = 0;
}

// ---------- desktop preview ----------

const scenery = createScenery(); // web view only
scene.add(scenery);

const demoRoom = new THREE.Group();
{
  const add = (w, h, d, color, x, y, z) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color, roughness: 1 }));
    m.position.set(x, y, z);
    demoRoom.add(m);
  };
  add(3, 2.4, 0.04, 0xd9d2c5, 0, 1.2, -1.52); // wall
  add(0.8, 0.7, 0.01, 0x9fd3f0, 0.65, 1.35, -1.495); // window
  add(0.4, 0.4, 0.01, 0xa56f8f, -0.8, 1.55, -1.495); // picture
  add(0.7, 0.03, 0.45, 0x7a4f2b, -1.0, 0.535, -1.275); // table top
  for (const x of [-1.31, -0.69]) add(0.04, 0.52, 0.04, 0x5e3b1f, x, 0.26, -1.09);
}
scene.add(demoRoom);

// The other sides of the pretend room. One-sided, so they never block the view.
const demoSides = new THREE.Group();
for (const plane of DEMO_ROOM.slice(DEMO_PLANES.length)) {
  const f = wallFrame(plane, [0, 1.5, 0], 0.2);
  const colour = { door: 0x8a6a4f, window: 0x9fd3f0 }[plane.label] ?? 0xcfc8bb;
  const height = plane.points[2][1] - plane.points[0][1];
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(f.width, height), new THREE.MeshStandardMaterial({ color: colour, roughness: 1 }));
  panel.position.set(...[0, 1, 2].map((i) => f.origin[i] + f.right[i] * f.width / 2 + f.normal[i] * (plane.label === 'wall' ? -0.02 : -0.014)));
  panel.position.y = plane.points[0][1] + height / 2;
  panel.rotation.y = Math.atan2(f.normal[0], f.normal[2]);
  demoSides.add(panel);
}
scene.add(demoSides);

// How much of the wall the flat view shows: half the height and width to fit, in metres.
// AR is never zoomed: there you just walk closer.
const ZOOMS = [['Near', 0.42], ['Medium', 0.7], ['Whole view', Infinity]];
// Small screens start near; there is room to see more on a tablet or computer.
let zoom = Math.min(innerWidth, innerHeight) < 600 ? 0.42 : 0.7;
const zoomName = () => ZOOMS.reduce((best, z) => (Math.abs(z[1] - zoom) < Math.abs(best[1] - zoom) || zoom === z[1] ? z : best), ZOOMS[0])[0];
const showZoom = () => { $('zoom').textContent = `\u{1F50D} ${zoomName()}`; };
function nextZoom() {
  const i = ZOOMS.findIndex((z) => z[0] === zoomName());
  zoom = ZOOMS[(i + 1) % ZOOMS.length][1];
  showZoom();
}
$('zoom').addEventListener('click', nextZoom);
showZoom();
addEventListener('keydown', (e) => { if (e.code === 'KeyC') nextZoom(); });

// Pinching the picture zooms too.
const fingers = new Map();
let spread = 0;
renderer.domElement.addEventListener('pointerdown', (e) => fingers.set(e.pointerId, e));
for (const type of ['pointerup', 'pointercancel', 'pointerleave']) {
  renderer.domElement.addEventListener(type, (e) => { fingers.delete(e.pointerId); spread = 0; });
}
renderer.domElement.addEventListener('pointermove', (e) => {
  if (!fingers.has(e.pointerId)) return;
  fingers.set(e.pointerId, e);
  if (fingers.size !== 2) return;
  const [a, b] = [...fingers.values()];
  const now = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
  if (spread > 0 && now > 0) {
    zoom = Math.max(0.3, Math.min(1.6, (Number.isFinite(zoom) ? zoom : 1.6) * (spread / now)));
    showZoom();
  }
  spread = now;
});

/** The flat view sits below the top bar and, on upright screens, above the controls. */
function fitView() {
  if (renderer.xr.isPresenting) return;
  const top = $('topbar').offsetHeight;
  const bottom = innerHeight > innerWidth && $('pad').offsetHeight ? $('pad').offsetHeight + 12 : 0;
  const height = Math.max(120, innerHeight - top - bottom);
  camera.aspect = innerWidth / height;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, height);
  renderer.domElement.style.top = `${top}px`;
}
addEventListener('resize', fitView);

const focus = new THREE.Vector3(0, 1.22, -1.5);
const eye = new THREE.Vector3(0, 1.22, 1);
const target = new THREE.Vector3();
const wanted = new THREE.Vector3();
let cameraAngle = null;

/** On a tower the camera swings round to stay in front of the climber. */
function updateTowerCamera(dt) {
  const tower = strip.tower;
  const half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const whole = !Number.isFinite(zoom);
  const aim = towerAngle(tower, player.x);
  cameraAngle ??= aim;
  cameraAngle += Math.atan2(Math.sin(aim - cameraAngle), Math.cos(aim - cameraAngle)) * Math.min(1, dt * 4);
  const distance = whole ? Math.max((tower.height / 2 + 0.3) / half, 0.8 / (half * camera.aspect))
    : Math.max(zoom / half, zoom / (half * camera.aspect));
  const y = whole ? tower.height / 2 + 0.1 : Math.max(player.y + 0.08, distance * half - 0.14);
  const radius = towerRadius(tower, y);
  const [cx, , cz] = tower.center;
  const out = (r) => [cx + Math.sin(cameraAngle) * r, y, cz + Math.cos(cameraAngle) * r];
  focus.lerp(target.set(...out(radius)), Math.min(1, dt * 5));
  eye.lerp(wanted.set(...out(radius + distance)), Math.min(1, dt * 5));
  // Never let the glide between two views pass through the mountain.
  const flat = Math.hypot(eye.x - cx, eye.z - cz);
  if (flat < radius + distance * 0.9) eye.set(...out(radius + distance));
  camera.position.copy(eye);
  camera.lookAt(focus);
}

function updatePreviewCamera(dt) {
  if (strip.tower) return updateTowerCamera(dt);
  const around = strip.frames.length > 1;
  const half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const whole = !Number.isFinite(zoom);
  if (!whole || around) {
    // Look at the climber from in front of whichever wall he is on.
    const distance = whole ? 2.3 : Math.max(zoom / half, zoom / (half * camera.aspect));
    const seenX = distance * half * camera.aspect;
    const seenY = distance * half;
    const i = locate(strip, player.x, 0, 0).wall;
    const { width } = strip.frames[i];
    // Do not look far past the ends of the wall or below the floor.
    const margin = Math.min(whole ? 0.9 : seenX * 0.8, width / 2);
    const x = strip.starts[i] + Math.max(margin, Math.min(width - margin, player.x - strip.starts[i]));
    const y = Math.max(player.y + 0.08, seenY - 0.14);
    const spot = locate(strip, x, y, PLATFORM_DEPTH / 2);
    target.set(...spot.position);
    wanted.copy(target).addScaledVector(new THREE.Vector3(...strip.frames[spot.wall].normal), distance);
  } else {
    // Far enough back to fit the whole wall whatever the window shape.
    const { origin, right, normal, width, height } = strip.frames[0];
    const fit = Math.max((height / 2 + (mountain ? 0.48 : 0.2)) / half, (width / 2 + 0.1) / (half * camera.aspect));
    target.set(origin[0] + (right[0] * width) / 2, height / 2 + 0.02, origin[2] + (right[2] * width) / 2);
    wanted.copy(target).addScaledVector(new THREE.Vector3(...normal), fit);
  }
  focus.lerp(target, Math.min(1, dt * 5));
  eye.lerp(wanted, Math.min(1, dt * 5));
  camera.position.copy(eye);
  camera.lookAt(focus);
}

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
  for (const type of ['selectstart', 'squeezestart']) {
    c.addEventListener(type, () => { activeController = c; c.add(pointer); });
  }
  scene.add(c);
}
controller.add(pointer);

let session = null;
const menu = createMenu();
scene.add(menu.object);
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

// ---------- marking walls by hand ----------

let marked = null; // walls marked this AR session, used instead of the scan
let roomCentre = null; // the middle of the scanned floor, if there is one
let corners = [];
let wallHeight = HEIGHTS.start;
let markNote = '';
const guides = new THREE.Group(); // the walls marked so far
const reticle = new THREE.Mesh(
  new THREE.RingGeometry(0.035, 0.05, 32).rotateX(-Math.PI / 2),
  new THREE.MeshBasicMaterial({ color: 0xffd23f, side: THREE.DoubleSide }),
);
picker.parent.add(guides, reticle);
guides.visible = reticle.visible = false;
const guideLine = new THREE.LineBasicMaterial({ color: 0xffd23f });

function drawGuides() {
  for (const line of guides.children) line.geometry.dispose();
  guides.clear();
  const add = (points) => guides.add(new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(points.map((p) => new THREE.Vector3(...p))), guideLine,
  ));
  corners.forEach(([x, , z], i) => {
    add([[x, 0, z], [x, wallHeight, z]]);
    if (!i) return;
    const [ax, , az] = corners[i - 1];
    add([[ax, 0.005, az], [x, 0.005, z]]);
    add([[ax, wallHeight, az], [x, wallHeight, z]]);
  });
}

function startMarking() {
  closeMenu();
  mode = 'marking';
  corners = [];
  markNote = '';
  drawGuides();
  stage.visible = picker.visible = false;
  guides.visible = pointer.visible = prompt.visible = true;
}

function startPlacing() {
  closeMenu();
  mode = 'placing';
  stopMarking();
  stage.visible = picker.visible = false;
  pointer.visible = prompt.visible = true;
}

function updatePlacing(input) {
  const { head, forward } = headPose();
  const from = new THREE.Vector3().setFromMatrixPosition(activeController.matrixWorld);
  const dir = new THREE.Vector3(0, 0, -1).transformDirection(activeController.matrixWorld);
  const aimed = floorHit(from.toArray(), dir.toArray());
  pointer.scale.z = aimed ? from.distanceTo(new THREE.Vector3(...aimed)) : 2;
  reticle.visible = Boolean(aimed);
  if (aimed) reticle.position.set(aimed[0], 0.006, aimed[2]);
  prompt.position.copy(head).addScaledVector(forward, 1);
  prompt.lookAt(head);
  prompt.position.y -= 0.25;
  prompt.setText(`Tower mode\nPoint at the floor and pull the trigger\nA: ${roomCentre ? 'middle of the room' : 'just in front of you'}\nLeave about 1 m clear all round. Y: cancel`);

  let spot = input.selectPressed ? aimed : null;
  if (input.jumpPressed) {
    const flat = new THREE.Vector3(forward.x, 0, forward.z).normalize();
    spot = roomCentre ?? [head.x + flat.x * 1.4, 0, head.z + flat.z * 1.4];
  }
  if (!spot) return;
  placeTower(spot, head.toArray());
  reticle.visible = false;
  mode = 'playing';
  stage.visible = true;
  pointer.visible = prompt.visible = false;
}

function stopMarking() {
  guides.visible = reticle.visible = false;
}

/** Builds the game on the marked walls: one wall from two corners, all round from more. */
function finishMarking(head) {
  const planes = markedPlanes(corners, head.toArray(), wallHeight);
  // Look at each wall from just in front of it, so it faces into the room.
  const frames = planes.map((p) => {
    const middle = [0, 1.5, 2].map((i) => (i === 1 ? 1.5 : (p.points[0][i] + p.points[1][i]) / 2 + p.normal[i] * 0.3));
    const frame = wallFrame(p, middle, 0.25);
    if (frame) frame.plane = p;
    return frame;
  }).filter(Boolean);
  // Start at the left-hand end: the wall that no other wall leads into.
  const leadsInto = (a, b) => Math.hypot(a.origin[0] + a.right[0] * a.width - b.origin[0], a.origin[2] + a.right[2] * a.width - b.origin[2]) < 0.05;
  const first = frames.find((f) => !frames.some((other) => other !== f && leadsInto(other, f))) ?? frames[0];
  if (!first || (frames.length === 1 && !wallFrame(first.plane, head.toArray()))) {
    markNote = 'A wall needs to be at least 80 cm wide';
    corners = corners.slice(0, 1);
    drawGuides();
    return;
  }
  marked = planes;
  allAround = frames.length > 1;
  showWalls();
  stopMarking();
  playOn(first, frames, planes, head);
}

function updateMarking(input) {
  const { head, forward } = headPose();
  const from = new THREE.Vector3().setFromMatrixPosition(activeController.matrixWorld);
  const dir = new THREE.Vector3(0, 0, -1).transformDirection(activeController.matrixWorld);
  const aimed = floorHit(from.toArray(), dir.toArray());
  pointer.scale.z = aimed ? from.distanceTo(new THREE.Vector3(...aimed)) : 2;
  reticle.visible = Boolean(aimed);
  if (aimed) reticle.position.set(aimed[0], 0.006, aimed[2]);

  if (input.navUpPressed || input.navDownPressed) {
    const by = input.navUpPressed ? HEIGHTS.step : -HEIGHTS.step;
    wallHeight = Math.max(HEIGHTS.min, Math.min(HEIGHTS.max, wallHeight + by));
    drawGuides();
  }
  // Trigger marks where you point; grip marks under the controller, to touch a wall behind furniture.
  const point = input.selectPressed ? aimed : input.runPressed ? [from.x, 0, from.z] : null;
  let closed = false;
  if (point) {
    ({ corners, closed } = addCorner(corners, point));
    markNote = '';
    drawGuides();
  }
  if (input.upPressed && corners.length) { // B
    corners = corners.slice(0, -1);
    drawGuides();
  }

  prompt.position.copy(head).addScaledVector(forward, 1);
  prompt.lookAt(head);
  prompt.position.y -= 0.25;
  const next = corners.length === 0 ? 'Mark a corner: where wall meets floor'
    : corners.length === 1 ? 'Mark the other end of the wall' : 'A: done, or mark the next corner';
  prompt.setText(`${next}\nTrigger: where you point   Grip: at the controller\nB: undo   Stick: height ${wallHeight.toFixed(1)} m\n${
    markNote || `${Math.max(0, corners.length - 1)} walls marked. Y: cancel`}`);

  if (closed || (input.jumpPressed && corners.length >= 2)) finishMarking(head);
}

/** Starts the climb on a chosen wall and keeps the room for the web page too. */
function playOn(first, others, planes, head) {
  placeWall(first, others, planes);
  const scanned = first.plane && packRoom(planes, head.toArray(), first.plane);
  if (scanned && saveRoom(scanned)) {
    showMine = true;
    preferMine(true);
  }
  mode = 'playing';
  stage.visible = true;
  picker.visible = false;
  pointer.visible = false;
  prompt.visible = false;
}

function startPicking() {
  closeMenu();
  stopMarking();
  mode = 'picking';
  scanNote = '';
  pickStarted = performance.now();
  stage.visible = false;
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
      changed: plane.lastChangedTime,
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
  const reported = readPlanes(xrFrame);
  const planes = marked ?? tidyRoom(reported, head.toArray());
  const floor = reported.find((p) => p.label === 'floor');
  if (floor) roomCentre = [0, 1, 2].map((i) => (i === 1 ? 0 : floor.points.reduce((sum, p) => sum + p[i], 0) / floor.points.length));
  const surfaces = planes.filter((p) => p.label === 'wall');
  const framed = (p, minWidth) => {
    const f = wallFrame(p, head.toArray(), minWidth);
    if (f) f.plane = p;
    return f;
  };
  const walls = surfaces.map((p) => framed(p)).filter(Boolean);
  // Narrower stretches cannot be chosen, but a route round the room can cross them.
  const joinable = walls.concat(surfaces.filter((p) => !wallFrame(p, head.toArray()))
    .map((p) => framed(p, 0.25)).filter(Boolean));
  const waited = performance.now() - pickStarted;

  // With no scan yet, ask the headset to run Space Setup (allowed once per session).
  if (input.jumpPressed || (!marked && !reported.length && waited > 2500 && !captureAsked && session.initiateRoomCapture)) {
    marked = null;
    scanRoom();
  }
  if (input.runPressed) return startMarking();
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
  const route = aimed && allAround ? chainWalls(aimed.wall, joinable) : aimed ? [aimed.wall] : [];
  for (const w of allAround ? joinable : walls) {
    const at = (x, y) => new THREE.Vector3(...w.origin)
      .addScaledVector(new THREE.Vector3(...w.right), x)
      .addScaledVector(new THREE.Vector3(...w.normal), 0.01)
      .setY(y);
    const points = [at(0, 0.01), at(w.width, 0.01), at(w.width, w.height), at(0, w.height)];
    picker.add(new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints(points), route.includes(w) ? outlineAimed : outlineWall,
    ));
  }

  prompt.position.copy(head).addScaledVector(forward, 1);
  prompt.lookAt(head);
  prompt.position.y -= 0.15;
  // B switches between one wall and all round; the menu button still opens the menu.
  if (input.upPressed) {
    allAround = !allAround;
    showWalls();
  }

  const message = fallback ? 'No scanned wall found\nAim at the outline and pull the trigger'
    : walls.length ? 'Choose a wall\nAim at it and pull the trigger'
      : 'Looking for your walls...';
  const extent = allAround ? `all round the room (${route.length || walls.length} walls)` : 'one wall';
  const source = marked ? `Using the walls you marked (v${VERSION})`
    : `Using ${planes.filter((p) => p.label === 'wall').length} of ${reported.filter((p) => p.label === 'wall').length} walls reported (v${VERSION})`;
  prompt.setText(`${message}\nB: ${extent}\n${scanNote || 'A: scan again  Grip: mark  Y: tower'}\n${source}`);

  if (input.selectPressed && aimed) playOn(aimed.wall, joinable, planes, head);
}

function headPose() {
  const matrix = renderer.xr.getCamera().matrixWorld;
  return {
    head: new THREE.Vector3().setFromMatrixPosition(matrix),
    forward: new THREE.Vector3(0, 0, -1).transformDirection(matrix),
  };
}

function closeMenu() {
  menu.close();
  pointer.visible = ['picking', 'marking', 'placing'].includes(mode);
}

/** The options, opened with the menu button (or Y). The game waits while it is up. */
function openMenu() {
  const { head, forward } = headPose();
  const then = (action) => () => {
    closeMenu();
    action();
  };
  const items = [{ label: 'Carry on', run: closeMenu }];
  if (mode === 'playing') {
    items.push(
      { label: 'Restart the climb', run: then(restart) },
      { label: 'New layout', run: then(() => { seed++; newLevel(); }) },
      { label: strip.tower ? 'Back to walls' : 'Choose a wall or rescan', run: then(startPicking) },
    );
  }
  if (mode === 'marking') items.push({ label: 'Cancel marking', run: then(startPicking) });
  else if (mode === 'placing') items.push({ label: 'Cancel tower', run: then(startPicking) });
  else items.push(
    { label: strip?.tower && mode === 'playing' ? 'Move the tower' : 'Tower mode', run: then(startPlacing) },
    { label: 'Mark walls myself', run: then(startMarking) },
  );
  if (mode === 'picking' || (mode === 'playing' && !strip.tower)) items.push(
    {
      label: `Walls: ${allAround ? 'all round' : 'one'} (change)`,
      run: then(() => {
        allAround = !allAround;
        showWalls();
        if (mode === 'playing') placeWall(chosen.first, chosen.others, chosen.planes);
      }),
    },
  );
  items.push(
    { label: `Music: ${music.on ? 'on' : 'off'} (change)`, run: then(() => { music.toggle(); showMusic(); }) },
    { label: 'Leave AR', run: then(() => session.end()) },
  );
  menu.show('Tiny Ascent', items, head, forward);
  pointer.visible = true;
}

function updateMenu(input) {
  if (input.menuPressed) return closeMenu();
  if (input.navUpPressed) menu.step(-1);
  if (input.navDownPressed) menu.step(1);
  const from = new THREE.Vector3().setFromMatrixPosition(activeController.matrixWorld);
  const dir = new THREE.Vector3(0, 0, -1).transformDirection(activeController.matrixWorld);
  const distance = menu.point(from, dir);
  pointer.scale.z = distance ?? 2;
  if (input.selectPressed || input.jumpPressed) menu.choose();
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
  demoRoom.visible = demoSides.visible = scenery.visible = false;
  if (roomView) roomView.visible = false;
  captureAsked = false;
  startPicking();
  session.addEventListener('end', () => {
    session = null;
    mode = 'preview';
    menu.close();
    stopMarking();
    marked = roomCentre = null; // positions are only good for this session
    stage.visible = true;
    picker.visible = prompt.visible = pointer.visible = false;
    showPreview();
    openSplash();
  });
  // Recentring the headset moves the origin, so the wall has to be chosen again.
  renderer.xr.getReferenceSpace()?.addEventListener('reset', () => {
    marked = roomCentre = null; // the marks moved with the origin
    startPicking();
  });
}

let showMine = false; // play in the saved room rather than the pretend one
let roomView = null;

let webTower = false; // the Wall / Tower choice on the web page

function showPreview() {
  const saved = showMine && !webTower ? loadRoom() : null;
  if (roomView) {
    scene.remove(roomView);
    roomView.dispose();
    roomView = null;
  }
  demoRoom.visible = !saved && !webTower;
  demoSides.visible = !saved && !webTower && allAround;
  scenery.visible = true;
  if (webTower) {
    placeTower([0, 0, 0], [0, 1.5, 3]);
    return;
  }
  if (saved) {
    roomView = createRoomView(saved, photoFor);
    scene.add(roomView);
    const walls = savedWalls(saved);
    placeWall(walls[0], walls, saved.planes);
    return;
  }
  const planes = allAround ? DEMO_ROOM : DEMO_PLANES;
  const frames = planes.filter((p) => p.label === 'wall').map((p) => wallFrame(p, [0, 1.5, 0]));
  placeWall(frames[0], frames, planes);
}

function showShape() {
  $('shape-wall').setAttribute('aria-pressed', !webTower);
  $('shape-tower').setAttribute('aria-pressed', webTower);
  $('walls').disabled = webTower;
}
function chooseShape(tower) {
  webTower = tower;
  showShape();
  if (!session) showPreview();
}
$('shape-wall').addEventListener('click', () => chooseShape(false));
$('shape-tower').addEventListener('click', () => chooseShape(true));
showShape();

const showWalls = () => { $('walls').textContent = `Walls: ${allAround ? 'all round the room' : 'one'}`; };
showWalls();
$('walls').addEventListener('click', () => {
  allAround = !allAround;
  showWalls();
  if (!session) showPreview();
});

function showRoomChoice() {
  const saved = loadRoom();
  $('room-mine').disabled = !saved;
  $('room-mine').setAttribute('aria-pressed', showMine && Boolean(saved));
  $('room-default').setAttribute('aria-pressed', !(showMine && saved));
  $('room-note').textContent = saved ? 'Your scanned room is saved in this browser.'
    : document.body.classList.contains('has-ar') ? 'To add your room, start AR and choose a wall, or load a room file.'
      : 'To add your room, load a room file or open a room link made on a headset.';
}

function chooseRoom(mine) {
  showMine = mine;
  preferMine(mine);
  if (!session) showPreview();
  showRoomChoice();
}

const panel = createRoomPanel({ isShowing: () => showMine, onChange: chooseRoom });
$('room-default').addEventListener('click', () => chooseRoom(false));
$('room-mine').addEventListener('click', () => chooseRoom(true));

// ---------- splash screen ----------

const paused = () => !session && ['splash', 'saved', 'camera', 'crop'].some((id) => !$(id).hidden);

function openSplash() {
  $('splash').hidden = false;
  $('won').hidden = true;
  $('topbar').hidden = $('pad').hidden = true;
  fitView();
  showRoomChoice();
}

function closeSplash() {
  $('splash').hidden = true;
  $('won').hidden = !celebrated;
  $('topbar').hidden = $('pad').hidden = false;
  fitView();
  $('play').textContent = 'Resume';
  document.activeElement?.blur(); // so that Space jumps rather than pressing a hidden button
}

$('play').addEventListener('click', closeSplash);
$('menu').addEventListener('click', openSplash);
$('won-again').addEventListener('click', () => restart());
$('won-new').addEventListener('click', () => {
  seed++;
  newLevel();
});
$('restart').addEventListener('click', () => { restart(); closeSplash(); });
$('newlevel').addEventListener('click', () => {
  seed++;
  newLevel();
  closeSplash();
});
addEventListener('keydown', (e) => {
  if (e.code !== 'Escape' || session) return;
  if ($('splash').hidden) openSplash();
  else closeSplash();
});

navigator.xr?.isSessionSupported('immersive-ar').then((ok) => {
  // Phones can offer AR too, but this game needs a headset's controllers and room scan.
  if (!ok || (isPhone() && !isHeadset())) return;
  document.body.classList.add('has-ar');
  $('enter').hidden = false;
  showRoomChoice();
  $('enter').addEventListener('click', enterAR);
});

// ---------- loop ----------

const fromLink = takeRoomFromLink();
if (fromLink) preferMine(true);
showMine = prefersMine();
showPreview();
openSplash();
// On a phone, a room without photos asks for them straight away.
if (showMine && isPhone() && (fromLink || !savedWalls(loadRoom()).some((w) => photoFor(w.key)))) panel.open();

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

  if (session && input.menuPressed && !menu.open) openMenu();
  else if (menu.open) {
    updateMenu(input);
    input.menuUsed = true;
  }

  if (menu.open || input.menuUsed) {
    jumpQueued = attackQueued = false; // the game is paused
  } else if (mode === 'picking') {
    if (xrFrame) updatePicking(xrFrame, input);
  } else if (mode === 'marking') {
    updateMarking(input);
  } else if (mode === 'placing') {
    updatePlacing(input);
  } else {
    const waiting = paused();
    if (!waiting && input.newLevelPressed) {
      seed++;
      newLevel();
    }
    if (!waiting && input.restartPressed) restart();

    jumpQueued = !waiting && (jumpQueued || input.jumpPressed);
    attackQueued = !waiting && (attackQueued || input.attackPressed);
    accumulator = waiting ? 0 : accumulator + dt;
    while (accumulator >= FIXED) {
      stepPlayer(player, { ...input, jumpPressed: jumpQueued, attackPressed: attackQueued }, level, FIXED);
      if (!player.won) stepEnemies(enemies, player, FIXED); // no snowballs at the party
      jumpQueued = false;
      attackQueued = false;
      accumulator -= FIXED;
    }

    for (const mesh of levelMeshes) mesh.wave(now / 1000);
    animals.update(dt, now / 1000);
    const inDoor = character.update(player, dt, now / 1000);
    lightWall(place(character.root, player.x, player.y, PLATFORM_DEPTH * (0.55 - 0.47 * inDoor)));

    best = Math.max(best, player.grounded ? player.y : 0);
    if (player.won && !celebrated) {
      celebrated = true;
      place(celebration.root, level.goal.x, level.goal.y, 0);
      celebration.start();
      music.fanfare();
      $('won').hidden = Boolean(session);
    }
    celebration.update(dt);
    const height = `Height ${Math.round(best * 100)} / ${Math.round(level.goal.y * 100)} cm${strip.frames.length > 1
      ? `  |  wall ${locate(strip, player.x, 0, 0).wall + 1} of ${strip.frames.length}` : ''}`;
    // In AR the height floats above the wall; on the web page it sits in the top bar.
    sign.visible = Boolean(session);
    if (session) {
      sign.setText(player.won ? 'You reached the top!\nY: menu to play again'
        : `${height}\nStick: move  A: jump  B: cave\nGrip: run  Trigger: axe  Y: options`);
    } else {
      // Narrow screens have room for the numbers only.
      const text = player.won ? 'You reached the top!' : innerWidth < 480 ? height.replace('Height ', '') : height;
      if ($('hud').textContent !== text) $('hud').textContent = text;
    }
  }

  if (!renderer.xr.isPresenting) updatePreviewCamera(dt);
  renderer.render(scene, camera);
});

// Read-only hook for automated tests.
window.tinyAscent = { get state() { return { mode, level, player, strip, frame: strip.frames[0], features, enemies }; } };
