import { createPen } from '../../shared/canvas.js';
import { TAU } from '../../shared/math.js';

export const INK = '#1a1d45';

export const { shape, dot, poly, box } = createPen(INK);

/** Every sprite is drawn in a square cell of this size, centred on 0,0. */
export const CELL = 36;

function angryEyes(ctx, y, gap, radius) {
  for (const side of [-1, 1]) {
    dot(ctx, side * gap, y, radius, '#fff');
    dot(ctx, side * gap * 0.85, y + radius * 0.25, radius * 0.5, INK);
    shape(
      ctx,
      null,
      (c) => {
        c.moveTo(side * (gap - radius), y - radius * 0.35);
        c.lineTo(side * (gap + radius), y - radius * 1.35);
      },
      radius * 0.6,
    );
  }
}

// Colour code: cream = player, orange = enemy fire, yellow = lightning.
// Each drawing takes the animation frame, 0 or 1.
export const ART = {
  kite(ctx, frame) {
    const sway = frame ? 2.5 : -2.5;
    shape(
      ctx,
      null,
      (c) => {
        c.moveTo(0, -7);
        c.bezierCurveTo(sway, -10, -sway, -13, sway * 0.6, -16.5);
      },
      1.2,
      '#d9c6ff',
    );
    for (const [x, y] of [
      [sway * 0.25, -11],
      [sway * 0.4, -15],
    ]) {
      shape(ctx, '#ffd27a', poly(x - 2.4, y - 1.4, x, y, x - 2.4, y + 1.4));
      shape(ctx, '#ffd27a', poly(x + 2.4, y - 1.4, x, y, x + 2.4, y + 1.4));
    }
    shape(ctx, '#9b76e6', poly(0, -8, -9, 0, 0, 1));
    shape(ctx, '#c9b0fb', poly(0, 11, -9, 0, 0, 1));
    shape(ctx, '#6d49bd', poly(0, -8, 9, 0, 0, 1));
    shape(ctx, '#8a63d2', poly(0, 11, 9, 0, 0, 1));
    angryEyes(ctx, 1, 3.2, 2);
  },

  vane(ctx, frame) {
    shape(ctx, '#c98a12', box(-1.2, -11, 2.4, 17, 1));
    shape(ctx, '#f7c548', poly(0, 13, -6.5, 3, 0, 5));
    shape(ctx, '#d99a1c', poly(0, 13, 6.5, 3, 0, 5));
    shape(ctx, '#f7c548', poly(0, -6, -5.5, -13, 0, -10));
    shape(ctx, '#d99a1c', poly(0, -6, 5.5, -13, 0, -10));
    const span = frame ? 8.5 : 4.5;
    shape(ctx, '#fff0c2', box(-span, -2.6, span * 2, 2, 1));
    for (const side of [-1, 1]) {
      dot(ctx, side * span, -1.6, 1.8, '#e4577c');
    }
    dot(ctx, 0, -1.6, 2.6, INK);
    dot(ctx, 0, -1.6, 1.2, '#fff');
  },

  balloon(ctx, frame) {
    for (const side of [-1, 1]) {
      shape(
        ctx,
        null,
        (c) => {
          c.moveTo(side * 5, 4);
          c.lineTo(side * 2.4, 10);
        },
        0.9,
        '#d6f5ef',
      );
    }
    shape(ctx, '#a8623a', box(-3.4, 9.5, 6.8, 4.6, 1.3));
    shape(ctx, '#3fc1b0', (c) => {
      c.arc(0, -3, 9.5, Math.PI * 0.86, Math.PI * 0.14);
      c.quadraticCurveTo(0, 12, -8.6, 1);
    });
    shape(ctx, '#d6f5ef', (c) => {
      c.moveTo(0, -12.5);
      c.bezierCurveTo(-6, -9, -6, 1, -2, 6.4);
      c.lineTo(2, 6.4);
      c.bezierCurveTo(6, 1, 6, -9, 0, -12.5);
    });
    shape(ctx, '#1f8f86', (c) => {
      c.arc(0, -3, 9.5, -0.95, 0.44);
      c.bezierCurveTo(5, 5, 7.6, -5, 5.5, -10.7);
    });
    angryEyes(ctx, -4, 3.4, 2.1);
    shape(ctx, INK, (c) => c.ellipse(0, 1.4, 2.6, frame ? 1.9 : 0.9, 0, 0, TAU));
  },

  cloud(ctx, frame, hurt) {
    const lift = frame ? 0.7 : 0;
    const body = hurt ? '#ffe27a' : '#8fa1c6';
    const light = hurt ? '#fff6c8' : '#e6edf9';
    for (const [x, y, r] of [
      [-9, 2, 6],
      [9, 2, 6],
      [-4, -3, 7.5],
      [5, -2, 7],
      [0, 3, 7],
    ]) {
      dot(ctx, x, y - lift, r, body);
    }
    for (const [x, y, r] of [
      [-10, 0, 4.4],
      [-5, -5, 5.6],
      [4, -4.5, 5],
      [8.5, -0.5, 4],
    ]) {
      dot(ctx, x, y - lift, r, light);
    }
    angryEyes(ctx, 1 - lift, 4, 2.5);
    shape(
      ctx,
      null,
      (c) => {
        c.moveTo(-3, 7 - lift);
        c.quadraticCurveTo(0, 4.6 - lift, 3, 7 - lift);
      },
      1.3,
    );
  },

  puff(ctx) {
    for (const [x, y, r, fill] of [
      [-4, 1, 6, '#5d6ea0'],
      [4, 1, 6, '#5d6ea0'],
      [0, -2, 7, '#7384b4'],
      [-3, -3, 4, '#a9b8dc'],
    ]) {
      dot(ctx, x, y, r, fill);
    }
  },

  plane(ctx, frame) {
    shape(ctx, '#fff6e6', box(-14, -4, 28, 6.4, 3));
    shape(ctx, '#d8cdb8', box(0, -4, 14, 6.4, 3));
    for (const side of [-1, 1]) {
      shape(ctx, '#e4577c', box(side * 10.5 - 1.6, -4, 3.2, 6.4, 0.5));
    }
    shape(ctx, '#e4577c', box(-5.5, 9, 11, 3.6, 1.6));
    shape(ctx, '#fff6e6', (c) => {
      c.moveTo(0, -11);
      c.bezierCurveTo(4.6, -9, 3.8, 4, 1.6, 12);
      c.lineTo(-1.6, 12);
      c.bezierCurveTo(-3.8, 4, -4.6, -9, 0, -11);
    });
    shape(ctx, '#d8cdb8', (c) => {
      c.moveTo(0, -11);
      c.bezierCurveTo(4.6, -9, 3.8, 4, 1.6, 12);
      c.lineTo(0, 12);
    });
    shape(ctx, INK, (c) => c.ellipse(0, -2.4, 1.9, 3, 0, 0, TAU));
    dot(ctx, 0, -11.4, 1.7, '#e4577c');
    const span = frame ? 7 : 3.6;
    shape(ctx, '#ffffffb0', (c) => c.ellipse(0, -12.4, span, 1, 0, 0, TAU));
  },

  shot(ctx) {
    shape(ctx, '#fff6e6', box(-1.4, -5, 2.8, 10, 1.4));
    shape(ctx, '#ffffff', box(-0.6, -4, 1.2, 8, 0.6));
  },

  spark(ctx) {
    dot(ctx, 0, 0, 5, '#ff6a2b');
    dot(ctx, 0, 0, 2.5, '#fff0c2');
  },

  bolt(ctx) {
    shape(ctx, '#ffe14d', poly(2, -9, -5, 1.5, -0.6, 1.5, -2, 9, 5, -2, 0.8, -2), 1.2);
  },
};
