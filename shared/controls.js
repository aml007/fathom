const byId = (id) => document.getElementById(id);
const RELEASE_EVENTS = ['pointerup', 'pointercancel', 'pointerleave'];

function capture(element, pointerId) {
  try {
    element.setPointerCapture(pointerId);
  } catch {
    // The pointer may already be gone.
  }
}

/** Both arrows act as a single pad, so a thumb can slide between them. */
function bindMovePad({ held, isPlaying, audio }) {
  const pad = byId('move-pad');
  const left = byId('move-left');
  const right = byId('move-right');
  let activePointer = null;

  function steer(direction) {
    held.left = Number(direction < 0);
    held.right = Number(direction > 0);
    left.classList.toggle('is-pressed', direction < 0);
    right.classList.toggle('is-pressed', direction > 0);
  }

  function follow(event) {
    const { left: start, width } = pad.getBoundingClientRect();
    steer(event.clientX > start + width / 2 ? 1 : -1);
  }

  function release(event) {
    if (event.pointerId === activePointer) {
      activePointer = null;
      steer(0);
    }
  }

  pad.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    audio.wake();
    if (isPlaying()) {
      activePointer = event.pointerId;
      capture(pad, activePointer);
      follow(event);
    }
  });
  pad.addEventListener('pointermove', (event) => {
    if (event.pointerId === activePointer && isPlaying()) {
      follow(event);
    }
  });
  pad.addEventListener('pointerup', release);
  pad.addEventListener('pointercancel', release);
}

/** Analogue stick for games that move in every direction. Writes held.x and held.y, from -1 to 1. */
function bindStick({ held, isPlaying, audio }) {
  const pad = byId('move-pad');
  const knob = pad.querySelector('i');
  let activePointer = null;

  function tilt(x, y) {
    held.x = x;
    held.y = y;
    knob.style.translate = `${x * 60}% ${y * 60}%`;
  }

  function follow(event) {
    const { left, top, width, height } = pad.getBoundingClientRect();
    const reach = Math.min(width, height) * 0.36;
    const x = (event.clientX - left - width / 2) / reach;
    const y = (event.clientY - top - height / 2) / reach;
    const length = Math.max(1, Math.hypot(x, y));
    tilt(x / length, y / length);
  }

  function release(event) {
    if (event.pointerId === activePointer) {
      activePointer = null;
      tilt(0, 0);
    }
  }

  pad.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    audio.wake();
    if (isPlaying()) {
      activePointer = event.pointerId;
      capture(pad, activePointer);
      follow(event);
    }
  });
  pad.addEventListener('pointermove', (event) => {
    if (event.pointerId === activePointer && isPlaying()) {
      follow(event);
    }
  });
  pad.addEventListener('pointerup', release);
  pad.addEventListener('pointercancel', release);
}

function bindFireButton({ held, isPlaying, audio }) {
  const button = byId('fire-button');
  button.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    audio.wake();
    if (isPlaying()) {
      held.fire = 1;
      button.classList.add('is-pressed');
    }
  });
  for (const type of RELEASE_EVENTS) {
    button.addEventListener(type, () => {
      held.fire = 0;
      button.classList.remove('is-pressed');
    });
  }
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

function bindKeyboard({ held, isPlaying, audio, onTogglePause, fireKeys, actions, hasStick }) {
  const bindings = {
    ArrowLeft: 'left',
    a: 'left',
    ArrowRight: 'right',
    d: 'right',
    ' ': 'fire',
    ...(hasStick && { ArrowUp: 'up', w: 'up', ArrowDown: 'down', s: 'down' }),
    ...Object.fromEntries(fireKeys.map((key) => [key, 'fire'])),
  };
  const normalise = (key) => (key.length === 1 ? key.toLowerCase() : key);

  addEventListener('keydown', (event) => {
    const key = normalise(event.key);
    if (key === 'p' || key === 'Escape') {
      onTogglePause();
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

function bindMenu({ audio, onStart, onTogglePause }) {
  const start = byId('start-button');
  const pause = byId('pause-button');
  const sound = byId('sound-button');
  // Blurring keeps the space bar from pressing the button again mid-game.
  start.addEventListener('click', () => {
    audio.wake();
    start.blur();
    onStart();
  });
  pause.addEventListener('click', () => {
    pause.blur();
    onTogglePause();
  });
  sound.addEventListener('click', () => {
    sound.setAttribute('aria-pressed', String(audio.toggle()));
    sound.blur();
    audio.wake();
    audio.tone(600, 900, 0.1);
  });
}

export function bindControls({ fireKeys = ['ArrowUp'], actions = {}, onAway, ...options }) {
  if (options.hasStick) {
    bindStick(options);
  } else {
    bindMovePad(options);
  }
  bindFireButton(options);
  bindKeyboard({ ...options, fireKeys, actions });
  bindMenu(options);

  document.addEventListener('touchmove', (event) => event.preventDefault(), { passive: false });
  document.addEventListener('contextmenu', (event) => event.preventDefault());
  document.addEventListener('visibilitychange', () => document.hidden && onAway());
  addEventListener('blur', onAway);
}

/** Clears every visual pressed state, for example when the game pauses. */
export function releaseAll(held) {
  for (const key of Object.keys(held)) {
    held[key] = 0;
  }
  const knob = document.querySelector('#move-pad > i');
  if (knob) {
    knob.style.translate = '0 0';
  }
  document.querySelectorAll('.is-pressed').forEach((element) => element.classList.remove('is-pressed'));
}
