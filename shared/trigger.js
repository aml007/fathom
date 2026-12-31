/** Pause between shots while the trigger is simply held. */
const HELD_PACE = 0.4;

/** One rule for fingers and keys: every press fires, and holding keeps a calm fire going. */
export function createTrigger() {
  let heldFor = 0;
  let isHeld = false;

  return {
    /** Returns how many shots are due in this frame. `presses` counts taps too short to be seen held. */
    pull(dt, isDown, presses = 0) {
      let due = Math.max(presses, Number(isDown && !isHeld));
      heldFor = isDown && !due ? heldFor + dt : 0;
      if (heldFor >= HELD_PACE) {
        heldFor = 0;
        due++;
      }
      isHeld = isDown;
      return due;
    },
    reset() {
      heldFor = 0;
      isHeld = false;
    },
  };
}
