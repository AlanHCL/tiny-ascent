import * as THREE from 'three';
import { DOOR_TIME } from './physics.js';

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
const capsule = (r, len) => new THREE.CapsuleGeometry(r, len, 3, 10);

function limb(parent, x, y, r, length, material, endMaterial, endGeometry, endZ = 0) {
  const pivot = new THREE.Group();
  pivot.position.set(x, y, 0);
  parent.add(pivot);
  part(pivot, capsule(r, length - 2 * r), material, 0, -length / 2, 0);
  part(pivot, endGeometry, endMaterial, 0, -length, endZ);
  return pivot;
}

export function createCharacter() {
  const root = new THREE.Group(); // origin at the feet
  const body = new THREE.Group(); // faces +z
  root.add(body);

  // Puffy jacket with a belt and collar.
  part(body, capsule(0.0195, 0.02), JACKET, 0, 0.083, 0);
  part(body, new THREE.CylinderGeometry(0.0197, 0.0197, 0.006, 14), TRIM, 0, 0.071, 0);
  part(body, new THREE.TorusGeometry(0.013, 0.005, 8, 16), TRIM, 0, 0.108, 0).rotation.x = Math.PI / 2;

  // Head, goggles and bobble hat.
  part(body, new THREE.SphereGeometry(0.021, 16, 12), SKIN, 0, 0.126, 0);
  part(body, new THREE.SphereGeometry(0.0228, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.4), WOOL, 0, 0.129, -0.001).rotation.x = -0.25;
  part(body, new THREE.SphereGeometry(0.006, 10, 8), SNOW, 0, 0.155, -0.006);
  for (const side of [-1, 1]) {
    part(body, new THREE.SphereGeometry(0.0028, 8, 6), EYE, side * 0.0075, 0.125, 0.0198);
    part(body, new THREE.BoxGeometry(0.012, 0.007, 0.004), LENS, side * 0.0075, 0.138, 0.0188).rotation.x = -0.45;
  }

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
  heldAxe.position.set(0, -0.046, 0.012);
  heldAxe.rotation.x = 1.25; // shaft forwards, pick down
  arms[0].add(heldAxe);
  const stowedAxe = iceAxe();
  stowedAxe.position.set(-0.012, 0.004, -0.017);
  stowedAxe.rotation.set(0, Math.PI / 2, 0.35);
  pack.add(stowedAxe);

  // Paraglider canopy: an arc of panels with lines down to the pack.
  const glider = new THREE.Group();
  glider.position.y = 0.09;
  root.add(glider);
  const colours = [mat(0xf2c14e), mat(0x2f9e8f)];
  const linePoints = [];
  const panels = 9;
  for (let i = 0; i < panels; i++) {
    const a = ((i - (panels - 1) / 2) / panels) * 1.7;
    const x = Math.sin(a) * 0.14;
    const y = Math.cos(a) * 0.14;
    const panel = part(glider, new THREE.BoxGeometry(0.027, 0.006, 0.055), colours[i % 2], x, y, 0);
    panel.rotation.z = -a;
    if (i % 2 === 0) linePoints.push(new THREE.Vector3(x, y, 0), new THREE.Vector3(Math.sign(x) * 0.012, 0, -0.01));
  }
  glider.add(new THREE.LineSegments(
    new THREE.BufferGeometry().setFromPoints(linePoints),
    new THREE.LineBasicMaterial({ color: 0xf5f5f5 }),
  ));
  glider.visible = false;

  let phase = 0;
  let open = 0;

  return {
    root,
    update(state, dt, time) {
      // Run in profile, turned slightly towards the viewer. Face the room when idle or gliding.
      const running = state.grounded && Math.abs(state.vx) > 0.01;
      const yaw = state.gliding ? state.vx * 1.2 : running || !state.grounded ? state.facing * 1.25 : 0;
      body.rotation.y += (yaw - body.rotation.y) * Math.min(1, dt * 14);

      phase += dt * (running ? 16 : 0);
      const swing = running ? Math.sin(phase) * 0.75 : 0;
      let legPose = [swing, -swing];
      let armPose = [[-swing, -0.12], [swing, 0.12]];
      if (state.gliding) {
        legPose = [-0.25, -0.45];
        armPose = [[0, -2.7], [0, 2.7]];
      } else if (!state.grounded) {
        legPose = [-0.8, 0.5];
        armPose = [[0.5, -1.9], [-0.9, 1.9]];
      }
      const k = Math.min(1, dt * 20);
      legs.forEach((leg, i) => { leg.rotation.x += (legPose[i] - leg.rotation.x) * k; });
      arms.forEach((arm, i) => {
        arm.rotation.x += (armPose[i][0] - arm.rotation.x) * k;
        arm.rotation.z += (armPose[i][1] - arm.rotation.z) * k;
      });

      open = Math.max(0, Math.min(1, open + (state.gliding ? dt * 5 : -dt * 8)));
      glider.visible = open > 0;
      glider.scale.setScalar(0.2 + 0.8 * open);
      glider.rotation.z = state.gliding ? Math.sin(time * 3) * 0.06 - state.vx * 0.35 : 0;
      heldAxe.visible = !state.gliding;
      stowedAxe.visible = state.gliding;

      // Stepping into and out of a doorway.
      const t = state.door ? 1 - Math.abs(state.door.t / DOOR_TIME - 0.5) * 2 : 0;
      root.scale.setScalar(1 - 0.85 * t);
      return t;
    },
  };
}
