// Walls marked by hand, for when the headset's scan is off or missing. Corners are
// points on the floor, taken in turn along the walls. No DOM or rendering here.

export const MIN_SECTION = 0.25; // closer corners than this are an accidental double press
export const CLOSE_LOOP = 0.3; // a corner this near the first one closes the room
export const HEIGHTS = { min: 1.2, max: 3, step: 0.1, start: 2.2 };

/** Where a ray from the controller meets the floor, or null. */
export function floorHit([x, y, z], [dx, dy, dz]) {
  if (dy > -0.05 || y <= 0) return null;
  const t = -y / dy;
  return t < 8 ? [x + dx * t, 0, z + dz * t] : null;
}

const flat = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);

/** Returns the new list of corners, and whether this one closed the room. */
export function addCorner(corners, point) {
  if (corners.length >= 3 && flat(point, corners[0]) < CLOSE_LOOP) return { corners: [...corners, corners[0]], closed: true };
  if (corners.some((c) => flat(c, point) < MIN_SECTION)) return { corners, closed: false };
  return { corners: [...corners, [point[0], 0, point[2]]], closed: false };
}

/**
 * One wall plane between each pair of corners. The player's position decides which side
 * of the first wall is the room, and the others follow, so L-shaped rooms work too.
 */
export function markedPlanes(corners, head, height) {
  let side = 0;
  return corners.slice(1).map((b, i) => {
    const a = corners[i];
    const length = flat(a, b);
    const nx = -(b[2] - a[2]) / length;
    const nz = (b[0] - a[0]) / length;
    side ||= Math.sign((head[0] - (a[0] + b[0]) / 2) * nx + (head[2] - (a[2] + b[2]) / 2) * nz) || 1;
    return {
      label: 'wall',
      normal: [side * nx + 0, 0, side * nz + 0],
      points: [[a[0], 0, a[2]], [b[0], 0, b[2]], [b[0], height, b[2]], [a[0], height, a[2]]],
    };
  });
}
