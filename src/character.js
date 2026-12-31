import * as THREE from 'three';
import { DOOR_TIME } from './physics.js';

// A 15 cm climber built from simple shapes, with a paraglider pack on its back.
export const HEIGHT = 0.15;

const mat = (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.75 });
const SKIN = mat(0xe8b48c);
const SHIRT = mat(0xe4572e);
const TROUSERS = mat(0x2e4057);
const BOOTS = mat(0x4a3426);
const HAIR = mat(0x5a3620);
const PACK = mat(0x2f9e8f);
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

  part(body, capsule(0.017, 0.022), SHIRT, 0, 0.083, 0);
  part(body, new THREE.SphereGeometry(0.022, 16, 12), SKIN, 0, 0.127, 0);
  part(body, new THREE.SphereGeometry(0.0235, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.45), HAIR, 0, 0.129, -0.002).rotation.x = -0.35;
  for (const side of [-1, 1]) part(body, new THREE.SphereGeometry(0.003, 8, 6), EYE, side * 0.008, 0.129, 0.0205);
  const pack = part(body, new THREE.BoxGeometry(0.032, 0.042, 0.018), PACK, 0, 0.088, -0.024);

  const boot = new THREE.BoxGeometry(0.015, 0.012, 0.025);
  const hand = new THREE.SphereGeometry(0.0075, 8, 6);
  const legs = [-1, 1].map((s) => limb(body, s * 0.01, 0.062, 0.0085, 0.056, TROUSERS, BOOTS, boot, 0.004));
  const arms = [-1, 1].map((s) => limb(body, s * 0.025, 0.102, 0.0065, 0.046, SHIRT, SKIN, hand));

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
      pack.scale.setScalar(1 - 0.4 * open);

      // Stepping into and out of a doorway.
      const t = state.door ? 1 - Math.abs(state.door.t / DOOR_TIME - 0.5) * 2 : 0;
      root.scale.setScalar(1 - 0.85 * t);
      return t;
    },
  };
}
