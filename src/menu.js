import * as THREE from 'three';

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
    g.clearRect(0, 0, canvas.width, canvas.height);
    g.fillStyle = 'rgba(15, 20, 30, 0.93)';
    g.beginPath();
    g.roundRect(0, 0, canvas.width, canvas.height, 30);
    g.fill();
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#fff';
    g.font = 'bold 46px system-ui, sans-serif';
    g.fillText(title, canvas.width / 2, head / 2);
    items.forEach((item, i) => {
      const y = head + i * row;
      g.fillStyle = i === highlight ? '#ffd23f' : '#2b3345';
      g.beginPath();
      g.roundRect(18, y + 6, canvas.width - 36, row - 12, 16);
      g.fill();
      g.fillStyle = i === highlight ? '#111' : '#fff';
      g.font = '38px system-ui, sans-serif';
      g.fillText(item.label, canvas.width / 2, y + row / 2, canvas.width - 60);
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
        new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthTest: false }),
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
