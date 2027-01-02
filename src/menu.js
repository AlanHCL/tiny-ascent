import * as THREE from 'three';
import { drawPanel, drawPeaks, INK, GOLD, FONT } from './panel.js';

// The in-headset menu: a panel of rows to point at, or step through with the thumbstick.
const WIDTH = 0.5;
const ROW = 0.07;
const TITLE = 0.09;
const PIXELS = 1200; // canvas pixels per metre

export function createMenu() {
  const group = new THREE.Group();
  group.visible = false;
  let items = [];
  let title = '';
  let highlight = 0;
  let pointed = -1; // the row under the pointer
  let mesh = null;
  const canvas = document.createElement('canvas');
  const raycaster = new THREE.Raycaster();

  function draw() {
    const g = canvas.getContext('2d');
    const row = ROW * PIXELS;
    const head = TITLE * PIXELS;
    drawPanel(g, canvas.width, canvas.height, 36);
    g.textBaseline = 'middle';
    g.textAlign = 'left';
    g.fillStyle = INK;
    g.font = `700 44px ${FONT}`;
    drawPeaks(g, 62, head / 2 + 6, 34);
    g.fillText(title.toUpperCase(), 112, head / 2 + 8);
    items.forEach((item, i) => {
      const y = head + i * row;
      const lit = i === highlight;
      g.fillStyle = lit ? GOLD : 'rgba(58, 76, 120, 0.55)';
      g.beginPath();
      g.roundRect(22, y + 5, canvas.width - 44, row - 12, 18);
      g.fill();
      // A setting shows its state at the right-hand end.
      const [, name, state] = item.label.match(/^(.*?): (.*) \(change\)$/) ?? [null, item.label, ''];
      g.fillStyle = lit ? '#1b1405' : INK;
      g.textAlign = 'left';
      g.font = `600 36px ${FONT}`;
      g.fillText(name, 52, y + row / 2, canvas.width - 104 - (state ? 170 : 0));
      if (!state) return;
      g.textAlign = 'right';
      g.fillStyle = lit ? '#5b4200' : GOLD;
      g.fillText(state, canvas.width - 52, y + row / 2, 180);
    });
    if (mesh) mesh.material.map.needsUpdate = true;
  }

  return {
    object: group,
    get open() { return group.visible; },
    /** Shows `newItems` ({ label, run }) 80 cm in front of the player. */
    show(newTitle, newItems, head, forward) {
      title = newTitle;
      items = newItems;
      highlight = 0;
      pointed = -1;
      const height = TITLE + ROW * items.length + 0.01;
      canvas.width = Math.round(WIDTH * PIXELS);
      canvas.height = Math.round(height * PIXELS);
      if (mesh) {
        group.remove(mesh);
        mesh.geometry.dispose();
        mesh.material.map.dispose();
        mesh.material.dispose();
      }
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      // Drawn over everything, so it can never be hidden inside a wall.
      mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(WIDTH, height),
        new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthTest: false, toneMapped: false }),
      );
      mesh.renderOrder = 10;
      group.add(mesh);
      const flat = new THREE.Vector3(forward.x, 0, forward.z).normalize();
      group.position.copy(head).addScaledVector(flat, 0.8);
      group.position.y -= 0.1;
      group.lookAt(head);
      group.visible = true;
      group.updateMatrixWorld(true);
      draw();
    },
    close() { group.visible = false; },
    /** Returns how far along the ray the panel is, or null if it misses. */
    point(from, direction) {
      raycaster.set(from, direction);
      const hit = raycaster.intersectObject(mesh)[0];
      if (!hit) return null;
      const fromTop = (1 - hit.uv.y) * (canvas.height / PIXELS) - TITLE;
      const row = Math.floor(fromTop / ROW);
      // Only when the pointer moves to another row, so a resting hand does not undo the stick.
      if (row !== pointed) {
        pointed = row;
        if (row >= 0 && row < items.length) {
          highlight = row;
          draw();
        }
      }
      return hit.distance;
    },
    step(by) {
      highlight = (highlight + by + items.length) % items.length;
      draw();
    },
    choose() { items[highlight]?.run(); },
  };
}
