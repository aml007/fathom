const LEARNT_KEY = 'fathom:second-finger';
const FIRST_SHOWN = 3.5;
const LAST_SHOWN = 10;

function hasLearnt() {
  try {
    return localStorage.getItem(LEARNT_KEY) === '1';
  } catch {
    return false; // Storage can be blocked: the hint simply comes back.
  }
}

/** Teaches the strong shot during play, and never again once it has been fired in any game. */
export function createCoach() {
  const note = document.createElement('p');
  note.id = 'coach';
  note.hidden = true;
  document.getElementById('stage').append(note);
  const isTouch = matchMedia('(hover: none) and (pointer: coarse)').matches;
  const [start, finish] = isTouch
    ? ['Apoya otro dedo', 'Levántalo para lanzar']
    : ['Mantén pulsada la X', 'Suéltala para lanzar'];
  let isLearnt = hasLearnt();
  let clock = 0;

  return {
    update(dt, charge, hasFired) {
      if (isLearnt) {
        return;
      }
      clock += dt;
      if (hasFired) {
        isLearnt = true;
        note.hidden = true;
        try {
          localStorage.setItem(LEARNT_KEY, '1');
        } catch {
          // It lasts for this visit only.
        }
        return;
      }
      const text = charge > 0 ? finish : start;
      if (note.textContent !== text) {
        note.textContent = text;
      }
      note.hidden = charge > 0 ? charge < 1 : clock < FIRST_SHOWN || clock > LAST_SHOWN;
    },
    hide() {
      clock = 0;
      note.hidden = true;
    },
  };
}
