// The outdoors around the flat web view: night sky, stars, moon, distant peaks and rough
// grassy ground. Never shown in AR, where the real room is the backdrop.
import * as THREE from 'three';
import { makeRng } from './level.js';

function texture(width, height, paint) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  paint(canvas.getContext('2d'));
  const result = new THREE.CanvasTexture(canvas);
  result.colorSpace = THREE.SRGBColorSpace;
  return result;
}

/** A dome shading from a dusk glow at the horizon to deep blue overhead. */
function sky() {
  const map = texture(4, 512, (g) => {
    const shade = g.createLinearGradient(0, 0, 0, 512);
    for (const [at, colour] of [[0, '#050a1c'], [0.3, '#0e1c40'], [0.44, '#2b4a78'], [0.49, '#a8779a'], [0.5, '#e8a064'], [0.53, '#1c2236'], [1, '#141824']]) {
      shade.addColorStop(at, colour);
    }
    g.fillStyle = shade;
    g.fillRect(0, 0, 4, 512);
  });
  return new THREE.Mesh(new THREE.SphereGeometry(14, 32, 32), new THREE.MeshBasicMaterial({ map, side: THREE.BackSide }));
}

function stars(rng) {
  const group = new THREE.Group();
  for (const [count, size, opacity] of [[900, 1.6, 0.7], [220, 2.8, 0.95], [40, 4.2, 1]]) {
    const points = [];
    for (let i = 0; i < count; i++) {
      const around = rng() * Math.PI * 2;
      const up = 0.03 + rng() ** 1.6 * 1.4; // crowded towards the horizon, where the view is
      points.push(Math.cos(up) * Math.sin(around) * 13, Math.sin(up) * 13, Math.cos(up) * Math.cos(around) * 13);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    group.add(new THREE.Points(geometry, new THREE.PointsMaterial({
      color: 0xeaf2ff, size, sizeAttenuation: false, transparent: true, opacity,
    })));
  }
  return group;
}

function moon() {
  const map = texture(256, 256, (g) => {
    const glow = g.createRadialGradient(128, 128, 40, 128, 128, 128);
    glow.addColorStop(0, 'rgba(255, 236, 190, 0.55)');
    glow.addColorStop(1, 'rgba(255, 236, 190, 0)');
    g.fillStyle = glow;
    g.fillRect(0, 0, 256, 256);
    g.fillStyle = '#fdf0cc';
    g.beginPath();
    g.arc(128, 128, 46, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = 'rgba(180, 160, 120, 0.35)';
    for (const [x, y, r] of [[112, 112, 12], [142, 140, 9], [136, 104, 6], [108, 148, 7]]) {
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
    }
  });
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, depthWrite: false }));
  sprite.position.set(-4.5, 3.4, -10);
  sprite.scale.set(2.2, 2.2, 1);
  return sprite;
}

/** A ring of jagged peaks on the horizon. */
function range(rng, radius, height, colour) {
  const steps = 140;
  const tops = Array.from({ length: steps }, (_, i) => height * (0.25 + rng() * 0.35 + (i % 9 === 0 ? rng() * 0.5 : 0)));
  const points = [];
  const at = (i, y) => {
    const a = (i / steps) * Math.PI * 2;
    return [Math.sin(a) * radius, y, Math.cos(a) * radius];
  };
  for (let i = 0; i < steps; i++) {
    const [a, b] = [tops[i], tops[(i + 1) % steps]];
    points.push(...at(i, -0.2), ...at(i + 1, -0.2), ...at(i + 1, b), ...at(i, -0.2), ...at(i + 1, b), ...at(i, a));
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  return new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color: colour, side: THREE.DoubleSide }));
}

/** Patchy grass with bare rock and grit showing through. */
function ground(rng) {
  const map = texture(512, 512, (g) => {
    g.fillStyle = '#48582f';
    g.fillRect(0, 0, 512, 512);
    // Draw each mark at every wrap of the tile, so that it repeats without seams.
    const wrapped = (x, y, draw) => {
      for (const dx of [-512, 0, 512]) for (const dy of [-512, 0, 512]) draw(x + dx, y + dy);
    };
    const patch = (colour, count, low, high) => {
      g.fillStyle = colour;
      for (let i = 0; i < count; i++) {
        const [x, y, r] = [rng() * 512, rng() * 512, low + rng() * (high - low)];
        const squash = 0.5 + rng() * 0.5;
        const turn = rng() * 3;
        wrapped(x, y, (px, py) => {
          g.beginPath();
          g.ellipse(px, py, r, r * squash, turn, 0, Math.PI * 2);
          g.fill();
        });
      }
    };
    patch('rgba(80, 104, 46, 0.5)', 60, 20, 60);
    patch('rgba(38, 50, 28, 0.4)', 60, 14, 45);
    patch('#6e6a62', 16, 10, 34); // rock showing through
    patch('rgba(150, 145, 134, 0.6)', 30, 4, 14);
    patch('rgba(96, 80, 56, 0.7)', 40, 5, 18); // earth
    patch('#8d897f', 300, 1, 3); // grit
    g.lineWidth = 1.4;
    for (const colour of ['#6f8a3c', '#8aa04a', '#3d5025', '#a3a860']) {
      g.strokeStyle = colour;
      for (let i = 0; i < 700; i++) {
        const [x, y, lean] = [rng() * 512, rng() * 512, (rng() - 0.5) * 6];
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + lean, y - 4 - rng() * 6);
        g.stroke();
      }
    }
  });
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(16, 16);
  map.anisotropy = 8;
  const mesh = new THREE.Mesh(
    new THREE.CircleGeometry(12, 72).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ map, roughness: 1 }),
  );
  mesh.position.y = -0.004;
  mesh.receiveShadow = true;
  return mesh;
}

/** Many copies of one shape, scattered between two distances from the middle. */
function scatter(rng, geometry, colour, count, [near, far], [small, large], squat = 1) {
  const mesh = new THREE.InstancedMesh(geometry, new THREE.MeshStandardMaterial({ color: colour, roughness: 1, flatShading: true }), count);
  const spot = new THREE.Object3D();
  for (let i = 0; i < count; i++) {
    const a = rng() * Math.PI * 2;
    const r = Math.sqrt(near * near + rng() * (far * far - near * near));
    const size = small + rng() ** 2 * (large - small);
    spot.position.set(Math.sin(a) * r, 0, Math.cos(a) * r);
    spot.rotation.set(0, rng() * Math.PI * 2, (rng() - 0.5) * 0.4);
    spot.scale.set(size, size * squat * (0.7 + rng() * 0.6), size);
    spot.updateMatrix();
    mesh.setMatrixAt(i, spot.matrix);
  }
  mesh.receiveShadow = true;
  mesh.computeBoundingSphere();
  return mesh;
}

export function createScenery() {
  const rng = makeRng(23);
  const group = new THREE.Group();
  const blade = new THREE.ConeGeometry(0.22, 1, 3).translate(0, 0.45, 0);
  const rock = new THREE.DodecahedronGeometry(1, 0);
  // A tuft is a few blades leaning apart.
  const tuft = new THREE.BufferGeometry();
  const blades = [-0.45, 0, 0.45].map((lean, i) => blade.clone().rotateZ(lean).rotateY(i * 2).toNonIndexed());
  for (const name of ['position', 'normal']) {
    tuft.setAttribute(name, new THREE.Float32BufferAttribute(blades.flatMap((b) => Array.from(b.attributes[name].array)), 3));
  }
  group.add(
    sky(), stars(rng), moon(),
    range(rng, 12.5, 3.2, 0x2c3d63), range(rng, 11, 2, 0x1c2845),
    ground(rng),
    scatter(rng, tuft, 0x718a3e, 1400, [0.62, 5], [0.012, 0.03]),
    scatter(rng, rock, 0x7b7a76, 260, [0.62, 3], [0.006, 0.022], 0.6), // pebbles
    scatter(rng, rock, 0x6d6c6a, 90, [2.3, 7], [0.04, 0.2], 0.7), // boulders, outside the room
  );
  return group;
}
