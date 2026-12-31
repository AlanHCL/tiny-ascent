import * as THREE from 'three';
import { DEATH_TIME } from './enemies.js';
import { PLATFORM_DEPTH } from './world.js';

// Low-poly wolves and bears. Each faces +x and stands with its feet at the origin.
const mat = (color, extra) => new THREE.MeshStandardMaterial({ color, roughness: 0.9, ...extra });
const GREY = mat(0x6f7580);
const PALE = mat(0xc9ccd2);
const BROWN = mat(0x6b4326);
const TAN = mat(0xb08258);
const DARK = mat(0x17130f);
const AMBER = mat(0xffb000, { emissive: 0x8a4b00 });
const POOF = mat(0xffffff, { emissive: 0x556070 });

function part(parent, geometry, material, x, y, z) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  parent.add(mesh);
  return mesh;
}
const ball = (r) => new THREE.SphereGeometry(r, 18, 12);
const capsule = (r, len) => new THREE.CapsuleGeometry(r, len, 5, 14);

function legs(body, x, z, hip, radius, material, paw) {
  return [[x, z], [x, -z], [-x, z], [-x, -z]].map(([lx, lz]) => {
    const pivot = new THREE.Group();
    pivot.position.set(lx, hip, lz);
    body.add(pivot);
    part(pivot, capsule(radius, hip - 2 * radius), material, 0, -hip / 2, 0);
    part(pivot, ball(radius * 1.25), paw, radius * 0.5, -hip + radius, 0).scale.y = 0.6;
    return pivot;
  });
}

function wolf(body) {
  part(body, capsule(0.019, 0.042), GREY, -0.002, 0.05, 0).rotation.z = Math.PI / 2;
  part(body, ball(0.022), GREY, 0.02, 0.053, 0);
  part(body, ball(0.017), PALE, 0.028, 0.045, 0);
  part(body, ball(0.018), GREY, 0.045, 0.071, 0);
  part(body, new THREE.ConeGeometry(0.01, 0.026, 12), PALE, 0.067, 0.067, 0).rotation.z = -Math.PI / 2;
  part(body, ball(0.0042), DARK, 0.08, 0.067, 0);
  for (const side of [-1, 1]) {
    part(body, new THREE.ConeGeometry(0.0065, 0.018, 8), GREY, 0.04, 0.092, side * 0.01).rotation.x = side * 0.2;
    part(body, ball(0.0032), AMBER, 0.058, 0.077, side * 0.01);
  }
  part(body, capsule(0.008, 0.03), GREY, -0.052, 0.062, 0).rotation.z = 0.95;
  part(body, ball(0.0075), PALE, -0.068, 0.074, 0);
  return legs(body, 0.027, 0.013, 0.044, 0.0065, GREY, PALE);
}

function bear(body) {
  part(body, capsule(0.035, 0.04), BROWN, -0.008, 0.075, 0).rotation.z = Math.PI / 2;
  part(body, ball(0.038), BROWN, 0.012, 0.083, 0);
  part(body, ball(0.028), BROWN, 0.054, 0.098, 0);
  part(body, ball(0.015), TAN, 0.078, 0.09, 0).scale.set(1.15, 0.85, 1);
  part(body, ball(0.0062), DARK, 0.095, 0.094, 0);
  for (const side of [-1, 1]) {
    part(body, ball(0.01), BROWN, 0.046, 0.124, side * 0.018);
    part(body, ball(0.005), TAN, 0.052, 0.124, side * 0.018);
    part(body, ball(0.0036), DARK, 0.077, 0.106, side * 0.012);
  }
  part(body, ball(0.01), BROWN, -0.065, 0.085, 0);
  return legs(body, 0.032, 0.022, 0.058, 0.0125, BROWN, DARK);
}

export function createAnimals(enemies) {
  const root = new THREE.Group();
  const models = enemies.map((e, i) => {
    const holder = new THREE.Group();
    const body = new THREE.Group();
    holder.add(body);
    root.add(holder);
    const limbs = e.type === 'bear' ? bear(body) : wolf(body);
    const poof = Array.from({ length: 8 }, () => {
      const puff = part(holder, ball(0.014), POOF, 0, 0, 0);
      puff.visible = false;
      return puff;
    });
    return { e, holder, body, limbs, poof, lastX: e.x, phase: i, yaw: e.dir > 0 ? 0 : Math.PI };
  });

  return {
    root,
    update(dt, time) {
      for (const m of models) {
        const { e, holder, body } = m;
        holder.visible = !e.dead;
        if (e.dead) continue;
        holder.position.set(e.x, e.y, PLATFORM_DEPTH * 0.55);
        const speed = Math.abs(e.x - m.lastX) / Math.max(dt, 1e-3);
        m.lastX = e.x;
        m.phase += dt * Math.min(20, speed * 110);
        const swing = speed > 0.01 ? Math.sin(m.phase) * 0.55 : 0;
        m.limbs.forEach((leg, i) => { leg.rotation.z = i === 0 || i === 3 ? swing : -swing; });

        // Turn smoothly, swinging the head past the viewer.
        const facing = e.dir > 0 ? 0 : -Math.PI;
        m.yaw += (facing - m.yaw) * Math.min(1, dt * 9);
        body.rotation.y = m.yaw;
        body.rotation.z = e.hurt > 0 ? Math.sin(time * 45) * 0.18 : 0;
        body.position.y = Math.sin(time * 2 + m.phase) * 0.001;

        const gone = e.dying / DEATH_TIME;
        body.visible = gone < 0.4;
        body.scale.setScalar(1 - gone);
        m.poof.forEach((puff, i) => {
          puff.visible = gone > 0;
          const a = (i / m.poof.length) * Math.PI * 2;
          puff.position.set(Math.cos(a) * gone * 0.09, 0.05 + Math.sin(a) * gone * 0.06, Math.sin(a * 3) * 0.02);
          puff.scale.setScalar(Math.sin(Math.min(1, gone) * Math.PI));
        });
      }
    },
  };
}
