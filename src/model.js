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
export function shaped(profile, sides = 24) {
  const curve = new THREE.SplineCurve(profile.map(([r, y]) => new THREE.Vector2(r, y)));
  const points = curve.getPoints(profile.length * 5);
  for (const p of points) p.x = Math.max(0, p.x);
  return new THREE.LatheGeometry(points, sides);
}

/** A tapered limb segment hanging from the origin, with rounded ends. */
export const segment = (top, bulge, bottom, length) => shaped([
  [0, -length - bottom * 0.6], [bottom * 0.85, -length - bottom * 0.2], [bottom, -length * 0.88],
  [bulge, -length * 0.35], [top, -length * 0.05], [top * 0.8, top * 0.45], [0, top * 0.7],
], 18);

const hash = (i) => {
  const n = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return n - Math.floor(n);
};

/**
 * Covers a mesh in short tufts of fur that lie back along `sweep` (in the parent's space).
 * The tufts are added beside the mesh, ready to be merged with it.
 */
export function fur(mesh, material, { count, length, width = length * 0.28, lie: flat = 0.3, sweep = [-1, -0.4, 0], seed = 1 }) {
  mesh.updateMatrix();
  const surface = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
  surface.applyMatrix4(mesh.matrix);
  const position = surface.attributes.position;
  const corners = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const triangles = [];
  let total = 0;
  for (let i = 0; i < position.count; i += 3) {
    corners.forEach((v, j) => v.fromBufferAttribute(position, i + j));
    const area = new THREE.Triangle(...corners).getArea();
    if (area > 0) triangles.push([(total += area), i]);
  }
  const tuft = new THREE.ConeGeometry(width * 0.85, length * 0.68, 3, 1, true).translate(0, length * 0.3, 0);
  const normal = new THREE.Vector3();
  const point = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const lie = new THREE.Vector3(...sweep).normalize();
  for (let n = 0; n < count; n++) {
    const pick = hash(seed * 1000 + n * 3) * total;
    const [, i] = triangles.find(([sum]) => sum >= pick);
    corners.forEach((v, j) => v.fromBufferAttribute(position, i + j));
    let a = hash(seed + n * 7);
    let b = hash(seed + n * 11);
    if (a + b > 1) [a, b] = [1 - a, 1 - b];
    point.copy(corners[0]).addScaledVector(corners[1].clone().sub(corners[0]), a)
      .addScaledVector(corners[2].clone().sub(corners[0]), b);
    new THREE.Triangle(...corners).getNormal(normal);
    normal.multiplyScalar(flat).add(lie).normalize();
    const strand = part(mesh.parent, tuft.clone(), material, point.x, point.y, point.z);
    strand.quaternion.setFromUnitVectors(up, normal);
    strand.scale.setScalar(0.65 + hash(seed + n * 13) * 0.7);
  }
  tuft.dispose();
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
