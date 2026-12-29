import { TAU } from './math.js';

/**
 * Small drawing vocabulary shared by every sprite.
 * `ink` is the default outline colour of the game.
 */
export function createPen(ink = '#000') {
  function shape(ctx, fill, trace, lineWidth = 0, stroke = ink) {
    ctx.beginPath();
    trace(ctx);
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (lineWidth) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lineWidth;
      ctx.lineJoin = ctx.lineCap = 'round';
      ctx.stroke();
    }
  }

  const dot = (ctx, x, y, radius, fill, lineWidth = 0, stroke = ink) =>
    shape(ctx, fill, (c) => c.arc(x, y, radius, 0, TAU), lineWidth, stroke);

  /** Traces a closed polygon from a flat list: x0, y0, x1, y1… */
  const poly =
    (...points) =>
    (ctx) => {
      for (let i = 0; i < points.length; i += 2) {
        ctx[i ? 'lineTo' : 'moveTo'](points[i], points[i + 1]);
      }
      ctx.closePath();
    };

  const box =
    (x, y, width, height, radius = 2) =>
    (ctx) =>
      ctx.roundRect(x, y, width, height, radius);

  return { shape, dot, poly, box };
}
