import { createPen } from '../../shared/canvas.js';
import { TAU } from '../../shared/math.js';

export const INK = '#0d2740';
export const CELL = 44;

export const { shape, dot, poly, box } = createPen(INK);

// Colour code: orange = player, dark plum = pirates, magenta = enemy fire.
export const ART = {
  seaplane(ctx, frame) {
    for (const side of [-1, 1]) {
      shape(ctx, '#fff9ec', (c) => c.ellipse(side * 8, 1, 2.6, 11, 0, 0, TAU));
      shape(ctx, '#cfd6d2', (c) => c.ellipse(side * 8 + 1, 1, 1.4, 10, 0, 0, TAU));
    }
    shape(ctx, '#f2802e', box(-19, -6, 38, 8, 3.5));
    shape(ctx, '#c95f16', box(0, -6, 19, 8, 3.5));
    for (const side of [-1, 1]) {
      shape(ctx, '#fff9ec', box(side * 14 - 1.8, -6, 3.6, 8, 0.5));
    }
    shape(ctx, '#f2802e', box(-7, 11, 14, 4.5, 2));
    shape(ctx, '#fff9ec', (c) => {
      c.moveTo(0, -15);
      c.bezierCurveTo(6, -12, 5, 5, 2, 16);
      c.lineTo(-2, 16);
      c.bezierCurveTo(-5, 5, -6, -12, 0, -15);
    });
    shape(ctx, '#d9d2c0', (c) => {
      c.moveTo(0, -15);
      c.bezierCurveTo(6, -12, 5, 5, 2, 16);
      c.lineTo(0, 16);
    });
    shape(ctx, INK, (c) => c.ellipse(0, -4, 2.3, 3.6, 0, 0, TAU));
    shape(ctx, '#ffffffb0', (c) => c.ellipse(0, -16.5, frame ? 9 : 4.5, 1.2, 0, 0, TAU));
  },
  gull(ctx, frame) {
    const lift = frame ? -5 : 2;
    for (const side of [-1, 1]) {
      shape(
        ctx,
        side < 0 ? '#e8eef2' : '#b9c6d0',
        poly(side * 2, -2, side * 14, lift - 3, side * 9, lift + 3, side * 2, 5),
      );
      shape(ctx, '#6b3f7a', poly(side * 14, lift - 3, side * 11.5, lift - 0.6, side * 9, lift + 3));
    }
    shape(ctx, '#f6fafc', (c) => c.ellipse(0, 1, 4, 8, 0, 0, TAU));
    shape(ctx, '#f2b632', poly(-2, 8, 2, 8, 0, 13));
    dot(ctx, 0, 4, 2.4, INK);
    dot(ctx, 0, 4.4, 1.1, '#ff4d8d');
  },
  raider(ctx, frame) {
    shape(ctx, '#4b2b5c', poly(0, 14, -17, -4, -13, -10, 0, -3));
    shape(ctx, '#6b3f7a', poly(0, 14, 17, -4, 13, -10, 0, -3));
    shape(ctx, '#f2e6d0', poly(-9, -1, -12, -5, -6, -3));
    shape(ctx, '#f2e6d0', poly(9, -1, 12, -5, 6, -3));
    shape(ctx, '#2f1a3b', box(-3.4, -11, 6.8, 22, 3));
    dot(ctx, 0, 5, 2.7, '#ff4d8d');
    dot(ctx, 0, 5.4, 1.1, '#fff');
    shape(ctx, frame ? '#ffd27a' : '#f2802e', poly(-2.5, -11, 0, frame ? -17 : -14, 2.5, -11));
  },
  barrel(ctx, frame) {
    shape(ctx, '#b5443a', (c) => c.arc(0, -7, 10, 0, TAU));
    shape(ctx, '#8a2e2a', (c) => {
      c.arc(0, -7, 10, -1, 1.7);
      c.quadraticCurveTo(5, -7, 4, -16);
    });
    shape(ctx, '#f2e6d0', box(-10, -8.5, 20, 3, 0.5));
    shape(ctx, '#8d5a2f', box(-6, 5, 12, 12, 2.5));
    shape(ctx, '#5f3a1c', box(-6, 8, 12, 1.8, 0.5));
    shape(ctx, '#5f3a1c', box(-6, 13, 12, 1.8, 0.5));
    dot(ctx, 0, 11, frame ? 2.6 : 1.9, '#ffd23f');
  },
  raft(ctx, frame) {
    shape(ctx, '#ffffff55', (c) => c.ellipse(0, 1, frame ? 19 : 17, 14, 0, 0, TAU));
    for (let i = -2; i <= 2; i++) {
      shape(ctx, i % 2 ? '#8d5a2f' : '#a86f3d', box(i * 5.6 - 2.6, -12, 5.2, 24, 2));
    }
    dot(ctx, 0, 0, 7.5, '#4b2b5c');
    dot(ctx, 0, 0, 4.6, '#6b3f7a');
    dot(ctx, 0, 0, 2.2, '#ff4d8d');
  },
  bullet(ctx) {
    dot(ctx, 0, 0, 4.6, '#ff2f7d');
    dot(ctx, 0, 0, 2.2, '#ffe3ee');
  },
  shot(ctx) {
    shape(ctx, '#ffd23f', box(-1.9, -6, 3.8, 12, 1.9));
    shape(ctx, '#ffffff', box(-0.8, -5, 1.6, 9, 0.8));
  },
  letter(ctx) {
    shape(ctx, '#fff9ec', box(-8, -5.5, 16, 11, 1.5), 1);
    shape(
      ctx,
      null,
      (c) => {
        c.moveTo(-7.5, -5);
        c.lineTo(0, 1.4);
        c.lineTo(7.5, -5);
      },
      1.2,
      '#d8402f',
    );
  },
};
