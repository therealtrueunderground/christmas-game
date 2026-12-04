import { expect, test } from 'vitest';
import { createWorld, step, type TickInput } from '../src/sim/world';

const still = { move: { x: 0, y: 0 }, commands: [] } as const;
const east = { x: 1, y: 0 };
const aim = { x: 1300, y: 650 };

function ticks(world: ReturnType<typeof createWorld>, n: number, input: TickInput = still) {
  return Array.from({ length: n }, () => step(world, input)).flat().map(({ kind }) => kind);
}

test('movement is normalized, bounded and deterministic across identical input streams', () => {
  const a = createWorld(), b = createWorld();
  const diagonal = { ...still, move: { x: 1, y: 1 } };
  ticks(a, 1, diagonal);
  expect(Math.hypot(a.player.x - 500, a.player.y - 650)).toBeCloseTo(5);
  ticks(a, 600, diagonal);
  ticks(b, 601, diagonal);
  expect(a).toEqual(b);
  expect(a.player).toEqual({ x: 1896, y: 1056 });
});

test('short throw sweeps the first mouse and stops without hitting the second', () => {
  const world = createWorld();
  expect(step(world, { ...still, commands: [{ kind: 'begin' }, { kind: 'release', aim }] }).map(e => e.kind)).toEqual(['roll', 'throw']);
  expect(ticks(world, 60).filter(kind => kind === 'hit')).toEqual(['hit']);
  expect(world.hits).toBe(1);
  expect(world.ball).toBeNull();
  expect(world.mice[1]?.stun).toBe(0);
});

test('a large ball grows only while moving over snow and pierces both mice', () => {
  const world = createWorld();
  step(world, { ...still, commands: [{ kind: 'begin' }] });
  ticks(world, 30);
  expect(world.charge).toBe(13);
  ticks(world, 25, { ...still, move: east });
  expect(world.charge).toBeGreaterThanOrEqual(25);
  const second = world.mice[1];
  if (!second) throw new Error('Second mouse is missing');
  Object.assign(second, { x: 990, y: 650, route: [{ x: 990, y: 650 }, { x: 1070, y: 650 }], leg: 1, pathRevision: -1 });
  step(world, { ...still, commands: [{ kind: 'release', aim }] });
  expect(ticks(world, 60).filter(kind => kind === 'hit')).toEqual(['hit', 'hit']);
  expect(world.hits).toBe(2);
});

test('cancel, zero-length aim and a begin off snow never spawn a ball', () => {
  const world = createWorld();
  step(world, { ...still, commands: [{ kind: 'begin' }, { kind: 'cancel' }, { kind: 'release', aim }] });
  expect(world.charge).toBe(0);
  expect(world.ball).toBeNull();
  expect(step(world, { ...still, commands: [{ kind: 'begin' }, { kind: 'release', aim: world.player }] }).map(e => e.kind)).toEqual(['roll']);
  expect(world.ball).toBeNull();
  ticks(world, 48, { ...still, move: east });
  expect(step(world, { ...still, commands: [{ kind: 'begin' }, { kind: 'release', aim }] })).toEqual([]);
  expect(world.ball).toBeNull();
});

test('a miss settles at the edge without hitting a target', () => {
  const world = createWorld();
  step(world, { ...still, commands: [{ kind: 'begin' }, { kind: 'release', aim: { x: -100, y: 650 } }] });
  const events = Array.from({ length: 60 }, () => step(world, still)).flat();
  expect(events.map(e => e.kind)).toEqual(['miss', 'drift']);
  expect(events[0]?.at).toEqual({ x: 13, y: 650 });
  expect(world.ball).toBeNull();
});

test('packing is contextual, requires a hit, and completes once until reset', () => {
  const world = createWorld();
  const act = { ...still, commands: [{ kind: 'action' }] } as const;
  expect(step(world, act)).toEqual([]);
  world.player = { x: 1510, y: 680 };
  expect(step(world, act)).toEqual([]);
  const live = createWorld();
  step(live, { ...still, commands: [{ kind: 'begin' }, { kind: 'release', aim }] });
  ticks(live, 60);
  expect(step(live, act)).toEqual([]);
  ticks(live, 55, { ...still, move: { x: 0, y: 1 } });
  ticks(live, 206, { ...still, move: east });
  ticks(live, 28, { ...still, move: { x: 0, y: -1 } });
  expect(step(live, act).map(e => e.kind)).toEqual(['pack']);
  expect(live.packed).toBe(true);
  expect(step(live, act)).toEqual([]);
  expect(createWorld().packed).toBe(false);
});
