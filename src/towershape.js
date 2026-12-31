// Where things go on a tower. The game plays on a flat strip; this folds it round a
// tapering column. No rendering here, so it can be tested in Node.

const REF_RADIUS = 0.45; // distances round the tower are true at this radius
const BASE = 0.55;
const TOP = 0.34;
export const TOWER_HEIGHT = 1.8;

/** A strip that goes round the point (x, z), with its start turned towards `viewer`. */
export function towerStrip([x, , z], viewer, startX = 0.2) {
  const width = Math.PI * 2 * REF_RADIUS;
  const facing = Math.atan2(viewer[0] - x, viewer[2] - z);
  const tower = { center: [x, 0, z], angle0: facing - (startX / width) * Math.PI * 2, width, height: TOWER_HEIGHT };
  // One stand-in "wall" facing the viewer, for code that asks about walls.
  const normal = [Math.sin(facing), 0, Math.cos(facing)];
  const right = [normal[2], 0, -normal[0]];
  const origin = [x + normal[0] * BASE - right[0] * BASE, 0, z + normal[2] * BASE - right[2] * BASE];
  const frame = { origin, right, normal, width: BASE * 2, height: TOWER_HEIGHT };
  return { frames: [frame], starts: [0], width, height: TOWER_HEIGHT, seams: [], tower };
}

export const towerAngle = (tower, x) => tower.angle0 + (x / tower.width) * Math.PI * 2;
export const towerRadius = (tower, y) => BASE + (TOP - BASE) * Math.max(0, Math.min(1, y / tower.height));

/** Where a strip position is in the room; `depth` is the distance out from the rock. */
export function towerLocate(tower, x, y, depth) {
  const angle = towerAngle(tower, x);
  const radius = towerRadius(tower, y) + depth;
  const [cx, , cz] = tower.center;
  return { wall: 0, position: [cx + Math.sin(angle) * radius, y, cz + Math.cos(angle) * radius], yaw: angle };
}

