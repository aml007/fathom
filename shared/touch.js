const TAP_TRAVEL = 8;
const TAP_TIME = 260;

/** Slow fingers move the ship as far as they travel themselves, to thread a gap. */
const PRECISE_GAIN = 1.15;
/** A flick this long, in pixels, crosses the whole field. */
const FLICK = 165;
/** Speed of the finger, in pixels per millisecond, where each gain applies. */
const SLOW_FINGER = 0.12;
const FAST_FINGER = 0.9;

export const steerX = (held) => held.right - held.left;
export const steerY = (held) => held.down - held.up;

/** How far the ship goes for each pixel of the finger. */
export function gainFor(speed, stageWidth) {
  const ramp = Math.min(1, Math.max(0, (speed - SLOW_FINGER) / (FAST_FINGER - SLOW_FINGER)));
  const quick = Math.max(PRECISE_GAIN, stageWidth / FLICK);
  return PRECISE_GAIN + (quick - PRECISE_GAIN) * ramp * ramp * (3 - 2 * ramp);
}

function buzz() {
  try {
    navigator.vibrate?.(8);
  } catch {
    // Not available on every device.
  }
}

/**
 * The whole cabinet is an invisible trackpad. The ship copies the travel of the
 * finger, never its position: it does not matter where the finger lands, and
 * the hand never has to cover the ship. Slow fingers are precise and quick ones
 * go further. The first finger down steers; when it leaves, the next one takes over.
 * A second finger never disturbs the course, so it is free for something special.
 *
 * getWidth   width of the field in game units
 * onMove     receives the travel in game units
 * onTap      optional: a short touch without travel
 * onSecond   optional: another finger lands meanwhile. Returns true if that used up the press
 */
export function bindTouch({ audio, isPlaying, getWidth, onMove, onTap, onSecond }) {
  const cabinet = document.getElementById('cabinet');
  const canvas = document.getElementById('screen');
  const strip = document.getElementById('strip');
  const fingers = new Map();
  let presses = 0;

  function settle() {
    if (!fingers.size) {
      strip.classList.remove('is-touched');
    }
  }

  cabinet.addEventListener('pointerdown', (event) => {
    const isMouse = event.pointerType === 'mouse';
    if (event.target.closest('button, a') || (isMouse && event.target !== canvas)) {
      return;
    }
    audio.wake();
    if (!isPlaying()) {
      return;
    }
    event.preventDefault();
    const { pointerId, clientX: x, clientY: y, timeStamp } = event;
    const isSecond = fingers.size > 0;
    fingers.set(pointerId, { x, y, isMouse, isSecond, speed: 0, travel: 0, at: timeStamp, start: performance.now() });
    try {
      cabinet.setPointerCapture(pointerId);
    } catch {
      // The pointer may already be gone.
    }
    if (!isMouse) {
      strip.classList.add('is-touched');
      buzz();
    }
    if (!isSecond || onSecond?.() !== true) {
      presses++;
    }
  });

  cabinet.addEventListener('pointermove', (event) => {
    const finger = fingers.get(event.pointerId);
    if (!finger) {
      return;
    }
    const [dx, dy] = [event.clientX - finger.x, event.clientY - finger.y];
    const distance = Math.hypot(dx, dy);
    const elapsed = Math.max(4, event.timeStamp - finger.at);
    // Half of the previous speed smooths out uneven touch reports.
    finger.speed = (finger.speed + distance / elapsed) / 2;
    finger.travel += distance;
    finger.x = event.clientX;
    finger.y = event.clientY;
    finger.at = event.timeStamp;
    if (event.pointerId !== fingers.keys().next().value) {
      return;
    }
    const stageWidth = canvas.clientWidth;
    const gain = finger.isMouse ? 1 : gainFor(finger.speed, stageWidth);
    const unit = (getWidth() / stageWidth) * gain;
    onMove(dx * unit, dy * unit);
  });

  for (const type of ['pointerup', 'pointercancel']) {
    cabinet.addEventListener(type, (event) => {
      const finger = fingers.get(event.pointerId);
      if (!finger) {
        return;
      }
      fingers.delete(event.pointerId);
      settle();
      const isTap = finger.travel < TAP_TRAVEL && performance.now() - finger.start < TAP_TIME;
      if (type === 'pointerup' && isTap && !finger.isSecond) {
        onTap?.();
      }
    });
  }

  return {
    /** Whether a finger is down. */
    get isActive() {
      return fingers.size > 0;
    },
    /** Whether a second finger is down too. */
    get isDouble() {
      return fingers.size > 1;
    },
    /** Presses since the last call, even those that began and ended between two frames. */
    takePresses() {
      const count = presses;
      presses = 0;
      return count;
    },
    reset() {
      fingers.clear();
      presses = 0;
      settle();
    },
  };
}
