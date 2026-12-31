import * as THREE from 'three';
import { mergeGeometries } from '../vendor/BufferGeometryUtils.js';
import { DOOR_W, DOOR_H, makeRng } from './level.js';

// Meshes for one level, in wall space: x along the wall, y up, z out into the room.
export const PLATFORM_DEPTH = 0.085;

const mat = (color, extra) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...extra });
const DOOR_COLOURS = [0x4f86f7, 0xe0569b, 0x8ac926, 0xff9f1c, 0x9b5de5, 0x00bbf9];
// Route ledges are bright snow; side ledges are older, greyer snow.
const PLATFORM_TOP = { path: 0xf7fbff, extra: 0xc3d2df, furniture: 0x8fe3ff };

function box(parent, w, h, d, material, x, y, z) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}

const ICE = mat(0xa8e4fa, { roughness: 0.12, metalness: 0.15, transparent: true, opacity: 0.85 });
const ROCK = mat(0xffffff, { flatShading: true, vertexColors: true });
const SNOW = mat(0xf7fbff, { roughness: 0.95 });
const ROCK_DARK = new THREE.Color(0x3b414d);
const ROCK_LIGHT = new THREE.Color(0x87909d);

/** A jagged lump of rock hanging under a ledge, its flat top at y = 0. */
function crag(width, rng) {
  const height = 0.034;
  const geometry = new THREE.BoxGeometry(width, height, PLATFORM_DEPTH * 0.75, 9, 3, 2);
  const position = geometry.attributes.position;
  const colours = new Float32Array(position.count * 3);
  const moved = new Map(); // corners are shared between faces, so move them together
  const colour = new THREE.Color();
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const y = position.getY(i);
    const z = position.getZ(i);
    const key = `${x.toFixed(4)},${y.toFixed(4)},${z.toFixed(4)}`;
    if (!moved.has(key)) {
      const down = 0.5 - y / height; // 0 at the top, 1 at the bottom
      const taper = 1 - down * (0.2 + rng() * 0.18);
      const jitter = down * (rng() - 0.5) * 0.012;
      moved.set(key, {
        p: [x * taper + jitter, -down * (0.02 + rng() * 0.032), z > 0 ? z * (1 - down * rng() * 0.55) + jitter : z],
        shade: Math.max(0, Math.min(1, 1 - down * 0.8 + (rng() - 0.5) * 0.45)),
      });
    }
    const { p, shade } = moved.get(key);
    position.setXYZ(i, ...p);
    colour.lerpColors(ROCK_DARK, ROCK_LIGHT, shade).toArray(colours, i * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  geometry.computeVertexNormals();
  return geometry;
}

/** A snow cap with rounded shoulders and an uneven, drooping front lip. The top is flat at y = 0. */
function snowCap(width, rng) {
  const depth = PLATFORM_DEPTH;
  const thick = 0.012;
  const geometry = new THREE.BoxGeometry(width, thick, depth, Math.max(8, Math.round(width / 0.012)), 3, 4);
  const position = geometry.attributes.position;
  const phase = rng() * 10;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    let y = position.getY(i) - thick / 2;
    let z = position.getZ(i);
    const end = Math.max(0, (Math.abs(x) - (width / 2 - 0.012)) / 0.012); // rounded ends
    const low = Math.min(1, -y / thick);
    if (low > 0.99) y -= Math.max(0, Math.sin(x * 190 + phase) + Math.sin(x * 77 + phase * 2)) * 0.004 * (z > 0 ? 1 : 0);
    else if (y < -1e-4) z += z > 0 ? 0.003 : 0;
    if (end) y = y < -1e-4 ? y * (1 - end * 0.5) : y - end * end * 0.002;
    position.setXYZ(i, x, y, z);
  }
  geometry.computeVertexNormals();
  return geometry;
}

function shape(parent, geometry, material, x, y, z) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}

/** An icy mountain ledge. Its walking surface is exactly at p.y. */
function ledge(group, p, snow) {
  const rng = makeRng(p.id * 7919 + Math.round(p.x0 * 1000));
  const w = p.x1 - p.x0;
  const x = (p.x0 + p.x1) / 2;
  shape(group, snowCap(w, rng), snow, x, p.y, PLATFORM_DEPTH / 2);
  box(group, w - 0.012, 0.007, PLATFORM_DEPTH * 0.86, ICE, x, p.y - 0.015, PLATFORM_DEPTH * 0.43);
  shape(group, crag(w - 0.016, rng), ROCK, x, p.y - 0.017, PLATFORM_DEPTH * 0.375);

  // Small drifts at the back, and clusters of icicles under the front lip.
  for (let i = 0; i < w / 0.09; i++) {
    const drift = shape(group, new THREE.SphereGeometry(0.01 + rng() * 0.008, 12, 8), snow,
      p.x0 + 0.02 + rng() * (w - 0.04), p.y - 0.004, 0.012);
    drift.scale.set(1.4, 0.55, 0.9);
  }
  for (let i = 0; i < w / 0.05; i++) {
    const at = p.x0 + 0.014 + rng() * (w - 0.028);
    for (let j = 0; j < 3; j++) {
      const length = (j ? 0.008 : 0.018) + rng() * 0.02;
      const icicle = shape(group, new THREE.ConeGeometry(0.0018 + rng() * 0.0022, length, 7), ICE,
        at + (j ? (j - 1.5) * 0.009 : 0), p.y - 0.016 - length / 2, PLATFORM_DEPTH * 0.84);
      icicle.rotation.x = Math.PI;
    }
  }
}

/** An outline with a rounded top, standing on y = 0. */
function arch(path, width, height) {
  const r = width / 2;
  path.moveTo(-r, 0);
  path.lineTo(-r, height - r);
  path.absarc(0, height - r, r, Math.PI, 0, true);
  path.lineTo(r, 0);
  return path;
}

const CAVE_ROCK = [mat(0x59616e, { flatShading: true }), mat(0x737b88, { flatShading: true }), mat(0x454c58, { flatShading: true })];
const CAVE_DARK = mat(0x07060b, { roughness: 1 });

/** A doorway: a rocky cave mouth with snow on it, lit from inside in the colour of its pair. */
function cave(group, d) {
  const rng = makeRng(d.id * 4111 + Math.round(d.y * 1000));
  const colour = DOOR_COLOURS[d.pair % DOOR_COLOURS.length];
  const mouth = (w, h) => new THREE.ShapeGeometry(arch(new THREE.Shape(), w, h), 16);
  shape(group, mouth(DOOR_W * 1.04, DOOR_H * 0.98), CAVE_DARK, d.x, d.y, 0.003);
  for (const [scale, opacity] of [[0.66, 0.16], [0.4, 0.22]]) {
    shape(group, mouth(DOOR_W * scale, DOOR_H * (scale + 0.12)),
      new THREE.MeshBasicMaterial({ color: colour, transparent: true, opacity }), d.x, d.y, 0.003 + (1 - scale) * 0.002);
  }

  const boulder = (x, y, radius, z) => {
    const rock = shape(group, new THREE.DodecahedronGeometry(radius, 0), CAVE_ROCK[Math.floor(rng() * 3)], x, y, z);
    rock.rotation.set(rng() * 3, rng() * 3, rng() * 3);
    rock.scale.set(0.85 + rng() * 0.35, 0.85 + rng() * 0.35, 0.75);
  };
  const r = DOOR_W / 2;
  const spring = DOOR_H - r; // where the sides of the mouth start to curve over
  for (const side of [-1, 1]) {
    for (let i = 0; i < 5; i++) {
      boulder(d.x + side * (r + 0.008 + rng() * 0.006), d.y + 0.01 + (i * spring) / 5, 0.015 + rng() * 0.008 - i * 0.001, 0.012);
    }
    boulder(d.x + side * (r + 0.022), d.y + 0.012, 0.018, 0.008);
  }
  for (let i = 0; i <= 8; i++) {
    const a = (i / 8) * Math.PI;
    boulder(d.x + Math.cos(a) * (r + 0.012), d.y + spring + Math.sin(a) * (r + 0.012), 0.015 + rng() * 0.007, 0.012);
  }

  const cap = new THREE.TorusGeometry(r + 0.024, 0.008, 8, 18, Math.PI * 0.62);
  shape(group, cap, SNOW, d.x, d.y + spring + 0.004, 0.018).rotation.z = Math.PI * 0.19;
  for (const at of [-0.024, -0.008, 0.012, 0.026]) {
    const length = 0.012 + rng() * 0.018;
    const icicle = shape(group, new THREE.ConeGeometry(0.0028, length, 6), ICE,
      d.x + at, d.y + spring + Math.sqrt(r * r - at * at) - length / 2, 0.022);
    icicle.rotation.x = Math.PI;
  }
  // Crystals in the pair's colour, one to four of them, show which caves connect.
  const crystal = mat(colour, { roughness: 0.25, emissive: colour, emissiveIntensity: 0.6, flatShading: true });
  for (let i = 0; i <= d.pair % 4; i++) {
    shape(group, new THREE.OctahedronGeometry(0.0085), crystal,
      d.x + (i - (d.pair % 4) / 2) * 0.018, d.y + DOOR_H + 0.043, 0.012).scale.y = 1.5;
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

export function buildLevel(level) {
  const group = new THREE.Group();
  const snows = Object.fromEntries(Object.entries(PLATFORM_TOP).map(([kind, color]) => [kind, mat(color)]));

  for (const p of level.platforms) {
    if (p.kind === 'floor') continue;
    if (p.kind === 'furniture') {
      // The real object is already there: only frost its edge.
      box(group, p.x1 - p.x0, 0.006, 0.006, snows.furniture, (p.x0 + p.x1) / 2, p.y - 0.003, PLATFORM_DEPTH);
      continue;
    }
    ledge(group, p, snows[p.kind]);
  }

  for (const d of level.doors) cave(group, d);

  if (!level.goal) {
    const merged = mergeByMaterial(group);
    merged.wave = () => {};
    return merged;
  }

  const flag = new THREE.Group();
  flag.position.set(level.goal.x, level.goal.y, 0.02);
  box(flag, 0.006, 0.19, 0.006, mat(0xdddddd), 0, 0.095, 0);
  shape(flag, new THREE.SphereGeometry(0.008, 12, 8), mat(0xffd23f), 0, 0.194, 0);

  const cloth = new THREE.PlaneGeometry(0.08, 0.048, 10, 1);
  cloth.translate(0.04, 0, 0);
  const rest = cloth.attributes.position.array.slice();
  const pennant = shape(flag, cloth, mat(0xffd23f, { emissive: 0x6b5200, side: THREE.DoubleSide }), 0.003, 0.165, 0);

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
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 256;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(width, height),
    new THREE.MeshBasicMaterial({ map: texture, transparent: true }),
  );
  let shown = '';
  mesh.setText = (text) => {
    if (text === shown) return;
    shown = text;
    const g = canvas.getContext('2d');
    g.clearRect(0, 0, 768, 256);
    g.fillStyle = 'rgba(15, 20, 30, 0.82)';
    g.beginPath();
    g.roundRect(0, 0, 768, 256, 28);
    g.fill();
    g.fillStyle = '#fff';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const lines = text.split('\n');
    lines.forEach((line, i) => {
      g.font = `${i === 0 ? 'bold 52px' : '34px'} system-ui, sans-serif`;
      g.fillText(line, 384, 128 + (i - (lines.length - 1) / 2) * 56, 740);
    });
    texture.needsUpdate = true;
  };
  return mesh;
}
