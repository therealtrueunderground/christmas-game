import { expect, test } from 'vitest';
import { endlessStage, LEVELS } from '../config/modes';
import { starsFor } from './scoring';
import { chooseUpgrade, createWorld, stepWorld } from './world';
import { run, startedWorld } from './testing';

test('the round starts after a short countdown', () => {
  const world = createWorld({ mode: { kind: 'campaign', level: 'first-shift' }, difficulty: 'normal', players: 2, seed: 1 });
  expect(world.phase).toBe('ready');
  expect(world.players).toHaveLength(2);
  const events = [];
  while (world.phase === 'ready') events.push(...stepWorld(world, []));
  expect(events.map(e => e.kind)).toEqual(['go']);
});

test('surviving the first shift wins it with a bonus for every heart left', () => {
  const world = startedWorld();
  world.clock = 1;
  run(world, 1);
  expect(world.phase).toBe('won');
  expect(world.score).toBe(900);
});

test('running out of the King\'s time loses the level', () => {
  const world = startedWorld({ mode: { kind: 'campaign', level: 'mouse-king' } });
  world.clock = 1;
  run(world, 1);
  expect(world.phase).toBe('lost');
  expect(world.lossReason).toBe('time');
});

test('losing every heart ends the round', () => {
  const world = startedWorld();
  world.integrity = 0;
  run(world, 1);
  expect(world.phase).toBe('lost');
  expect(world.lossReason).toBe('integrity');
});

test('an endless wave ends with an upgrade choice and starts the next wave', () => {
  const world = startedWorld({ mode: { kind: 'endless' } });
  world.clock = 1;
  run(world, 1);
  expect(world.phase).toBe('upgrade');
  expect(world.upgradeChoices).toHaveLength(3);
  expect(chooseUpgrade(world, world.upgradeChoices[0]!)).toBe(true);
  expect(world.wave).toBe(2);
  expect(world.phase).toBe('ready');
});

test('endless waves get harder and the King visits every third wave', () => {
  expect(endlessStage(1).king).toBe(false);
  expect(endlessStage(3).king).toBe(true);
  expect(endlessStage(6).maxOrders).toBeGreaterThanOrEqual(endlessStage(1).maxOrders);
  expect(endlessStage(6).driveRuns).toBeLessThan(endlessStage(1).driveRuns);
});

test('the same seed plays out the same way', () => {
  const play = () => {
    const world = startedWorld({ mode: { kind: 'campaign', level: 'blizzard' } });
    run(world, 60 * 40, { move: { x: .3, y: -.2 } });
    return JSON.stringify({ orders: world.orders, mice: world.mice, drive: world.drive, score: world.score });
  };
  expect(play()).toEqual(play());
});

test('stars need a win, then scale with the score', () => {
  const level = LEVELS[0]!;
  expect(starsFor(level, 1, 99_999, false)).toBe(0);
  expect(starsFor(level, 1, 0, true)).toBe(1);
  expect(starsFor(level, 1, level.stars[1], true)).toBe(3);
  expect(starsFor(level, .7, level.stars[0] * .7, true)).toBe(2);
});
