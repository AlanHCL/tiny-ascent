import * as THREE from 'three';
import { DEATH_TIME, SNOWBALL_RADIUS, WIND_UP } from './enemies.js';
import { PLATFORM_DEPTH } from './world.js';
import { surface } from './surface.js';
import { mat, part, ball, box, spike, segment as limb, fur, bake } from './model.js';

// Wolves, bears and the Yeti. Each faces +x and stands with its feet at the origin.
// Animals are small and many, so their limbs are made of fewer pieces than the climber's.
const segment = (...size) => limb(...size, 2, 12);

/** Fur: fine streaks running along `stretch`, under the tufts. */
const hair = (color, stretch = [0.35, 1, 1]) => surface(mat(color, { roughness: 0.9 }), { size: 0.045, tone: 0.55, bump: 0.7, stretch });
const GREY = hair(0x5d6066);
const SADDLE = hair(0x2e2f34);
const PALE = hair(0xb4b2ac);
const BROWN = hair(0x4a2f1c);
const UMBER = hair(0x34200f);
const TAN = hair(0x8c6844);
const DARK = mat(0x120e0b, { roughness: 0.45 });
const MOUTH = mat(0x3a0f0f);
const FANG = mat(0xe8e2cf, { roughness: 0.3 });
const AMBER = mat(0xe39a12, { emissive: 0x6a3c00 });
const RED = mat(0xc8261a, { emissive: 0x70100a });
const POOF = mat(0xffffff, { emissive: 0x556070 });
const FUR = hair(0xdfe6ec, [1, 0.35, 1]);
const SHADE = hair(0xa9b6c2, [1, 0.35, 1]);
const HIDE = surface(mat(0x46586a, { roughness: 0.6 }), { size: 0.04, tone: 0.5, bump: 0.6 });
const HORN = surface(mat(0x6b5b46, { roughness: 0.45 }), { size: 0.03, tone: 0.6, bump: 0.5, stretch: [1, 2.5, 1] });
const SNOWBALL = surface(mat(0xffffff, { emissive: 0x1c2630 }), { size: 0.05, tone: 0.2, bump: 0.5 });

const COAT = 2; // tufts for each one asked for

/** An egg-shaped lump of muscle, stretched to size, with a coat of fur. */
function mass(parent, [x, y, z], [sx, sy, sz], material, coat) {
  const mesh = part(parent, ball(1, 14), material, x, y, z);
  mesh.scale.set(sx, sy, sz);
  if (coat) fur(mesh, coat.material ?? material, { seed: Math.round((x + y * 7 + z * 13) * 9999), ...coat, count: coat.count * COAT });
  return mesh;
}

/** Four two-jointed legs: front pair, then back pair. */
function legs(body, front, back, z, hip, radius, material, paw) {
  const half = hip / 2;
  return [[front, z], [front, -z], [back, z], [back, -z]].map(([lx, lz]) => {
    const hind = lx === back;
    const pivot = new THREE.Group();
    pivot.position.set(lx, hip, lz);
    body.add(pivot);
    const thigh = part(pivot, segment(radius * (hind ? 2 : 1.6), radius * (hind ? 1.75 : 1.35), radius * 0.85, half), material);
    thigh.scale.z = 0.8;
    fur(thigh, material, { count: 130, length: radius * 1.25, sweep: [-0.35, -1, 0], lie: 0.22, seed: Math.round(lx * 900 + lz * 700) + 300 });
    const knee = new THREE.Group();
    knee.position.y = -half;
    pivot.add(knee);
    const shin = part(knee, segment(radius * 0.9, radius * 0.8, radius * 0.62, half - radius * 0.8), material);
    fur(shin, material, { count: 50, length: radius * 0.9, sweep: [-0.4, -1, 0], lie: 0.2, seed: Math.round(lx * 900 + lz * 700) + 400 });
    mass(knee, [radius * 0.45, -half + radius * 0.55, 0], [radius * 1.45, radius * 0.6, radius * 1.15], material);
    for (const toe of [-0.6, 0, 0.6]) {
      part(knee, spike(radius * 0.18, radius * 0.7, 5), DARK, radius * 1.85, -half + radius * 0.3, toe * radius).rotation.z = -Math.PI / 2 - 0.5;
    }
    pivot.knee = knee;
    pivot.bend = hind ? -1 : 1;
    return pivot;
  });
}

function wolf(body) {
  const coat = (count, material) => ({ count, length: 0.0085, material, sweep: [-1, -0.35, 0] });
  mass(body, [0.018, 0.054, 0], [0.024, 0.0235, 0.018], GREY, coat(150)); // ribcage
  mass(body, [-0.006, 0.0545, 0], [0.027, 0.0165, 0.0135], GREY, coat(80)); // waist
  mass(body, [-0.026, 0.055, 0], [0.018, 0.019, 0.015], GREY, coat(90)); // hips
  mass(body, [0.002, 0.067, 0], [0.033, 0.0085, 0.01], SADDLE, coat(90));
  mass(body, [0.026, 0.044, 0], [0.017, 0.014, 0.013], PALE, coat(60)); // chest ruff
  mass(body, [0.036, 0.066, 0], [0.017, 0.015, 0.012], GREY, { ...coat(90), length: 0.012 }).rotation.z = 0.6;
  mass(body, [0.05, 0.075, 0], [0.0135, 0.0125, 0.0118], GREY, { ...coat(60), length: 0.0055 });
  mass(body, [0.064, 0.072, 0], [0.0135, 0.0058, 0.0062], GREY); // muzzle
  mass(body, [0.061, 0.066, 0], [0.012, 0.0032, 0.0048], PALE); // lower jaw
  mass(body, [0.064, 0.0683, 0], [0.01, 0.0016, 0.0047], MOUTH);
  part(body, ball(0.0032, 12), DARK, 0.0775, 0.0735, 0);
  for (const side of [-1, 1]) {
    const ear = part(body, spike(0.0052, 0.016, 8), SADDLE, 0.045, 0.0912, side * 0.0078);
    ear.rotation.set(side * 0.22, 0, 0.12);
    ear.scale.set(0.6, 1, 1);
    part(body, ball(0.0019, 10), AMBER, 0.0605, 0.0785, side * 0.0072);
    part(body, box(0.0065, 0.0018, 0.003), SADDLE, 0.0595, 0.0812, side * 0.0075).rotation.z = -0.3;
    for (const x of [0.068, 0.0725]) part(body, spike(0.0009, 0.004, 5), FANG, x, 0.0678, side * 0.0038).rotation.x = Math.PI;
    mass(body, [0.05, 0.069, side * 0.0085], [0.008, 0.007, 0.0045], PALE, { count: 25, length: 0.006, sweep: [-1, -0.6, side] });
  }
  mass(body, [-0.052, 0.054, 0], [0.019, 0.0085, 0.0085], GREY, { ...coat(80), length: 0.011 }).rotation.z = 0.55;
  mass(body, [-0.067, 0.043, 0], [0.012, 0.0062, 0.0062], SADDLE, { ...coat(40), length: 0.01 }).rotation.z = 0.8;
  return legs(body, 0.024, -0.028, 0.0125, 0.047, 0.0048, GREY, PALE);
}

function bear(body) {
  const coat = (count, material) => ({ count, length: 0.01, material, sweep: [-0.8, -0.8, 0] });
  mass(body, [-0.022, 0.074, 0], [0.038, 0.035, 0.031], BROWN, coat(220)); // haunches
  mass(body, [0.012, 0.079, 0], [0.038, 0.037, 0.032], BROWN, coat(220)); // chest
  mass(body, [0.01, 0.107, 0], [0.026, 0.017, 0.022], UMBER, coat(110)); // shoulder hump
  mass(body, [0.043, 0.09, 0], [0.022, 0.023, 0.02], BROWN, coat(100)).rotation.z = -0.4;
  mass(body, [0.061, 0.093, 0], [0.022, 0.02, 0.0195], BROWN, { ...coat(110), length: 0.0065 });
  mass(body, [0.081, 0.086, 0], [0.016, 0.0095, 0.0105], TAN); // muzzle
  mass(body, [0.077, 0.077, 0], [0.012, 0.0045, 0.0078], UMBER); // jaw
  mass(body, [0.08, 0.0805, 0], [0.01, 0.0022, 0.0075], MOUTH);
  mass(body, [0.0955, 0.09, 0], [0.0045, 0.0042, 0.006], DARK);
  for (const side of [-1, 1]) {
    mass(body, [0.053, 0.1125, side * 0.015], [0.005, 0.0085, 0.0075], BROWN, { count: 25, length: 0.004, sweep: [-0.4, 1, side] });
    part(body, ball(0.0038, 10), UMBER, 0.0575, 0.1125, side * 0.015);
    part(body, ball(0.0022, 10), DARK, 0.0785, 0.0985, side * 0.0095);
    part(body, box(0.009, 0.0028, 0.005), UMBER, 0.076, 0.1025, side * 0.0095).rotation.z = -0.35;
    for (const x of [0.082, 0.089]) part(body, spike(0.0013, 0.0055, 5), FANG, x, 0.0795, side * 0.0058).rotation.x = Math.PI;
  }
  mass(body, [-0.06, 0.083, 0], [0.009, 0.008, 0.008], UMBER, coat(30));
  return legs(body, 0.03, -0.034, 0.022, 0.062, 0.0095, BROWN, DARK);
}

function yeti(body) {
  const coat = (count, material, length = 0.017) => ({ count, length, width: 0.0028, material, sweep: [-0.2, -1, 0] });
  mass(body, [-0.004, 0.072, 0], [0.028, 0.026, 0.03], FUR, coat(150)); // hips
  mass(body, [-0.002, 0.108, 0], [0.036, 0.038, 0.044], FUR, coat(300)); // chest and shoulders
  mass(body, [0.022, 0.105, 0], [0.017, 0.022, 0.025], SHADE, coat(70, SHADE, 0.012));
  mass(body, [0.014, 0.152, 0], [0.022, 0.026, 0.023], FUR, coat(180, FUR, 0.012));
  mass(body, [0.03, 0.149, 0], [0.012, 0.019, 0.017], HIDE); // face
  mass(body, [0.037, 0.161, 0], [0.008, 0.006, 0.018], HIDE); // heavy brow
  mass(body, [0.04, 0.148, 0], [0.007, 0.006, 0.007], HIDE); // nose
  mass(body, [0.0385, 0.138, 0], [0.006, 0.0062, 0.011], MOUTH);
  for (const side of [-1, 1]) {
    part(body, ball(0.0024, 10), RED, 0.0415, 0.155, side * 0.0072);
    part(body, spike(0.0018, 0.0085, 6), FANG, 0.0435, 0.1385, side * 0.0068).rotation.x = Math.PI;
    part(body, spike(0.0015, 0.006, 6), FANG, 0.043, 0.1352, side * 0.004);
    mass(body, [0.034, 0.133, side * 0.011], [0.008, 0.011, 0.007], FUR, coat(30, FUR, 0.011));
    // Ridged horns sweeping back.
    const curve = new THREE.CatmullRomCurve3([[0.013, 0.168, 0.014], [0.01, 0.182, 0.021], [-0.002, 0.195, 0.027], [-0.02, 0.2, 0.029], [-0.034, 0.196, 0.026]]
      .map(([x, y, z]) => new THREE.Vector3(x, y, z * side)));
    const horn = new THREE.TubeGeometry(curve, 48, 1, 12);
    const at = horn.attributes.position;
    for (let v = 0; v < at.count; v++) {
      const t = Math.floor(v / 13) / 48;
      const middle = curve.getPointAt(t);
      const thick = 0.0066 * (1 - t) ** 0.7 * (1 + Math.max(0, Math.sin(t * 75)) * 0.1) + 0.0003;
      at.setXYZ(v, ...['x', 'y', 'z'].map((axis, k) => middle[axis] + (at.getComponent(v, k) - middle[axis]) * thick));
    }
    horn.computeVertexNormals();
    part(body, horn, HORN);
  }
  const arms = [-1, 1].map((side) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(0, 0.128, side * 0.04);
    body.add(shoulder);
    const upper = part(shoulder, segment(0.016, 0.0165, 0.012, 0.043), FUR, 0, 0, side * 0.004);
    fur(upper, FUR, { ...coat(90 * COAT), seed: 40 + side });
    const fore = part(shoulder, segment(0.0125, 0.0158, 0.01, 0.036), FUR, 0, -0.043, side * 0.006);
    fur(fore, FUR, { ...coat(90 * COAT), seed: 50 + side });
    mass(shoulder, [0.001, -0.086, side * 0.006], [0.012, 0.0115, 0.011], HIDE);
    for (const z of [-0.006, 0, 0.006]) part(shoulder, spike(0.0018, 0.009, 5), DARK, 0.006, -0.098, side * 0.006 + z).rotation.x = Math.PI;
    return shoulder;
  });
  const held = part(arms[1], ball(SNOWBALL_RADIUS), SNOWBALL, 0, -0.1, 0.006);
  held.userData.loose = true; // shown and hidden on its own
  for (const side of [-1, 1]) {
    const thigh = part(body, segment(0.018, 0.019, 0.013, 0.03), FUR, -0.002, 0.062, side * 0.022);
    fur(thigh, FUR, { ...coat(80 * COAT), seed: 60 + side });
    const shin = part(body, segment(0.013, 0.015, 0.01, 0.022), FUR, 0, 0.033, side * 0.023);
    fur(shin, FUR, { ...coat(60 * COAT), seed: 70 + side });
    mass(body, [0.01, 0.007, side * 0.023], [0.021, 0.0075, 0.0135], HIDE);
    for (const z of [-0.007, 0, 0.007]) part(body, spike(0.002, 0.007, 5), DARK, 0.031, 0.005, side * 0.023 + z).rotation.z = -Math.PI / 2;
  }
  body.userData = { arms, held };
  return [];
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
    bake(body);
    const poof = Array.from({ length: 8 }, () => {
      const puff = part(holder, ball(0.014), POOF, 0, 0, 0);
      puff.visible = false;
      return puff;
    });
    return { e, holder, body, limbs, poof, lastX: e.x, phase: i, yaw: e.dir > 0 ? 0 : Math.PI };
  });

  const balls = Array.from({ length: 8 }, () => {
    const mesh = part(root, ball(SNOWBALL_RADIUS, 20), SNOWBALL, 0, 0, 0);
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
        m.limbs.forEach((leg, i) => {
          leg.rotation.z = i === 0 || i === 3 ? swing : -swing;
          // Fold the knee as the leg comes forwards.
          const lift = speed > 0.01 ? Math.max(0, Math.cos(m.phase + (i === 0 || i === 3 ? 0 : Math.PI))) : 0;
          leg.knee.rotation.z = -leg.bend * lift * 0.9;
        });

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
