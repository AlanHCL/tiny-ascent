// Tower mode: the meshes for a mountain in the middle of the floor, with the climb wrapped round it.
import * as THREE from 'three';
import { cliff, clearOf, noise3, smooth } from './noise.js';
import { surface } from './surface.js';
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

const ROCK_DARK = new THREE.Color(0x2f3541);
const ROCK_LIGHT = new THREE.Color(0x7d8592);
const ROCK_WARM = new THREE.Color(0x6b5c4e);
const PEAK = 0.62; // how far the summit rises above the climb

/** The mountain itself: banded, gullied rock just inside the ledges, rising to a snowy peak. */
export function buildMountain(tower, { platforms = [], doors = [] } = {}) {
  const around = 200;
  const up = 150;
  const top = tower.height + PEAK;
  const cut = cliff(11);
  const shade = noise3(15);
  const clear = clearOf(platforms, doors, tower.width);
  const geometry = new THREE.CylinderGeometry(1, 1, 1, around, up, true);
  const position = geometry.attributes.position;
  const colours = new Float32Array(position.count * 3);
  const colour = new THREE.Color();
  for (let i = 0; i < position.count; i++) {
    const row = Math.round((0.5 - position.getY(i)) * up); // 0 at the top
    const column = i % (around + 1);
    const y = (1 - row / up) * top;
    const turn = (column === around ? 0 : column / around);
    const [sin, cos] = [Math.sin(turn * Math.PI * 2), Math.cos(turn * Math.PI * 2)];
    const above = Math.max(0, (y - tower.height) / PEAK);
    const deep = cut(sin * 0.5, y, cos * 0.5);
    // Only ever inwards, so the rock never swallows a ledge, and out to meet each one.
    const x = (((turn * Math.PI * 2 - tower.angle0) / (Math.PI * 2)) % 1 + 1) % 1 * tower.width;
    const free = y > tower.height + 0.1 ? 1 : clear(x, y);
    let radius = towerRadius(tower, y) - 0.006 - deep * 0.15 * (0.1 + 0.9 * free);
    // The summit: ridges running up to a leaning point.
    const ridge = Math.abs(shade(sin * 2.4 + 5, above * 1.2, cos * 2.4) - 0.5) * 2;
    radius = Math.max(0.002, radius * (1 - above ** 0.75) * (1 - ridge * 0.5 * Math.min(1, above * 3) * (1 - above)));
    const lean = above ** 1.5 * 0.07;
    position.setXYZ(i, sin * radius + lean, y, cos * radius - lean * 0.6);
    colour.lerpColors(ROCK_DARK, ROCK_LIGHT, shade(sin * 4, y * 9, cos * 4) * 0.7 + (1 - deep) * 0.35);
    colour.lerp(ROCK_WARM, smooth(0.5, 0.75, shade(sin * 1.6, y * 3 + 8, cos * 1.6)) * 0.55);
    colour.multiplyScalar((1.12 - deep * 0.75) * (0.72 + 0.28 * smooth(0, 0.25, y))).toArray(colours, i * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  geometry.computeVertexNormals();
  // The first and last columns are the same place, so give them the same light.
  const normal = geometry.attributes.normal;
  for (let row = 0; row <= up; row++) {
    const [a, b] = [row * (around + 1), row * (around + 1) + around];
    const joined = [0, 1, 2].map((k) => normal.getComponent(a, k) + normal.getComponent(b, k));
    const size = Math.hypot(...joined) || 1;
    for (const v of [a, b]) normal.setXYZ(v, ...joined.map((n) => n / size));
  }
  const mesh = new THREE.Mesh(geometry, surface(new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.93, side: THREE.DoubleSide,
  }), { size: 0.3, tone: 0.5, bump: 0.6, stretch: [1, 0.7, 1], snow: [0.92, 0.0, tower.height + PEAK * 0.4] }));
  mesh.position.set(tower.center[0], 0, tower.center[2]);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}
