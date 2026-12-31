// On the flat web page, a single wall is drawn as a mountain face. Built in wall space:
// x along the wall, y up, z out towards the viewer. Ledges sit in front of z = 0.
import * as THREE from 'three';
import { makeRng } from './level.js';

const SHOULDER = 0.8; // how far the slopes run out past each end of the wall
const ROCK_DARK = new THREE.Color(0x343a46);
const ROCK_LIGHT = new THREE.Color(0x7f8794);
const ROCK_WARM = new THREE.Color(0x6e6154);
const SNOW = new THREE.Color(0xeef4fb);

/** Smooth random values over a grid, so that crags and ridges hang together. */
function noise(seed) {
  const rng = makeRng(seed);
  const table = Array.from({ length: 1024 }, () => rng());
  const at = (i, j) => table[((i * 37 + j * 101) % 1024 + 1024) % 1024];
  const ease = (t) => t * t * (3 - 2 * t);
  return (x, y) => {
    const [i, j] = [Math.floor(x), Math.floor(y)];
    const [u, v] = [ease(x - i), ease(y - j)];
    const low = at(i, j) + (at(i + 1, j) - at(i, j)) * u;
    const high = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * u;
    return low + (high - low) * v;
  };
}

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

/**
 * `ledges` are pieces of real furniture, drawn as rock outcrops the climber can stand on.
 * A `joined` face is one of several round a room: it has corners in place of slopes.
 */
export function buildRockFace(width, height, ledges = [], depth = 0.085, { joined = false, seed = 0 } = {}) {
  const crag = noise(5 + seed);
  const fine = noise(9 + seed);
  const reachOut = joined ? OVERLAP : SHOULDER;
  const group = new THREE.Group();
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95 });

  /** The skyline: peaks above the wall, falling away to the ground on either side. */
  const skyline = (x) => {
    const across = Math.max(0, Math.min(1, x / width));
    // A main summit and a lower one beside it.
    const summit = (at, tall, spread) => tall * Math.max(0, 1 - Math.abs(across - at) / spread) ** 1.3;
    // Joined faces all meet at the same height at the corners.
    const rough = (crag(x * 5.3, 0.5) - 0.5) * 0.12 * (joined ? Math.min(1, across * 8, (1 - across) * 8) : 1);
    const peak = height + 0.07 + Math.max(summit(0.62, 0.46, 0.34), summit(0.22, 0.3, 0.21)) + rough;
    if (joined) return peak;
    const outside = Math.max(0, -x, x - width) / SHOULDER;
    return Math.max(0.03, peak * (1 - outside ** 0.85) + (fine(x * 9, 2) - 0.5) * 0.08 * Math.min(1, outside * 4));
  };

  const columns = Math.round((width + reachOut * 2) / 0.055);
  const rows = 52;
  const geometry = new THREE.PlaneGeometry(1, 1, columns, rows);
  const position = geometry.attributes.position;
  for (let i = 0; i < position.count; i++) {
    const edgeX = Math.abs(position.getX(i)) > 0.4999;
    const up = position.getY(i) + 0.5;
    let x = -reachOut + (position.getX(i) + 0.5) * (width + reachOut * 2);
    const jitter = up > 0.001 && up < 0.999 && !edgeX;
    if (jitter) x += (fine(i * 1.7, 0.3) - 0.5) * 0.035;
    let y = up * skyline(x);
    if (jitter) y += (fine(0.3, i * 1.3) - 0.5) * 0.03;
    // Always behind the wall plane, so the rock never swallows a ledge or a cave.
    const ridge = Math.abs(crag(x * 4.2 + y * 1.5, y * 2.3) - 0.5) * 2;
    // Joined faces flatten towards their corners, so that no gap opens between them.
    const relief = joined ? Math.max(0, Math.min(1, x / 0.15, (width - x) / 0.15)) : 1;
    const z = -0.008 - (ridge * 0.085 + fine(x * 13, y * 13) * 0.03) * relief;
    position.setXYZ(i, x, y, z);
  }
  paint(geometry, (colour, x, y, z) => {
    const tone = crag(x * 7, y * 7) * 0.6 + fine(x * 19, y * 19) * 0.4;
    colour.lerpColors(ROCK_DARK, ROCK_LIGHT, tone);
    if (crag(x * 2.2 + 7, y * 3.5) > 0.66) colour.lerp(ROCK_WARM, 0.55);
    // Snow above a ragged line, and caught here and there lower down.
    if (y > skyline(x) - 0.16 - fine(x * 8, y * 4) * 0.22 && y > height * 0.55) colour.copy(SNOW);
    else if (fine(x * 6, y * 17) > 0.82 && y > 0.3) colour.lerp(SNOW, 0.7);
    else if (y < 0.06 + fine(x * 11, 1) * 0.08) colour.lerp(new THREE.Color(0x42512c), 0.6); // moss at the foot
    colour.multiplyScalar(1 + z * 1.6); // hollows are darker
  });
  const face = new THREE.Mesh(geometry, material);
  face.receiveShadow = true;
  group.add(face);

  for (const ledge of ledges) {
    const w = ledge.x1 - ledge.x0;
    const block = new THREE.BoxGeometry(w, ledge.y, depth, Math.max(3, Math.round(w / 0.06)), Math.max(3, Math.round(ledge.y / 0.06)), 2);
    block.translate(ledge.x0 + w / 2, ledge.y / 2, depth / 2 - 0.01);
    const p = block.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
      // Rough sides, but a flat top to stand on.
      if (y < ledge.y - 0.001 && y > 0.001) {
        const bulge = (fine(x * 17 + z * 9, y * 17) - 0.5) * 0.05;
        p.setXYZ(i, x + bulge, y, z + bulge);
      }
    }
    paint(block, (colour, x, y) => {
      colour.lerpColors(ROCK_DARK, ROCK_LIGHT, fine(x * 19, y * 19));
      if (y > ledge.y - 0.012) colour.copy(SNOW);
    });
    const mesh = new THREE.Mesh(block, material);
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}
