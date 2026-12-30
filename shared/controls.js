import { bindFullscreen } from './fullscreen.js';

const byId = (id) => document.getElementById(id);
const RELEASE_EVENTS = ['pointerup', 'pointercancel', 'pointerleave'];
const DRAG_GAIN = 1.25;
const TAP_TRAVEL = 8;
const TAP_TIME = 260;

function buzz() {
  try {
    navigator.vibrate?.(8);
  } catch {
    // Not available on every device.
  }
}

/**
 * Relative dragging, on the screen itself and on the strip under it, so the
 * hand never has to cover the game. `isActive` tells whether a finger is down:
 * most games fire while it is.
 *
 * getWidth   width of the field in game units
 * onMove     receives the travel in game units
 * onTap      optional: a short touch without travel
 * onSecond   optional: another finger lands while dragging
 */
export function bindDrag({ audio, isPlaying, getWidth, onMove, onTap, onSecond }) {
  const canvas = byId('screen');
  const strip = byId('strip');
  let finger = null;

  function mark(event) {
    const { left, top } = strip.getBoundingClientRect();
    strip.style.setProperty('--x', `${event.clientX - left}px`);
    strip.style.setProperty('--y', `${event.clientY - top}px`);
  }

  function lift() {
    finger = null;
    strip.classList.remove('is-touched');
  }

  for (const surface of [canvas, strip]) {
    surface.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      audio.wake();
      if (!isPlaying()) {
        return;
      }
      if (finger) {
        onSecond?.();
        return;
      }
      const { pointerId: id, clientX: x, clientY: y } = event;
      finger = { id, x, y, travel: 0, start: performance.now() };
      try {
        surface.setPointerCapture(id);
      } catch {
        // The pointer may already be gone.
      }
      if (surface === strip) {
        strip.classList.add('is-touched');
        mark(event);
        buzz();
      }
    });
    surface.addEventListener('pointermove', (event) => {
      if (finger?.id !== event.pointerId) {
        return;
      }
      const [dx, dy] = [event.clientX - finger.x, event.clientY - finger.y];
      const unit = (getWidth() / canvas.clientWidth) * DRAG_GAIN;
      finger.travel += Math.abs(dx) + Math.abs(dy);
      finger.x = event.clientX;
      finger.y = event.clientY;
      if (surface === strip) {
        mark(event);
      }
      onMove(dx * unit, dy * unit);
    });
    for (const type of ['pointerup', 'pointercancel']) {
      surface.addEventListener(type, (event) => {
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
  }

  return {
    get isActive() {
      return finger !== null;
    },
    reset: lift,
  };
}

/** Optional extra button that triggers once per press. */
export function bindActionButton(id, audio, action) {
  const button = byId(id);
  button.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    audio.wake();
    button.classList.add('is-pressed');
    action();
  });
  for (const type of RELEASE_EVENTS) {
    button.addEventListener(type, () => button.classList.remove('is-pressed'));
  }
}

function bindKeyboard({ held, isPlaying, audio, fireKeys, actions, menu, hasVertical }) {
  const bindings = {
    ArrowLeft: 'left',
    a: 'left',
    ArrowRight: 'right',
    d: 'right',
    ' ': 'fire',
    ...(hasVertical && { ArrowUp: 'up', w: 'up', ArrowDown: 'down', s: 'down' }),
    ...Object.fromEntries(fireKeys.map((key) => [key, 'fire'])),
  };
  const normalise = (key) => (key.length === 1 ? key.toLowerCase() : key);

  addEventListener('keydown', (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) {
      return;
    }
    const key = normalise(event.key);
    if (menu[key]) {
      if (!event.repeat) {
        menu[key]();
      }
      return;
    }
    if (!isPlaying() || !(bindings[key] || actions[key])) {
      return;
    }
    event.preventDefault();
    audio.wake();
    if (bindings[key]) {
      held[bindings[key]] = 1;
    } else {
      actions[key]();
    }
  });
  addEventListener('keyup', (event) => {
    const binding = bindings[normalise(event.key)];
    if (binding) {
      held[binding] = 0;
    }
  });
}

/** Blurs the button afterwards, which keeps the space bar from pressing it again mid-game. */
function bindButton(id, action) {
  const button = byId(id);
  button.addEventListener('click', () => {
    button.blur();
    action();
  });
}

export function bindControls({ fireKeys = ['ArrowUp'], actions = {}, ...options }) {
  const { audio, isPlaying, onStart, onRestart, onTogglePause, onAway } = options;
  const sound = byId('sound-button');

  function toggleSound() {
    sound.setAttribute('aria-pressed', String(audio.toggle()));
    audio.wake();
    audio.tone(600, 900, 0.1);
  }

  function start(action) {
    audio.wake();
    action();
  }

  const menu = {
    p: onTogglePause,
    Escape: onTogglePause,
    m: toggleSound,
    r: () => !isPlaying() && !byId('restart-button').hidden && start(onRestart),
  };
  bindKeyboard({ ...options, fireKeys, actions, menu });
  bindButton('start-button', () => start(onStart));
  bindButton('restart-button', () => start(onRestart));
  bindButton('pause-button', onTogglePause);
  bindButton('sound-button', toggleSound);
  bindFullscreen(byId('full-button'), onAway);
  sound.setAttribute('aria-pressed', String(audio.isOn()));

  const cabinet = byId('cabinet');
  cabinet.addEventListener('touchmove', (event) => event.preventDefault(), { passive: false });
  cabinet.addEventListener('contextmenu', (event) => event.preventDefault());
  document.addEventListener('visibilitychange', () => document.hidden && onAway());
  addEventListener('blur', onAway);
  addEventListener('pagehide', onAway);
}

/** Clears every key and pressed state, for example when the game pauses. */
export function releaseAll(held) {
  for (const key of Object.keys(held)) {
    held[key] = 0;
  }
  document.querySelectorAll('.is-pressed').forEach((element) => element.classList.remove('is-pressed'));
}
