/** Shorter rests than this are part of a burst and leave the weapon as it is. */
export const BURST_GAP = 0.2;
const CHARGE_TIME = 0.75;
/** Pause between shots while the trigger is simply held. */
const HELD_PACE = 0.4;

/**
 * One rule for fingers and keys: every press fires, and the longer the rest
 * before it, the stronger the shot. Holding keeps a calm fire going.
 * It counts real seconds, so it charges at the same pace in slow motion.
 */
export function createTrigger() {
  let rest = 0;
  let heldFor = 0;
  let isHeld = false;
  let hasFired = false;

  const chargeAfter = (seconds) => Math.min(1, Math.max(0, (seconds - BURST_GAP) / CHARGE_TIME));

  return {
    /** How loaded the next shot is, from 0 to 1. */
    get charge() {
      return hasFired && !isHeld ? chargeAfter(rest) : 0;
    },
    /** Returns the charge of every shot due in this frame. `presses` counts taps too short to be seen held. */
    pull(dt, isDown, presses = 0) {
      const due = Math.max(presses, Number(isDown && !isHeld));
      const shots = Array.from({ length: due }, (_, i) => (i || isHeld || !hasFired ? 0 : chargeAfter(rest)));
      if (due) {
        rest = heldFor = 0;
        hasFired = true;
      }
      isHeld = isDown;
      if (!isDown) {
        rest += dt;
      } else if ((heldFor += dt) >= HELD_PACE) {
        heldFor = 0;
        shots.push(0);
      }
      return shots;
    },
    reset() {
      rest = heldFor = 0;
      isHeld = hasFired = false;
    },
  };
}
