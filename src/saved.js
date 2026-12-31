// A scanned room in a small form that can be kept, shared and loaded again. No DOM here.

import { wallFrame } from './room.js';

const cm = (v) => Math.round(v * 100) / 100;
const triple = (v) => Array.isArray(v) && v.length === 3 && v.every((n) => Number.isFinite(n) && Math.abs(n) < 100);

/** `planes` as read from the headset, `head` where the player stood, `chosen` the wall plane picked. */
export function packRoom(planes, head, chosen) {
  const kept = planes.filter((p) => p.label !== 'global mesh' && p.points.length >= 3).slice(0, 80);
  if (!kept.includes(chosen)) return null;
  return {
    v: 1,
    head: head.map(cm),
    wall: kept.indexOf(chosen),
    planes: kept.map((p) => ({ label: p.label, normal: p.normal.map(cm), points: p.points.slice(0, 24).map((q) => q.map(cm)) })),
  };
}

/** Returns the room if it is well formed, or null. Files and links are not trusted. */
export function checkRoom(room) {
  const ok = room && room.v === 1 && triple(room.head) && Array.isArray(room.planes) && room.planes.length <= 80 &&
    room.planes.every((p) => p && typeof p.label === 'string' && p.label.length < 40 && triple(p.normal) &&
      Array.isArray(p.points) && p.points.length >= 3 && p.points.length <= 24 && p.points.every(triple)) &&
    Number.isInteger(room.wall) && Boolean(room.planes[room.wall]) && Boolean(wallFrame(room.planes[room.wall], room.head, 0.25));
  return ok ? room : null;
}

export const toCode = (room) => btoa(JSON.stringify(room)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export function fromCode(code) {
  try {
    return checkRoom(JSON.parse(atob(code.replace(/-/g, '+').replace(/_/g, '/'))));
  } catch {
    return null;
  }
}

/** Stays the same for a wall across rescans that barely move it, so its photo is kept. */
export const wallKey = (frame) => [...frame.origin, frame.width].map((v) => (Math.round(v * 5) / 5).toFixed(1)).join(',');

/** Every wall of a saved room, the chosen one first, each with its key. */
export function savedWalls(room) {
  const order = [room.wall, ...room.planes.keys()].filter((i, n, all) => all.indexOf(i) === n);
  return order
    .filter((i) => room.planes[i].label === 'wall')
    .map((i) => wallFrame(room.planes[i], room.head, 0.25))
    .filter(Boolean)
    .map((frame) => ({ ...frame, key: wallKey(frame) }));
}
