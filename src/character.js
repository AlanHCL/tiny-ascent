import * as THREE from 'three';
import { DOOR_TIME, ATTACK_TIME } from './physics.js';

// A 15 cm mountaineer built from simple shapes: beanie, goggles, pack and ice axe.
export const HEIGHT = 0.15;

const mat = (color, extra) => new THREE.MeshStandardMaterial({ color, roughness: 0.75, ...extra });
const SKIN = mat(0xe8b48c);
const JACKET = mat(0xd62f2f);
const TRIM = mat(0x23262e);
const TROUSERS = mat(0x2e4057);
const BOOTS = mat(0x3b2a1e);
const WOOL = mat(0xf29f05);
const SNOW = mat(0xf5f7fa);
const PACK = mat(0x2f7d4f);
const ROLL = mat(0x3f6fd1);
const ROPE = mat(0xe9d8a6);
const STEEL = mat(0xc9d1d9, { metalness: 0.6, roughness: 0.35 });
const LENS = mat(0x2ad1c9, { metalness: 0.4, roughness: 0.2 });
const EYE = mat(0x1b1b1b);

function part(parent, geometry, material, x, y, z) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}
const capsule = (r, len) => new THREE.CapsuleGeometry(r, len, 6, 16);

/** A two-part arm or leg: returns the hip or shoulder, with .joint (knee or elbow) and .end. */
function limb(parent, x, y, r, length, material, endMaterial, endGeometry, endZ = 0) {
  const half = length / 2;
  const pivot = new THREE.Group();
  pivot.position.set(x, y, 0);
  parent.add(pivot);
  part(pivot, capsule(r, half - r), material, 0, -half / 2, 0);
  const joint = new THREE.Group();
  joint.position.y = -half;
  pivot.add(joint);
  part(joint, capsule(r * 0.9, half - r), material, 0, -half / 2, 0);
  pivot.end = part(joint, endGeometry, endMaterial, 0, -half, endZ);
  pivot.joint = joint;
  return pivot;
}

/** A curved, double-surfaced paraglider wing with coloured cells. */
function wing() {
  const span = 30;
  const chord = 8;
  const geometry = new THREE.PlaneGeometry(1, 1, span, chord).toNonIndexed();
  const position = geometry.attributes.position;
  const colours = new Float32Array(position.count * 3);
  const palette = [new THREE.Color(0xf2c14e), new THREE.Color(0x2f9e8f), new THREE.Color(0xf5f7fa)];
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

  // Puffy jacket with a belt and collar.
  part(body, capsule(0.0195, 0.02), JACKET, 0, 0.083, 0);
  part(body, new THREE.CylinderGeometry(0.0197, 0.0197, 0.006, 14), TRIM, 0, 0.071, 0);
  part(body, new THREE.TorusGeometry(0.013, 0.005, 8, 16), TRIM, 0, 0.108, 0).rotation.x = Math.PI / 2;

  // Head, goggles and bobble hat.
  part(body, new THREE.SphereGeometry(0.021, 28, 20), SKIN, 0, 0.126, 0);
  part(body, new THREE.SphereGeometry(0.0228, 28, 14, 0, Math.PI * 2, 0, Math.PI * 0.4), WOOL, 0, 0.129, -0.001).rotation.x = -0.25;
  part(body, new THREE.SphereGeometry(0.006, 10, 8), SNOW, 0, 0.155, -0.006);
  for (const side of [-1, 1]) {
    part(body, new THREE.SphereGeometry(0.0028, 8, 6), EYE, side * 0.0075, 0.125, 0.0198);
    part(body, capsule(0.0036, 0.005), LENS, side * 0.0075, 0.138, 0.0184).rotation.set(-0.45, 0, Math.PI / 2);
  }

  part(body, new THREE.SphereGeometry(0.0034, 10, 8), SKIN, 0, 0.12, 0.021);
  part(body, new THREE.TorusGeometry(0.0046, 0.0009, 6, 12, Math.PI), TRIM, 0, 0.1145, 0.0196).rotation.z = Math.PI;
  part(body, new THREE.TorusGeometry(0.023, 0.0026, 8, 24), WOOL, 0, 0.1335, -0.001).rotation.x = Math.PI / 2 - 0.25;
  for (const side of [-1, 1]) part(body, new THREE.TorusGeometry(0.0185, 0.0024, 6, 16, Math.PI), PACK, side * 0.012, 0.087, -0.002).rotation.set(0, Math.PI / 2, -Math.PI / 2);

  // Backpack with a bedroll on top and a coil of rope on the side.
  const pack = new THREE.Group();
  pack.position.set(0, 0.087, -0.03);
  body.add(pack);
  part(pack, new THREE.BoxGeometry(0.038, 0.05, 0.024), PACK, 0, 0, 0);
  part(pack, new THREE.BoxGeometry(0.03, 0.02, 0.006), TRIM, 0, -0.01, -0.0145);
  part(pack, capsule(0.009, 0.03), ROLL, 0, 0.032, 0).rotation.z = Math.PI / 2;
  part(pack, new THREE.TorusGeometry(0.012, 0.0032, 8, 18), ROPE, 0.022, -0.004, 0).rotation.y = Math.PI / 2;

  const boot = new THREE.BoxGeometry(0.017, 0.014, 0.028);
  const glove = new THREE.SphereGeometry(0.0082, 8, 6);
  const legs = [-1, 1].map((s) => limb(body, s * 0.011, 0.062, 0.009, 0.056, TROUSERS, BOOTS, boot, 0.004));
  const arms = [-1, 1].map((s) => limb(body, s * 0.027, 0.101, 0.0075, 0.046, JACKET, TRIM, glove));

  // The ice axe is in one hand on the move, and strapped to the pack while gliding.
  function iceAxe() {
    const axe = new THREE.Group();
    part(axe, new THREE.CylinderGeometry(0.0022, 0.0022, 0.062, 8), BOOTS, 0, 0, 0);
    part(axe, new THREE.ConeGeometry(0.0022, 0.01, 8), STEEL, 0, -0.036, 0).rotation.x = Math.PI;
    part(axe, new THREE.BoxGeometry(0.005, 0.006, 0.012), STEEL, 0, 0.032, 0);
    part(axe, new THREE.ConeGeometry(0.0035, 0.026, 6), STEEL, 0, 0.0295, 0.018).rotation.x = Math.PI / 2 + 0.25;
    part(axe, new THREE.BoxGeometry(0.009, 0.004, 0.012), STEEL, 0, 0.031, -0.011);
    return axe;
  }
  const heldAxe = iceAxe();
  heldAxe.position.set(0, 0, 0.012);
  heldAxe.rotation.x = 1.25; // shaft forwards, pick down
  arms[0].end.add(heldAxe);
  const stowedAxe = iceAxe();
  stowedAxe.position.set(-0.012, 0.004, -0.017);
  stowedAxe.rotation.set(0, Math.PI / 2, 0.35);
  pack.add(stowedAxe);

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
