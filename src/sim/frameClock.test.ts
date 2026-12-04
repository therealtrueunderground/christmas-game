import { expect, test } from 'vitest';
import { advanceFrame, createFrameClock } from './frameClock';
import { createWorld, step, TICK_MS } from './world';

test.each([25, 60])('%i ms of hitstop does not advance gameplay or accrue time', milliseconds => {
  const clock = createFrameClock();
  const world = createWorld();
  advanceFrame(clock, TICK_MS, () => milliseconds);
  const walk = () => { step(world, { move: { x: 1, y: 0 }, commands: [] }); return 0; };
  advanceFrame(clock, milliseconds - 1, walk);
  advanceFrame(clock, 1, walk);
  expect(world.player.x).toBe(500);
  expect(clock.partial).toBe(0);
  advanceFrame(clock, TICK_MS, walk);
  expect(world.player.x).toBe(505);
});

test('a long frame that begins mid-freeze consumes frozen time before ticking', () => {
  const clock = createFrameClock();
  let steps = 0;
  advanceFrame(clock, TICK_MS * 2, () => { steps++; return 25; });
  expect(steps).toBe(1);
  advanceFrame(clock, 25, () => { steps++; return 0; });
  expect(steps).toBe(2);
  expect(clock.partial).toBeCloseTo(0);
});
