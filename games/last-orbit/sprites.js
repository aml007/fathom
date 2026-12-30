import { createPen } from '../../shared/canvas.js';
import '../../shared/math.js';

export const INK = '#090b0f';

export const { shape, dot, poly, box } = createPen(INK);

// Each ship is drawn in a 40x40 cell centred on 0,0.
export const SIZE = [0, 0.5, 0.72, 1];

// crystal scale by size
export const ART = {
  fighter(c, f) {
    // red: points down
    shape(c, f ? '#ffd27a' : '#ff8a3c', poly(-2.5, -8, 0, f ? -14 : -12, 2.5, -8));
    shape(c, '#a3201d', poly(-3, -5, -11, -9, -9, 1, -12, 8, -3, 4));
    shape(c, '#a3201d', poly(3, -5, 11, -9, 9, 1, 12, 8, 3, 4));
    shape(c, '#e23a2e', poly(-3, -5, -11, -9, -7, 0));
    shape(c, '#e23a2e', poly(3, -5, 11, -9, 7, 0));
    shape(c, '#f05a4a', poly(-4, -8, 4, -8, 4.5, 3, 0, 12, -4.5, 3));
    shape(c, '#c22d25', poly(0, -8, 4, -8, 4.5, 3, 0, 12));
    shape(c, '#ffe9d6', poly(-1.8, -2, 1.8, -2, 1.2, 4, -1.2, 4));
  },
  probe(c, f) {
    // yellow: sphere with fins
    for (const a of [-2.1, 0, 2.1]) {
      c.save();
      c.rotate(a);
      shape(c, '#a87508', poly(-2.5, -6, 0, -13, 2.5, -6));
      c.restore();
    }
    dot(c, 0, 0, 8, '#f5b21a');
    shape(c, '#c98a0c', (c) => {
      c.arc(0, 0, 8, -1, 2.2);
      c.quadraticCurveTo(5, 1, 4.3, -6.7);
    });
    shape(c, INK, (c) => c.roundRect(-5.5, -2, 11, 4.5, 2.2));
    dot(c, f ? 3 : -3, 0.2, 1.7, '#ff5a3c');
  },
  lancer(c, f) {
    // steel blue: a long barrel between two vanes
    for (const side of [-1, 1]) {
      shape(c, side < 0 ? '#7f9fe8' : '#4a68b8', poly(side * 3, -7, side * 12, -11, side * 9, 3, side * 3, 5));
      shape(c, '#c9d6ff', poly(side * 12, -11, side * 9, 3, side * 13, 6));
    }
    shape(c, '#5a78cc', box(-4, -10, 8, 15, 3));
    shape(c, '#c9d6ff', box(-2, 3, 4, 11, 1));
    dot(c, 0, -3, 3.2, INK);
    dot(c, 0, -3, f ? 2.2 : 1.4, '#ff8a3c');
  },
  ram(c, f) {
    // violet: a blunt wedge that drops
    shape(c, f ? '#ffd27a' : '#ff8a3c', poly(-4, -9, 0, f ? -16 : -13, 4, -9));
    shape(c, '#8a5bd6', poly(-11, -8, -4, -10, 0, 13, -7, 5));
    shape(c, '#6238a8', poly(11, -8, 4, -10, 0, 13, 7, 5));
    shape(c, '#d9c6ff', poly(-4, -6, 4, -6, 0, 6));
    dot(c, 0, -3, 2, INK);
  },
  crystal(c, f, n = 3) {
    // turquoise: living rock that splits
    const z = SIZE[n];
    c.save();
    c.scale(z, z);
    shape(c, '#1f8f8a', poly(-4, -15, 7, -13, 14, -3, 11, 9, 1, 15, -11, 10, -14, -2));
    shape(c, '#46c9bd', poly(-4, -15, 2, -6, -7, 1, -14, -2));
    shape(c, '#7fe8d8', poly(-4, -15, 7, -13, 2, -6));
    shape(c, '#2faea5', poly(-14, -2, -7, 1, -5, 8, -11, 10));
    shape(c, '#176f6d', poly(7, -13, 14, -3, 7, 2, 2, -6));
    shape(c, '#125957', poly(14, -3, 11, 9, 1, 15, 7, 2));
    dot(c, 0, 1, 5.5, INK);
    dot(c, 0, 1, f ? 3.6 : 3, '#eafff9');
    c.restore();
  },
  ship(c, f) {
    // white: the player
    for (const x of [-5, 5]) {
      shape(c, f ? '#ffd27a' : '#ff8a3c', poly(x - 1.6, 9, x, f ? 16 : 13.5, x + 1.6, 9));
    }
    shape(c, '#aeb9c2', poly(-3, -2, -13, 7, -13, 10, -3, 8));
    shape(c, '#8d99a3', poly(3, -2, 13, 7, 13, 10, 3, 8));
    shape(c, '#2f7fe0', poly(-13, 2, -11, 2, -11, 10, -13, 10));
    shape(c, '#2f7fe0', poly(11, 2, 13, 2, 13, 10, 11, 10));
    shape(c, '#f4f8fa', poly(0, -15, 4.5, 0, 4, 10, -4, 10, -4.5, 0));
    shape(c, '#cfd8de', poly(0, -15, 4.5, 0, 4, 10, 0, 10));
    shape(c, '#2f7fe0', poly(0, -7, 2.2, -1, 0, 3, -2.2, -1));
  },
  laser(c) {
    shape(c, '#6fd3f2', (c) => c.roundRect(-1.6, -6, 3.2, 12, 1.6));
    shape(c, '#fff', (c) => c.roundRect(-0.7, -5, 1.4, 10, 0.7));
  },
  orb(c) {
    dot(c, 0, 0, 4.6, '#ff7a1f');
    dot(c, 0, 0, 2.5, '#fff0c2');
  },
  cell(c) {
    dot(c, 0, 0, 9.5, '#6fd3f2');
    dot(c, 0, 0, 7.8, INK);
    shape(c, '#f4f8fa', poly(1.5, -6, -4, 1, -0.5, 1, -1.5, 6, 4, -1, 0.5, -1));
  },
};
