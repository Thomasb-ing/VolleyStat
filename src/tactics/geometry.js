export function validPoint(point) {
  return [point?.x, point?.y].every(value => Number.isFinite(value) && value >= 0 && value <= 9);
}

export function validPolygon(points) {
  if (!Array.isArray(points) || points.length < 3 || !points.every(validPoint)) return false;
  const area = points.reduce((sum, p, i) => {
    const next = points[(i + 1) % points.length];
    return sum + p.x * next.y - p.y * next.x;
  }, 0);
  return Math.abs(area) > 1e-8;
}

