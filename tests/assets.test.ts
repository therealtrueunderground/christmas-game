import { expect, test } from 'vitest';
import { images, sounds, acceptsDimensions, frameIndex } from '../src/game/assets/manifest';

test('the PNG inventory is unique and preserves the designer’s geometry', () => {
  const want = {
    'bg/workshop-floor.png': [1920, 1080], 'bg/windows-frame.png': [1920, 320],
    'props/christmas-tree.png': [192, 256], 'props/stations-sheet.png': [128, 128],
    'sprites/nutcracker.png': [64, 96], 'sprites/mice.png': [64, 64],
    'sprites/mouse-king.png': [128, 128], 'sprites/toys.png': [48, 48],
    'sprites/clients.png': [96, 96], 'ui/panel-frames.png': [96, 96],
  };
  expect(Object.values(images)).toHaveLength(10);
  expect(Object.fromEntries(Object.values(images).map(a => [a.path, [a.width, a.height]]))).toEqual(want);
  for (const key of ['christmas-tree', 'stations', 'nutcracker', 'mice', 'mouse-king', 'toys', 'clients'] as const) {
    const [x, y] = images[key].origin;
    expect(x).toBe(.5);
    expect(y).toBeGreaterThanOrEqual(.85);
    expect(y).toBeLessThanOrEqual(1);
  }
});

test('sheet validation accepts rows and rejects incomplete or fractional frames', () => {
  expect(acceptsDimensions(images.nutcracker, 128, 384)).toBe(true);
  expect(acceptsDimensions(images.nutcracker, 64, 96)).toBe(false);
  expect(acceptsDimensions(images.nutcracker, 129, 384)).toBe(false);
  expect(acceptsDimensions(images['workshop-floor'], 1920, 1081)).toBe(false);
  expect(frameIndex('stations', 'motor-cooled')).toBe(5);
  expect(frameIndex('toys', 'karaganda-coal')).toBe(6);
});

test('audio paths match the handoff exactly', () => {
  expect(Object.keys(sounds).sort()).toEqual(['bgm-boss', 'bgm-workshop', 'sfx-boss-laugh', 'sfx-deliver', 'sfx-gold-deliver', 'sfx-hit', 'sfx-pack', 'sfx-pickup', 'sfx-snow-roll', 'sfx-steam', 'sfx-throw']);
  for (const [id, sound] of Object.entries(sounds)) expect(sound.path).toBe(`audio/${id}.mp3`);
});
