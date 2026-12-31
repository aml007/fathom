/** Pause between shots while the trigger is simply held. */
const HELD_PACE = 0.4;
const CHARGE_TIME = 0.9;
/** Letting go sooner than this gives an ordinary shot. */
const MIN_CHARGE = 0.2;

/**
 * One rule for fingers and keys: every press fires, and holding keeps a calm
 * fire going. Charging silences both, and letting go releases the strong shot.
 */
export function createTrigger() {
  let heldFor = 0;
  let isHeld = false;
  let chargedFor = 0;
  const charge = () => Math.min(1, chargedFor / CHARGE_TIME);

  return {
    /** How far the strong shot has formed, from 0 to 1. */
    get charge() {
      return charge();
    },
    /**
     * Returns the shots due in this frame, and the charge of the strong one if
     * it was let go. `presses` counts taps too short to be seen held.
     */
    pull(dt, { isDown, isCharging = false, presses = 0 }) {
      const isPress = isDown && !isHeld;
      isHeld = isDown;
      if (isCharging) {
        chargedFor += dt;
        heldFor = 0;
        return { shots: presses, released: 0 };
      }
      if (chargedFor > 0) {
        const released = charge();
        chargedFor = heldFor = 0;
        return released < MIN_CHARGE ? { shots: 1, released: 0 } : { shots: 0, released };
      }
      let shots = Math.max(presses, Number(isPress));
      heldFor = isDown && !shots ? heldFor + dt : 0;
      if (heldFor >= HELD_PACE) {
        heldFor = 0;
        shots++;
      }
      return { shots, released: 0 };
    },
    reset() {
      heldFor = chargedFor = 0;
      isHeld = false;
    },
  };
}
