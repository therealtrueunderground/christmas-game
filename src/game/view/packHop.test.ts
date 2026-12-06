import { expect, test } from 'vitest';
import { packHop } from './packHop';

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
