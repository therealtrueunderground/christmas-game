import { TICK_MS } from './world';

export function createFrameClock() { return { partial: 0, freeze: 0 }; }
export function advanceFrame(clock: ReturnType<typeof createFrameClock>, delta: number, tick: () => number) {
  const observed = Math.max(0, Number.isFinite(delta) ? delta : 0);
  const consume = Math.min(clock.freeze, observed);
  clock.freeze -= consume;
  let time = Math.min(observed - consume, TICK_MS * 5);
  while (time > 0) {
    const toTick = TICK_MS - clock.partial;
    if (time + 1e-8 < toTick) { clock.partial += time; return; }
    time = Math.max(0, time - toTick);
    clock.partial = 0;
    const stop = tick();
    const elapsed = Math.min(stop, time);
    clock.freeze = stop - elapsed;
    time -= elapsed;
  }
}
