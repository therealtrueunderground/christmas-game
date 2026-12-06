import { BEAT_WINDOW, PERFECT_WINDOW } from '../../sim/factory';

// How high the gift on the wrapping table hops around a beat: highest exactly on the beat, so the
// player can press in time by watching it, then a quick fall and a little squash on landing.
const RISE_TICKS = 18;
const FALL_TICKS = 8;
const LAND_TICKS = 4;
const HEIGHT = 30;
const LAND_SQUASH = .12;

export function packHop(ticksUntilBeat: number): { lift: number; squash: number } {
  if (ticksUntilBeat >= 0) {
    const remaining = Math.min(1, ticksUntilBeat / RISE_TICKS);
    return { lift: HEIGHT * (1 - remaining ** 2), squash: 0 };
  }
  const elapsed = -ticksUntilBeat;
  if (elapsed < FALL_TICKS) {
    return { lift: HEIGHT * (1 - (elapsed / FALL_TICKS) ** 2), squash: 0 };
  }
  return { lift: 0, squash: LAND_SQUASH * Math.max(0, 1 - (elapsed - FALL_TICKS) / LAND_TICKS) };
}

// The ring that closes on the gift: it starts wide one beat ahead and meets the gift exactly on the
// beat, so the player sees when to press instead of guessing from the first hop.
export const RING_TICKS = 36;
export const RING_MIN = 36;
const RING_MAX = 100;

export type RingTone = 'wait' | 'hit' | 'perfect' | 'locked';

export function packRing(ticksUntilBeat: number, locked: boolean): { radius: number; tone: RingTone; alpha: number } | null {
  if (ticksUntilBeat > RING_TICKS || ticksUntilBeat < -BEAT_WINDOW) return null;
  const error = Math.abs(ticksUntilBeat);
  const tone: RingTone = locked ? 'locked' : error <= PERFECT_WINDOW ? 'perfect' : error <= BEAT_WINDOW ? 'hit' : 'wait';
  return {
    radius: RING_MIN + (RING_MAX - RING_MIN) * Math.max(0, ticksUntilBeat) / RING_TICKS,
    tone,
    alpha: Math.min(1, .25 + (RING_TICKS - ticksUntilBeat) / 12),
  };
}

/** A hit stretches the gift up for a moment. */
export const hitStretch = (ticksSinceHit: number) => (ticksSinceHit >= 0 && ticksSinceHit < 8 ? .22 * (1 - ticksSinceHit / 8) : 0);

/** An off-beat press shakes the gift sideways; pressing again during the lock keeps it shaking. */
export const missWobble = (ticksSinceMiss: number) =>
  (ticksSinceMiss >= 0 && ticksSinceMiss < 18 ? Math.sin(ticksSinceMiss * 1.3) * 6 * (1 - ticksSinceMiss / 18) : 0);
