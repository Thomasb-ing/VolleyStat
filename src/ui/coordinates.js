export const unitsPerMeter = 100;
export const courtWidth = 9 * unitsPerMeter;
export const netY = 9 * unitsPerMeter;

/**
 * @typedef {{x: number, y: number}} Position
 * @param {Position} position Metres from the left sideline and the net.
 * @param {'home'|'away'} [side] Both halves use the viewer's left edge.
 * @returns {Position} SVG units in the fixed court viewBox.
 */
export function toSvg({ x, y }, side = 'home') {
  return { x: x * unitsPerMeter, y: netY + (side === 'home' ? y : -y) * unitsPerMeter };
}

/** Inverse projection for a pointer in SVG space, clamped to our half. @returns {Position} */
export function fromSvg({ x, y }) {
  const metres = value => Math.max(0, Math.min(9, Math.round(value) / unitsPerMeter));
  return { x: metres(x), y: metres(y - netY) };
}

/** Invert the live SVG transform (including the viewBox margins and CSS scaling).
 * @param {SVGSVGElement} svg @param {{clientX:number,clientY:number}} event */
export function screenToCourt(svg, event) {
  const { a, b, c, d, e, f } = svg.getScreenCTM().inverse();
  const local = { x: a * event.clientX + c * event.clientY + e, y: b * event.clientX + d * event.clientY + f };
  const metres = n => Math.round(n * 100) / (unitsPerMeter * 100);
  return { side: local.y < netY ? 'away' : 'home', x: metres(local.x), y: metres(Math.abs(local.y - netY)) };
}

/** Resolve collisions in display space only. Candidate edges are the free sides of
 * previously placed boxes. Keep the nearest available target to each tactical anchor.
 * @param {Position[]} points SVG anchors @param {number} scale CSS pixels per SVG unit */
export function layoutTargets(points, scale) {
  const size = Math.max(1, 44 / (210 * scale));
  const width = 224 * size;
  const height = 265 * size;
  const placed = [];
  for (const point of points) {
    const xs = [point.x], ys = [Math.min(point.y, 1862 - 157 * size)];
    for (const item of placed) {
      xs.push(item.x - width, item.x + width);
      ys.push(item.y - height, item.y + height);
    }
    let best;
    let distance = Infinity;
    for (const x of xs) for (const y of ys) {
      if (x < -5 || x > 905 || y < 800 || y > 1862 - 157 * size) continue;
      if (placed.some(p => Math.abs(x - p.x) < width - .01 && Math.abs(y - p.y) < height - .01)) continue;
      const score = Math.hypot(x - point.x, y - point.y);
      if (score < distance) {
        best = { x, y };
        distance = score;
      }
    }
    placed.push({ ...(best ?? point), size });
  }
  return placed;
}
