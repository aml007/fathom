const TAP_TRAVEL = 8;
const TAP_TIME = 260;

/** Slow fingers move the ship as far as they travel themselves, to thread a gap. */
const PRECISE_GAIN = 1.15;
/** A flick this long, in pixels, crosses the whole field. */
const FLICK = 165;
/** Speed of the finger, in pixels per millisecond, where each gain applies. */
const SLOW_FINGER = 0.12;
const FAST_FINGER = 0.9;

/** Time runs at this pace while no finger is down, for as long as the reserve lasts. */
const WAITING_PACE = 0.22;
const WAITING_RESERVE = 1.1;
const RESERVE_REFILL = 0.7;
const EASE = 14;
/** Quick taps lift the finger too, but they should not slow anything down. */
const WAITING_DELAY = 0.18;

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
 * go further. Every finger steers, so one thumb can take over from the other.
 *
 * When the last finger leaves, time soon slows down for a moment: there is room
 * to place the thumb again without being punished for it.
 *
 * getWidth   width of the field in game units
 * onMove     receives the travel in game units
 * canWait    optional: whether time may slow down now
 * onTap      optional: a short touch without travel
 * onSecond   optional: another finger lands meanwhile
 */
export function bindTouch({ audio, isPlaying, getWidth, onMove, canWait = () => true, onTap, onSecond }) {
  const cabinet = document.getElementById('cabinet');
  const canvas = document.getElementById('screen');
  const strip = document.getElementById('strip');
  const fingers = new Map();
  let isEngaged = false;
  let liftedFor = 0;
  let presses = 0;
  let reserve = WAITING_RESERVE;
  let pace = 1;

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
    isEngaged = !isMouse;
    presses++;
    try {
      cabinet.setPointerCapture(pointerId);
    } catch {
      // The pointer may already be gone.
    }
    if (!isMouse) {
      strip.classList.add('is-touched');
      buzz();
    }
    if (isSecond) {
      onSecond?.();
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
    /** Presses since the last call, even those that began and ended between two frames. */
    takePresses() {
      const count = presses;
      presses = 0;
      return count;
    },
    /** Turns real time into game time. Call it once per frame. */
    warp(dt) {
      liftedFor = fingers.size ? 0 : liftedFor + dt;
      const isWaiting = isEngaged && liftedFor > WAITING_DELAY && reserve > 0 && isPlaying() && canWait();
      if (isWaiting) {
        reserve -= dt;
      } else if (fingers.size) {
        reserve = Math.min(WAITING_RESERVE, reserve + RESERVE_REFILL * dt);
      }
      pace += ((isWaiting ? WAITING_PACE : 1) - pace) * Math.min(1, EASE * dt);
      document.body.classList.toggle('is-waiting', isWaiting);
      return dt * pace;
    },
    reset() {
      fingers.clear();
      isEngaged = false;
      liftedFor = presses = 0;
      reserve = WAITING_RESERVE;
      pace = 1;
      settle();
    },
  };
}
