// On the flat web page, the walls are drawn as mountain faces. Built in wall space:
// x along the wall, y up, z out towards the viewer. Ledges sit in front of z = 0.
import * as THREE from 'three';
import { cliff, clearOf, noise3, smooth } from './noise.js';
import { surface } from './surface.js';

const SHOULDER = 0.8; // how far the slopes run out past each end of the wall
const ROCK_DARK = new THREE.Color(0x2f3541);
const ROCK_LIGHT = new THREE.Color(0x7d8592);
const ROCK_WARM = new THREE.Color(0x6b5c4e);
const MOSS = new THREE.Color(0x4c5c33);
const SNOW = new THREE.Color(0xeef4fb);

function paint(geometry, colourAt) {
  const position = geometry.attributes.position;
  const colours = new Float32Array(position.count * 3);
  const colour = new THREE.Color();
  for (let i = 0; i < position.count; i++) {
    colourAt(colour, position.getX(i), position.getY(i), position.getZ(i));
    colour.toArray(colours, i * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  geometry.computeVertexNormals();
}

const OVERLAP = 0.14; // how far a joined face runs behind its neighbour, to close the corner
const DEEPEST = 0.17;

/**
 * Furniture among the `platforms` is drawn as rock outcrops the climber can stand on.
 * A `joined` face is one of several round a room: it has corners in place of slopes.
 */
export function buildRockFace(width, height, { platforms = [], doors = [], depth = 0.085, joined = false, seed = 0 } = {}) {
  const crag = noise3(5 + seed);
  const fine = noise3(9 + seed);
  const cut = cliff(21 + seed);
  const clear = clearOf(platforms, doors);
  const reachOut = joined ? OVERLAP : SHOULDER;
  const group = new THREE.Group();
  const standard = () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.93 });
  const face = surface(standard(), { size: 0.3, tone: 0.5, bump: 0.6, stretch: [1, 0.7, 1], snow: [0.95, 0.3, height + 0.35] });

  /** The skyline: peaks above the wall, falling away to the ground on either side. */
  const skyline = (x) => {
    const across = Math.max(0, Math.min(1, x / width));
    // A main summit and a lower one beside it.
    const summit = (at, tall, spread) => tall * Math.max(0, 1 - Math.abs(across - at) / spread) ** 1.3;
    // Joined faces all meet at the same height at the corners.
    const rough = ((crag(x * 5.3, 0.5) - 0.5) * 0.14 + (fine(x * 21, 3) - 0.5) * 0.05) * (joined ? Math.min(1, across * 8, (1 - across) * 8) : 1);
    const peak = height + 0.07 + Math.max(summit(0.62, 0.5, 0.34), summit(0.22, 0.32, 0.21)) + rough;
    if (joined) return peak;
    const outside = Math.max(0, -x, x - width) / SHOULDER;
    return Math.max(0.03, peak * (1 - outside ** 0.85) + (fine(x * 9, 2) - 0.5) * 0.08 * Math.min(1, outside * 4));
  };

  const columns = Math.round((width + reachOut * 2) / 0.021);
  const tallest = height + 0.72;
  const rows = Math.round(tallest / 0.021);
  const geometry = new THREE.PlaneGeometry(1, 1, columns, rows);
  const position = geometry.attributes.position;
  const colours = new Float32Array(position.count * 3);
  const colour = new THREE.Color();
  for (let i = 0; i < position.count; i++) {
    const x = -reachOut + (position.getX(i) + 0.5) * (width + reachOut * 2);
    const y = Math.min((position.getY(i) + 0.5) * tallest, skyline(x));
    const deep = cut(x, y);
    // Joined faces flatten towards their corners, so that no gap opens between them.
    const relief = joined ? Math.max(0, Math.min(1, x / 0.15, (width - x) / 0.15)) : 1;
    // Always behind the wall plane, so the rock never swallows a ledge or a cave, and out to meet each one.
    const back = joined ? 0 : Math.max(0, -x, x - width) * 0.35; // the slopes fall away behind
    position.setXYZ(i, x, y, -0.006 - back - deep * DEEPEST * relief * (0.1 + 0.9 * clear(x, y)));
    colour.lerpColors(ROCK_DARK, ROCK_LIGHT, crag(x * 7, y * 9) * 0.7 + (1 - deep) * 0.35);
    colour.lerp(ROCK_WARM, smooth(0.5, 0.75, crag(x * 2.2 + 7, y * 3.5)) * 0.55);
    colour.lerp(MOSS, 0.6 * smooth(0.14, 0.02, y - fine(x * 11, 1) * 0.1));
    colour.multiplyScalar(1.12 - deep * 0.75).toArray(colours, i * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  geometry.computeVertexNormals();
  const rock = new THREE.Mesh(geometry, face);
  rock.receiveShadow = true;
  group.add(rock);

  const chunk = surface(standard(), { size: 0.3, tone: 0.5, bump: 0.6, stretch: [1, 0.7, 1] });
  for (const ledge of platforms.filter((p) => p.kind === 'furniture')) {
    const w = ledge.x1 - ledge.x0;
    const block = new THREE.BoxGeometry(w, ledge.y, depth, Math.max(4, Math.round(w / 0.025)), Math.max(4, Math.round(ledge.y / 0.025)), 4);
    block.translate(ledge.x0 + w / 2, ledge.y / 2, depth / 2 - 0.01);
    const p = block.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
      // Rough sides, but a flat top to stand on.
      if (y < ledge.y - 0.001) {
        const bulge = (0.45 - cut(x * 1.6 + z, y * 1.3)) * 0.1 * Math.min(1, (ledge.y - y) / 0.05);
        p.setXYZ(i, x + Math.sign(x - ledge.x0 - w / 2) * bulge * 0.8, y, z + bulge);
      }
    }
    paint(block, (c, x, y, z) => {
      c.lerpColors(ROCK_DARK, ROCK_LIGHT, crag(x * 7, y * 9, z * 9) * 0.7 + (1 - cut(x + z, y)) * 0.35);
      if (y > ledge.y - 0.012 - fine(x * 40, 0) * 0.012) c.copy(SNOW);
    });
    const mesh = new THREE.Mesh(block, chunk);
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}
