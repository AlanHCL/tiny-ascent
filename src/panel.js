// The look shared by every panel in the headset, matching the web page.
export const INK = '#eef4ff';
export const MUTED = '#b4c3de';
export const GOLD = '#ffc94a';
export const ICE = '#8fd8ff';
export const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

export function drawPanel(g, width, height, radius) {
  g.clearRect(0, 0, width, height);
  const fill = g.createLinearGradient(0, 0, 0, height);
  fill.addColorStop(0, 'rgba(30, 43, 74, 0.94)');
  fill.addColorStop(1, 'rgba(12, 18, 34, 0.94)');
  g.fillStyle = fill;
  g.beginPath();
  g.roundRect(3, 3, width - 6, height - 6, radius);
  g.fill();
  const edge = g.createLinearGradient(0, 0, 0, height);
  edge.addColorStop(0, 'rgba(143, 216, 255, 0.75)');
  edge.addColorStop(1, 'rgba(143, 216, 255, 0.15)');
  g.strokeStyle = edge;
  g.lineWidth = 4;
  g.stroke();
}

/** The little twin-peak mark. */
export function drawPeaks(g, x, y, size) {
  const shape = (points, colour) => {
    g.fillStyle = colour;
    g.beginPath();
    points.forEach(([px, py], i) => g[i ? 'lineTo' : 'moveTo'](x + px * size, y + py * size));
    g.fill();
  };
  shape([[-0.9, 0.5], [-0.35, -0.25], [0.2, 0.5]], '#6f86b0');
  shape([[-0.5, 0.5], [0.2, -0.55], [0.9, 0.5]], ICE);
  shape([[-0.02, -0.22], [0.2, -0.55], [0.42, -0.22], [0.28, -0.3], [0.18, -0.14], [0.08, -0.3]], '#fff');
}
