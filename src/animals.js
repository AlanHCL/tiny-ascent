import * as THREE from 'three';
import { DEATH_TIME, SNOWBALL_RADIUS, WIND_UP } from './enemies.js';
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

const FUR = mat(0xeef3f8);
const FACE = mat(0x6f9fc4);
const HORN = mat(0x9a8a72);
const SNOWBALL = mat(0xffffff, { flatShading: true, emissive: 0x334455 });

function yeti(body) {
  part(body, capsule(0.038, 0.045), FUR, -0.004, 0.092, 0);
  part(body, ball(0.04), FUR, 0, 0.108, 0);
  part(body, ball(0.028), FUR, 0.012, 0.158, 0);
  part(body, ball(0.019), FACE, 0.03, 0.153, 0).scale.set(0.8, 0.95, 1);
  part(body, ball(0.008), DARK, 0.044, 0.146, 0).scale.set(0.6, 0.6, 1.4);
  for (const side of [-1, 1]) {
    part(body, ball(0.0038), DARK, 0.044, 0.161, side * 0.008);
    part(body, new THREE.ConeGeometry(0.007, 0.022, 8), HORN, 0.006, 0.187, side * 0.018).rotation.x = side * 0.45;
  }
  // Shaggy tufts.
  for (let i = 0; i < 22; i++) {
    const a = i * 2.4;
    const y = 0.065 + (i / 22) * 0.07;
    part(body, ball(0.012), FUR, Math.cos(a) * 0.032, y, Math.sin(a) * 0.03);
  }
  const arms = [-1, 1].map((side) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(0, 0.128, side * 0.037);
    body.add(shoulder);
    part(shoulder, capsule(0.014, 0.055), FUR, 0, -0.04, side * 0.006);
    part(shoulder, ball(0.016), FACE, 0, -0.084, side * 0.006);
    return shoulder;
  });
  const held = part(arms[1], ball(SNOWBALL_RADIUS), SNOWBALL, 0, -0.1, 0.006);
  const legs = [-1, 1].map((side) => {
    part(body, capsule(0.018, 0.028), FUR, 0, 0.033, side * 0.022);
    part(body, ball(0.019), FACE, 0.012, 0.01, side * 0.022).scale.y = 0.55;
    return new THREE.Group();
  });
  body.userData = { arms, held };
  return legs;
}

/** `place(object, x, y, depth)` puts something at a strip position, facing out from its wall. */
export function createAnimals(enemies, place) {
  const root = new THREE.Group();
  const models = enemies.map((e, i) => {
    const holder = new THREE.Group();
    const body = new THREE.Group();
    holder.add(body);
    root.add(holder);
    const limbs = { wolf, bear, yeti }[e.type](body);
    const poof = Array.from({ length: 8 }, () => {
      const puff = part(holder, ball(0.014), POOF, 0, 0, 0);
      puff.visible = false;
      return puff;
    });
    return { e, holder, body, limbs, poof, lastX: e.x, phase: i, yaw: e.dir > 0 ? 0 : Math.PI };
  });

  const balls = Array.from({ length: 8 }, () => {
    const mesh = part(root, new THREE.IcosahedronGeometry(SNOWBALL_RADIUS, 1), SNOWBALL, 0, 0, 0);
    mesh.visible = false;
    mesh.rotation.order = 'YXZ'; // turn to the wall first, then roll
    return mesh;
  });

  return {
    root,
    update(dt, time) {
      balls.forEach((mesh, i) => {
        const b = enemies.snowballs[i];
        mesh.visible = Boolean(b);
        if (!b) return;
        place(mesh, b.x, b.y, PLATFORM_DEPTH * 0.55);
        mesh.rotation.z = -b.x / SNOWBALL_RADIUS; // roll without slipping
      });
      for (const m of models) {
        const { e, holder, body } = m;
        holder.visible = !e.dead;
        if (e.dead) continue;
        place(holder, e.x, e.y, PLATFORM_DEPTH * 0.55);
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

        // The Yeti lifts a snowball overhead, then flings it.
        if (e.type === 'yeti') {
          const { arms, held } = body.userData;
          const lift = e.throwIn < WIND_UP ? 1 - e.throwIn / WIND_UP : 0;
          arms[1].rotation.z += ((lift ? lift * 2.9 : 0.15) - arms[1].rotation.z) * Math.min(1, dt * 18);
          arms[0].rotation.z = 0.15 + lift * 0.5;
          held.visible = lift > 0;
        }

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
