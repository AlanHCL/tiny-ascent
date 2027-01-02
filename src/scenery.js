// The outdoors around the flat web view: night sky, stars, moon, distant peaks and rough
// grassy ground. Never shown in AR, where the real room is the backdrop.
import * as THREE from 'three';
import { mergeGeometries } from '../vendor/BufferGeometryUtils.js';
import { makeRng } from './level.js';
import { noise3, smooth } from './noise.js';
import { surface } from './surface.js';

function texture(width, height, paint) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  paint(canvas.getContext('2d'));
  const result = new THREE.CanvasTexture(canvas);
  result.colorSpace = THREE.SRGBColorSpace;
  return result;
}

/** Dusk at the horizon, deep blue overhead, and the Milky Way across it. */
function sky() {
  const [w, h] = [1024, 512];
  const cloud = noise3(3);
  const map = texture(w, h, (g) => {
    const image = g.createImageData(w, h);
    const stops = [[0, [6, 10, 28]], [0.25, [12, 24, 58]], [0.4, [32, 58, 104]], [0.455, [88, 92, 140]], [0.485, [214, 138, 128]], [0.5, [250, 190, 130]], [0.52, [60, 66, 92]], [1, [20, 24, 36]]];
    for (let y = 0; y < h; y++) {
      const t = y / h;
      const k = Math.max(0, stops.findIndex(([at]) => at > t) - 1);
      const [[a, from], [b, to]] = [stops[k], stops[Math.min(k + 1, stops.length - 1)]];
      const f = (t - a) / (b - a || 1);
      for (let x = 0; x < w; x++) {
        const turn = (x / w) * Math.PI * 2;
        const up = (0.5 - t) * Math.PI;
        const p = [Math.cos(up) * Math.cos(turn), Math.sin(up), Math.cos(up) * Math.sin(turn)];
        const off = Math.abs(p[0] * 0.55 + p[1] * 0.45 - p[2] * 0.7 - 0.55); // distance from the band of the galaxy
        const mist = cloud(p[0] * 5 + 9, p[1] * 5, p[2] * 5) * 0.6 + cloud(p[0] * 14, p[1] * 14 + 4, p[2] * 14) * 0.4;
        const glow = smooth(0.42, 0, off) * smooth(0.3, 0.8, mist) * smooth(0.5, 0.36, t);
        // Thin cloud lit from below, low in the sky.
        const wisp = smooth(0.5, 0.75, cloud(p[0] * 3, p[1] * 26, p[2] * 3)) * smooth(0.36, 0.47, t) * (t < 0.5 ? 1 : 0);
        const i = (y * w + x) * 4;
        for (let c = 0; c < 3; c++) {
          image.data[i + c] = from[c] + (to[c] - from[c]) * f + glow * [60, 58, 88][c] + wisp * [70, 34, 26][c];
        }
        image.data[i + 3] = 255;
      }
    }
    g.putImageData(image, 0, 0);
  });
  return new THREE.Mesh(new THREE.SphereGeometry(14, 48, 32), plain({ map, side: THREE.BackSide }));
}

/** Backdrop colours, which neither the lights, the haze nor the film look should change. */
const plain = (options) => new THREE.MeshBasicMaterial({ toneMapped: false, fog: false, ...options });

function stars(rng) {
  const dot = texture(32, 32, (g) => {
    const glow = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    for (const [at, a] of [[0, 1], [0.35, 0.8], [1, 0]]) glow.addColorStop(at, `rgba(255, 255, 255, ${a})`);
    g.fillStyle = glow;
    g.fillRect(0, 0, 32, 32);
  });
  const group = new THREE.Group();
  for (const [count, size, opacity] of [[1500, 2, 0.6], [320, 3.4, 0.9], [60, 6, 1]]) {
    const points = [];
    for (let i = 0; i < count; i++) {
      const around = rng() * Math.PI * 2;
      const up = 0.03 + rng() ** 1.6 * 1.4; // crowded towards the horizon, where the view is
      points.push(Math.cos(up) * Math.sin(around) * 13, Math.sin(up) * 13, Math.cos(up) * Math.cos(around) * 13);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    group.add(new THREE.Points(geometry, new THREE.PointsMaterial({
      color: 0xeaf2ff, size, sizeAttenuation: false, transparent: true, opacity, map: dot, depthWrite: false, toneMapped: false, fog: false,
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
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, depthWrite: false, toneMapped: false, fog: false }));
  sprite.position.set(-5.2, 4.3, -10.6);
  sprite.scale.set(2.2, 2.2, 1);
  return sprite;
}

/**
 * A ring of snowy peaks. Its light is painted on, from the moon's side, and it fades into
 * the `haze` towards its foot.
 */
function range(seed, radius, height, rock, snow, haze) {
  const shape = noise3(seed);
  const [around, up] = [520, 34];
  const ridged = (x, y, z) => 1 - Math.abs(shape(x, y, z) - 0.5) * 2;
  const geometry = new THREE.CylinderGeometry(1, 1, 1, around, up, true);
  const position = geometry.attributes.position;
  const spot = (turn, rise) => {
    const [x, z] = [Math.sin(turn), Math.cos(turn)];
    const tall = height * (0.28 + 0.72 * ridged(x * 2.6 + 4, 0, z * 2.6) ** 2.2 * (0.4 + ridged(x * 7, 2, z * 7) * 0.6)) + height * 0.1 * shape(x * 26, 5, z * 26);
    const folds = ridged(x * 8 + rise * 1.3, rise * 2.2, z * 8 - rise) * 0.55 + ridged(x * 19 - rise * 2, rise * 6, z * 19 + rise * 2) * 0.45;
    const r = radius - (1 - rise) * height * 0.33 - folds * (1 - rise * 0.5) * height * 0.36;
    return new THREE.Vector3(x * r, rise * tall - 0.15, z * r);
  };
  for (let i = 0; i < position.count; i++) {
    const turn = ((i % (around + 1)) % around) / around * Math.PI * 2;
    position.setXYZ(i, ...spot(turn, 1 - Math.floor(i / (around + 1)) / up));
  }
  geometry.computeVertexNormals();
  const normal = geometry.attributes.normal;
  const light = new THREE.Vector3(-0.75, 0.55, 0.2).normalize();
  const colours = [];
  const colour = new THREE.Color();
  const face = new THREE.Vector3();
  const [stone, white, air] = [rock, snow, haze].map((c) => new THREE.Color(c));
  for (let i = 0; i < position.count; i++) {
    face.fromBufferAttribute(normal, i).negate(); // seen from inside the ring
    if (face.y < 0) face.negate();
    const y = position.getY(i);
    const lie = smooth(0.34, 0.52, y / height + (shape(position.getX(i) * 2, y * 4, position.getZ(i) * 2) - 0.5) * 0.4 + face.y * 0.15);
    colour.lerpColors(stone, white, lie).multiplyScalar(0.3 + 0.95 * Math.max(0, face.dot(light)));
    colour.lerp(air, smooth(height * 0.5, 0, y) * 0.85).toArray(colours, i * 3);
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  return new THREE.Mesh(geometry, plain({ vertexColors: true, side: THREE.DoubleSide }));
}

/** A snow-dusted fir, one metre tall. */
function fir() {
  const rng = makeRng(61);
  const [needle, tip, white, bark] = [0x16281f, 0x2c4a35, 0xdfe9f3, 0x33261c].map((c) => new THREE.Color(c));
  const colour = new THREE.Color();
  const parts = [];
  const tint = (geometry, at) => {
    const g = geometry.toNonIndexed();
    const p = g.attributes.position;
    const colours = [];
    for (let i = 0; i < p.count; i++) at(p.getX(i), p.getY(i), p.getZ(i)).toArray(colours, i * 3);
    g.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
    g.deleteAttribute('uv');
    g.computeVertexNormals();
    parts.push(g);
  };
  tint(new THREE.CylinderGeometry(0.015, 0.03, 0.24, 7).translate(0, 0.1, 0), () => bark);
  for (let layer = 0; layer < 13; layer++) {
    const t = layer / 12;
    const [r, tall] = [0.25 * (1 - t) ** 0.85 + 0.03, 0.2 - t * 0.06];
    const cone = new THREE.ConeGeometry(r, tall, 20, 1, true);
    const p = cone.attributes.position;
    const jag = Array.from({ length: 20 }, (_, i) => (i % 2 ? 0.62 : 1) * (0.85 + rng() * 0.3));
    for (let i = 0; i < p.count; i++) {
      const out = (0.5 - p.getY(i) / tall);
      const k = 1 + (jag[(i % 21) % 20] - 1) * out;
      p.setXYZ(i, p.getX(i) * k, p.getY(i) - out * out * 0.03 * k, p.getZ(i) * k);
    }
    cone.rotateY(layer * 1.3).translate(0, 0.2 + t * 0.72, 0);
    tint(cone, (x, y, z) => {
      const out = Math.hypot(x, z) / r;
      colour.lerpColors(needle, tip, out);
      return colour.lerp(white, out > 0.6 ? 0.28 + rng() * 0.35 : 0.06);
    });
  }
  return mergeGeometries(parts);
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
    g.lineWidth = 1;
    for (const colour of ['#5f7438', '#6f7f40', '#3d4a28', '#7f8450']) {
      g.strokeStyle = colour;
      for (let i = 0; i < 1600; i++) {
        const [x, y, lean] = [rng() * 512, rng() * 512, (rng() - 0.5) * 6];
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + lean, y - 4 - rng() * 6);
        g.stroke();
      }
    }
  });
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(20, 20);
  map.anisotropy = 8;
  // Gently rolling further out, with broad patches of snow, so that the tile does not show.
  const shape = noise3(41);
  const geometry = new THREE.RingGeometry(0.001, 12.5, 120, 70).rotateX(-Math.PI / 2);
  const position = geometry.attributes.position;
  const colours = [];
  const colour = new THREE.Color();
  for (let i = 0; i < position.count; i++) {
    const [x, z] = [position.getX(i), position.getZ(i)];
    const r = Math.hypot(x, z);
    position.setY(i, rise(x, z));
    const drift = smooth(0.52, 0.68, shape(x * 1.1, 3, z * 1.1) * 0.6 + shape(x * 4, 5, z * 4) * 0.25 + smooth(2, 9, r) * 0.22);
    colour.setRGB(1, 1, 1).multiplyScalar(0.3 + shape(x * 2.3, 9, z * 2.3) * 0.4);
    colour.lerp(new THREE.Color(2.5, 2.25, 3.1), drift); // bright enough to turn the grass white
    colour.toArray(colours, i * 3);
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ map, roughness: 1, vertexColors: true }));
  mesh.position.y = -0.004;
  mesh.receiveShadow = true;
  return mesh;
}

/** The lie of the land: flat where the climb is, rolling further out. */
const lump = noise3(41);
const rise = (x, z) => (lump(x * 0.55, 0, z * 0.55) - 0.35) * 0.55 * smooth(4, 9, Math.hypot(x, z));

/** Many copies of one shape, scattered between two distances from the middle. */
function scatter(rng, geometry, material, count, [near, far], [small, large], squat = 1, tilt = 0.4) {
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  const spot = new THREE.Object3D();
  for (let i = 0; i < count; i++) {
    const a = rng() * Math.PI * 2;
    const r = Math.sqrt(near * near + rng() * (far * far - near * near));
    const size = small + rng() ** 2 * (large - small);
    spot.position.set(Math.sin(a) * r, 0, Math.cos(a) * r);
    spot.position.y = rise(spot.position.x, spot.position.z);
    spot.rotation.set(0, rng() * Math.PI * 2, (rng() - 0.5) * tilt);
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
  // A tuft is a spray of blades, dark at the root, each bending over at its tip.
  const points = [];
  const colours = [];
  for (let i = 0; i < 8; i++) {
    const a = i * 2.4;
    const lean = 0.15 + (i / 8) * 0.75;
    const tall = 1.15 - (i / 8) * 0.5;
    const at = (t, side) => {
      const out = lean * t * t;
      const wide = 0.07 * (1 - t);
      return [Math.cos(a) * out - Math.sin(a) * wide * side, tall * t, Math.sin(a) * out + Math.cos(a) * wide * side];
    };
    for (const [t, side] of [
      [0, -1], [0, 1], [0.55, 1], [0, -1], [0.55, 1], [0.55, -1], [0.55, -1], [0.55, 1], [1, 0], // and the back:
      [0, 1], [0, -1], [0.55, 1], [0.55, 1], [0, -1], [0.55, -1], [0.55, 1], [0.55, -1], [1, 0]]) {
      points.push(...at(t, side));
      colours.push(0.05 + t * 0.2, 0.07 + t * 0.2, 0.03 + t * 0.08);
    }
  }
  const tuft = new THREE.BufferGeometry();
  tuft.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  tuft.setAttribute('normal', new THREE.Float32BufferAttribute(points.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  tuft.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  const grass = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });
  const rock = new THREE.IcosahedronGeometry(1, 2);
  const knobs = noise3(51);
  for (let i = 0; i < rock.attributes.position.count; i++) {
    const p = new THREE.Vector3().fromBufferAttribute(rock.attributes.position, i);
    p.multiplyScalar(0.65 + knobs(p.x * 1.5 + 5, p.y * 1.5 + 5, p.z * 1.5 + 5) * 0.75);
    rock.attributes.position.setXYZ(i, p.x, p.y, p.z);
  }
  rock.computeVertexNormals();
  const stone = (color, snow) => surface(new THREE.MeshStandardMaterial({ color, roughness: 0.95, flatShading: true }), { size: 1.4, tone: 0.8, bump: 0.6, snow });
  const needles = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
  group.add(
    sky(), stars(rng), moon(),
    range(71, 13.3, 4.6, 0x4a5f92, 0xc9d6f2, 0xb58fa0),
    ground(rng),
    scatter(rng, tuft, grass, 2000, [0.62, 5.5], [0.012, 0.034]),
    scatter(rng, rock, stone(0x8a8985), 260, [0.62, 3.4], [0.005, 0.02], 0.7), // pebbles
    scatter(rng, rock, stone(0x85888e, [0.55, 0.5, 1]), 80, [2.6, 8], [0.05, 0.26], 0.75), // boulders, outside the room
    scatter(rng, fir(), needles, 130, [4.9, 9.2], [0.5, 1.6], 1, 0.08),
  );
  return group;
}

/** Snow drifting down near the climber. It hangs in the room and does not follow him about. */
export function createSnowfall(count = 260) {
  const rng = makeRng(5);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(Array.from({ length: count * 3 }, () => rng()), 3));
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { time: { value: 0 }, centre: { value: new THREE.Vector3() }, box: { value: new THREE.Vector3(1, 1, 1) }, pixels: { value: 800 } },
    vertexShader: `
      uniform float time; uniform vec3 centre; uniform vec3 box; uniform float pixels;
      varying float fade;
      void main() {
        float own = fract(position.x * 7.3 + position.y * 3.1);
        vec3 drift = vec3(sin(time * 0.6 + own * 40.0) * 0.02 + time * 0.012, -time * (0.045 + own * 0.05), cos(time * 0.5 + own * 50.0) * 0.02);
        vec3 cell = fract(position + (drift - centre) / box + 0.5) - 0.5;
        vec3 edge = smoothstep(0.5, 0.36, abs(cell));
        fade = edge.x * edge.y * edge.z;
        vec4 seen = viewMatrix * vec4(centre + cell * box, 1.0);
        gl_Position = projectionMatrix * seen;
        gl_PointSize = clamp((0.0016 + own * 0.0022) * projectionMatrix[1][1] * pixels / -seen.z, 1.0, 24.0);
      }`,
    fragmentShader: `
      varying float fade;
      void main() {
        float soft = smoothstep(0.5, 0.1, length(gl_PointCoord - 0.5));
        gl_FragColor = vec4(vec3(0.95, 0.97, 1.0), soft * fade * 0.8);
      }`,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  return {
    object: points,
    /** `box` is the size of the cloud of flakes, and `pixels` half the height of the view. */
    update(time, centre, box, pixels) {
      material.uniforms.time.value = time;
      material.uniforms.centre.value.copy(centre);
      material.uniforms.box.value.set(...box);
      material.uniforms.pixels.value = pixels;
    },
  };
}
