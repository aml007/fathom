import { clamp } from './math.js';

const STEPS_PER_SEGMENT = 14;

function catmullRom(a, b, c, d, t) {
  return 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
}

/**
 * Joins a few [x, y] points with a smooth curve and measures it by distance,
 * so that anything following the route moves at a constant speed.
 */
export function createRoute(points) {
  const samples = [];
  let length = 0;

  function add(x, y) {
    const previous = samples.at(-1);
    if (previous) {
      length += Math.hypot(x - previous.x, y - previous.y);
    }
    samples.push({ x, y, distance: length });
  }

  for (let i = 0; i < points.length - 1; i++) {
    const before = points[i - 1] ?? points[i];
    const after = points[i + 2] ?? points[i + 1];
    for (let step = 0; step < STEPS_PER_SEGMENT; step++) {
      const t = step / STEPS_PER_SEGMENT;
      const at = (axis) => catmullRom(before[axis], points[i][axis], points[i + 1][axis], after[axis], t);
      add(at(0), at(1));
    }
  }
  add(...points.at(-1));
  return { samples, length };
}

/** Returns the [x, y] position after travelling a given distance. */
export function pointAlong({ samples }, distance) {
  let low = 1;
  let high = samples.length - 1;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (samples[middle].distance < distance) {
      low = middle + 1;
    } else {
      high = middle;
    }
  }
  const from = samples[low - 1];
  const to = samples[low];
  const progress = clamp((distance - from.distance) / (to.distance - from.distance || 1), 0, 1);
  return [from.x + (to.x - from.x) * progress, from.y + (to.y - from.y) * progress];
}
