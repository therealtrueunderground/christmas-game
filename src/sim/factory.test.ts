import { expect, test } from 'vitest';
import { STATIONS } from '../config/hall';
import { BEAT_WINDOW, BELT_LENGTH, MISS_LOCK, PACK_BEATS } from './factory';
import { place, press, run, startedWorld } from './testing';
import { seconds } from './types';

function firstOrder() {
  const world = startedWorld();
  run(world, seconds(1));
  const order = world.orders[0];
  if (!order) throw new Error('the first client never came');
  return { world, order };
}

test('a toy goes crate -> bench -> belt -> table -> gift -> window', () => {
  const { world, order } = firstOrder();
  const player = world.players[0]!;

  place(world, STATIONS.crate);
  press(world);
  expect(order.stage).toBe('parts');
  expect(player.carry).toBe(order.id);

  place(world, STATIONS.workbench);
  press(world);
  expect(order.stage).toBe('bench');
  run(world, 50);
  expect(order.stage).toBe('belt');
  expect(player.carry).toBeNull();

  run(world, Math.ceil(BELT_LENGTH / 3.2) + 5);
  expect(order.stage).toBe('table');

  place(world, STATIONS.packTable);
  press(world);
  expect(order.stage).toBe('packing');
  for (let beat = 1; beat < PACK_BEATS.length; beat++) {
    run(world, PACK_BEATS[beat]! - PACK_BEATS[beat - 1]! - 1);
    press(world);
  }
  expect(order.stage).toBe('gift');
  expect(order.perfect).toBe(true);

  place(world, STATIONS.window);
  const events = press(world);
  expect(events.some(e => e.kind === 'deliver')).toBe(true);
  expect(world.delivered).toBe(1);
  expect(world.orders).not.toContain(order);
  expect(world.score).toBeGreaterThan(300);
});

test('walking away from the packing table gives the toy back to the table', () => {
  const { world, order } = firstOrder();
  order.stage = 'table';
  place(world, STATIONS.packTable);
  press(world);
  place(world, { x: 900, y: 760 });
  const events = run(world, 1);
  expect(order.stage).toBe('table');
  expect(world.players[0]!.work).toBeNull();
  expect(events).toContainEqual(expect.objectContaining({ kind: 'pack-miss', reason: 'left' }));
});

/** Starts wrapping the first order; a press after `run(world, n)` then lands n + 1 ticks after the first beat. */
function startWrapping() {
  const { world, order } = firstOrder();
  order.stage = 'table';
  place(world, STATIONS.packTable);
  press(world);
  expect(order.stage).toBe('packing');
  return { world, order };
}

test('an early press can be followed by a press on the beat, but the gift is no longer perfect', () => {
  const { world, order } = startWrapping();
  const beat = PACK_BEATS[1]!;
  run(world, beat - 21);
  expect(press(world)).toContainEqual(expect.objectContaining({ kind: 'pack-miss', reason: 'early' }));
  run(world, MISS_LOCK - 1);
  expect(press(world)).toContainEqual(expect.objectContaining({ kind: 'pack-beat', beat: 2 }));
  run(world, PACK_BEATS[2]! - beat - 5);
  press(world);
  expect(order.stage).toBe('gift');
  expect(order.perfect).toBe(false);
});

test('hammering the button never wraps the gift', () => {
  const { world, order } = startWrapping();
  const events = [];
  for (let i = 0; i < 40; i++) {
    events.push(...run(world, 2), ...press(world));
  }
  // Each failed try puts the toy back, and the next press only starts wrapping it again.
  expect(events.some(e => (e.kind === 'pack-beat' && e.beat > 1) || e.kind === 'pack-done')).toBe(false);
  expect(events).toContainEqual(expect.objectContaining({ kind: 'pack-miss', reason: 'late' }));
  expect(order.stage).not.toBe('gift');
});

test('letting a beat go by gives the toy back as soon as its window closes', () => {
  const { world, order } = startWrapping();
  expect(run(world, PACK_BEATS[1]! + BEAT_WINDOW).some(e => e.kind === 'pack-miss')).toBe(false);
  expect(run(world, 1)).toContainEqual(expect.objectContaining({ kind: 'pack-miss', reason: 'late' }));
  expect(order.stage).toBe('table');
});

test('an expired order costs a heart and breaks the combo', () => {
  const { world, order } = firstOrder();
  world.combo.count = 3; world.combo.timer = 100;
  order.deadline = world.tick + 1;
  const events = run(world, 1);
  expect(world.integrity).toBe(2);
  expect(world.combo.count).toBe(0);
  expect(events.some(e => e.kind === 'combo-lost')).toBe(true);
});

test('easy clients wait longer than hard ones', () => {
  const patience = (difficulty: 'easy' | 'hard') => {
    const world = startedWorld({ difficulty, mode: { kind: 'campaign', level: 'blizzard' } });
    run(world, seconds(1));
    return world.orders[0]!.patience;
  };
  expect(patience('easy')).toBeGreaterThan(patience('hard'));
});

test('a hot drive stops the belt', () => {
  const { world, order } = firstOrder();
  order.stage = 'belt'; order.travel = 100;
  world.drive.mode = 'hot';
  run(world, 30);
  expect(order.travel).toBe(100);
});
