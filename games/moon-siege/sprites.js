import { createPen } from '../../shared/canvas.js';
import { TAU } from '../../shared/math.js';

export const INK = '#0a0f14';

export const { shape, dot, poly, box } = createPen(INK);

// Each sprite is drawn in a 32x32 cell centred on 0,0. White = player, orange = enemy fire.
export const ART = {
  sentinel(c, f) {
    // one-eyed diamond with two folding panels
    for (const s of [-1, 1]) {
      shape(
        c,
        s < 0 ? '#8d6be0' : '#6a48b8',
        f ? poly(s * 5, -2, s * 9, -7, s * 9, 4) : poly(s * 5, -1, s * 9, -1, s * 8, 6),
      );
    }
    shape(c, '#a98bf2', poly(0, -8, 6, 0, 0, 7, -6, 0));
    shape(c, '#7a58cf', poly(0, -8, 6, 0, 0, 7));
    dot(c, 0, -0.5, 3, INK);
    dot(c, f ? 0.8 : -0.8, -0.5, 1.5, '#fff');
  },
  capsule(c, f) {
    // upright capsule with a ring
    shape(c, '#2f9d6f', box(-4, -8, 8, 15, 4));
    shape(c, '#5fd6a0', box(-4, -8, 5, 15, 2.5));
    shape(c, null, (c) => c.ellipse(0, 1, 8, f ? 2.8 : 1.6, f ? 0.18 : -0.18, 0, TAU), 1.7, '#c9f5df');
    dot(c, 0, -3.5, 2, INK);
    dot(c, 0, -3.5, 1, '#fff');
    shape(c, f ? '#ffd27a' : '#2f9d6f', poly(-2, 7, 2, 7, 0, f ? 10 : 8.5));
  },
  driller(c, f) {
    // mining robot: two arms and a drill bit
    for (const s of [-1, 1]) {
      shape(
        c,
        null,
        (c) => {
          c.moveTo(s * 5, -3);
          c.lineTo(s * 8.5, f ? -6 : 0);
          c.lineTo(s * 8, f ? -1 : 5);
        },
        1.8,
        '#c98a1a',
      );
    }
    shape(c, '#f2b632', box(-6, -7, 12, 8, 2));
    shape(c, '#c98a1a', box(1, -7, 5, 8, 2));
    shape(c, INK, box(-4, -5.5, 8, 3, 1.5));
    dot(c, f ? 2 : -2, -4, 1, '#fff');
    shape(c, '#aab6c0', poly(-4, 1, 4, 1, 0, 8));
    shape(c, '#7d8a96', poly(f ? 0 : 1.5, 1, 4, 1, 0, 8));
  },
  guard(c, f) {
    // frame 1: the plate is gone
    shape(c, '#4a78a0', box(-7, -7, 14, 13, 3));
    shape(c, '#7fb0d8', box(-7, -7, 9, 13, 3));
    dot(c, 0, -1, 3.4, INK);
    dot(c, 0, -1, 1.7, f ? '#ff7a1f' : '#fff');
    if (!f) {
      shape(c, '#dfe9ff', poly(-9, 0, 9, 0, 7, 8, -7, 8));
      shape(c, '#a9b8c8', poly(0, 0, 9, 0, 7, 8, 0, 8));
    } else {
      shape(c, '#a9b8c8', poly(-7, 5, -3, 3, -4, 8));
      shape(c, '#a9b8c8', poly(7, 5, 3, 3, 4, 8));
    }
  },
  hopper(c, f) {
    for (const s of [-1, 1]) {
      shape(
        c,
        null,
        (c) => {
          c.moveTo(s * 4, 1);
          c.lineTo(s * 9, f ? 0 : -3);
          c.lineTo(s * (f ? 7 : 9), f ? 9 : 6);
        },
        2,
        '#b8503a',
      );
    }
    shape(c, '#ff8f70', poly(0, -8, -7, -3, -5, 4, 0, 6, 5, 4, 7, -3));
    shape(c, '#c95c42', poly(0, -8, 7, -3, 5, 4, 0, 6));
    dot(c, -2.4, -2, 1.9, '#fff');
    dot(c, 2.4, -2, 1.9, '#fff');
    dot(c, -2.4, -1.4, 0.9, INK);
    dot(c, 2.4, -1.4, 0.9, INK);
  },
  rover(c) {
    // the player
    shape(c, '#cfd8de', box(-1.6, -13, 3.2, 9, 1));
    shape(c, '#2fb5c4', (c) => c.rect(-1.6, -13, 3.2, 2));
    shape(c, '#f4f8fa', (c) => {
      c.arc(0, -1, 6, Math.PI, 0);
    });
    shape(c, '#aeb9c2', (c) => {
      c.arc(0, -1, 6, -1.4, 0);
      c.lineTo(1, -1);
    });
    shape(c, '#f4f8fa', box(-10, -1, 20, 6, 2));
    shape(c, '#aeb9c2', box(-10, 2, 20, 3, 1.5));
    shape(c, '#2fb5c4', (c) => c.rect(-6, 0, 12, 1.5));
    for (const x of [-7.5, 0, 7.5]) {
      dot(c, x, 6, 2.8, '#59656f');
      dot(c, x, 6, 1.1, '#f4f8fa');
    }
  },
  courier(c, f) {
    // delivery rocket that crosses the top
    shape(c, f ? '#fff0c2' : '#ff8a3c', poly(-11, -2.5, f ? -16 : -14, 0, -11, 2.5));
    shape(c, '#b8335c', poly(-10, -2, -13, -7, -5, -4));
    shape(c, '#b8335c', poly(-10, 2, -13, 7, -5, 4));
    shape(c, '#f0638b', (c) => {
      c.moveTo(12, 0);
      c.quadraticCurveTo(6, -5, -11, -4);
      c.lineTo(-11, 4);
      c.quadraticCurveTo(6, 5, 12, 0);
    });
    shape(c, '#b8335c', (c) => {
      c.moveTo(12, 0);
      c.quadraticCurveTo(6, 5, -11, 4);
      c.lineTo(-11, 1);
    });
    dot(c, 4, -0.5, 1.9, '#fff');
    shape(c, '#fff', box(-6, -2, 5, 3.5, 0.8));
  },
  bolt(c) {
    shape(c, '#6fe3f2', box(-1.4, -6, 2.8, 12, 1.4));
    shape(c, '#fff', box(-0.6, -5, 1.2, 10, 0.6));
  },
  bomb(c) {
    dot(c, 0, 0, 3.9, '#ff7a1f');
    dot(c, 0, 0, 2, '#fff0c2');
  },
  battery(c) {
    dot(c, 0, 0, 8, '#6fe3f2');
    dot(c, 0, 0, 6.5, INK);
    shape(c, '#6fe3f2', box(-2.5, -3.5, 5, 8, 1));
    shape(c, '#fff', (c) => c.rect(-1, -4.8, 2, 1.3));
  },
};
