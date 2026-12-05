import { expect, test } from 'vitest';
import { advanceFrame, createFrameClock } from './frameClock';
import { TICK_MS } from './types';

test('steps once per 1/60 s and keeps the remainder', () => {
  const clock = createFrameClock();
  let steps = 0;
  advanceFrame(clock, TICK_MS * 2.5, () => steps++);
  expect(steps).toBe(2);
  advanceFrame(clock, TICK_MS * .5, () => steps++);
  expect(steps).toBe(3);
});

test('a long hitch never runs more than five steps', () => {
  const clock = createFrameClock();
  let steps = 0;
  advanceFrame(clock, 1000, () => steps++);
  expect(steps).toBe(5);
});

test('a hit-stop swallows frame time before stepping again', () => {
  const clock = createFrameClock();
  let steps = 0;
  advanceFrame(clock, TICK_MS, () => { steps++; clock.freeze = 50; });
  advanceFrame(clock, 40, () => steps++);
  expect(steps).toBe(1);
  advanceFrame(clock, 10 + TICK_MS, () => steps++);
  expect(steps).toBe(2);
});
