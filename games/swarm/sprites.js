import { createPen } from '../../shared/canvas.js';

export const INK = '#0c0a24';
export const CELL = 38;

export const { shape, dot, poly, box } = createPen(INK);

/** Mirrors a flat list of points around the vertical axis. */
const mirrored = (points) => points.map((value, i) => (i % 2 ? value : -value));

/** A facet on each side: the left one catches the light. */
function facets(ctx, light, dark, points) {
  shape(ctx, light, poly(...points));
  shape(ctx, dark, poly(...mirrored(points)));
}

function core(ctx, y, radius) {
  dot(ctx, 0, y, radius, INK);
  dot(ctx, 0, y, radius * 0.55, '#fff');
}

// Colour code: cream and yellow = player, orange = enemy fire.
export const ART = {
  sliver(ctx, frame) {
    const spread = frame ? 2 : 0;
    facets(ctx, '#ff9fc4', '#c93d7c', [-3, -3, -10 - spread, -10, -8 - spread, 2, -3, 6]);
    facets(ctx, '#ffd3e4', '#f0609c', [0, -10, -5, 0, 0, 13]);
    core(ctx, 0, 2.6);
  },
  drill(ctx, frame) {
    const turn = frame ? 2.4 : 0;
    facets(ctx, '#8fe9ff', '#2389c9', [0, -11, -8, -8, -6, 1, 0, 14]);
    for (const y of [-5, 0]) {
      shape(ctx, null, (c) => (c.moveTo(-6.5, y + turn), c.lineTo(6.5, y + 3 + turn)), 1.6, '#e6fbff');
    }
    core(ctx, -7, 2.4);
  },
  prism(ctx, frame) {
    const lift = frame ? 1 : 0;
    facets(ctx, '#c4ffb8', '#35a86b', [0, -12, -11, -3, -7, 9, 0, 12]);
    facets(ctx, '#eaffe2', '#7fe08f', [0, -7, -6, -1, 0, 6]);
    core(ctx, -0.5 - lift, 2.8);
  },
  seed(ctx, frame) {
    const swell = frame ? 1 : 0;
    facets(ctx, '#ffd27a', '#c7793a', [0, -10 - swell, -9 - swell, -5, -9 - swell, 5, 0, 11 + swell]);
    for (const side of [-1, 1]) {
      shape(ctx, '#ff9fc4', poly(side * 2, -5, side * 6, 0, side * 2, 6));
    }
    shape(ctx, null, (c) => (c.moveTo(0, -10), c.lineTo(0, 11)), 1.6, '#fff0c2');
  },
  mirror(ctx, frame) {
    // frame 1: shutter closed, shots bounce back
    facets(ctx, '#a9b8e8', '#6276b8', [0, -11, -11, -4, -8, 9, 0, 11]);
    if (frame) {
      facets(ctx, '#ffffff', '#dfe9ff', [0, -6, -9, 0, -7, 8, 0, 10]);
      shape(ctx, null, (c) => (c.moveTo(-6, 3), c.lineTo(-1, -3)), 1.6, '#a9b8e8');
    } else {
      dot(ctx, 0, 2, 5, INK);
      dot(ctx, 0, 2, 3, '#ffd84a');
    }
  },
  geode(ctx, frame) {
    facets(ctx, '#7d7796', '#4d4868', [0, -14, -9, -12, -15, -3, -12, 9, -3, 14, 0, 13]);
    facets(ctx, '#d6c2ff', '#8a5df0', [0, -9, -7, -5, -8, 4, 0, 9]);
    facets(ctx, '#f4ecff', '#b794ff', [0, -5, -4, 0, 0, frame ? 6 : 5]);
    core(ctx, 0, 2.8);
  },
  shield(ctx) {
    facets(ctx, '#7d7796', '#4d4868', [0, -9, -7, -4, -6, 6, 0, 9]);
    facets(ctx, '#d6c2ff', '#8a5df0', [0, -5, -3, 0, 0, 5]);
  },
  lantern(ctx, frame) {
    shape(ctx, frame ? '#fff' : '#ffb02e', poly(-3, 11, 0, frame ? 18 : 15, 3, 11));
    facets(ctx, '#ffd84a', '#d99a1c', [-4, -2, -14, 7, -13, 12, -4, 9]);
    facets(ctx, '#fffaf0', '#cfc9da', [0, -15, -5, -4, -5, 10, 0, 13]);
    facets(ctx, '#ffd84a', '#ffb02e', [0, -8, -2.6, -3, 0, 3]);
  },
  shot(ctx) {
    shape(ctx, '#ffd84a', box(-1.7, -6, 3.4, 12, 1.7));
    shape(ctx, '#fff', box(-0.7, -5, 1.4, 9, 0.7));
  },
  spark(ctx) {
    dot(ctx, 0, 0, 4.8, '#ff6a2b');
    dot(ctx, 0, 0, 2.3, '#fff0c2');
  },
  chime(ctx) {
    facets(ctx, '#fff', '#c9b0fb', [0, -8, -4, 0, 0, 8]);
  },
};
