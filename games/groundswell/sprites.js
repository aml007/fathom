import { createPen } from '../../shared/canvas.js';
import { TAU } from '../../shared/math.js';

export const INK = '#0c2236';

export const { shape, dot, poly, box } = createPen(INK);

// Each sprite is drawn in a 56x56 cell centred on 0,0, facing right.
// Colour code: yellow = your charges, red = anything that hurts you.
export const prop = (c, x, f) => shape(c, '#f3ead2', (c) => c.ellipse(x, 0, 1.2, f ? 5 : 2.5, 0, 0, TAU));

export const ART = {
  patrol(c, f) {
    prop(c, -17, f);
    shape(c, '#a9cfc6', poly(-15, -1, -19, -7, -12, -4));
    shape(c, '#a9cfc6', box(-4, -10, 9, 7, 2.5));
    shape(c, '#a9cfc6', (c) => {
      c.rect(1, -14, 1.5, 5);
      c.rect(1, -14, 4, 1.5);
    });
    shape(c, '#e4f5ee', (c) => c.ellipse(0, 0, 16, 6, 0, 0, TAU));
    shape(c, '#a9cfc6', (c) => {
      c.ellipse(0, 0, 16, 6, 0, 0, Math.PI);
      c.quadraticCurveTo(0, 3, 16, 0);
    });
    for (const x of [-5, 1, 7]) {
      dot(c, x, -1, 1.5, INK);
    }
  },
  freighter(c, f) {
    prop(c, -26, f);
    shape(c, '#5d9a6b', box(-19, -12, 9, 8, 2));
    shape(c, '#8fd09a', box(-25, -6, 50, 13, 6.5));
    shape(c, '#5d9a6b', (c) => {
      c.roundRect(-25, 1, 50, 6, [0, 0, 6, 6]);
    });
    for (const x of [-4, 8]) {
      shape(c, '#5d9a6b', box(x, -10, 10, 5, 1.5));
    }
    for (const x of [-14, -5, 4, 13]) {
      shape(c, '#dff5df', box(x, -3, 4, 3, 1));
    }
    dot(c, 21, -1, 1.6, '#fff');
  },
  dart(c, f) {
    prop(c, -15, f);
    shape(c, '#a8407c', poly(-12, 0, -16, -8, -5, -4));
    shape(c, '#a8407c', poly(-12, 0, -16, 8, -5, 4));
    shape(c, '#ee86bd', (c) => {
      c.moveTo(17, 0);
      c.quadraticCurveTo(6, -7, -13, -3);
      c.lineTo(-13, 3);
      c.quadraticCurveTo(6, 7, 17, 0);
    });
    shape(c, '#a8407c', (c) => {
      c.moveTo(17, 0);
      c.quadraticCurveTo(6, 7, -13, 3);
      c.lineTo(-13, 1);
    });
    shape(c, INK, (c) => c.ellipse(6, -1.5, 3.5, 1.8, 0, 0, TAU));
    shape(c, '#a8407c', box(-3, -7, 6, 4, 1.5));
  },
  dodger(c, f) {
    prop(c, -14, f);
    shape(c, '#c98f12', poly(-10, -3, -17, -11, -4, -6));
    shape(c, '#c98f12', poly(-10, 3, -17, 11, -4, 6));
    shape(c, '#ffb74a', (c) => c.ellipse(1, 0, 14, 7, 0, 0, TAU));
    shape(c, '#c98f12', (c) => {
      c.ellipse(1, 0, 14, 7, 0, 0, Math.PI);
      c.quadraticCurveTo(0, 3, 15, 0);
    });
    dot(c, 8, -1.5, 4, '#fff6dd');
    dot(c, 9.5, -1, 2, INK);
    // Ears: it listens to what falls
    shape(c, null, (c) => c.arc(-1, -9, 4, Math.PI, 0), 1.6, '#fff6dd');
    dot(c, -1, -8, 1.4, '#fff6dd');
  },
  carrier(c, f) {
    prop(c, -26, f);
    shape(c, '#4f6fb0', box(-14, -15, 13, 8, 2.5));
    shape(c, '#8fb0ee', box(-25, -9, 50, 19, 9));
    shape(c, '#4f6fb0', (c) => {
      c.roundRect(-25, 1, 50, 9, [0, 0, 9, 9]);
    });
    shape(c, INK, box(-3, -4, 21, 8, 4));
    shape(c, '#ee86bd', poly(16, 0, 6, -3, 0, -2, 0, 2, 6, 3));
    for (const x of [-18, -11]) {
      dot(c, x, -2, 1.8, '#fff');
    }
  },
  boat(c) {
    // the player: waterline at y=0
    shape(c, '#f3ead2', box(-9, -15, 15, 9, 1.5));
    shape(c, '#cdbf9d', box(1, -15, 5, 9, 1.5));
    shape(c, '#e8553b', box(-4, -23, 6, 9, 1));
    shape(c, INK, (c) => c.rect(-4, -23, 6, 2.5));
    for (const x of [-6.5, -1.5]) {
      shape(c, '#4d8fb5', box(x, -13, 3.5, 3, 0.8));
    }
    shape(c, INK, (c) => {
      c.rect(10, -19, 1.2, 13);
      c.rect(8, -17, 5, 1);
    });
    dot(c, -15, -8.5, 2.6, '#ffd23f');
    dot(c, -20, -8, 2.3, '#ffd23f');
    shape(c, '#e8553b', poly(-25, -6, 26, -7, 20, 4, -21, 4));
    shape(c, '#f3ead2', poly(-25, -6, 26, -7, 24.5, -4, -24.3, -3.5));
    shape(c, '#b23a26', poly(-22, 1, 21.5, 1, 20, 4, -21, 4));
  },
  charge(c, f) {
    c.save();
    c.rotate(f ? 0.35 : -0.35);
    shape(c, '#ffd23f', box(-3.5, -5, 7, 10, 1.8));
    shape(c, '#c98f12', box(0.8, -5, 2.7, 10, 1.8));
    shape(c, INK, (c) => c.rect(-3.5, -1.2, 7, 2.4));
    c.restore();
  },
  mine(c, f) {
    for (let i = 0; i < 8; i++) {
      const a = (i * TAU) / 8;
      shape(
        c,
        null,
        (c) => {
          c.moveTo(0, 0);
          c.lineTo(Math.cos(a) * 8, Math.sin(a) * 8);
        },
        1.8,
        '#8f1f2a',
      );
    }
    dot(c, 0, 0, 5.6, '#e63946');
    dot(c, 1.2, 1.2, 4, '#b82734');
    dot(c, -0.5, -0.5, 2, f ? '#fff' : '#ffb3a8');
  },
  torpedo(c, f) {
    shape(c, '#e63946', (c) => {
      c.moveTo(0, -9);
      c.quadraticCurveTo(3.2, -6, 3, 6);
      c.lineTo(-3, 6);
      c.quadraticCurveTo(-3.2, -6, 0, -9);
    });
    shape(c, '#ffb3a8', (c) => c.rect(-3, -1, 6, 1.8));
    shape(c, f ? '#fff' : '#ffd9d2', poly(-2, 6, 0, f ? 13 : 10, 2, 6));
  },
  buoy(c) {
    dot(c, 0, 0, 9, '#f3ead2');
    for (const a of [0, 2]) {
      shape(c, '#ffd23f', (c) => {
        c.arc(0, 0, 9, a * 1.571, a * 1.571 + 1.571);
        c.lineTo(0, 0);
      });
    }
    dot(c, 0, 0, 5, INK);
    shape(c, '#ffd23f', box(-3.5, -2.7, 2.8, 5.4, 1));
    shape(c, '#ffd23f', box(0.7, -2.7, 2.8, 5.4, 1));
  },
};
