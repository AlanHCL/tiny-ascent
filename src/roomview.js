import * as THREE from 'three';
import { savedWalls } from './saved.js';
import { wallFeatures, toWall } from './room.js';

// Draws a saved room for the flat web page: walls (or your photos of them), openings and furniture.
const paint = (color) => new THREE.MeshStandardMaterial({ color, roughness: 1 });
const OPENINGS = { window: 0x9fd3f0, door: 0x8a6a4f, screen: 0x222833, 'wall art': 0xa56f8f };

export function createRoomView(room, photoFor) {
  const group = new THREE.Group();
  const loader = new THREE.TextureLoader();
  const walls = savedWalls(room);

  const onWall = (f, x0, x1, y0, y1, out, material) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, y1 - y0), material);
    mesh.position.set(...[0, 1, 2].map((i) => f.origin[i] + (f.right[i] * (x0 + x1)) / 2 + f.normal[i] * out));
    mesh.position.y = (y0 + y1) / 2;
    mesh.rotation.y = Math.atan2(f.normal[0], f.normal[2]);
    group.add(mesh);
  };

  for (const f of walls) {
    const photo = photoFor(f.key);
    let material = paint(0xcfc8bb);
    if (photo) {
      const texture = loader.load(photo);
      texture.colorSpace = THREE.SRGBColorSpace;
      material = new THREE.MeshBasicMaterial({ map: texture });
    }
    // One-sided, so walls between the camera and the climber never block the view.
    onWall(f, 0, f.width, 0, f.height, -0.02, material);
    if (photo) continue; // the photo already shows what is on this wall
    for (const k of wallFeatures(f, room.planes).keepouts) {
      onWall(f, k.x0, k.x1, k.y0, k.y1, -0.014, paint(OPENINGS[k.label] ?? 0x888888));
    }
  }

  // Tables, sofas and the like, as blocks from the floor up to their scanned top.
  for (const p of room.planes) {
    if (['wall', 'floor', 'ceiling', ...Object.keys(OPENINGS)].includes(p.label) || Math.abs(p.normal[1]) < 0.8) continue;
    const xs = p.points.map((q) => q[0]);
    const zs = p.points.map((q) => q[2]);
    const top = Math.max(...p.points.map((q) => q[1]));
    if (top < 0.1 || top > 2) continue;
    const box = new THREE.Mesh(new THREE.BoxGeometry(Math.max(...xs) - Math.min(...xs), 0.04, Math.max(...zs) - Math.min(...zs)), paint(0x7a5a3f));
    box.position.set((Math.max(...xs) + Math.min(...xs)) / 2, top - 0.025, (Math.max(...zs) + Math.min(...zs)) / 2);
    group.add(box);
    for (const [x, z] of [[Math.min(...xs), Math.min(...zs)], [Math.max(...xs), Math.min(...zs)], [Math.max(...xs), Math.max(...zs)], [Math.min(...xs), Math.max(...zs)]]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.04, top - 0.04, 0.04), paint(0x5e452f));
      leg.position.set(x, (top - 0.04) / 2, z);
      group.add(leg);
    }
  }

  // A floor big enough to reach every wall.
  const corners = walls.flatMap((f) => [f.origin, [0, 1, 2].map((i) => f.origin[i] + f.right[i] * f.width)]);
  const span = (i) => [Math.min(...corners.map((c) => c[i])), Math.max(...corners.map((c) => c[i]))];
  const [[x0, x1], [z0, z1]] = [span(0), span(2)];
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0 + 1.5, z1 - z0 + 1.5), paint(0x8b7765));
  floor.rotation.x = -Math.PI / 2;
  floor.position.set((x0 + x1) / 2, -0.01, (z0 + z1) / 2);
  group.add(floor);

  group.dispose = () => group.traverse((o) => {
    o.geometry?.dispose();
    o.material?.map?.dispose();
    o.material?.dispose();
  });
  return group;
}
