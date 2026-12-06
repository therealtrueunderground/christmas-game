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
