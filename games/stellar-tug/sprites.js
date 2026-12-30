import { createPen } from '../../shared/canvas.js';
import '../../shared/math.js';

export const INK = '#140b18';

export const { shape, dot, poly, box } = createPen(INK);

// Each sprite is drawn in a 40x40 cell centred on 0,0.
// Colour code: yellow = player, aqua = modules, pink = enemy fire.
export const ART = {
  tug(c, f) {
    for (const x of [-4.5, 4.5]) {
      shape(c, f ? '#fff0b0' : '#ff9d3c', poly(x - 2, 9, x, f ? 16 : 13, x + 2, 9));
    }
    shape(c, '#c98f0a', box(-9, -1, 18, 11, 3));
    shape(c, '#f7c325', box(-9, -1, 12, 11, 3));
    shape(c, '#5a3d12', box(-7, 4, 14, 2.5, 1));
    shape(c, '#f7c325', box(-6, -10, 12, 11, 3));
    shape(c, '#c98f0a', box(1.5, -10, 4.5, 11, 2));
    shape(c, '#e9fbff', box(-4.5, -8, 9, 5, 1.5));
    shape(c, '#7fb8c9', poly(1, -8, 4.5, -8, 4.5, -3, -1, -3));
    shape(c, '#fff8e0', box(-1.5, -14, 3, 5, 1));
  },
  sidePod(c) {
    shape(c, '#1f8f7c', box(-4.5, -8, 9, 17, 3));
    shape(c, '#4fe0c0', box(-4.5, -8, 5.5, 17, 2.5));
    shape(c, '#d8fff4', box(-1.2, -13, 2.4, 6, 1));
    dot(c, 0, 2, 2, INK);
  },
  drillPod(c) {
    shape(c, '#4fe0c0', poly(-5, 5, 0, -9, 5, 5));
    shape(c, '#1f8f7c', poly(0, -9, 5, 5, 0, 5));
    shape(c, '#d8fff4', box(-6, 4, 12, 3, 1));
  },
  crate(c, f) {
    shape(c, '#1f8f7c', box(-9, -9, 18, 18, 4));
    shape(c, '#4fe0c0', box(-9, -9, 18, 12, 4));
    dot(c, 0, 0, 5, INK);
    shape(
      c,
      null,
      (c) => {
        c.arc(0, -1, 2.3, Math.PI, 0.6);
        c.lineTo(0, 3.5);
      },
      1.6,
      f ? '#fff' : '#f7c325',
    );
  },
  orbiter(c, f) {
    dot(c, 0, 0, 8, '#3b62d6');
    dot(c, -1, -1, 6.8, '#6d95ff');
    dot(c, 0, 0, 4, INK);
    dot(c, 0, 0, f ? 2.2 : 1.5, '#fff');
    for (const s of [-1, 1]) {
      shape(c, '#3b62d6', poly(s * 6, -5, s * 11, -9, s * 9, 1));
    }
  },
  folder(c, f) {
    const w = f ? 11 : 8;
    shape(c, '#8f5ad1', poly(0, -7, -w, -2, -w + 2, 7, 0, 3));
    shape(c, '#6b3da8', poly(0, -7, w, -2, w - 2, 7, 0, 3));
    shape(c, '#c79bff', poly(0, -7, -w, -2, -3, 0));
    shape(c, '#fff', poly(0, -3, 2, 1, 0, 5, -2, 1));
  },
  spinner(c, f) {
    for (let i = 0; i < 4; i++) {
      c.save();
      c.rotate((i * Math.PI) / 2);
      shape(c, i % 2 ? '#d9702b' : '#ffb74a', poly(-3, -5, 0, -13, 8, -9, 5, -3));
      c.restore();
    }
    dot(c, 0, 0, 6.5, '#a84e18');
    dot(c, 0, 0, 4, INK);
    dot(c, 0, 0, f ? 2.4 : 1.6, '#fff');
  },
  remora(c, f) {
    const sway = f ? 2.5 : -2.5;
    shape(c, '#b8335c', poly(0, -5, -5 + sway, -14, sway, -11, 5 + sway, -14));
    shape(c, '#b8335c', poly(-5, -1, -12, -5, -7, 5));
    shape(c, '#b8335c', poly(5, -1, 12, -5, 7, 5));
    shape(c, '#ff8fb0', poly(0, -8, -7, 0, -5, 8, 0, 11, 5, 8, 7, 0));
    shape(c, '#ffd0de', poly(0, -8, -7, 0, -2, 1));
    dot(c, -3, 4, 1.9, INK);
    dot(c, 3, 4, 1.9, INK);
    shape(c, '#fff', box(-3, 8, 6, 2, 0.8));
  },
  rock(c) {
    shape(c, '#6e6259', poly(-10, -4, -4, -11, 6, -9, 11, 0, 7, 9, -3, 11, -11, 5));
    shape(c, '#94867a', poly(-10, -4, -4, -11, 6, -9, 1, -2, -6, 2));
    shape(c, '#4d443d', poly(11, 0, 7, 9, -3, 11, 1, 3));
    dot(c, 4, -3, 1.7, '#4d443d');
  },
  satellite(c, f) {
    // frame 1: shutter open
    for (const s of [-1, 1]) {
      shape(c, '#a9b4c4', (c) => c.rect(s > 0 ? 7 : -9, -1, 2, 2));
      shape(c, '#2d6a9e', box(s > 0 ? 9 : -18, -6, 9, 12, 1));
      shape(
        c,
        null,
        (c) => {
          const x = s * 13.5;
          c.moveTo(x, -6);
          c.lineTo(x, 6);
          c.moveTo(x - 4.5, 0);
          c.lineTo(x + 4.5, 0);
        },
        0.8,
        '#8ec6ee',
      );
    }
    shape(c, '#a9b4c4', box(-8, -8, 16, 16, 3));
    shape(c, '#7d899a', box(0, -8, 8, 16, 3));
    dot(c, 0, 0, 5.5, INK);
    if (f) {
      dot(c, 0, 0, 4.3, '#ff4d7d');
      dot(c, 0, 0, 1.8, '#fff');
    } else {
      for (let i = 0; i < 4; i++) {
        shape(c, '#e4eaf2', box(-5, -4.6 + i * 2.4, 10, 1.6, 0.5));
      }
    }
  },
  bolt(c) {
    shape(c, '#f7c325', box(-1.7, -6, 3.4, 12, 1.7));
    shape(c, '#fffbe6', box(-0.7, -5, 1.4, 10, 0.7));
  },
  drillBolt(c) {
    shape(c, '#4fe0c0', box(-2.2, -8, 4.4, 16, 2.2));
    shape(c, '#fff', box(-0.9, -7, 1.8, 14, 0.9));
  },
  orb(c) {
    dot(c, 0, 0, 4.7, '#ff4d7d');
    dot(c, 0, 0, 2.3, '#ffe3ec');
  },
};
