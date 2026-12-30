import { createPen } from '../../shared/canvas.js';
import { TAU } from '../../shared/math.js';

export const INK = '#0b2a33';

export const { shape, dot, poly, box } = createPen(INK);

// Each creature is drawn in a 32x32 cell centred on 0,0.
function eye(c, x, y, r, p = '#0b2a33') {
  shape(c, '#fff', (c) => c.arc(x, y, r, 0, TAU));
  shape(c, p, (c) => c.arc(x, y + r * 0.25, r * 0.55, 0, TAU));
}

export const ART = {
  jellyfish(c, f) {
    c.strokeStyle = '#ff9fb8';
    c.lineWidth = 1.3;
    c.lineCap = 'round';
    for (let i = -2; i <= 2; i++) {
      const s = (i + f) % 2 ? 2 : -2;
      c.beginPath();
      c.moveTo(i * 3, 1);
      c.quadraticCurveTo(i * 3 + s, 5, i * 3, 8);
      c.quadraticCurveTo(i * 3 - s, 10, i * 3, 12 - Math.abs(i));
      c.stroke();
    }
    const h = f ? -9 : -8,
      w = f ? 8.5 : 9.5;
    shape(c, '#ff7d9d', (c) => {
      c.moveTo(-w, 2);
      c.bezierCurveTo(-w, h - 3, w, h - 3, w, 2);
      c.quadraticCurveTo(w * 0.75, 4.5, w * 0.5, 2);
      c.quadraticCurveTo(w * 0.25, 4.5, 0, 2);
      c.quadraticCurveTo(-w * 0.25, 4.5, -w * 0.5, 2);
      c.quadraticCurveTo(-w * 0.75, 4.5, -w, 2);
    });
    shape(c, '#ffc2d0', (c) => c.ellipse(-3.5, -4, 2.6, 1.5, -0.6, 0, TAU));
    eye(c, -2.6, -0.6, 1.7);
    eye(c, 2.6, -0.6, 1.7);
  },
  ray(c, f) {
    const w = f ? 12.5 : 11,
      y = f ? -3 : 1;
    c.strokeStyle = '#2f9c95';
    c.lineWidth = 1.4;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(0, -5);
    c.quadraticCurveTo(f ? 3 : -3, -9, 0, -13);
    c.stroke();
    shape(c, '#4cc7b8', (c) => {
      c.moveTo(-2, 7);
      c.quadraticCurveTo(-7, 5, -w, y);
      c.quadraticCurveTo(-5, -3, 0, -7);
      c.quadraticCurveTo(5, -3, w, y);
      c.quadraticCurveTo(7, 5, 2, 7);
      c.quadraticCurveTo(0, 5.5, -2, 7);
    });
    shape(c, '#2f9c95', (c) => {
      c.moveTo(0, -7);
      c.quadraticCurveTo(5, -3, w, y);
      c.quadraticCurveTo(7, 5, 2, 7);
      c.quadraticCurveTo(4, 0, 0, -7);
    });
    c.strokeStyle = '#4cc7b8';
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(-3, 6);
    c.lineTo(-3.5, 10);
    c.moveTo(3, 6);
    c.lineTo(3.5, 10);
    c.stroke();
    for (const [x, yy] of [
      [-3, -1],
      [0, -3],
      [-6, 1],
    ]) {
      shape(c, '#d8fff0', (c) => c.arc(x, yy, 0.9, 0, TAU));
    }
    eye(c, -2.7, 4, 1.4);
    eye(c, 2.7, 4, 1.4);
  },
  anglerfish(c, f) {
    shape(c, '#5a3f8f', (c) => {
      c.moveTo(-3, -7);
      c.lineTo(f ? -6 : -3, -13);
      c.lineTo(0, -10);
      c.lineTo(f ? 3 : 6, -13);
      c.lineTo(3, -7);
    });
    shape(c, '#7d5cc0', (c) => {
      c.moveTo(-8, -2);
      c.lineTo(-12, f ? -5 : 0);
      c.lineTo(-8, 3);
      c.moveTo(8, -2);
      c.lineTo(12, f ? -5 : 0);
      c.lineTo(8, 3);
    });
    shape(c, '#7d5cc0', (c) => c.arc(0, 0, 9, 0, TAU));
    shape(c, '#5a3f8f', (c) => {
      c.arc(0, 0, 9, -1.2, 1.4);
      c.quadraticCurveTo(6, 0, 3.3, -8.4);
    });
    shape(c, '#26123f', (c) => {
      c.moveTo(-7, 2);
      c.quadraticCurveTo(0, f ? 4 : 2.5, 7, 2);
      c.quadraticCurveTo(5, 9, 0, 9);
      c.quadraticCurveTo(-5, 9, -7, 2);
    });
    shape(c, '#fff', (c) => {
      for (let i = -2; i <= 2; i++) {
        c.moveTo(i * 2.5 - 1.1, 2.7);
        c.lineTo(i * 2.5 + 1.1, 2.7);
        c.lineTo(i * 2.5, 5.7);
      }
    });
    eye(c, -3.5, -2.2, 2.3);
    eye(c, 3.5, -2.2, 2.3);
    c.strokeStyle = '#c9b2f2';
    c.lineWidth = 1.2;
    c.beginPath();
    c.moveTo(0, -7);
    c.bezierCurveTo(3, -15, 12, -12, 10, -6);
    c.stroke();
    const q = c.createRadialGradient(10, -5, 0, 10, -5, 5);
    q.addColorStop(0, '#fffbd0');
    q.addColorStop(0.35, '#ffe676');
    q.addColorStop(1, '#ffe67600');
    shape(c, q, (c) => c.arc(10, -5, 5, 0, TAU));
  },
  puffer(c, f) {
    // frame 1: swollen, about to burst
    const r = f ? 11 : 7.5;
    for (let i = 0; i < 12; i++) {
      const a = (i * TAU) / 12;
      const reach = r + (f ? 4 : 1.8);
      shape(
        c,
        '#d99a1c',
        poly(
          Math.cos(a) * reach,
          Math.sin(a) * reach,
          Math.cos(a - 0.2) * r * 0.9,
          Math.sin(a - 0.2) * r * 0.9,
          Math.cos(a + 0.2) * r * 0.9,
          Math.sin(a + 0.2) * r * 0.9,
        ),
      );
    }
    dot(c, 0, 0, r, '#ffd76a');
    shape(c, '#fff4cf', (c) => c.ellipse(0, r * 0.45, r * 0.7, r * 0.45, 0, 0, TAU));
    eye(c, -r * 0.42, -r * 0.25, r * 0.27);
    eye(c, r * 0.42, -r * 0.25, r * 0.27);
    shape(c, '#b8503a', (c) => c.ellipse(0, r * 0.25, f ? 1.4 : 1.8, f ? 1.8 : 1, 0, 0, TAU));
  },
  eel(c, f) {
    const s = f ? 4 : -4;
    const body = (c) => {
      c.moveTo(0, 10);
      c.bezierCurveTo(s, 5, -s, 0, 0, -5);
      c.bezierCurveTo(s, -9, -s * 0.5, -12, 0, -15);
    };
    c.lineCap = 'round';
    for (const [lineWidth, colour] of [
      [9, '#1f7f6d'],
      [6, '#7fe8c8'],
      [1.6, '#fff8b0'],
    ]) {
      c.beginPath();
      body(c);
      c.lineWidth = lineWidth;
      c.strokeStyle = colour;
      c.stroke();
    }
    dot(c, 0, 9, 5.4, '#7fe8c8');
    eye(c, -2.4, 9, 1.7);
    eye(c, 2.4, 9, 1.7);
  },
  squid(c, f, hurt) {
    const a = hurt ? '#f4fbef' : '#ff8a3c',
      b = hurt ? '#b9d9d2' : '#d95a1e';
    c.lineCap = 'round';
    c.lineWidth = 2.2;
    for (let i = -2; i <= 2; i++) {
      c.strokeStyle = i > 0 ? b : a;
      const s = (i + 2 + f) % 2 ? 2.5 : -2.5;
      c.beginPath();
      c.moveTo(i * 2.2, 4);
      c.quadraticCurveTo(i * 3 + s, 8, i * 3.3, 13 - Math.abs(i));
      c.stroke();
    }
    shape(c, b, (c) => {
      c.moveTo(0, -14);
      c.lineTo(-9, f ? -5 : -7);
      c.lineTo(0, -5);
      c.lineTo(9, f ? -5 : -7);
    });
    shape(c, a, (c) => {
      c.moveTo(0, -14);
      c.bezierCurveTo(-8, -6, -7, 2, -6, 6);
      c.lineTo(6, 6);
      c.bezierCurveTo(7, 2, 8, -6, 0, -14);
    });
    shape(c, b, (c) => {
      c.moveTo(0, -14);
      c.bezierCurveTo(8, -6, 7, 2, 6, 6);
      c.lineTo(2.5, 6);
      c.quadraticCurveTo(5, -4, 0, -14);
    });
    eye(c, -3, 2, 2.5);
    eye(c, 3, 2, 2.5);
  },
  sub(c) {
    shape(c, '#7b8f92', (c) => {
      c.rect(-9, 6, 18, 2);
      c.rect(-7, 3, 2, 4);
      c.rect(5, 3, 2, 4);
    });
    shape(c, '#c9452a', (c) => c.roundRect(-11, -2, 22, 5, 2.5));
    shape(c, '#f4fbef', (c) => c.arc(0, 0, 7.5, 0, TAU));
    shape(c, '#bcd3cc', (c) => {
      c.arc(0, 0, 7.5, -1.3, 1.5);
      c.quadraticCurveTo(4, 0, 2, -7.2);
    });
    shape(c, '#c9452a', (c) => c.roundRect(-1.8, -12, 3.6, 6, 1));
    shape(c, '#2a1108', (c) => c.arc(0, 0, 4.3, 0, TAU));
    shape(c, '#ffe08a', (c) => c.arc(0, 0, 3.3, 0, TAU));
    shape(c, '#fffbe6', (c) => c.arc(-1, -1, 1.2, 0, TAU));
  },
  pearl(c) {
    const q = c.createRadialGradient(-1, -1, 0, 0, 0, 4);
    q.addColorStop(0, '#fff');
    q.addColorStop(1, '#ffb9a0');
    shape(c, q, (c) => c.arc(0, 0, 3.6, 0, TAU));
  },
  ink(c) {
    const q = c.createRadialGradient(0, 0, 0, 0, 0, 6);
    q.addColorStop(0, '#fff');
    q.addColorStop(0.35, '#ff6b5e');
    q.addColorStop(0.5, '#ff6b5e66');
    q.addColorStop(1, '#ff6b5e00');
    shape(c, q, (c) => c.arc(0, 0, 6, 0, TAU));
  },
  torpedo(c) {
    shape(c, '#ffe08a', (c) => c.roundRect(-1.4, -4, 2.8, 7, 1.4));
    shape(c, '#ffffffaa', (c) => c.rect(-0.6, 3, 1.2, 4));
  },
};
