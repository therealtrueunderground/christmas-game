import { describe, expect, test } from 'vitest';
import { viewFor, WORLD } from './hall';

describe('camera view', () => {
  const screens: [string, number, number][] = [
    ['16:9 monitor', 1920, 1080],
    ['4:3 laptop window', 1024, 768],
    ['20:9 phone held sideways', 800, 360],
    ['21:9 monitor', 2560, 1080],
    ['phone held upright', 360, 800],
  ];

  for (const [name, w, h] of screens) {
    test(`${name}: same shape as the screen and never outside the hall`, () => {
      const view = viewFor(w, h);
      expect(view.width).toBeLessThanOrEqual(WORLD.width);
      expect(view.height).toBeLessThanOrEqual(WORLD.height);
      expect(Math.abs(view.width / view.height - w / h)).toBeLessThan(0.01);
      // One side always spans the whole hall, so nothing is left empty around it.
      expect(view.width === WORLD.width || view.height === WORLD.height).toBe(true);
    });
  }

  test('a 16:9 screen keeps the old 1920x1080 view', () => {
    expect(viewFor(1920, 1080)).toEqual({ width: 1920, height: 1080 });
  });

  test('a zero-sized window does not break the view', () => {
    expect(viewFor(0, 0)).toEqual({ width: 1920, height: 1080 });
  });
});
