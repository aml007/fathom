import { TAU } from './math.js';
import { createCoach } from './coach.js';
import { createTrigger } from './trigger.js';

/**
 * Connects fingers and keys to the weapon of a game. A second finger, or the X
 * key, forms the strong shot, and lifting it lets the shot go.
 *
 * getTouch   what bindTouch returned
 * heldPace   seconds between shots while the finger simply rests
 * canCharge  optional: whether the strong shot may form now
 */
export function createGunner({ held, audio, getTouch, heldPace, canCharge = () => true }) {
  const trigger = createTrigger(heldPace);
  const coach = createCoach();
  let wasFull = false;

  return {
    /** How far the strong shot has formed, from 0 to 1. */
    get charge() {
      return trigger.charge;
    },
    /** Call once per frame. See `createTrigger`. */
    pull(dt) {
      const touch = getTouch();
      const due = trigger.pull(dt, {
        isDown: Boolean(held.fire || touch.isActive),
        isCharging: canCharge() && Boolean(held.charge || touch.isDouble),
        presses: touch.takePresses(),
      });
      const isFull = trigger.charge === 1;
      if (isFull && !wasFull) {
        // A soft bell tells the ear that it cannot grow any more.
        audio.tone(1568, 1568, 0.25, 'sine', 0.05);
      }
      wasFull = isFull;
      coach.update(dt, trigger.charge, due.released > 0);
      return due;
    },
    reset() {
      trigger.reset();
      coach.hide();
      wasFull = false;
    },
  };
}

/** Splinters of light that close in while a strong shot forms. */
export function drawForming(ctx, x, y, charge, beat, colour) {
  if (charge <= 0 || charge === 1) {
    return;
  }
  const near = 6 + 16 * (1 - charge);
  const far = 10 + 22 * (1 - charge);
  ctx.save();
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const angle = (i * TAU) / 6 + beat * 2;
    ctx.moveTo(x + Math.cos(angle) * near, y + Math.sin(angle) * near);
    ctx.lineTo(x + Math.cos(angle) * far, y + Math.sin(angle) * far);
  }
  ctx.strokeStyle = colour;
  ctx.lineWidth = 1.5;
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.restore();
}
