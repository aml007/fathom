import { createPen } from '../../shared/canvas.js';
import { TAU } from '../../shared/math.js';

export const INK = '#14070b';
export const CELL = 44;

export const { shape, dot, poly, box } = createPen(INK);

const bothSides = (paint) => [-1, 1].forEach(paint);

// Colour code: white and teal = player, steel and red = fleet, yellow = enemy fire.
export const ART = {
  fighter(ctx, frame) {
    bothSides((side) => {
      shape(ctx, frame ? '#e8fffb' : '#5fe0d0', poly(side * 6 - 2, 13, side * 6, frame ? 21 : 17, side * 6 + 2, 13));
      shape(ctx, side < 0 ? '#5fe0d0' : '#2f9d97', poly(side * 3, -3, side * 19, 6, side * 19, 11, side * 3, 9));
      shape(ctx, side < 0 ? '#f4fbff' : '#b7c6d0', box(side * 6 - 2.4, -4, 4.8, 18, 2));
      shape(ctx, '#f4fbff', box(side * 18 - 1.2, -1, 2.4, 13, 1.2));
    });
    shape(ctx, '#f4fbff', poly(0, -18, -4, -5, -3, 10, 0, 12));
    shape(ctx, '#b7c6d0', poly(0, -18, 4, -5, 3, 10, 0, 12));
    shape(ctx, '#17405a', (c) => c.ellipse(0, -5, 2, 4.4, 0, 0, TAU));
  },
  dart(ctx, frame) {
    shape(ctx, '#c7ced8', poly(0, 13, -4, -3, -12, -9, -3, -7, 0, -10));
    shape(ctx, '#7f8a9c', poly(0, 13, 4, -3, 12, -9, 3, -7, 0, -10));
    shape(ctx, '#e8453c', poly(0, 7, -2.4, -2, 2.4, -2));
    shape(ctx, frame ? '#ffd84a' : '#ff8a3c', poly(-2, -9, 0, frame ? -15 : -12, 2, -9));
  },
  hunter(ctx, frame) {
    bothSides((side) => {
      shape(
        ctx,
        side < 0 ? '#8d99ab' : '#5b667a',
        poly(side * 3, -8, side * 16, -11, side * 18, 6, side * 11, 1, side * 3, 6),
      );
      shape(ctx, '#e8453c', poly(side * 13, -10.4, side * 16, -11, side * 17.4, 1, side * 14, -1.4));
      shape(ctx, frame ? '#ffd84a' : '#ff8a3c', poly(side * 6 - 2, -9, side * 6, frame ? -16 : -13, side * 6 + 2, -9));
    });
    shape(ctx, '#d7dde6', poly(0, 15, -5, 0, -4, -11, 0, -12));
    shape(ctx, '#98a3b5', poly(0, 15, 5, 0, 4, -11, 0, -12));
    dot(ctx, 0, 1, 2.8, '#e8453c');
  },
  harpoon(ctx, frame) {
    bothSides((side) => {
      shape(ctx, side < 0 ? '#7fb0d8' : '#4a78a0', poly(side * 4, -9, side * 15, -13, side * 12, 2, side * 4, 7));
      shape(ctx, '#d7dde6', box(side * 13 - 1.3, -4, 2.6, 13, 1.2));
    });
    shape(ctx, '#5b8ab8', box(-5, -12, 10, 19, 4));
    shape(ctx, '#d7dde6', poly(-2, 6, 2, 6, 2, 13, 5, 13, 0, 20, -5, 13, -2, 13));
    dot(ctx, 0, -4, 3.4, INK);
    dot(ctx, 0, -4, frame ? 2.4 : 1.4, '#ffd84a');
  },
  shield(ctx, frame) {
    // frame 1: plate open
    bothSides((side) => {
      shape(ctx, side < 0 ? '#8d99ab' : '#5b667a', poly(side * 2, -14, side * 14, -9, side * 12, 4, side * 2, 6));
      const reach = frame ? 8 : 0;
      shape(
        ctx,
        side < 0 ? '#f06a5c' : '#a32f24',
        poly(side * reach, 1, side * (14 + reach * 0.5), -3, side * (13 + reach * 0.5), 9, side * reach, 15),
      );
    });
    if (frame) {
      dot(ctx, 0, 5, 6, INK);
      dot(ctx, 0, 5, 4, '#ffd84a');
    }
    dot(ctx, 0, -7, 2.4, '#ffd84a');
  },
  mine(ctx, frame) {
    for (let i = 0; i < 8; i++) {
      const angle = (i * TAU) / 8;
      const [x, y] = [Math.cos(angle), Math.sin(angle)];
      shape(ctx, null, (c) => (c.moveTo(x * 9, y * 9), c.lineTo(x * 14, y * 14)), 3, '#8d99ab');
    }
    dot(ctx, 0, 0, 11, '#5b667a');
    dot(ctx, -1.6, -1.6, 8, '#8d99ab');
    dot(ctx, 0, 0, 5.4, INK);
    dot(ctx, 0, 0, frame ? 4 : 2.6, '#ffd84a');
  },
  turret(ctx) {
    dot(ctx, 0, 0, 11, INK);
    shape(ctx, '#c7ced8', poly(-9, -4, -4, -9, 4, -9, 9, -4, 9, 4, 4, 9, -4, 9, -9, 4));
    bothSides((side) => shape(ctx, '#5b667a', box(side * 3.2 - 1.5, 2, 3, 14, 1)));
    dot(ctx, 0, 0, 4.6, '#e8453c');
    dot(ctx, -1, -1, 1.7, '#ffd0c4');
  },
  wreck(ctx, frame) {
    dot(ctx, 0, 0, 9.5, '#14070b');
    dot(ctx, 1, 1, 5, frame ? '#ff8a3c' : '#c9432a');
    dot(ctx, 1, 1, 2.4, '#ffd84a');
  },
  bullet(ctx) {
    dot(ctx, 0, 0, 4.8, '#ff8a1e');
    dot(ctx, 0, 0, 2.6, '#fff6c2');
  },
  shot(ctx) {
    shape(ctx, '#5fe0d0', box(-1.9, -7, 3.8, 14, 1.9));
    shape(ctx, '#ffffff', box(-0.8, -6, 1.6, 11, 0.8));
  },
  cell(ctx) {
    dot(ctx, 0, 0, 7, '#0f3a40');
    shape(ctx, '#5fe0d0', poly(1.4, -5.4, -3.6, 1, -0.4, 1, -1.4, 5.4, 3.6, -1, 0.4, -1));
  },
};
