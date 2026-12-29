import { createPen } from '../../shared/canvas.js';
import { TAU } from '../../shared/math.js';

export const INK = '#101a33';
export const CELL = 44;

export const { shape, dot, poly, box } = createPen(INK);

function glider(ctx, hull, shade, glass, glow) {
  shape(ctx, shade, poly(-9, -2, -15, -13, -8, -13, 4, -3));
  shape(ctx, hull, poly(-9, 2, -15, 13, -8, 13, 4, 3));
  shape(ctx, hull, (c) => {
    c.moveTo(18, 0);
    c.quadraticCurveTo(6, -6, -13, -4);
    c.lineTo(-13, 4);
    c.quadraticCurveTo(6, 6, 18, 0);
  });
  shape(ctx, shade, (c) => {
    c.moveTo(18, 0);
    c.quadraticCurveTo(6, 6, -13, 4);
    c.lineTo(-13, 1);
  });
  shape(ctx, glass, (c) => c.ellipse(4, -1, 5, 2, 0, 0, TAU));
  shape(ctx, glow, box(-16, -2.5, 4, 5, 1.5));
}

// Colour code: mint = player and echo, magenta = enemy fire, amber = weak spots.
export const ART = {
  glider(ctx, frame) {
    shape(ctx, frame ? '#eafff6' : '#7fe3bd', poly(-15, -2, frame ? -22 : -19, 0, -15, 2));
    glider(ctx, '#f4fbff', '#a9bfd6', '#2b4a8c', '#7fe3bd');
  },
  echo(ctx) {
    glider(ctx, '#7fe3bd66', '#7fe3bd44', '#eafff688', '#eafff6aa');
  },
  shard(ctx, frame) {
    const turn = frame ? 1 : 0;
    shape(ctx, '#8fd3f2', poly(0, -11, 7, -2, 4, 9, -5, 8, -8, -3));
    shape(ctx, '#d9f4ff', poly(0, -11, 7, -2, -1, 0 + turn));
    shape(ctx, '#4f94c9', poly(-1, turn, 4, 9, -5, 8));
    dot(ctx, -1, turn, 2.7, INK);
    dot(ctx, -1.7, turn, 1.2, '#ffb84d');
  },
  spool(ctx, frame) {
    dot(ctx, 0, 0, 11, '#c7793a');
    for (let i = 0; i < 6; i++) {
      const angle = (i * TAU) / 6 + (frame ? TAU / 12 : 0);
      shape(
        ctx,
        null,
        (c) => {
          c.moveTo(Math.cos(angle) * 5, Math.sin(angle) * 5);
          c.lineTo(Math.cos(angle) * 10, Math.sin(angle) * 10);
        },
        2,
        '#f0a868',
      );
    }
    dot(ctx, 0, 0, 5, INK);
    dot(ctx, -1.2, 0, 2.4, '#ffb84d');
  },
  dish(ctx, frame) {
    shape(ctx, '#7c8aa6', box(-1, -2, 13, 4, 1.5));
    shape(ctx, '#5b6885', box(9, -9, 5, 18, 2));
    shape(ctx, '#dfe7f2', (c) => {
      c.moveTo(-2, -15);
      c.quadraticCurveTo(9, 0, -2, 15);
      c.quadraticCurveTo(2, 0, -2, -15);
    });
    shape(ctx, '#a5b3cb', (c) => {
      c.moveTo(3.5, 0);
      c.quadraticCurveTo(3, 9, -2, 15);
      c.quadraticCurveTo(2, 6, 1.5, 0);
    });
    shape(
      ctx,
      null,
      (c) => {
        c.moveTo(3, 0);
        c.lineTo(-10, 0);
      },
      1.6,
      '#7c8aa6',
    );
    dot(ctx, -11, 0, frame ? 3.8 : 3, '#ffb84d');
  },
  bullet(ctx) {
    dot(ctx, 0, 0, 4.6, '#ff3f8e');
    dot(ctx, 0, 0, 2.2, '#ffe3ee');
  },
  beam(ctx) {
    shape(ctx, '#7fe3bd', box(-8, -1.7, 16, 3.4, 1.7));
    shape(ctx, '#ffffff', box(-6, -0.8, 13, 1.6, 0.8));
  },
  lens(ctx) {
    dot(ctx, 0, 0, 9, '#7fe3bd');
    dot(ctx, 0, 0, 7.2, INK);
    shape(ctx, '#eafff6', (c) => {
      c.moveTo(0, -5.5);
      c.quadraticCurveTo(5, 0, 0, 5.5);
      c.quadraticCurveTo(-5, 0, 0, -5.5);
    });
  },
};
