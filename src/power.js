// ---------------------------------------------------------------------------
// Power meter: fills up slowly over time while a rally is being played.
// When it is FULL, the power arms itself: the player's NEXT head hit is
// automatically a special attack (a power spike). No button needed.
// It never changes how points are scored.
// ---------------------------------------------------------------------------

// Seconds of rally play to fill the meter from empty.
export const SECONDS_TO_FULL = 14;

export function createPowerMeter() {
  return { charge: 0, armed: false, justArmed: false };
}

/**
 * Charge the meter for this frame. When it fills up, the power arms itself.
 * @param {boolean} charging  only true while a rally is live
 */
export function updatePowerMeter(meter, delta, charging) {
  meter.justArmed = false;
  if (meter.armed) return;
  if (charging) meter.charge = Math.min(1, meter.charge + delta / SECONDS_TO_FULL);
  if (meter.charge >= 1) {
    meter.armed = true;
    meter.justArmed = true; // for the "power is full" flash
  }
}

/** The power spike was used by a hit: start charging again from empty. */
export function usePower(meter) {
  meter.armed = false;
  meter.charge = 0;
}

/** Empty the meter (new match). */
export function resetPowerMeter(meter) {
  meter.charge = 0;
  meter.armed = false;
  meter.justArmed = false;
}
