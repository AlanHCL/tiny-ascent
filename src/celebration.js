// Fireworks and confetti at the summit. Everything is in the flag's wall space,
// so it looks the same on the web page and on a real wall.
import * as THREE from 'three';

const COLOURS = [0xffd23f, 0xff5d5d, 0x6fd6ff, 0x8dff8a, 0xff8ad8, 0xffffff].map((c) => new THREE.Color(c));
const LENGTH = 7; // seconds of fireworks
const SPARKS = 70;
const BURSTS = 9;
const CONFETTI = 220;

export function createCelebration() {
  const root = new THREE.Group();
  const count = BURSTS * SPARKS + CONFETTI;
  const positions = new Float32Array(count * 3);
  const colours = new Float32Array(count * 3);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  const points = new THREE.Points(geometry, new THREE.PointsMaterial({ size: 0.012, vertexColors: true }));
  points.frustumCulled = false;
  root.add(points);
  root.visible = false;

  let time = 0;
  let particles = [];
  const between = (a, b) => a + Math.random() * (b - a);

  return {
    root,
    get running() { return root.visible; },
    start() {
      time = 0;
      particles = [];
      for (let burst = 0; burst < BURSTS; burst++) {
        const centre = [between(-0.35, 0.35), between(0.05, 0.4), between(0.04, 0.12)];
        const colour = COLOURS[burst % COLOURS.length];
        for (let i = 0; i < SPARKS; i++) {
          const angle = between(0, Math.PI * 2);
          const speed = between(0.12, 0.3);
          particles.push({
            born: burst * 0.6, life: between(0.8, 1.4), colour, from: centre,
            velocity: [Math.cos(angle) * speed, Math.sin(angle) * speed, between(-0.02, 0.1)], fall: 0.12,
          });
        }
      }
      for (let i = 0; i < CONFETTI; i++) {
        particles.push({
          born: between(0, 3), life: between(2.5, 4), colour: COLOURS[i % COLOURS.length],
          from: [between(-0.5, 0.5), between(0.25, 0.5), between(0.03, 0.14)],
          velocity: [between(-0.04, 0.04), between(-0.18, -0.08), 0], fall: 0.01,
        });
      }
      root.visible = true;
      this.update(0);
    },
    stop() { root.visible = false; },
    update(dt) {
      if (!root.visible) return;
      time += dt;
      particles.forEach((p, i) => {
        const age = time - p.born;
        const alive = age >= 0 && age < p.life;
        // Sparks and confetti not in the air are parked far out of sight.
        positions.set(alive ? [
          p.from[0] + p.velocity[0] * age,
          p.from[1] + p.velocity[1] * age - p.fall * age * age,
          p.from[2] + p.velocity[2] * age,
        ] : [0, -1000, 0], i * 3);
        colours.set([p.colour.r, p.colour.g, p.colour.b], i * 3);
      });
      geometry.attributes.position.needsUpdate = true;
      geometry.attributes.color.needsUpdate = true;
      if (time > LENGTH) root.visible = false;
    },
  };
}
