const DRAG_GAIN = 1.25;
const TAP_TRAVEL = 8;
const TAP_TIME = 260;

const STICK_REACH = 40;
const STICK_REST = 4;
const STICK_CURVE = 1.4;
/** A full tilt is faster than the keys, because a thumb also needs time to turn. */
const STICK_PACE = 1.5;

const isSideways = matchMedia(
  '(hover: none) and (pointer: coarse) and (orientation: landscape) and (max-height: 560px)',
);

/** Keys and stick together, from -1 to 1 with keys and a little more with the stick. */
export const steerX = (held) => held.right - held.left + (held.x ?? 0);
export const steerY = (held) => held.down - held.up + (held.y ?? 0);

function buzz() {
  try {
    navigator.vibrate?.(8);
  } catch {
    // Not available on every device.
  }
}

/** The picture of the stick, drawn where the thumb lands. */
function createRing() {
  const ring = document.createElement('div');
  ring.id = 'stick';
  ring.hidden = true;
  ring.append(document.createElement('i'));
  document.getElementById('cabinet').append(ring);
  return {
    show(x, y) {
      ring.style.left = `${x}px`;
      ring.style.top = `${y}px`;
      ring.hidden = false;
    },
    tilt: (x, y) => (ring.firstChild.style.translate = `${x}px ${y}px`),
    hide: () => (ring.hidden = true),
  };
}

/**
 * Fingers on the cabinet. There are two ways to steer:
 *
 * drag   the ship copies the travel of the finger. Used with a mouse, and with
 *        phones held upright in games that only move sideways.
 * stick  it appears wherever the thumb lands and only needs a short tilt. Used
 *        on phones held sideways, where any point of the screen will do, and
 *        in every game that also moves up and down.
 *
 * `isActive` tells whether a finger is down: most games fire while it is.
 *
 * getWidth     width of the field in game units
 * onMove       receives the travel of a drag in game units
 * hasVertical  whether the game moves up and down
 * onTap        optional: a short touch without travel
 * onSecond     optional: another finger lands meanwhile
 */
export function bindTouch({ held, audio, isPlaying, getWidth, onMove, hasVertical = false, onTap, onSecond }) {
  const cabinet = document.getElementById('cabinet');
  const canvas = document.getElementById('screen');
  const strip = document.getElementById('strip');
  const ring = createRing();
  let finger = null;

  function glow({ clientX, clientY }) {
    const { left, top } = strip.getBoundingClientRect();
    strip.style.setProperty('--x', `${clientX - left}px`);
    strip.style.setProperty('--y', `${clientY - top}px`);
  }

  function lift() {
    finger = null;
    held.x = held.y = 0;
    ring.hide();
    strip.classList.remove('is-touched', 'has-glow');
  }

  /** Gentle near the centre and quick at the edge, so small dodges stay small. */
  function tilt(x, y) {
    let [dx, dy] = [x - finger.x, hasVertical ? y - finger.y : 0];
    const reach = Math.hypot(dx, dy);
    if (reach > STICK_REACH) {
      // The centre trails behind the thumb, so turning back is immediate.
      const excess = 1 - STICK_REACH / reach;
      finger.x += dx * excess;
      finger.y += dy * excess;
      dx -= dx * excess;
      dy -= dy * excess;
      ring.show(finger.x, finger.y);
    }
    ring.tilt(dx, dy);
    const travel = Math.min(reach, STICK_REACH);
    const strength = Math.max(0, (travel - STICK_REST) / (STICK_REACH - STICK_REST)) ** STICK_CURVE * STICK_PACE;
    held.x = travel ? (dx / travel) * strength : 0;
    held.y = travel ? (dy / travel) * strength : 0;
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
    if (finger) {
      onSecond?.();
      return;
    }
    const { pointerId: id, clientX: x, clientY: y } = event;
    const isStick = !isMouse && (hasVertical || isSideways.matches);
    finger = { id, isStick, x, y, lastX: x, lastY: y, travel: 0, start: performance.now() };
    try {
      cabinet.setPointerCapture(id);
    } catch {
      // The pointer may already be gone.
    }
    if (!isMouse) {
      strip.classList.add('is-touched');
      strip.classList.toggle('has-glow', !isStick && strip.contains(event.target));
      glow(event);
      buzz();
    }
    if (isStick) {
      document.body.dataset.stick = 'known';
      ring.show(x, y);
      ring.tilt(0, 0);
    }
  });

  cabinet.addEventListener('pointermove', (event) => {
    if (finger?.id !== event.pointerId) {
      return;
    }
    const { clientX: x, clientY: y } = event;
    const [dx, dy] = [x - finger.lastX, y - finger.lastY];
    finger.travel += Math.abs(dx) + Math.abs(dy);
    finger.lastX = x;
    finger.lastY = y;
    if (finger.isStick) {
      tilt(x, y);
    } else {
      const unit = (getWidth() / canvas.clientWidth) * DRAG_GAIN;
      onMove(dx * unit, dy * unit);
      glow(event);
    }
  });

  for (const type of ['pointerup', 'pointercancel']) {
    cabinet.addEventListener(type, (event) => {
      if (finger?.id !== event.pointerId) {
        return;
      }
      const isTap = finger.travel < TAP_TRAVEL && performance.now() - finger.start < TAP_TIME;
      lift();
      if (type === 'pointerup' && isTap) {
        onTap?.();
      }
    });
  }

  return {
    get isActive() {
      return finger !== null;
    },
    reset: lift,
  };
}
