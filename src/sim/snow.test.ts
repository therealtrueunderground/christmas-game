import { expect, test } from 'vitest';
import { SNOW_PILE } from '../config/hall';
import { surfaceAt } from './snow';
import { place, run, startedWorld } from './testing';
import { seconds } from './types';

const OPEN_FLOOR = { x: 700, y: 760 };
const throwRight = { x: 1600, y: 760 };

function throwFrom(world: ReturnType<typeof startedWorld>, charge: number) {
  place(world, OPEN_FLOOR);
  world.players[0]!.charge = charge;
  run(world, 1, { throwHeld: true });
  return run(world, 1, { throwHeld: false, aim: throwRight });
}

test('holding throw on the snow pile rolls a growing ball', () => {
  const world = startedWorld();
  place(world, { x: SNOW_PILE.x - 150, y: SNOW_PILE.y });
  run(world, 1, { throwHeld: true });
  const start = world.players[0]!.charge;
  expect(start).toBeGreaterThan(0);
  run(world, 40, { throwHeld: true, move: { x: 1, y: 0 } });
  expect(world.players[0]!.charge).toBeGreaterThan(start);
});

test('no snow can be rolled with full hands or away from the pile', () => {
  const world = startedWorld();
  place(world, OPEN_FLOOR);
  run(world, 5, { throwHeld: true });
  expect(world.players[0]!.charge).toBe(0);
});

test('a thrown ball lands as a drift, melts into water, and the water freezes in a blizzard', () => {
  const world = startedWorld({ mode: { kind: 'campaign', level: 'blizzard' } });
  throwFrom(world, 20);
  expect(world.balls).toHaveLength(1);
  run(world, 80);
  expect(world.balls).toHaveLength(0);
  expect(world.drifts).toHaveLength(1);
  const drift = world.drifts[0]!;
  expect(drift.x).toBeGreaterThan(OPEN_FLOOR.x + 300);

  run(world, seconds(9) + 1);
  expect(world.drifts).toHaveLength(0);
  expect(world.water).toHaveLength(1);
  expect(world.water[0]!.frozen).toBe(false);

  run(world, seconds(2.5) + 1);
  expect(world.water[0]!.frozen).toBe(true);
  expect(surfaceAt(world, world.water[0]!)).toBe('ice');
});

test('at dusk the water just dries', () => {
  const world = startedWorld();
  throwFrom(world, 20);
  run(world, 80 + seconds(9) + 1);
  expect(world.water).toHaveLength(1);
  run(world, seconds(10) + 1);
  expect(world.water).toHaveLength(0);
});

test('snow melts in your hands next to the boiler', () => {
  const world = startedWorld();
  place(world, { x: 1172, y: 1200 });
  world.players[0]!.charge = 15;
  const events = run(world, 40, { throwHeld: true });
  expect(world.players[0]!.charge).toBe(0);
  expect(events.some(e => e.kind === 'snow-melt-in-hands')).toBe(true);
});

test('a big ball packs an ice track behind it', () => {
  const world = startedWorld();
  throwFrom(world, 30);
  run(world, 10);
  expect(world.ice).toHaveLength(1);
});

test('a snowball that hits the drive cools it', () => {
  const world = startedWorld();
  world.drive.mode = 'hot'; world.drive.heat = 1;
  place(world, { x: 930, y: 760 });
  world.players[0]!.charge = 16;
  run(world, 1, { throwHeld: true });
  const events = run(world, 30, { aim: { x: 930, y: 1072 } });
  expect(events.some(e => e.kind === 'cool-drive')).toBe(true);
  expect(world.drive.mode).toBe('cooled');
});
