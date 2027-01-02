import * as THREE from 'three';
import { DOOR_TIME, ATTACK_TIME } from './physics.js';
import { surface } from './surface.js';
import { mat, part, ball, box, rod, ring, spike, shaped, segment, bake } from './model.js';

// A 15 cm alpinist with adult proportions: helmet, goggles, shell jacket, harness, crampons and ice axe.
export const HEIGHT = 0.15;

const SKIN = mat(0xb9805c, { roughness: 0.65 });
const BEARD = surface(mat(0x3a281d, { roughness: 1 }), { size: 0.02, tone: 0.7, bump: 0.8, stretch: [1, 0.3, 1] });
// Creased cloth, scuffed leather and so on.
const worn = (color, extra, tone = 0.22, bump = 0.45, size = 0.05) => surface(mat(color, extra), { size, tone, bump });
const SHELL = worn(0xa83020, { roughness: 0.55 }, 0.25, 0.5, 0.07);
const PANEL = mat(0x23262c, { roughness: 0.65 });
const TROUSERS = worn(0x343a38, {}, 0.3, 0.5, 0.06);
const LEATHER = worn(0x3a2819, { roughness: 0.5 }, 0.4, 0.4, 0.03);
const HELMET = mat(0xe8871a, { roughness: 0.25 });
const STRAP = mat(0x14161a);
const WEB = mat(0xc98a2b);
const PACK = worn(0x4a5c3c, {}, 0.25, 0.5, 0.04);
const PAD = mat(0x4a5560);
const ROPE = mat(0x2f6f8f, { roughness: 0.6 });
const STEEL = mat(0xaab4bd, { metalness: 0.75, roughness: 0.3 });
const LENS = mat(0xd07a1e, { metalness: 0.85, roughness: 0.12, emissive: 0x2a1400 });
const LAMP = mat(0xfff4d0, { emissive: 0x887a50 });
const EYE = mat(0x1c1512, { roughness: 0.3 });

/** A two-part arm or leg: returns the hip or shoulder, with .joint (knee or elbow) and .end. */
function limb(parent, x, y, [upper, lower], [top, mid, bottom], material) {
  const pivot = new THREE.Group();
  pivot.position.set(x, y, 0);
  parent.add(pivot);
  part(pivot, segment(top, top * 1.04, mid, upper), material);
  const joint = new THREE.Group();
  joint.position.y = -upper;
  pivot.add(joint);
  part(joint, segment(mid, mid * 1.12, bottom, lower), material);
  const end = new THREE.Group();
  end.position.y = -lower;
  joint.add(end);
  pivot.joint = joint;
  pivot.end = end;
  return pivot;
}

/** A mountaineering boot with a gaiter above it and crampon points underneath. */
function boot(foot) {
  part(foot, rod(0.0068, 0.016, 16), PANEL, 0, 0.009, 0);
  part(foot, ring(0.0069, 0.0008), WEB, 0, 0.016, 0).rotation.x = Math.PI / 2;
  part(foot, ball(0.0076, 18), LEATHER, 0, 0.001, 0).scale.set(1, 0.85, 1);
  part(foot, ball(0.0072, 18), LEATHER, 0, -0.0012, 0.0085).scale.set(1, 0.68, 1.45);
  part(foot, ball(0.0078, 18), STRAP, 0, -0.0058, 0.0055).scale.set(0.95, 0.24, 1.85); // the sole
  part(foot, box(0.0125, 0.001, 0.018), STEEL, 0, -0.0077, 0.006);
  for (const x of [-0.0065, 0.0065]) {
    for (const z of [-0.004, 0.004, 0.012]) part(foot, spike(0.0012, 0.004, 4), STEEL, x, -0.0095, z).rotation.x = Math.PI;
    part(foot, spike(0.0012, 0.006, 4), STEEL, x * 0.7, -0.0068, 0.0205).rotation.x = Math.PI / 2;
  }
}

function glove(hand) {
  part(hand, rod(0.0047, 0.006, 12), STRAP, 0, 0.001, 0);
  part(hand, ball(0.0052, 16), LEATHER, 0, -0.0048, 0.0004).scale.set(0.85, 1.2, 1.05);
  for (let i = 0; i < 3; i++) part(hand, ball(0.0019, 8), LEATHER, 0, -0.0098, -0.0024 + i * 0.0026);
  part(hand, ball(0.0022, 8), LEATHER, 0, -0.0052, 0.0052).scale.set(0.9, 1.5, 0.9);
}

/** Shell jacket, harness and racked gear. */
function torso(body) {
  const chest = part(body, shaped([
    [0, 0.069], [0.0128, 0.071], [0.0135, 0.08], [0.0128, 0.087], [0.0158, 0.102], [0.0176, 0.113],
    [0.0128, 0.121], [0.006, 0.125], [0, 0.126],
  ]), SHELL);
  chest.scale.set(1.08, 1, 0.78);
  part(body, shaped([[0, 0.064], [0.012, 0.067], [0.0135, 0.075], [0.0125, 0.079], [0, 0.08]]), TROUSERS).scale.set(1.08, 1, 0.8);
  part(body, box(0.0012, 0.04, 0.001), STRAP, 0, 0.099, 0.0135); // front zip
  part(body, box(0.011, 0.0012, 0.001), STRAP, 0.007, 0.105, 0.0132).rotation.z = 0.25;
  for (const side of [-1, 1]) {
    part(body, ball(0.0078, 16), PANEL, side * 0.0172, 0.114, 0).scale.set(1.05, 0.9, 1);
    part(body, ring(0.0122, 0.0018, Math.PI), STRAP, side * 0.0095, 0.104, 0).rotation.set(0, Math.PI / 2, 0);
    part(body, ring(0.0062, 0.0013), WEB, side * 0.0075, 0.07, 0).rotation.x = Math.PI / 2; // leg loops
    part(body, ring(0.0026, 0.0006), STEEL, side * 0.0125, 0.072, 0.0095);
    part(body, rod(0.001, 0.01), STEEL, side * 0.0085, 0.069, 0.0112).rotation.z = side * 0.2; // ice screws
  }
  part(body, box(0.02, 0.002, 0.002), STRAP, 0, 0.104, 0.0138); // sternum strap
  const belt = part(body, ring(0.0137, 0.0021), WEB, 0, 0.0785, 0);
  belt.rotation.x = Math.PI / 2;
  belt.scale.set(1.08, 0.82, 1);
  part(body, box(0.006, 0.0042, 0.002), STEEL, 0, 0.0785, 0.0135);
  // High collar and neck.
  part(body, shaped([[0.0072, 0.119], [0.0082, 0.124], [0.0074, 0.13]]), SHELL);
  part(body, rod(0.005, 0.01, 14), SKIN, 0, 0.128, 0);
}

function head(body) {
  part(body, ball(0.0098, 32), SKIN, 0, 0.1385, 0).scale.set(0.95, 1.12, 1);
  part(body, ball(0.0088, 24), BEARD, 0, 0.1335, 0.0022).scale.set(0.98, 0.72, 0.98);
  part(body, box(0.0062, 0.0014, 0.001), BEARD, 0, 0.1357, 0.0104);
  part(body, spike(0.0018, 0.0058, 10), SKIN, 0, 0.1383, 0.0103).rotation.x = 0.35;
  for (const side of [-1, 1]) {
    part(body, ball(0.0011, 8), EYE, side * 0.0034, 0.1402, 0.0093);
    part(body, box(0.0038, 0.0009, 0.0012), BEARD, side * 0.0035, 0.1421, 0.0096).rotation.z = side * -0.12;
    part(body, ball(0.0024, 10), SKIN, side * 0.0094, 0.1385, 0).scale.set(0.5, 1, 0.8);
    part(body, rod(0.0005, 0.012, 6), STRAP, side * 0.0092, 0.1375, 0.001).rotation.z = side * 0.18; // chin strap
    // Goggles, pushed up onto the helmet.
    part(body, ball(0.0034, 14), LENS, side * 0.0039, 0.1475, 0.0103).scale.set(1.25, 0.82, 0.5);
    part(body, ring(0.0036, 0.0007), STRAP, side * 0.0039, 0.1475, 0.0108).scale.set(1.2, 0.8, 1);
  }
  const shell = part(body, new THREE.SphereGeometry(0.0118, 32, 18, 0, Math.PI * 2, 0, Math.PI * 0.46), HELMET, 0, 0.1423, -0.0006);
  shell.scale.set(1.02, 0.98, 1.08);
  shell.rotation.x = -0.12;
  part(body, ring(0.0119, 0.0009), STRAP, 0, 0.1436, -0.0006).rotation.x = Math.PI / 2 - 0.12;
  for (const x of [-0.0045, 0, 0.0045]) part(body, box(0.0015, 0.0012, 0.009), STRAP, x, 0.1538 - Math.abs(x) * 0.18, -0.002);
  part(body, box(0.0052, 0.0034, 0.0028), PANEL, 0, 0.1515, 0.0098).rotation.x = -0.5; // head torch
  part(body, ball(0.0013, 8), LAMP, 0, 0.1516, 0.0116);
}

function backpack(body) {
  const pack = new THREE.Group();
  pack.position.set(0, 0.099, -0.021);
  body.add(pack);
  part(pack, shaped([[0, -0.022], [0.0125, -0.02], [0.0145, 0], [0.013, 0.02], [0.006, 0.027], [0, 0.028]]), PACK).scale.set(1.1, 1, 0.72);
  part(pack, ball(0.0122, 20), PACK, 0, 0.021, -0.001).scale.set(1.15, 0.55, 0.85); // lid
  part(pack, box(0.019, 0.019, 0.004), PANEL, 0, -0.008, -0.01);
  part(pack, rod(0.0058, 0.036, 16), PAD, 0, -0.026, -0.001).rotation.z = Math.PI / 2; // sleeping mat
  for (const x of [-0.008, 0.008]) {
    part(pack, ring(0.0062, 0.0007), STRAP, x, -0.026, -0.001).rotation.y = Math.PI / 2;
    part(pack, box(0.0016, 0.036, 0.001), STRAP, x, 0.006, -0.0112);
    part(pack, box(0.003, 0.0026, 0.0016), STEEL, x, 0.012, -0.012);
  }
  for (let i = 0; i < 4; i++) part(pack, ring(0.0098 - i * 0.0004, 0.0012), ROPE, 0.0162 + i * 0.0006, -0.002 - i * 0.0012, 0).rotation.y = Math.PI / 2;
  return pack;
}

/** A technical ice axe: curved pick, adze, spike and a taped grip. */
function iceAxe() {
  const axe = new THREE.Group();
  part(axe, rod(0.0015, 0.056, 10), STEEL, 0, 0.001, 0);
  part(axe, rod(0.002, 0.022, 10), STRAP, 0, -0.014, 0);
  part(axe, spike(0.0016, 0.009, 8), STEEL, 0, -0.031, 0).rotation.x = Math.PI;
  part(axe, box(0.0042, 0.0055, 0.008), PANEL, 0, 0.0305, 0);
  for (let i = 0; i < 5; i++) { // the pick droops as it goes
    part(axe, box(0.0016, 0.0042 - i * 0.0005, 0.0058), STEEL, 0, 0.0315 - i * i * 0.00055, 0.006 + i * 0.0048).rotation.x = i * 0.12;
    if (i > 0 && i < 4) part(axe, spike(0.0008, 0.002, 4), STEEL, 0, 0.0285 - i * i * 0.00055, 0.006 + i * 0.0048).rotation.x = Math.PI;
  }
  part(axe, box(0.0085, 0.0016, 0.007), STEEL, 0, 0.0305, -0.0072).rotation.x = -0.35;
  part(axe, ring(0.005, 0.0005), STRAP, 0, -0.022, 0.004).rotation.y = Math.PI / 2;
  return axe;
}

/** A curved, double-surfaced paraglider wing with coloured cells. */
function wing() {
  const span = 70;
  const chord = 14;
  const geometry = new THREE.PlaneGeometry(1, 1, span, chord).toNonIndexed();
  const position = geometry.attributes.position;
  const colours = new Float32Array(position.count * 3);
  const palette = [new THREE.Color(0xc4621f), new THREE.Color(0x26323f), new THREE.Color(0xd9dde2)];
  for (let i = 0; i < position.count; i += 3) {
    // Colour each cell by where the middle of its triangle sits across the span.
    const middle = (position.getX(i) + position.getX(i + 1) + position.getX(i + 2)) / 3;
    const cell = Math.floor((middle + 0.5) * 10);
    const colour = palette[cell === 0 || cell === 9 ? 2 : cell % 2];
    for (let j = i; j < i + 3; j++) colour.toArray(colours, j * 3);
  }
  for (let i = 0; i < position.count; i++) {
    const u = position.getX(i) * 2; // -1..1 across the wing
    const v = position.getY(i) + 0.5; // 0 at the back, 1 at the front
    const a = u * 0.9;
    const width = 0.062 * Math.sqrt(Math.max(0.12, 1 - u * u * 0.85));
    const billow = Math.sin(v * Math.PI) * 0.01 + Math.abs(Math.sin((u + 1) * 5 * Math.PI)) * 0.0025;
    const radius = 0.145 + billow;
    position.setXYZ(i, Math.sin(a) * radius, Math.cos(a) * radius, (v - 0.5) * width);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  geometry.computeVertexNormals();
  return new THREE.Mesh(geometry, mat(0xffffff, { vertexColors: true, side: THREE.DoubleSide, roughness: 0.5 }));
}

export function createCharacter() {
  const root = new THREE.Group(); // origin at the feet
  const body = new THREE.Group(); // faces +z
  body.rotation.order = 'YXZ'; // so that leaning is always forwards
  root.add(body);
  body.scale.set(1.14, 1, 1.14);

  torso(body);
  head(body);
  const pack = backpack(body);
  const legs = [-1, 1].map((s) => limb(body, s * 0.0078, 0.0725, [0.032, 0.031], [0.0083, 0.0064, 0.0052], TROUSERS));
  const arms = [-1, 1].map((s) => limb(body, s * 0.0205, 0.113, [0.025, 0.024], [0.0062, 0.0049, 0.0039], SHELL));
  legs.forEach((leg) => {
    boot(leg.end);
    part(leg.joint, ball(0.0052, 14), PANEL, 0, -0.001, 0.0032).scale.set(1, 1.3, 0.7); // knee patch
  });
  arms.forEach((arm) => {
    glove(arm.end);
    part(arm.joint, ball(0.0046, 14), PANEL, 0, -0.001, -0.0022).scale.set(1, 1.3, 0.7); // elbow patch
  });

  // The ice axe is in one hand on the move, and strapped to the pack while gliding.
  const heldAxe = iceAxe();
  heldAxe.position.set(0, -0.006, 0.01);
  heldAxe.rotation.x = 1.25; // shaft forwards, pick down
  arms[0].end.add(heldAxe);
  const stowedAxe = iceAxe();
  stowedAxe.position.set(-0.012, 0.004, -0.013);
  stowedAxe.rotation.set(0, Math.PI / 2, 0.35);
  pack.add(stowedAxe);
  bake(body);

  const glider = new THREE.Group();
  glider.position.y = 0.09;
  root.add(glider);
  glider.add(wing());
  const linePoints = [];
  for (const u of [-0.95, -0.65, -0.3, 0.3, 0.65, 0.95]) {
    const top = new THREE.Vector3(Math.sin(u * 0.9) * 0.145, Math.cos(u * 0.9) * 0.145, 0);
    for (const z of [-0.014, 0.014]) {
      linePoints.push(top.clone().setZ(z * (1 - u * u * 0.6)), new THREE.Vector3(Math.sign(u) * 0.016, 0.012, -0.008));
    }
  }
  glider.add(new THREE.LineSegments(
    new THREE.BufferGeometry().setFromPoints(linePoints),
    new THREE.LineBasicMaterial({ color: 0xe8ecf2 }),
  ));
  glider.visible = false;
  root.traverse((o) => { if (o.isMesh) o.castShadow = true; });

  let phase = 0;
  let open = 0;

  return {
    root,
    update(state, dt, time) {
      // Move in profile, turned slightly towards the viewer. Face the room when idle or gliding.
      const inCave = state.door ? 1 - Math.abs(state.door.t / DOOR_TIME - 0.5) * 2 : 0; // 0 outside, 1 deep inside
      const goingIn = state.door && state.door.t < DOOR_TIME / 2;
      const moving = Boolean(state.door) || (state.grounded && Math.abs(state.vx) > 0.01);
      const sprint = moving && state.running;
      const yaw = state.door ? (goingIn ? Math.PI : 0) : state.gliding ? state.vx * 1.2 : moving || !state.grounded || state.attack ? state.facing * 1.25 : 0;
      body.rotation.y += (yaw - body.rotation.y) * Math.min(1, dt * 14);

      phase += dt * (sprint ? 25 : moving ? 18 : 0);
      const swing = moving ? Math.sin(phase) * (sprint ? 1.05 : 0.65) : 0;
      const lift = (offset) => (moving ? Math.max(0, Math.cos(phase + offset)) * (sprint ? 1.7 : 0.9) : 0);
      // Per limb: [swing forwards or back, knee or elbow bend, arm held out to the side].
      let legPose = [[swing, lift(Math.PI)], [-swing, lift(0)]];
      let armPose = [[-swing, sprint ? -1.4 : -0.3, -0.14], [swing, sprint ? -1.4 : -0.3, 0.14]];
      if (state.gliding) {
        legPose = [[-0.55, 0.5], [-0.75, 0.7]];
        armPose = [[0, -0.5, -2.6], [0, -0.5, 2.6]];
      } else if (!state.grounded) {
        legPose = [[-1.0, 1.4], [0.45, 0.5]];
        armPose = [[0.5, -0.6, -1.9], [-0.9, -0.6, 1.9]];
      }
      // At the summit: hop, with both arms waving.
      const cheering = state.won && state.grounded && !moving && !state.attack;
      const hop = cheering ? Math.abs(Math.sin(time * 7)) : 0;
      if (cheering) {
        const wave = Math.sin(time * 14) * 0.25;
        armPose = [[0, -0.2, -2.7 + wave], [0, -0.2, 2.7 + wave]];
        legPose = [[-hop * 0.3, hop * 0.7], [-hop * 0.3, hop * 0.7]];
      }
      // Raise the axe, then chop down and forwards.
      if (state.attack) {
        const t = state.attack.t / ATTACK_TIME;
        const chop = t < 0.3 ? -3.0 : -3.0 + Math.min(1, (t - 0.3) / 0.3) * 2.6;
        armPose[0] = [chop, t < 0.3 ? -0.9 : -0.2, -0.1];
      }
      const k = Math.min(1, dt * (state.attack ? 45 : 22));
      const ease = (object, axis, to) => { object.rotation[axis] += (to - object.rotation[axis]) * k; };
      legs.forEach((leg, i) => {
        ease(leg, 'x', legPose[i][0]);
        ease(leg.joint, 'x', legPose[i][1]);
      });
      arms.forEach((arm, i) => {
        ease(arm, 'x', armPose[i][0]);
        ease(arm.joint, 'x', armPose[i][1]);
        ease(arm, 'z', armPose[i][2]);
      });
      ease(body, 'x', sprint ? 0.22 : 0);
      body.position.y = cheering ? hop * 0.025 : moving ? Math.abs(Math.sin(phase)) * (sprint ? 0.006 : 0.003) : Math.sin(time * 2.2) * 0.0008;

      open = Math.max(0, Math.min(1, open + (state.gliding ? dt * 5 : -dt * 8)));
      glider.visible = open > 0;
      glider.scale.setScalar(0.2 + 0.8 * open);
      glider.rotation.z = state.gliding ? Math.sin(time * 3) * 0.06 - state.vx * 0.35 : 0;
      heldAxe.visible = !state.gliding;
      stowedAxe.visible = state.gliding;

      // Shrinking a little as he goes gives a sense of walking away into the cave.
      root.scale.setScalar(1 - 0.3 * inCave);
      // Flicker briefly after being knocked.
      body.visible = inCave < 0.85 && (state.door || state.safe <= 0 || Math.floor(state.safe * 12) % 2 === 0);
      return inCave;
    },
  };
}
