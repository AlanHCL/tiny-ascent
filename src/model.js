// Helpers for building detailed creatures from code: shaped limbs, fur, and merged draw calls.
import * as THREE from 'three';
import { mergeGeometries } from '../vendor/BufferGeometryUtils.js';

export const mat = (color, extra) => new THREE.MeshStandardMaterial({ color, roughness: 0.82, ...extra });

export function part(parent, geometry, material, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  parent.add(mesh);
  return mesh;
}

export const ball = (r, detail = 24) => new THREE.SphereGeometry(r, detail, Math.ceil(detail * 0.7));
export const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
export const rod = (r, length, sides = 8) => new THREE.CylinderGeometry(r, r, length, sides);
export const ring = (r, tube, arc = Math.PI * 2) => new THREE.TorusGeometry(r, tube, 8, 28, arc);
export const spike = (r, length, sides = 8) => new THREE.ConeGeometry(r, length, sides);

/** A smooth body of revolution along y, from [radius, height] pairs given bottom to top. */
export function shaped(profile, sides = 24, steps = 5) {
  const curve = new THREE.SplineCurve(profile.map(([r, y]) => new THREE.Vector2(r, y)));
  const points = curve.getPoints(profile.length * steps);
  for (const p of points) p.x = Math.max(0, p.x);
  return new THREE.LatheGeometry(points, sides);
}

/** A tapered limb segment hanging from the origin, with rounded ends. */
export const segment = (top, bulge, bottom, length, steps = 5, sides = 18) => shaped([
  [0, -length - bottom * 0.6], [bottom * 0.85, -length - bottom * 0.2], [bottom, -length * 0.88],
  [bulge, -length * 0.35], [top, -length * 0.05], [top * 0.8, top * 0.45], [0, top * 0.7],
], sides, steps);

const hash = (i) => {
  const n = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return n - Math.floor(n);
};

/**
 * Covers a mesh in short tufts of fur, combed along `sweep` (in the parent's space).
 * The coat is added beside the mesh, ready to be merged with it.
 */
export function fur(mesh, material, { count, length, width = length * 0.34, lie: lift = 0.14, sweep = [-1, -0.4, 0], seed = 1 }) {
  mesh.updateMatrix();
  const surface = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
  surface.applyMatrix4(mesh.matrix);
  const position = surface.attributes.position;
  const bent = surface.attributes.normal;
  const corners = [0, 1, 2].map(() => new THREE.Vector3());
  const triangle = new THREE.Triangle(...corners);
  const sums = [];
  let total = 0;
  for (let i = 0; i < position.count; i += 3) {
    corners.forEach((v, j) => v.fromBufferAttribute(position, i + j));
    sums.push(total += triangle.getArea());
  }
  const comb = new THREE.Vector3(...sweep).normalize();
  const [point, normal, along, across, tip, corner] = Array.from({ length: 6 }, () => new THREE.Vector3());
  const points = [];
  const normals = [];
  for (let n = 0; n < count; n++) {
    const pick = hash(seed * 1000 + n * 3) * total;
    let [low, high] = [0, sums.length - 1];
    while (low < high) {
      const middle = (low + high) >> 1;
      if (sums[middle] < pick) low = middle + 1;
      else high = middle;
    }
    let a = hash(seed + n * 7);
    let b = hash(seed + n * 11);
    if (a + b > 1) [a, b] = [1 - a, 1 - b];
    const weights = [1 - a - b, a, b];
    point.set(0, 0, 0);
    normal.set(0, 0, 0);
    weights.forEach((w, j) => {
      point.addScaledVector(corner.fromBufferAttribute(position, low * 3 + j), w);
      normal.addScaledVector(corner.fromBufferAttribute(bent, low * 3 + j), w);
    });
    normal.normalize();
    // Combed along the skin, a little ruffled, with the tip lifting off it.
    along.copy(comb).addScaledVector(normal, -comb.dot(normal));
    along.x += (hash(seed + n * 13) - 0.5) * 0.5;
    along.z += (hash(seed + n * 17) - 0.5) * 0.5;
    along.addScaledVector(normal, lift * (0.6 + hash(seed + n * 19) * 0.8)).normalize();
    across.crossVectors(normal, along).normalize();
    const size = 0.65 + hash(seed + n * 23) * 0.7;
    tip.copy(point).addScaledVector(along, length * size * 0.85);
    const half = width * size * 0.55;
    const ridge = [point.x + normal.x * half * 0.6, point.y + normal.y * half * 0.6, point.z + normal.z * half * 0.6];
    const sides = [-1, 1].map((s) => [point.x + across.x * half * s, point.y + across.y * half * s, point.z + across.z * half * s]);
    points.push(...sides[0], ...ridge, tip.x, tip.y, tip.z, ...ridge, ...sides[1], tip.x, tip.y, tip.z);
    // Lit like the skin it lies on, so that the coat looks soft; tips catch a little more light.
    for (const s of [-0.3, 0, 0, 0, 0.3, 0]) {
      normals.push(normal.x + across.x * s, normal.y + across.y * s + (s ? 0 : 0.12), normal.z + across.z * s);
    }
  }
  const coat = new THREE.BufferGeometry();
  coat.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  coat.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  part(mesh.parent, coat, material);
  surface.dispose();
}

/** Merges the meshes held directly by each group, one per material, to keep the headset fast. */
export function bake(root) {
  for (const group of [root, ...root.children]) {
    if (group !== root && !group.isMesh) bake(group);
  }
  const batches = new Map();
  for (const mesh of root.children.filter((o) => o.isMesh && !o.userData.loose && !o.children.length)) {
    mesh.updateMatrix();
    const geometry = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
    geometry.applyMatrix4(mesh.matrix);
    geometry.deleteAttribute('uv');
    geometry.clearGroups();
    if (!batches.has(mesh.material)) batches.set(mesh.material, []);
    batches.get(mesh.material).push(geometry);
    mesh.geometry.dispose();
    root.remove(mesh);
  }
  for (const [material, geometries] of batches) {
    part(root, mergeGeometries(geometries), material);
    for (const geometry of geometries) geometry.dispose();
  }
}
