// How things look up close: light from the sky, and fine detail for rock, snow, fur and cloth.
import * as THREE from 'three';
import { noise3 } from './noise.js';

const SIZE = 256;

/** A tile that repeats without seams: height in red, its slope in green and blue. */
function detailTile() {
  const n = noise3(77);
  const height = new Float32Array(SIZE * SIZE);
  const tiled = (x, y, f) => {
    // Blend with the copy one tile back, so that the edges meet.
    const [u, v] = [x / SIZE, y / SIZE];
    const s = (a, b) => n(a * f, b * f, f * 3.7);
    return (s(u, v) * (1 - u) + s(u - 1, v) * u) * (1 - v) + (s(u, v - 1) * (1 - u) + s(u - 1, v - 1) * u) * v;
  };
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const ridge = (f) => 1 - Math.abs(tiled(x, y, f) - 0.5) * 2;
      height[y * SIZE + x] = ridge(5) * 0.24 + ridge(11) * 0.34 + ridge(23) * 0.28 + tiled(x, y, 60) * 0.14;
    }
  }
  let [low, high] = [Infinity, -Infinity];
  for (const h of height) { low = Math.min(low, h); high = Math.max(high, h); }
  const data = new Uint8Array(SIZE * SIZE * 4);
  const at = (x, y) => height[((y + SIZE) % SIZE) * SIZE + ((x + SIZE) % SIZE)];
  const byte = (v) => Math.max(0, Math.min(255, Math.round(v)));
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      data.set([
        byte(((at(x, y) - low) / (high - low)) * 255),
        byte(128 + (at(x + 1, y) - at(x - 1, y)) * 900),
        byte(128 + (at(x, y + 1) - at(x, y - 1)) * 900), 255,
      ], (y * SIZE + x) * 4);
    }
  }
  const texture = new THREE.DataTexture(data, SIZE, SIZE);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}
let tile = null;

/**
 * Adds fine detail to a standard material, laid on from three sides so that it needs no
 * texture coordinates. `size` is metres per repeat, `tone` how much it darkens hollows,
 * `bump` how rough it catches the light, and `stretch` draws it out along an axis.
 * `snow` is [how steep a slope holds snow at the bottom, the same at the top, height of the top]:
 * 1 is never, 0 is everywhere but overhangs.
 */
export function surface(material, { size = 0.3, tone = 0.5, bump = 0.6, stretch = [1, 1, 1], snow = null } = {}) {
  tile ??= detailTile();
  const uniforms = {
    detailTile: { value: tile },
    detailScale: { value: new THREE.Vector3(...stretch).divideScalar(size) },
    detailAmount: { value: new THREE.Vector2(tone, bump) },
    snowHold: { value: new THREE.Vector3(...(snow ?? [1, 1, 1])) },
  };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vAt;\nvarying vec3 vFace;\nvarying vec2 vUpright;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vAt = position;
        vFace = normal;
        vUpright = vec2(normalize(mat3(modelMatrix) * normal).y, (modelMatrix * vec4(position, 1.0)).y);`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D detailTile;
        uniform vec3 detailScale;
        uniform vec2 detailAmount;
        uniform vec3 snowHold;
        uniform mat3 normalMatrix;
        varying vec3 vAt;
        varying vec3 vFace;
        varying vec2 vUpright;
        vec3 detailSlope;
        float snowCover = 0.0;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          vec3 side = pow(abs(vFace) + 0.001, vec3(4.0));
          side /= side.x + side.y + side.z;
          vec3 at = vAt * detailScale;
          vec3 a = texture2D(detailTile, at.zy).rgb;
          vec3 b = texture2D(detailTile, at.xz).rgb;
          vec3 c = texture2D(detailTile, at.xy).rgb;
          float high = a.r * side.x + b.r * side.y + c.r * side.z;
          a.gb = a.gb * 2.0 - 1.0; b.gb = b.gb * 2.0 - 1.0; c.gb = c.gb * 2.0 - 1.0;
          detailSlope = vec3(0.0, a.b, a.g) * side.x + vec3(b.g, 0.0, b.b) * side.y + vec3(c.g, c.b, 0.0) * side.z;
          diffuseColor.rgb *= 1.0 + (high - 0.55) * 2.0 * detailAmount.x;
          #ifdef HOLDS_SNOW
            float hold = mix(snowHold.x, snowHold.y, clamp(vUpright.y / snowHold.z, 0.0, 1.0));
            // Broad patches are bare or buried, so that snow does not lie in stripes.
            hold += (texture2D(detailTile, at.xy * 0.13 + at.z * vec2(0.09, 0.05)).r - 0.6) * 1.1 * snowHold.x;
            float lie = vUpright.x + (high - 0.5) * 0.55 + detailSlope.y * 0.25;
            snowCover = smoothstep(hold - 0.05, hold + 0.07, lie);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.72, 0.8, 0.9), snowCover);
          #endif
        }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        normal = normalize(normal - normalMatrix * detailSlope * detailAmount.y * (1.0 - snowCover * 0.7));`);
  };
  if (snow) material.defines = { ...material.defines, HOLDS_SNOW: '' };
  material.customProgramCacheKey = () => (snow ? 'detail-snow' : 'detail');
  return material;
}

/** Soft light from all round, as if outdoors, and film-like colour. Ice and metal reflect it. */
export function lightScene(renderer, scene) {
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  const sky = new THREE.Scene();
  const geometry = new THREE.SphereGeometry(5, 32, 24);
  const position = geometry.attributes.position;
  const colours = [];
  const colour = new THREE.Color();
  const [ground, edge, over] = [new THREE.Color(0x3a3f4c), new THREE.Color(0xffe2c4), new THREE.Color(0x7fa8e0)];
  for (let i = 0; i < position.count; i++) {
    const up = position.getY(i) / 5;
    if (up < 0) colour.lerpColors(edge, ground, Math.min(1, -up * 5));
    else colour.lerpColors(edge, over, Math.min(1, up * 1.8));
    colours.push(colour.r, colour.g, colour.b);
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  const dome = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, toneMapped: false }));
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.7), new THREE.MeshBasicMaterial({ color: new THREE.Color(14, 12.5, 10), toneMapped: false }));
  lamp.position.set(-2, 3, 2.5);
  sky.add(dome, lamp);
  const maker = new THREE.PMREMGenerator(renderer);
  scene.environment = maker.fromScene(sky, 0.03).texture;
  scene.environmentIntensity = 0.75;
  maker.dispose();
  geometry.dispose();
  scene.add(new THREE.HemisphereLight(0xdcebff, 0x3b4052, 0.55));
}
