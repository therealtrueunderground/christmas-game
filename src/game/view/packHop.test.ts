import { expect, test } from 'vitest';
import { BEAT_WINDOW, PERFECT_WINDOW } from '../../sim/factory';
import { hitStretch, missWobble, packHop, packRing, RING_MIN, RING_TICKS } from './packHop';

test('the packing hop peaks exactly on the beat and squashes on landing', () => {
  expect(packHop(36)).toEqual({ lift: 0, squash: 0 });
  expect(packHop(17).lift).toBeGreaterThan(0);
  expect(packHop(0).lift).toBe(30);
  for (let tick = -12; tick <= 18; tick++) {
    if (tick !== 0) expect(packHop(tick).lift).toBeLessThan(packHop(0).lift);
  }
  expect(packHop(-8).lift).toBe(0);
  expect(packHop(-8).squash).toBeGreaterThan(0);
  expect(packHop(-12)).toEqual({ lift: 0, squash: 0 });
});

test('the ring meets the gift exactly on the beat and shows the hit window', () => {
  expect(packRing(RING_TICKS + 1, false)).toBeNull();
  expect(packRing(-BEAT_WINDOW - 1, false)).toBeNull();
  expect(packRing(0, false)).toMatchObject({ radius: RING_MIN, tone: 'perfect', alpha: 1 });
  expect(packRing(RING_TICKS, false)!.radius).toBeGreaterThan(packRing(10, false)!.radius);
  expect(packRing(PERFECT_WINDOW + 1, false)!.tone).toBe('hit');
  expect(packRing(-BEAT_WINDOW, false)!.tone).toBe('hit');
  expect(packRing(BEAT_WINDOW + 1, false)!.tone).toBe('wait');
  expect(packRing(0, true)!.tone).toBe('locked');
});

test('a hit stretches the gift and a miss shakes it, both only for a moment', () => {
  expect(hitStretch(0)).toBeGreaterThan(0);
  expect(hitStretch(8)).toBe(0);
  expect(hitStretch(-1)).toBe(0);
  expect(Math.abs(missWobble(1))).toBeGreaterThan(0);
  expect(missWobble(18)).toBe(0);
});
