import * as THREE from 'three';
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

const ICE = mat(0x9fdcf5, { roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.85 });
const ROCKS = [mat(0x5d6470, { flatShading: true }), mat(0x6e6a66, { flatShading: true })];
const SNOW = mat(0xf7fbff);

/** A jagged lump of rock hanging under a ledge, its flat top at y = 0. */
function crag(width, rng) {
  const geometry = new THREE.BoxGeometry(width, 0.034, PLATFORM_DEPTH * 0.75, 5, 1, 1);
  const position = geometry.attributes.position;
  const moved = new Map(); // corners are shared between faces, so move them together
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const y = position.getY(i);
    const z = position.getZ(i);
    if (y > 0) {
      position.setY(i, 0);
      continue;
    }
    const key = `${x.toFixed(4)},${z.toFixed(4)}`;
    if (!moved.has(key)) moved.set(key, [x * (0.72 + rng() * 0.2), -0.014 - rng() * 0.036, z > 0 ? z * (0.4 + rng() * 0.7) : z]);
    const [nx, depth, nz] = moved.get(key);
    position.setXYZ(i, nx, depth, nz);
  }
  geometry.computeVertexNormals();
  return geometry;
}

/** An icy mountain ledge. Its walking surface is exactly at p.y. */
function ledge(group, p, snow) {
  const rng = makeRng(p.id * 7919 + Math.round(p.x0 * 1000));
  const w = p.x1 - p.x0;
  const x = (p.x0 + p.x1) / 2;
  box(group, w, 0.008, PLATFORM_DEPTH, snow, x, p.y - 0.004, PLATFORM_DEPTH / 2);
  box(group, w - 0.006, 0.008, PLATFORM_DEPTH * 0.9, ICE, x, p.y - 0.012, PLATFORM_DEPTH * 0.45);

  const rock = new THREE.Mesh(crag(w - 0.012, rng), ROCKS[p.id % ROCKS.length]);
  rock.position.set(x, p.y - 0.016, PLATFORM_DEPTH * 0.375);
  group.add(rock);

  // Lumps of snow along the edges, and icicles under the front lip.
  for (let i = 0; i < w / 0.05; i++) {
    const lump = new THREE.Mesh(new THREE.SphereGeometry(0.008 + rng() * 0.006, 8, 6), snow);
    lump.scale.y = 0.45;
    lump.position.set(p.x0 + 0.012 + rng() * (w - 0.024), p.y - 0.006, PLATFORM_DEPTH - 0.004);
    group.add(lump);
  }
  for (let i = 0; i < w / 0.045; i++) {
    const length = 0.01 + rng() * 0.028;
    const icicle = new THREE.Mesh(new THREE.ConeGeometry(0.0025 + rng() * 0.0025, length, 6), ICE);
    icicle.rotation.x = Math.PI;
    icicle.position.set(p.x0 + 0.01 + rng() * (w - 0.02), p.y - 0.014 - length / 2, PLATFORM_DEPTH * 0.86);
    group.add(icicle);
  }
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

  const hole = mat(0x14101a);
  for (const d of level.doors) {
    const frame = mat(DOOR_COLOURS[d.pair % DOOR_COLOURS.length]);
    box(group, DOOR_W, DOOR_H, 0.006, hole, d.x, d.y + DOOR_H / 2, 0.003);
    for (const side of [-1, 1]) box(group, 0.012, DOOR_H, 0.02, frame, d.x + side * (DOOR_W / 2), d.y + DOOR_H / 2, 0.01);
    box(group, DOOR_W + 0.012, 0.014, 0.022, frame, d.x, d.y + DOOR_H, 0.011);
    box(group, DOOR_W + 0.02, 0.008, 0.026, SNOW, d.x, d.y + DOOR_H + 0.01, 0.013);
    // Dots show which pair a door belongs to even without colour.
    for (let i = 0; i <= d.pair % 4; i++) {
      box(group, 0.008, 0.008, 0.004, frame, d.x + (i - (d.pair % 4) / 2) * 0.014, d.y + DOOR_H + 0.024, 0.006);
    }
  }

  const flag = new THREE.Group();
  flag.position.set(level.goal.x, level.goal.y, 0.02);
  box(flag, 0.006, 0.19, 0.006, mat(0xdddddd), 0, 0.095, 0);
  box(flag, 0.07, 0.045, 0.003, mat(0xffd23f, { emissive: 0x6b5200 }), 0.038, 0.165, 0);
  group.add(flag);

  return group;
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
