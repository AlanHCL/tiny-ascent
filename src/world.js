import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from '../vendor/BufferGeometryUtils.js';
import { DOOR_W, DOOR_H, makeRng } from './level.js';
import { noise3, smooth } from './noise.js';
import { surface } from './surface.js';
import { drawPanel, INK, MUTED, GOLD, FONT } from './panel.js';

// Meshes for one level, in wall space: x along the wall, y up, z out into the room.
export const PLATFORM_DEPTH = 0.085;

const mat = (color, extra) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...extra });
const DOOR_COLOURS = [0x4f86f7, 0xe0569b, 0x8ac926, 0xff9f1c, 0x9b5de5, 0x00bbf9];
// Route ledges are bright snow; side ledges are older, greyer snow.
const PLATFORM_TOP = { path: 0xf7fbff, extra: 0xbccddd, furniture: 0x8fe3ff };

function box(parent, w, h, d, material, x, y, z) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}

const ICE = mat(0x9fdcf8, { roughness: 0.06, metalness: 0.1, transparent: true, opacity: 0.78, emissive: 0x0d3346, envMapIntensity: 1.6 });
const ROCK = surface(mat(0xffffff, { vertexColors: true, flatShading: true, roughness: 0.92 }), { size: 0.16, tone: 0.75, bump: 0.55, snow: [0.72, 0.62, 2.2] });
const ROCK_DARK = new THREE.Color(0x343945);
const ROCK_LIGHT = new THREE.Color(0x8d95a2);
const ROCK_WARM = new THREE.Color(0x7a6a5a);
const snowy = (color) => surface(mat(color, { roughness: 0.72 }), { size: 0.07, tone: 0.1, bump: 0.16 });
const SNOW = snowy(0xf7fbff);
const crumple = noise3(31);

const CORNER = 0.024; // the rounded front corners of a ledge, seen from above
/** How far forward a ledge reaches at `x` from its middle. */
const reach = (x, width) => {
  const over = Math.max(0, Math.abs(x) - (width / 2 - CORNER));
  return PLATFORM_DEPTH - CORNER + Math.sqrt(Math.max(0, CORNER * CORNER - over * over));
};

/** Joins matching corners, so that light runs smoothly over the whole shape. */
function smoothed(geometry) {
  for (const name of ['uv', 'normal']) geometry.deleteAttribute(name);
  const joined = mergeVertices(geometry, 1e-5);
  joined.computeVertexNormals();
  geometry.dispose();
  return joined;
}

/** A lump of rock hanging under a ledge, its flat top at y = 0. `back` runs it into the cliff behind. */
function crag(width, rng, back) {
  const deep = 0.045 + Math.min(0.03, width * 0.09);
  const geometry = new THREE.BoxGeometry(width, 1, 1, Math.max(6, Math.round(width / 0.02)), 5, 4);
  const position = geometry.attributes.position;
  const colours = new Float32Array(position.count * 3);
  const colour = new THREE.Color();
  const seed = rng() * 50;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const down = 0.5 - position.getY(i);
    const out = position.getZ(i) + 0.5; // 0 at the cliff, 1 at the front
    // Deepest near the middle and against the wall, like a broken-off slab.
    const hang = deep * (0.35 + 0.65 * crumple(x * 24 + seed, 0, out * 2)) * (1 - 0.5 * (Math.abs(x) / (width / 2)) ** 3) * (1 - out * 0.45);
    const front = reach(x, width) * 0.88 * (1 - down * (0.25 + 0.4 * crumple(x * 30 + seed, down * 3)));
    const px = x * (1 - down * 0.22) + (crumple(x * 40 + seed, down * 4, out * 4) - 0.5) * 0.016 * down;
    position.setXYZ(i, px, -hang * down, -back + (front + back) * out);
    const tone = crumple(px * 30 + seed, down * 3, out * 3);
    colour.lerpColors(ROCK_DARK, ROCK_LIGHT, tone * 0.75 + (1 - down) * 0.3);
    if (crumple(seed, x * 6) > 0.62) colour.lerp(ROCK_WARM, 0.4);
    colour.multiplyScalar(1.45 - down * 0.25).toArray(colours, i * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  geometry.computeVertexNormals();
  return geometry;
}

const SNOW_ROWS = [0, 0.35, 0.65, 0.82, 0.91, 0.97, 1]; // closer together towards the rounded front
/** A deep pillow of snow with a drooping, uneven front lip. The top is flat at y = 0. */
function snowCap(width, rng, back) {
  const thick = 0.013;
  const round = 0.0075;
  const across = Math.max(10, Math.round(width / 0.009));
  const geometry = new THREE.BoxGeometry(width, 1, 1, across, 4, SNOW_ROWS.length - 1);
  const position = geometry.attributes.position;
  const phase = rng() * 40;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const down = 0.5 - position.getY(i);
    const row = SNOW_ROWS[Math.round((position.getZ(i) + 0.5) * (SNOW_ROWS.length - 1))];
    const front = reach(x, width);
    const z = -back + (front + back) * row;
    const edge = Math.min(front - z, width / 2 - Math.abs(x)); // distance in from the rim
    const fall = edge < round ? round - Math.sqrt(Math.max(0, round * round - (round - edge) ** 2)) : 0;
    const droop = smooth(0.35, 0.8, crumple(x * 46 + phase, 3)) * 0.013 * row;
    const bulge = Math.sin(down * Math.PI) * 0.0028;
    position.setXYZ(i, x + Math.sign(x) * (edge < 1e-4 ? bulge : 0), -fall - (thick - fall + droop) * down, z + (row === 1 ? bulge : 0));
  }
  return smoothed(geometry);
}

function shape(parent, geometry, material, x, y, z) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}

/** An icy mountain ledge. Its walking surface is exactly at p.y. */
function ledge(group, p, snow, back) {
  const rng = makeRng(p.id * 7919 + Math.round(p.x0 * 1000));
  const w = p.x1 - p.x0;
  const x = (p.x0 + p.x1) / 2;
  shape(group, snowCap(w, rng, back), snow, x, p.y, 0);
  shape(group, crag(w - 0.008, rng, back), ROCK, x, p.y - 0.011, 0);

  // Small drifts at the back, and clusters of icicles under the front lip.
  for (let i = 0; i < w / 0.07; i++) {
    const drift = shape(group, new THREE.SphereGeometry(0.01 + rng() * 0.009, 10, 6), snow,
      p.x0 + 0.02 + rng() * (w - 0.04), p.y - 0.004, 0.008);
    drift.scale.set(1.7, 0.6, 0.9);
  }
  for (let i = 0; i < w / 0.06; i++) {
    const at = (rng() - 0.5) * (w - 0.05);
    for (let j = 0; j < 4; j++) {
      const length = (j ? 0.007 : 0.02) + rng() * 0.018;
      const off = at + (j ? (j - 2) * 0.0065 + rng() * 0.002 : 0);
      const icicle = shape(group, new THREE.ConeGeometry(0.0014 + length * 0.07, length, 7), ICE,
        x + off, p.y - 0.014 - length / 2, reach(off, w) * (0.88 + rng() * 0.07));
      icicle.rotation.x = Math.PI;
    }
  }
}

/** The edge of a cave mouth, `t` from 0 to 1, going from bottom right over the top to bottom left. */
function mouthEdge(t) {
  const r = DOOR_W / 2;
  const side = DOOR_H - r;
  const along = t * (side * 2 + Math.PI * r);
  if (along < side) return [r, along];
  if (along > side + Math.PI * r) return [-r, side * 2 + Math.PI * r - along];
  const a = (along - side) / r;
  return [Math.cos(a) * r, side + Math.sin(a) * r];
}

// Plain colours that are already as bright as they should look.
const DEPTHS = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
const SPILL = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });

/** A fan of rings from an edge in to a middle point, coloured by `tint(how far in, x)`. */
function rings(edge, middle, count, tint) {
  const points = [];
  const colours = [];
  const colour = new THREE.Color();
  const put = (i, k) => {
    const inward = k / count;
    points.push(...edge[i].map((v, axis) => v + (middle[axis] - v) * inward));
    tint(colour, inward);
    colours.push(colour.r, colour.g, colour.b);
  };
  for (let i = 0; i < edge.length - 1; i++) {
    for (let k = 0; k < count; k++) {
      for (const [a, b] of [[i, k], [i + 1, k], [i + 1, k + 1], [i, k], [i + 1, k + 1], [i, k + 1]]) put(a, b);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  geometry.computeVertexNormals();
  return geometry;
}

/** A rough stone: a ball knocked about, in one shade of rock. */
function boulder(radius, rng) {
  const geometry = new THREE.IcosahedronGeometry(radius, 1);
  const position = geometry.attributes.position;
  const shade = new THREE.Color().lerpColors(ROCK_DARK, ROCK_LIGHT, 0.25 + rng() * 0.6);
  if (rng() > 0.7) shade.lerp(ROCK_WARM, 0.5);
  const colours = new Float32Array(position.count * 3);
  const off = rng() * 60;
  const squash = [0.85 + rng() * 0.4, 0.8 + rng() * 0.35, 0.8];
  for (let i = 0; i < position.count; i++) {
    const p = [position.getX(i), position.getY(i), position.getZ(i)].map((v) => v / radius);
    const size = 0.72 + crumple(p[0] * 1.9 + off, p[1] * 1.9 + off, p[2] * 1.9) * 0.56;
    position.setXYZ(i, ...p.map((v, axis) => v * radius * size * squash[axis]));
    shade.toArray(colours, i * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  geometry.computeVertexNormals();
  return geometry;
}

/** A doorway: a cave mouth of piled rock with snow on it, glowing from deep inside in its pair's colour. */
function cave(group, d) {
  const rng = makeRng(d.id * 4111 + Math.round(d.y * 1000));
  const colour = new THREE.Color(DOOR_COLOURS[d.pair % DOOR_COLOURS.length]);
  const stone = new THREE.Color(0x0a0c12);
  const edge = Array.from({ length: 29 }, (_, i) => {
    const [x, y] = mouthEdge(i / 28);
    return [x * 1.08, y * 1.02, 0];
  });
  edge.push(edge[0]);
  shape(group, rings(edge, [0, 0.014, 0], 9, (c, inward) => {
    c.lerpColors(stone, colour, smooth(0.18, 1, inward) * 0.85);
    if (inward > 0.7) c.lerp(new THREE.Color(0xffffff), (inward - 0.7) * 1.3);
  }), DEPTHS, d.x, d.y, 0.003);
  // The glow lies on the snow outside.
  const pool = Array.from({ length: 17 }, (_, i) => [Math.cos(-i / 16 * Math.PI) * 0.055, 0, -Math.sin(-i / 16 * Math.PI) * 0.06]);
  shape(group, rings(pool, [0, 0, 0.004], 5, (c, inward) => c.copy(colour).multiplyScalar(inward ** 1.6 * 0.5)), SPILL, d.x, d.y + 0.0012, 0);

  const stones = (count, out, size, z) => {
    for (let i = 0; i <= count; i++) {
      const [x, y] = mouthEdge(i / count);
      const [nx, ny] = y > DOOR_H - DOOR_W / 2 ? [x / (DOOR_W / 2), (y - DOOR_H + DOOR_W / 2) / (DOOR_W / 2)] : [Math.sign(x), 0];
      const far = out + rng() * 0.005;
      shape(group, boulder(size * (0.85 + rng() * 0.45), rng), ROCK, d.x + x + nx * far, d.y + y + ny * far + 0.003, z + rng() * 0.006);
    }
  };
  stones(17, 0.007, 0.0115, 0.013);
  stones(14, 0.02, 0.0145, 0.005);
  for (const side of [-1, 1]) shape(group, boulder(0.016, rng), ROCK, d.x + side * (DOOR_W / 2 + 0.022), d.y + 0.008, 0.02);

  // Snow heaped along the top.
  const r = DOOR_W / 2;
  const spring = DOOR_H - r;
  for (let i = 0; i <= 8; i++) {
    const a = Math.PI * (0.2 + (i / 8) * 0.6);
    const heap = shape(group, new THREE.SphereGeometry(0.0125 + Math.sin((i / 8) * Math.PI) * 0.004, 14, 10), SNOW,
      d.x + Math.cos(a) * (r + 0.023), d.y + spring + Math.sin(a) * (r + 0.023), 0.011);
    heap.scale.set(1.25, 0.72, 1.15);
  }
  for (const at of [-0.026, -0.014, -0.004, 0.009, 0.019, 0.028]) {
    const length = 0.01 + rng() * 0.02;
    const icicle = shape(group, new THREE.ConeGeometry(0.0012 + length * 0.07, length, 7), ICE,
      d.x + at, d.y + spring + Math.sqrt(r * r - at * at) - length / 2 + 0.002, 0.02);
    icicle.rotation.x = Math.PI;
  }
  // Crystals in the pair's colour, one to four of them, show which caves connect.
  const crystal = mat(colour, { roughness: 0.08, emissive: colour, emissiveIntensity: 0.55, flatShading: true });
  const many = d.pair % 4;
  for (let i = 0; i <= many; i++) {
    const lean = (i - many / 2) * 0.28;
    for (const [off, size, tilt] of [[0, 1, 0], [-0.006, 0.55, 0.4], [0.006, 0.5, -0.45]]) {
      const gem = shape(group, new THREE.CylinderGeometry(0.0006, 0.0052 * size, 0.026 * size, 6), crystal,
        d.x + (i - many / 2) * 0.02 + off, d.y + DOOR_H + 0.036 + 0.01 * size, 0.012);
      gem.rotation.z = tilt - lean;
    }
  }
}

/** Joins meshes that share a material, so the headset has far fewer things to draw. */
function mergeByMaterial(group) {
  const batches = new Map();
  group.updateMatrixWorld(true);
  group.traverse((o) => {
    if (!o.isMesh) return;
    const geometry = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    geometry.applyMatrix4(o.matrixWorld);
    geometry.deleteAttribute('uv');
    geometry.clearGroups();
    if (!batches.has(o.material)) batches.set(o.material, []);
    batches.get(o.material).push(geometry);
    o.geometry.dispose();
  });
  const merged = new THREE.Group();
  for (const [material, geometries] of batches) {
    const mesh = new THREE.Mesh(mergeGeometries(geometries), material);
    mesh.castShadow = !material.transparent;
    mesh.receiveShadow = true;
    merged.add(mesh);
    for (const geometry of geometries) geometry.dispose();
  }
  return merged;
}

/** `back` runs ledges that far into the cliff behind, where there is one. */
export function buildLevel(level, back = 0) {
  const group = new THREE.Group();
  const snows = Object.fromEntries(Object.entries(PLATFORM_TOP).map(([kind, color]) => [kind, snowy(color)]));

  for (const p of level.platforms) {
    if (p.kind === 'floor') continue;
    if (p.kind === 'furniture') {
      // The real object is already there: only frost its edge.
      box(group, p.x1 - p.x0, 0.006, 0.006, snows.furniture, (p.x0 + p.x1) / 2, p.y - 0.003, PLATFORM_DEPTH);
      continue;
    }
    ledge(group, p, snows[p.kind], back);
  }

  for (const d of level.doors) cave(group, d);

  if (!level.goal) {
    const merged = mergeByMaterial(group);
    merged.wave = () => {};
    return merged;
  }

  const flag = new THREE.Group();
  flag.position.set(level.goal.x, level.goal.y, 0.02);
  const pile = makeRng(77);
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4;
    const low = i < 6;
    shape(flag, boulder(0.011, pile), ROCK, Math.cos(a) * (low ? 0.016 : 0.006), low ? 0.005 : 0.016, Math.sin(a) * (low ? 0.012 : 0.005) + 0.004);
  }
  shape(flag, new THREE.CylinderGeometry(0.0022, 0.003, 0.19, 12), mat(0xc9d2dc, { metalness: 0.7, roughness: 0.3 }), 0, 0.095, 0);
  shape(flag, new THREE.SphereGeometry(0.008, 12, 8), mat(0xffd23f), 0, 0.194, 0);

  const cloth = new THREE.PlaneGeometry(0.088, 0.05, 20, 4);
  cloth.translate(0.044, 0, 0);
  // A swallow-tailed pennant.
  for (let i = 0; i < cloth.attributes.position.count; i++) {
    const [x, y] = [cloth.attributes.position.getX(i), cloth.attributes.position.getY(i)];
    cloth.attributes.position.setX(i, x * (0.72 + 0.28 * Math.min(1, Math.abs(y) / 0.025)));
  }
  const rest = cloth.attributes.position.array.slice();
  const pennant = shape(flag, cloth, mat(0xffb81f, { emissive: 0x5a3600, side: THREE.DoubleSide, roughness: 0.6 }), 0.003, 0.165, 0);

  const merged = mergeByMaterial(group);
  merged.add(flag); // kept separate so it can wave
  merged.wave = (time) => {
    const position = pennant.geometry.attributes.position;
    for (let i = 0; i < position.count; i++) {
      const x = rest[i * 3];
      position.setZ(i, Math.sin(x * 70 - time * 6) * x * 0.14);
    }
    position.needsUpdate = true;
    pennant.geometry.computeVertexNormals();
  };
  return merged;
}

/** A floating text panel. */
export function createSign(width = 0.6, height = 0.2) {
  const [w, h] = [1200, Math.round((1200 * height) / width)];
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(width, height),
    new THREE.MeshBasicMaterial({ map: texture, transparent: true, toneMapped: false }),
  );
  let shown = '';
  mesh.setText = (text) => {
    if (text === shown) return;
    shown = text;
    const g = canvas.getContext('2d');
    drawPanel(g, w, h, 44);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const lines = text.split('\n');
    const step = Math.min(84, (h - 60) / lines.length);
    const top = h / 2 - ((lines.length - 1) / 2) * step;
    lines.forEach((line, i) => {
      g.fillStyle = i ? (i === 1 ? INK : MUTED) : GOLD;
      g.font = `${i ? 500 : 700} ${Math.round(step * (i ? 0.62 : 0.86))}px ${FONT}`;
      g.fillText(line, w / 2, top + i * step, w - 70);
    });
    texture.needsUpdate = true;
  };
  return mesh;
}
