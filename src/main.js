import * as THREE from 'three';
import { generateLevel, generateTower } from './level.js';
import { createPlayer, stepPlayer } from './physics.js';
import { DEMO_PLANES, DEMO_ROOM, wallFrame } from './room.js';
import { chainWalls, makeStrip, locate, stripFeatures, sliceLevel } from './strip.js';
import { createCharacter } from './character.js';
import { createScenery, createSnowfall } from './scenery.js';
import { lightScene } from './surface.js';
import { buildRockFace } from './rockface.js';
import { createCelebration } from './celebration.js';
import { buildLevel, createSign, PLATFORM_DEPTH } from './world.js';
import { readInput } from './input.js';
import { createMusic } from './music.js';
import { createEnemies, stepEnemies, axeTarget } from './enemies.js';
import { createAnimals } from './animals.js';
import { packRoom, savedWalls } from './saved.js';
import { createRoomPanel, loadRoom, saveRoom, takeRoomFromLink, isPhone, isHeadset, prefersMine, preferMine } from './myroom.js';
import { createMenu } from './menu.js';
import { towerStrip, towerAngle, towerRadius } from './towershape.js';
import { buildMountain, bend } from './tower.js';
import { createHands } from './hands.js';
import { floorHit, addCorner, markedPlanes, HEIGHTS } from './marking.js';

const $ = (id) => document.getElementById(id);
const VERSION = '28'; // shown on screen; raise it with each release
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
renderer.xr.setFoveation(1); // spend less on the edges of the headset's view
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.02, 30);
lightScene(renderer, scene);
const haze = new THREE.Fog(0x8e7f9c, 6, 19); // web view only
const snowfall = createSnowfall();
scene.add(snowfall.object);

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
const sun = new THREE.DirectionalLight(0xfff0dc, 2.5);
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

let mode = 'preview'; // 'preview' | 'marking' | 'placing' | 'playing'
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
  turnStage(0);
  const size = { width: strip.width, height: strip.height, seed };
  level = strip.tower ? generateTower(size)
    : generateLevel({ ...size, ...features, tour: strip.frames.length > 1, seams: strip.seams });
  mountain = !session && !strip.tower; // on the web page, the walls are mountain faces
  levelMeshes = strip.tower ? buildTowerMeshes() : strip.frames.map((f, i) => {
    const group = new THREE.Group();
    group.matrixAutoUpdate = false;
    group.matrix.makeBasis(
      new THREE.Vector3(...f.right), new THREE.Vector3(0, 1, 0), new THREE.Vector3(...f.normal),
    ).setPosition(...f.origin);
    const slice = sliceLevel(level, strip, i);
    const mesh = buildLevel(slice, mountain ? 0.03 : 0);
    const catcher = new THREE.Mesh(new THREE.PlaneGeometry(f.width, f.height), shadowMaterial);
    catcher.position.set(f.width / 2, f.height / 2, 0.0015);
    catcher.receiveShadow = true;
    group.add(mesh, catcher);
    if (mountain) {
      catcher.visible = false; // the rock takes the shadows itself
      const joined = strip.frames.length > 1;
      group.add(buildRockFace(f.width, f.height, { platforms: slice.platforms, doors: slice.doors, depth: PLATFORM_DEPTH, joined, seed: i * 17 }));
    }
    wallGroups.add(group);
    return mesh;
  });
  litWall = -1;
  const first = strip.frames[0].width;
  if (strip.tower) sign.position.set(strip.tower.center[0], strip.height + 0.82, strip.tower.center[2]);
  else place(sign, Math.min(first - 0.32, Math.max(0.32, first / 2)), strip.height + 0.12, 0.02);
  restart();
}

/** The mountain, its ledges and caves wrapped round it, and the flag on top. */
function buildTowerMeshes() {
  const ledges = bend(buildLevel({ platforms: level.platforms, doors: level.doors, goal: null }, 0.03), strip.tower);
  const flag = buildLevel({ platforms: [], doors: [], goal: { x: 0, y: 0 } });
  place(flag, level.goal.x, level.goal.y, 0);
  wallGroups.add(buildMountain(strip.tower, level), ledges, flag);
  return [flag];
}

// ---------- turning the tower in the headset ----------

const TURN = 'tinyAscent.turn';
let towerTurns = true; // whether the mountain turns to keep the climber in front of you
try { towerTurns = localStorage.getItem(TURN) !== 'off'; } catch { /* storage is unavailable */ }
const TURN_SLACK = 0.2; // radians he can wander before it follows, so that it is not always on the move

/** Turns everything in the game by `angle` about the middle of the tower. */
function turnStage(angle) {
  stage.rotation.y = angle;
  const [x, , z] = strip?.tower?.center ?? [0, 0, 0];
  stage.position.set(x - x * Math.cos(angle) - z * Math.sin(angle), 0, z + x * Math.sin(angle) - z * Math.cos(angle));
}

function followClimber(dt) {
  const [x, , z] = strip.tower.center;
  const { head } = headPose();
  if (towerTurns) {
    const you = Math.atan2(head.x - x, head.z - z);
    const off = you - towerAngle(strip.tower, player.x) - stage.rotation.y;
    const gap = Math.atan2(Math.sin(off), Math.cos(off));
    const beyond = Math.sign(gap) * Math.max(0, Math.abs(gap) - TURN_SLACK);
    if (beyond) turnStage(stage.rotation.y + beyond * Math.min(1, dt * 3.5));
  }
  sign.rotation.y = Math.atan2(head.x - x, head.z - z) - stage.rotation.y; // always readable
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
  c.addEventListener('connected', (e) => { c.userData.hand = e.data.handedness; });
  for (const type of ['selectstart', 'squeezestart']) {
    c.addEventListener(type, () => { activeController = c; c.add(pointer); });
  }
  scene.add(c);
}
controller.add(pointer);
const beams = [controller, controller2].map((c) => {
  const beam = pointer.clone();
  beam.visible = false;
  c.add(beam);
  return beam;
});

let session = null;
const menu = createMenu();
scene.add(menu.object);
// ---------- hands instead of controllers ----------

const hands = createHands();
let usingHands = false;
// Shown while the palms are together: a ring at the wrists and a bead at the fingertips.
const stickRing = new THREE.Mesh(new THREE.TorusGeometry(0.025, 0.002, 8, 32), new THREE.MeshBasicMaterial({ color: 0xffd23f }));
const stickBead = new THREE.Mesh(new THREE.SphereGeometry(0.008, 16, 10), stickRing.material);
stickRing.visible = stickBead.visible = false;
scene.add(stickRing, stickBead);

function readHands(xrFrame, dt) {
  const space = renderer.xr.getReferenceSpace();
  const seen = { left: null, right: null };
  usingHands = false;
  for (const source of session.inputSources) {
    if (!source.hand || !(source.handedness in seen)) continue;
    usingHands = true;
    const at = (joint) => {
      const pose = xrFrame.getJointPose(source.hand.get(joint), space);
      return pose && [pose.transform.position.x, pose.transform.position.y, pose.transform.position.z];
    };
    const [thumb, index, middle, wrist] = ['thumb-tip', 'index-finger-tip', 'middle-finger-tip', 'wrist'].map(at);
    if (thumb && index && middle && wrist) seen[source.handedness] = { thumb, index, middle, wrist };
  }
  const camera = renderer.xr.getCamera();
  const across = new THREE.Vector3(1, 0, 0).transformDirection(camera.matrixWorld).setY(0).normalize();
  const result = usingHands ? hands.update(seen, across.toArray(), dt) : null;
  stickRing.visible = stickBead.visible = Boolean(result?.stick) && mode === 'playing' && !menu.open;
  if (result?.stick) {
    stickRing.position.set(...result.stick.origin);
    stickRing.lookAt(new THREE.Vector3().setFromMatrixPosition(camera.matrixWorld));
    stickBead.position.set(...result.stick.now);
  }
  return result;
}

/** With hands, a flick up while standing at a cave mouth goes in. */
function handCave(input) {
  if (!usingHands || !input.jumpPressed || input.move !== 0 || !player.grounded) return input;
  const atCave = level.doors.some((d) => d.platform === player.platform && Math.abs(d.x - player.x) < 0.05);
  if (!atCave) return input;
  return { ...input, up: true, jump: false, jumpPressed: false };
}

// ---------- marking walls by hand ----------

let marked = null; // the walls marked this AR session: { first, frames, planes }
let roomCentre = null; // the middle of the marked walls
let corners = [];
let wallHeight = HEIGHTS.start;
let markNote = '';
const guides = new THREE.Group(); // the walls marked so far
// Each controller has a beam, and a ring on the floor where a squeeze will mark.
const ringShape = new THREE.RingGeometry(0.035, 0.05, 32).rotateX(-Math.PI / 2);
const ringPaint = new THREE.MeshBasicMaterial({ color: 0xffd23f, side: THREE.DoubleSide });
const rings = [new THREE.Mesh(ringShape, ringPaint), new THREE.Mesh(ringShape, ringPaint)];
const reticle = new THREE.Mesh(ringShape, ringPaint); // where the tower will stand
scene.add(guides, reticle, ...rings);
guides.visible = reticle.visible = rings[0].visible = rings[1].visible = false;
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
  stage.visible = pointer.visible = false;
  guides.visible = prompt.visible = true;
}

function startPlacing() {
  closeMenu();
  mode = 'placing';
  stopMarking();
  stage.visible = false;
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
  guides.visible = reticle.visible = rings[0].visible = rings[1].visible = false;
  for (const beam of beams) beam.visible = false;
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
  marked = { first, frames, planes };
  const ends = planes.flatMap((p) => p.points.slice(0, 2));
  roomCentre = [0, 1, 2].map((i) => (i === 1 ? 0 : ends.reduce((sum, p) => sum + p[i], 0) / ends.length));
  allAround = frames.length > 1;
  showWalls();
  stopMarking();
  playOn(first, frames, planes, head);
}

function undoCorner() {
  corners = corners.slice(0, -1);
  drawGuides();
}

function updateMarking(input) {
  const { head, forward } = headPose();
  const spot = (c) => new THREE.Vector3().setFromMatrixPosition(c.matrixWorld);
  const aims = [controller, controller2].map((c, i) => {
    const from = spot(c);
    const dir = new THREE.Vector3(0, 0, -1).transformDirection(c.matrixWorld);
    // A controller that is not being tracked sits at the origin.
    const hit = from.lengthSq() > 0 ? floorHit(from.toArray(), dir.toArray()) : null;
    rings[i].visible = Boolean(hit);
    if (hit) rings[i].position.set(hit[0], 0.006, hit[2]);
    beams[i].visible = from.lengthSq() > 0;
    beams[i].scale.z = hit ? from.distanceTo(new THREE.Vector3(...hit)) : 2;
    return hit;
  });

  if (input.navUpPressed || input.navDownPressed) {
    const by = input.navUpPressed ? HEIGHTS.step : -HEIGHTS.step;
    wallHeight = Math.max(HEIGHTS.min, Math.min(HEIGHTS.max, wallHeight + by));
    drawGuides();
  }
  let closed = false;
  // With controllers, the grip marks; with hands, a right pinch.
  if (usingHands ? input.rightPinchPressed : input.runPressed) {
    const used = usingHands ? [controller, controller2].find((c) => c.userData.hand === 'right') : activeController;
    const hit = aims[used === controller2 ? 1 : 0];
    if (hit) ({ corners, closed } = addCorner(corners, hit));
    markNote = hit ? '' : 'Point down at the floor';
    drawGuides();
  }
  if (input.upPressed) undoCorner(); // B

  prompt.position.copy(head).addScaledVector(forward, 1);
  prompt.lookAt(head);
  prompt.position.y -= 0.25;
  const next = corners.length === 0 ? 'Point at the bottom corner of a wall'
    : corners.length === 1 ? 'Now point at its other corner' : 'A: play, or mark the next corner';
  const help = usingHands
    ? `and pinch with your right hand\nLeft pinch: play   Left thumb + middle finger: options`
    : `and squeeze the grip\nB: undo   Stick: height ${wallHeight.toFixed(1)} m   Y: options`;
  const lead = usingHands ? next.replace('A: play', 'Left pinch: play') : next;
  prompt.setText(`${lead}\n${help}\n${
    markNote || `${Math.max(0, corners.length - 1)} ${corners.length === 2 ? 'wall' : 'walls'} marked (v${VERSION})`}`);

  const done = usingHands ? input.leftPinchPressed : input.jumpPressed;
  if (closed || (done && corners.length >= 2)) finishMarking(head);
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
  pointer.visible = false;
  prompt.visible = false;
}

/** Back to the marked walls, or to marking them if there are none yet. */
function backToWalls() {
  closeMenu();
  stopMarking();
  if (!marked) return startMarking();
  placeWall(marked.first, marked.frames, marked.planes);
  mode = 'playing';
  stage.visible = true;
  pointer.visible = prompt.visible = false;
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
  pointer.visible = mode === 'placing';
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
    );
    if (strip.tower) {
      items.push(
        {
          label: `Tower faces you: ${towerTurns ? 'on' : 'off'} (change)`,
          run: then(() => {
            towerTurns = !towerTurns;
            try { localStorage.setItem(TURN, towerTurns ? 'on' : 'off'); } catch { /* not kept */ }
          }),
        },
        { label: 'Back to walls', run: then(backToWalls) },
      );
    }
    items.push(
      { label: strip.tower ? 'Move the tower' : 'Tower mode', run: then(startPlacing) },
      { label: marked ? 'Mark the walls again' : 'Mark walls', run: then(startMarking) },
    );
    if (!strip.tower && marked?.frames.length > 1) {
      items.push({
        label: `Walls: ${allAround ? 'all round' : 'one'} (change)`,
        run: then(() => {
          allAround = !allAround;
          showWalls();
          placeWall(marked.first, marked.frames, marked.planes);
        }),
      });
    }
  } else if (mode === 'marking') {
    if (corners.length) items.push({ label: 'Undo last corner', run: then(undoCorner) });
    if (marked) items.push({ label: 'Keep my old walls', run: then(backToWalls) });
    items.push({ label: 'Tower mode', run: then(startPlacing) });
  } else items.push({ label: 'Cancel tower', run: then(backToWalls) });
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
      optionalFeatures: ['hand-tracking'],
    });
    renderer.xr.setReferenceSpaceType('local-floor');
    await renderer.xr.setSession(session);
  } catch (e) {
    $('status').textContent = `Could not start AR: ${e.message}`;
    return;
  }
  scenery.visible = false;
  scene.fog = null;
  startMarking();
  session.addEventListener('end', () => {
    session = null;
    mode = 'preview';
    menu.close();
    stopMarking();
    marked = roomCentre = null; // positions are only good for this session
    stage.visible = true;
    prompt.visible = pointer.visible = false;
    showPreview();
    openSplash();
  });
  // Recentring the headset moves the origin, so the walls have to be marked again.
  renderer.xr.getReferenceSpace()?.addEventListener('reset', () => {
    marked = roomCentre = null; // the marks moved with the origin
    startMarking();
  });
}

let showMine = false; // play in the saved room rather than the pretend one

let webTower = false; // the Wall / Tower choice on the web page

function showPreview() {
  const saved = showMine && !webTower ? loadRoom() : null;
  scenery.visible = true;
  scene.fog = haze;
  if (webTower) {
    placeTower([0, 0, 0], [0, 1.5, 3]);
    return;
  }
  if (saved) {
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
  $('room-note').textContent = saved ? 'Your room is saved in this browser.'
    : document.body.classList.contains('has-ar') ? 'To add your room, start AR and mark your walls, or load a room file.'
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

const paused = () => !session && ['splash', 'saved'].some((id) => !$(id).hidden);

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

const snowSpot = new THREE.Vector3();
const FIXED = 1 / 120;
let previous = null;
let accumulator = 0;
let jumpQueued = false;
let attackQueued = false;

renderer.setAnimationLoop((now, xrFrame) => {
  const dt = previous === null ? FIXED : Math.min(0.05, (now - previous) / 1000);
  previous = now;
  const tracked = renderer.xr.isPresenting && xrFrame ? readHands(xrFrame, dt) : null;
  if (!tracked) stickRing.visible = stickBead.visible = false;
  let input = readInput(renderer.xr.isPresenting ? session : null, tracked);
  if (input.musicPressed) { music.toggle(); showMusic(); }
  music.update();

  if (session && input.menuPressed && !menu.open) openMenu();
  else if (menu.open) {
    updateMenu(input);
    input.menuUsed = true;
  }

  if (menu.open || input.menuUsed) {
    jumpQueued = attackQueued = false; // the game is paused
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
    input = handCave(input);

    jumpQueued = !waiting && (jumpQueued || input.jumpPressed);
    attackQueued = !waiting && (attackQueued || input.attackPressed);
    accumulator = waiting ? 0 : accumulator + dt;
    while (accumulator >= FIXED) {
      // With hands the axe swings by itself, turning to face whatever is near.
      const swing = usingHands && !player.attack && !player.door && !player.gliding ? axeTarget(enemies, player) : 0;
      if (swing) player.facing = swing;
      stepPlayer(player, { ...input, jumpPressed: jumpQueued, attackPressed: attackQueued || Boolean(swing) }, level, FIXED);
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
      const help = usingHands ? 'Palms together, lean: walk\nFlick up: jump or cave   Axe swings itself\nLeft thumb + middle: options'
        : 'Stick: move  A: jump  B: cave\nGrip: run  Trigger: axe  Y: options';
      sign.setText(player.won ? `You reached the top!\n${usingHands ? 'Options' : 'Y: menu'} to play again` : `${height}\n${help}`);
    } else {
      // Narrow screens have room for the numbers only.
      const text = player.won ? 'You reached the top!' : innerWidth < 480 ? height.replace('Height ', '') : height;
      if ($('hud').textContent !== text) $('hud').textContent = text;
    }
  }

  if (session && mode === 'playing' && strip.tower && !menu.open) followClimber(dt);
  if (!renderer.xr.isPresenting) updatePreviewCamera(dt);
  snowfall.object.visible = mode === 'preview' || mode === 'playing';
  if (snowfall.object.visible) {
    // In a room the flakes keep to a small cloud in front of the wall, round the climber.
    const depth = session && !strip.tower ? 0.25 : 0;
    stage.updateMatrixWorld();
    snowSpot.set(...locate(strip, player.x, player.y + 0.1, depth).position).applyMatrix4(stage.matrixWorld);
    const pixels = session ? (session.renderState.baseLayer?.framebufferHeight ?? 1800) / 2 : renderer.domElement.height / 2;
    snowfall.update(now / 1000, snowSpot, session ? (strip.tower ? [1.5, 1, 1.5] : [0.5, 1, 0.5]) : [2.6, 1.8, 2.6], pixels);
  }
  renderer.render(scene, camera);
});

// Read-only hook for automated tests.
window.tinyAscent = { get state() { return { mode, level, player, strip, frame: strip.frames[0], features, enemies, turn: stage.rotation.y }; } };
