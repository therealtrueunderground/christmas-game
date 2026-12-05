import { TICK_MS } from './types';

/** Turns variable frame times into fixed 60 Hz steps. `freeze` holds the game still for a hit-stop. */
export type FrameClock = { carry: number; freeze: number };
export const createFrameClock = (): FrameClock => ({ carry: 0, freeze: 0 });
const MAX_STEPS = 5;

export function advanceFrame(clock: FrameClock, deltaMs: number, step: () => void) {
  let time = Math.max(0, Number.isFinite(deltaMs) ? deltaMs : 0);
  const frozen = Math.min(clock.freeze, time);
  clock.freeze -= frozen;
  time -= frozen;
  clock.carry += time;
  // Counting whole steps avoids float drift (5 x 16.67 ms can come out a hair short of 5 steps).
  const steps = Math.min(MAX_STEPS, Math.floor(clock.carry / TICK_MS + 1e-6));
  clock.carry = steps === MAX_STEPS ? 0 : Math.max(0, clock.carry - steps * TICK_MS);
  for (let i = 0; i < steps; i++) {
    step();
    if (clock.freeze > 0) { clock.carry = 0; return; }
  }
}
