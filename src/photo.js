// Straightens a photo of a wall: the four corners marked on it become a flat rectangle.

/** A function taking (u, v) in the unit square to a point inside the quad TL, TR, BR, BL. */
export function quadMapper([p0, p1, p2, p3]) {
  const dx1 = p1[0] - p2[0];
  const dx2 = p3[0] - p2[0];
  const dy1 = p1[1] - p2[1];
  const dy2 = p3[1] - p2[1];
  const sx = p0[0] - p1[0] + p2[0] - p3[0];
  const sy = p0[1] - p1[1] + p2[1] - p3[1];
  const den = dx1 * dy2 - dx2 * dy1;
  const g = den ? (sx * dy2 - dx2 * sy) / den : 0;
  const h = den ? (dx1 * sy - sx * dy1) / den : 0;
  const a = p1[0] - p0[0] + g * p1[0];
  const b = p3[0] - p0[0] + h * p3[0];
  const d = p1[1] - p0[1] + g * p1[1];
  const e = p3[1] - p0[1] + h * p3[1];
  return (u, v) => {
    const w = g * u + h * v + 1;
    return [(a * u + b * v + p0[0]) / w, (d * u + e * v + p0[1]) / w];
  };
}

/** `source` and `target` are ImageData-like; corners are in source pixels. */
export function straighten(source, corners, target) {
  const map = quadMapper(corners);
  for (let y = 0; y < target.height; y++) {
    for (let x = 0; x < target.width; x++) {
      const [sx, sy] = map((x + 0.5) / target.width, (y + 0.5) / target.height);
      const ix = Math.max(0, Math.min(source.width - 1, Math.floor(sx)));
      const iy = Math.max(0, Math.min(source.height - 1, Math.floor(sy)));
      const from = (iy * source.width + ix) * 4;
      const to = (y * target.width + x) * 4;
      for (let c = 0; c < 4; c++) target.data[to + c] = source.data[from + c];
    }
  }
  return target;
}
