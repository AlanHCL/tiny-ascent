import * as THREE from 'three';
import { DOOR_W, DOOR_H } from './level.js';

// Meshes for one level, in wall space: x along the wall, y up, z out into the room.
export const PLATFORM_DEPTH = 0.085;

const mat = (color, extra) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...extra });
const DOOR_COLOURS = [0x4f86f7, 0xe0569b, 0x8ac926, 0xff9f1c, 0x9b5de5, 0x00bbf9];
const PLATFORM_TOP = { path: 0x6aaa4b, extra: 0x8d9b6a, furniture: 0x58c4dd, floor: 0x6aaa4b };

function box(parent, w, h, d, material, x, y, z) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}

export function buildLevel(level) {
  const group = new THREE.Group();
  const stone = mat(0x8a6b4f);

  for (const p of level.platforms) {
    if (p.kind === 'floor') continue;
    const w = p.x1 - p.x0;
    const x = (p.x0 + p.x1) / 2;
    const top = mat(PLATFORM_TOP[p.kind]);
    if (p.kind === 'furniture') {
      // The real object is already there: only mark its edge.
      box(group, w, 0.006, 0.006, top, x, p.y - 0.003, PLATFORM_DEPTH);
      continue;
    }
    box(group, w, 0.01, PLATFORM_DEPTH, top, x, p.y - 0.005, PLATFORM_DEPTH / 2);
    box(group, w - 0.02, 0.018, PLATFORM_DEPTH * 0.7, stone, x, p.y - 0.019, PLATFORM_DEPTH * 0.35);
  }

  const hole = mat(0x14101a);
  for (const d of level.doors) {
    const frame = mat(DOOR_COLOURS[d.pair % DOOR_COLOURS.length]);
    box(group, DOOR_W, DOOR_H, 0.006, hole, d.x, d.y + DOOR_H / 2, 0.003);
    for (const side of [-1, 1]) box(group, 0.012, DOOR_H, 0.02, frame, d.x + side * (DOOR_W / 2), d.y + DOOR_H / 2, 0.01);
    box(group, DOOR_W + 0.012, 0.014, 0.022, frame, d.x, d.y + DOOR_H, 0.011);
    // Dots show which pair a door belongs to even without colour.
    for (let i = 0; i <= d.pair % 4; i++) {
      box(group, 0.008, 0.008, 0.004, frame, d.x + (i - (d.pair % 4) / 2) * 0.014, d.y + DOOR_H + 0.018, 0.006);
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
