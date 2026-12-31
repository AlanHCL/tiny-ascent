// Tower mode: the meshes for a mountain in the middle of the floor, with the climb wrapped round it.
import * as THREE from 'three';
import { makeRng } from './level.js';
import { towerLocate, towerAngle, towerRadius } from './towershape.js';

/** Splits triangles that are long round the tower, so that they curve with it. */
function subdivide(geometry, limit = 0.04) {
  const names = Object.keys(geometry.attributes);
  const source = geometry.index ? geometry.toNonIndexed() : geometry;
  const out = Object.fromEntries(names.map((n) => [n, []]));
  const vertex = (i) => Object.fromEntries(names.map((n) => {
    const a = source.attributes[n];
    return [n, Array.from(a.array.slice(i * a.itemSize, (i + 1) * a.itemSize))];
  }));
  const middle = (a, b) => Object.fromEntries(names.map((n) => [n, a[n].map((v, k) => (v + b[n][k]) / 2)]));
  const split = (tri, depth) => {
    const spans = tri.map((v, i) => Math.abs(v.position[0] - tri[(i + 1) % 3].position[0]));
    const i = spans.indexOf(Math.max(...spans));
    if (spans[i] <= limit || depth > 6) {
      for (const v of tri) for (const n of names) out[n].push(...v[n]);
      return;
    }
    const [a, b, c] = [tri[i], tri[(i + 1) % 3], tri[(i + 2) % 3]];
    const m = middle(a, b);
    split([a, m, c], depth + 1);
    split([m, b, c], depth + 1);
  };
  for (let i = 0; i < source.attributes.position.count; i += 3) split([vertex(i), vertex(i + 1), vertex(i + 2)], 0);
  const result = new THREE.BufferGeometry();
  for (const n of names) result.setAttribute(n, new THREE.Float32BufferAttribute(out[n], source.attributes[n].itemSize));
  return result;
}

/** Wraps meshes built in wall space (x along, y up, z out) round the tower. */
export function bend(group, tower) {
  group.traverse((mesh) => {
    if (!mesh.isMesh) return;
    const geometry = subdivide(mesh.geometry);
    mesh.geometry.dispose();
    const position = geometry.attributes.position;
    const normal = geometry.attributes.normal;
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i);
      const angle = towerAngle(tower, x);
      position.setXYZ(i, ...towerLocate(tower, x, position.getY(i), position.getZ(i)).position);
      const [nx, ny, nz] = [normal.getX(i), normal.getY(i), normal.getZ(i)];
      normal.setXYZ(i, nx * Math.cos(angle) + nz * Math.sin(angle), ny, nz * Math.cos(angle) - nx * Math.sin(angle));
    }
    geometry.computeBoundingSphere();
    mesh.geometry = geometry;
  });
  return group;
}

const ROCK_DARK = new THREE.Color(0x3a404c);
const ROCK_LIGHT = new THREE.Color(0x7d8693);
const SNOW = new THREE.Color(0xeef4fb);

/** The mountain itself: craggy rock just inside the ledges, rising to a snowy peak. */
export function buildMountain(tower) {
  const rng = makeRng(11);
  const around = 72;
  const up = 44;
  const peak = tower.height + 0.45;
  const geometry = new THREE.CylinderGeometry(1, 1, 1, around, up, true);
  const position = geometry.attributes.position;
  const rough = Array.from({ length: (up + 1) * around }, () => rng());
  const colours = new Float32Array(position.count * 3);
  const colour = new THREE.Color();
  for (let i = 0; i < position.count; i++) {
    const row = Math.round((0.5 - position.getY(i)) * up); // 0 at the top
    const column = i % (around + 1);
    const n = rough[row * around + (column % around)];
    const y = (1 - row / up) * peak;
    const above = Math.max(0, (y - tower.height) / (peak - tower.height));
    // Only ever inwards, so the rock never swallows a ledge.
    const radius = Math.max(0.015, (towerRadius(tower, y) - 0.008 - n * 0.035) * (1 - above ** 0.8));
    const angle = (column / around) * Math.PI * 2;
    position.setXYZ(i, Math.sin(angle) * radius, y + (rng() - 0.5) * 0.012 * (column % around ? 1 : 0), Math.cos(angle) * radius);
    const snowy = y > tower.height - 0.05 + n * 0.2 || n > 0.93;
    if (snowy) colour.copy(SNOW);
    else colour.lerpColors(ROCK_DARK, ROCK_LIGHT, n * 0.8 + (y / peak) * 0.2);
    colour.toArray(colours, i * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({
    vertexColors: true, flatShading: true, roughness: 0.95, side: THREE.DoubleSide,
  }));
  mesh.position.set(tower.center[0], 0, tower.center[2]);
  mesh.receiveShadow = true;
  return mesh;
}
