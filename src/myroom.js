// The "Saved room" panel: keeps the walls you marked in this browser.

import { checkRoom, fromCode, toCode } from './saved.js';

const ROOM = 'tinyAscent.room';
const PHOTO = 'tinyAscent.photo.'; // left by earlier versions; cleared with the room
const $ = (id) => document.getElementById(id);
export const isHeadset = () => /OculusBrowser|Quest|PicoBrowser/.test(navigator.userAgent);
export const isPhone = () => matchMedia('(pointer: coarse)').matches && !isHeadset();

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

const SHOW = 'tinyAscent.show';
/** Whether to play in the saved room: the last choice made, else yes if there is one. */
export const prefersMine = () => Boolean(loadRoom()) && read(SHOW) !== 'default';
export const preferMine = (mine) => write(SHOW, mine ? 'mine' : 'default');

export function forgetRoom() {
  try {
    for (const key of Object.keys(localStorage)) if (key === ROOM || key === SHOW || key.startsWith(PHOTO)) localStorage.removeItem(key);
  } catch { /* storage is unavailable, so nothing is saved */ }
}

/** A room link puts the room after "#", which is never sent to the web server. */
export function takeRoomFromLink() {
  if (!location.hash.startsWith('#room=')) return false;
  const room = fromCode(location.hash.slice(6));
  history.replaceState(null, '', location.pathname + location.search);
  return Boolean(room) && saveRoom(room);
}

/** `onChange(showMine)` is called when the room changes. */
export function createRoomPanel({ isShowing, onChange }) {
  const panel = $('saved');
  const note = (text) => { $('saved-note').textContent = text; };

  function refresh() {
    const room = loadRoom();
    $('saved-intro').textContent = room ? 'Your room is saved in this browser.'
      : document.body.classList.contains('has-ar')
        ? 'No room saved yet. Press "Start in my room" and mark your walls, or load a room file.'
        : 'No room saved yet. Load a room file, or open a room link, made on a headset.';
    $('saved-show').hidden = !room;
    $('saved-show').textContent = isShowing() ? 'Use the default room' : 'Use my room';
    $('saved-link').hidden = $('saved-file').hidden = $('saved-forget').hidden = !room;
  }

  const open = () => { panel.hidden = false; note(''); refresh(); };
  $('room').addEventListener('click', open);
  $('saved-close').addEventListener('click', () => { panel.hidden = true; });
  $('saved-show').addEventListener('click', () => {
    onChange(!isShowing());
    panel.hidden = true;
  });
  $('saved-forget').addEventListener('click', () => {
    if (!confirm('Delete the saved room from this browser?')) return;
    forgetRoom();
    onChange(false);
    refresh();
    note('Deleted. You are back in the default room.');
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
