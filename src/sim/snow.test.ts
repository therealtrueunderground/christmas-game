import { expect, test } from 'vitest';
import { createWorld, step, type TickInput, type World } from './world';
import { MOTOR as motor } from './layout';

const idle = { move: { x: 0, y: 0 }, commands: [] } as const;
const east = { ...idle, move: { x: 1, y: 0 } } as const;

function take(world: World, count: number, input: TickInput = idle) {
  return Array.from({ length: count }, () => step(world, input)).flat();
}
function charge(world: World, ticks = 0) {
  step(world, { ...idle, commands: [{ kind: 'begin' }] });
  if (ticks) take(world, ticks, east);
}
function roll(world: World, aim: { x: number; y: number }) {
  return [...step(world, { ...idle, commands: [{ kind: 'release', aim }] }), ...take(world, 125)];
}

test('growth follows distance on snow, stops outside, and caps at giant size', () => {
  const world = createWorld();
  charge(world);
  const initial = world.charge;
  take(world, 20);
  expect(world.charge).toBe(initial);
  take(world, 10, east);
  const increment = world.charge - initial;
  take(world, 10, east);
  expect(world.charge - initial).toBeCloseTo(2 * increment);
  expect(increment).toBeGreaterThan(0);
  take(world, 90, east);
  expect(world.charge).toBe(37);
  const outside = createWorld();
  outside.player = { x: 665, y: 650 };
  charge(outside);
  const before = outside.charge;
  take(outside, 30, east);
  expect(outside.charge - before).toBeCloseTo(15 * .195);
});

test('a miss leaves an ice strip and builds a drift on bare floor', () => {
  const world = createWorld();
  charge(world);
  const events = roll(world, { x: 80, y: 900 });
  expect(events.map(e => e.kind)).toContain('miss');
  expect(events.map(e => e.kind)).toContain('drift');
  expect(world.ice.length).toBe(1);
  expect(world.drifts.length).toBe(1);
  expect(world.ball).toBeNull();
  take(world, 700);
  expect(world.ice).toHaveLength(0);
  expect(world.drifts).toHaveLength(0);
});

test('small ball stops at the first mouse and cannot cool the hot drive behind it', () => {
  const world = createWorld();
  charge(world);
  const events = roll(world, motor);
  expect(events.flatMap(e => e.kind === 'hit' ? [e.combo] : [])).toEqual([1]);
  expect(events.map(e => e.kind)).not.toContain('cool');
  expect(world.motor.mode).toBe('hot');
  expect(world.motor.belt).toBe(0);
});

test('large ball pierces a mouse, melts at the drive and restarts the same conveyor', () => {
  const world = createWorld();
  charge(world, 29);
  const events = roll(world, motor);
  expect(events.flatMap(e => e.kind === 'hit' || e.kind === 'cool' ? [[e.kind, e.combo, e.hitstop]] : [])).toEqual([['hit', 1, 25], ['cool', 2, 35]]);
  expect(world.hits).toBe(1);
  expect(world.motor.mode).toBe('cooled');
  expect(world.motor.belt).toBeGreaterThan(0);
  expect(world.ball).toBeNull();
  expect(world.drifts).toHaveLength(0);
});
