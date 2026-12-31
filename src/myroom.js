// The "Saved room" panel: keeps the headset's scan and wall photos in this browser.

import { checkRoom, fromCode, toCode, savedWalls } from './saved.js';
import { straighten } from './photo.js';

const ROOM = 'tinyAscent.room';
const PHOTO = 'tinyAscent.photo.';
const $ = (id) => document.getElementById(id);
export const isPhone = () => matchMedia('(pointer: coarse)').matches && !/OculusBrowser|Quest/.test(navigator.userAgent);

const read = (key) => { try { return localStorage.getItem(key); } catch { return null; } };
const write = (key, value) => { try { localStorage.setItem(key, value); return true; } catch { return false; } };

export function loadRoom() {
  try {
    return checkRoom(JSON.parse(read(ROOM)));
  } catch {
    return null;
  }
}
export const saveRoom = (room) => write(ROOM, JSON.stringify(room));
export const photoFor = (key) => read(PHOTO + key);

/** A room link puts the room after "#", which is never sent to the web server. */
export function takeRoomFromLink() {
  if (!location.hash.startsWith('#room=')) return false;
  const room = fromCode(location.hash.slice(6));
  history.replaceState(null, '', location.pathname + location.search);
  return Boolean(room) && saveRoom(room);
}

/** `onChange(showMine)` is called when the room or a photo changes. */
export function createRoomPanel({ isShowing, onChange }) {
  const panel = $('saved');
  const note = (text) => { $('saved-note').textContent = text; };

  function refresh() {
    const room = loadRoom();
    const walls = room ? savedWalls(room) : [];
    $('saved-intro').textContent = !room
      ? 'No room saved yet. Press "Start in my room" on the headset and choose a wall, or load a room file.'
      : isPhone() ? 'Now add a photo of each wall. Stand facing it and fit the whole wall in the picture.'
        : 'Your room is saved. Open it on a phone to add photos of the walls.';
    $('saved-show').hidden = !room;
    $('saved-show').textContent = isShowing() ? 'Show the pretend room' : 'Play in my room';
    $('saved-link').hidden = $('saved-file').hidden = !room;
    $('saved-walls').replaceChildren(...walls.map((wall, i) => {
      const label = document.createElement('label');
      label.className = 'button';
      label.textContent = `${photoFor(wall.key) ? '✓ ' : ''}Photo of wall ${i + 1} (${wall.width.toFixed(1)} × ${wall.height.toFixed(1)} m${i ? '' : ', start'})`;
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = 'image/*';
      input.hidden = true;
      input.addEventListener('change', () => input.files[0] && crop(input.files[0], wall));
      label.appendChild(input);
      return label;
    }));
  }

  /** Lets the player drag four handles to the corners of the wall in their photo. */
  async function crop(file, wall) {
    const image = new Image();
    image.src = URL.createObjectURL(file);
    try {
      await image.decode();
    } catch {
      note('That picture could not be opened.');
      return;
    }
    const scale = Math.min(1, 1600 / Math.max(image.width, image.height));
    const canvas = $('crop-canvas');
    canvas.width = Math.round(image.width * scale);
    canvas.height = Math.round(image.height * scale);
    const g = canvas.getContext('2d', { willReadFrequently: true });
    const corners = [[0.08, 0.12], [0.92, 0.12], [0.92, 0.88], [0.08, 0.88]].map(([u, v]) => [u * canvas.width, v * canvas.height]);
    const draw = () => {
      g.drawImage(image, 0, 0, canvas.width, canvas.height);
      const r = canvas.width / 40;
      g.lineWidth = r / 4;
      g.strokeStyle = g.fillStyle = '#ffd23f';
      g.beginPath();
      corners.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
      g.closePath();
      g.stroke();
      for (const [x, y] of corners) {
        g.beginPath();
        g.arc(x, y, r, 0, Math.PI * 2);
        g.fill();
      }
    };
    draw();

    let dragging = -1;
    const at = (e) => {
      const box = canvas.getBoundingClientRect();
      return [(e.clientX - box.left) * (canvas.width / box.width), (e.clientY - box.top) * (canvas.height / box.height)];
    };
    canvas.onpointerdown = (e) => {
      const [x, y] = at(e);
      const distances = corners.map((c) => Math.hypot(c[0] - x, c[1] - y));
      dragging = distances.indexOf(Math.min(...distances));
      canvas.setPointerCapture(e.pointerId);
    };
    canvas.onpointermove = (e) => {
      if (dragging < 0) return;
      const [x, y] = at(e);
      corners[dragging] = [Math.max(0, Math.min(canvas.width, x)), Math.max(0, Math.min(canvas.height, y))];
      draw();
    };
    canvas.onpointerup = canvas.onpointercancel = () => { dragging = -1; };

    $('crop').hidden = false;
    const close = () => {
      $('crop').hidden = true;
      URL.revokeObjectURL(image.src);
    };
    $('crop-cancel').onclick = close;
    $('crop-use').onclick = () => {
      g.drawImage(image, 0, 0, canvas.width, canvas.height); // without the handles
      const out = document.createElement('canvas');
      out.width = 1024;
      out.height = Math.max(256, Math.min(1024, Math.round((1024 * wall.height) / wall.width)));
      const og = out.getContext('2d');
      const result = straighten(g.getImageData(0, 0, canvas.width, canvas.height), corners, og.createImageData(out.width, out.height));
      og.putImageData(result, 0, 0);
      const saved = write(PHOTO + wall.key, out.toDataURL('image/jpeg', 0.8));
      close();
      note(saved ? 'Photo added.' : 'This browser has no space left for the photo.');
      refresh();
      onChange(true);
    };
  }

  const open = () => { panel.hidden = false; note(''); refresh(); };
  $('room').addEventListener('click', open);
  $('saved-close').addEventListener('click', () => { panel.hidden = true; });
  $('saved-show').addEventListener('click', () => {
    onChange(!isShowing());
    panel.hidden = true;
  });
  $('saved-link').addEventListener('click', async () => {
    const link = `${location.origin}${location.pathname}#room=${toCode(loadRoom())}`;
    try {
      if (isPhone() && navigator.share) await navigator.share({ title: 'My Tiny Ascent room', url: link });
      else await navigator.clipboard.writeText(link);
      note('Room link ready. Open it on your other device.');
    } catch {
      note('Could not share the link. Save the room file instead.');
    }
  });
  $('saved-file').addEventListener('click', () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(loadRoom())], { type: 'application/json' }));
    a.download = 'tiny-ascent-room.json';
    a.click();
    URL.revokeObjectURL(a.href);
  });
  $('saved-load').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    let room = null;
    try {
      room = file.size < 200000 ? checkRoom(JSON.parse(await file.text())) : null;
    } catch { /* not JSON */ }
    if (!room || !saveRoom(room)) return note('That is not a room file.');
    note('Room loaded.');
    onChange(true);
    refresh();
  });
  return { open };
}
