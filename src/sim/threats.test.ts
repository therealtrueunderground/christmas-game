import { expect, test } from 'vitest';
import { FURNITURE } from '../config/hall';
import { kingStruck, summonKing } from './king';
import { stunMouse } from './mice';
import { buildGrid, findPath } from './nav';
import { place, run, startedWorld } from './testing';
import { finishFinale } from './world';
import type { Ball, Mouse, World, WorldEvent } from './types';

function addMouse(world: World, at: { x: number; y: number }, extra: Partial<Mouse> = {}): Mouse {
  const mouse: Mouse = { id: ++world.serial, role: 'saboteur', state: 'work', timer: 0, home: at, x: at.x, y: at.y,
    path: [], repath: 0, carrying: null, vx: 0, vy: 0, facing: 1, ...extra };
  world.mice.push(mouse);
  return mouse;
}

const ball = (radius: number) => ({ radius }) as Ball;

test('a snowball stuns a mouse and scores', () => {
  const world = startedWorld();
  const mouse = addMouse(world, { x: 1100, y: 774 });
  place(world, { x: 700, y: 760 });
  world.players[0]!.charge = 16;
  run(world, 1, { throwHeld: true });
  const events = run(world, 30, { aim: { x: 1100, y: 760 } });
  expect(mouse.state).toBe('stun');
  expect(events.some(e => e.kind === 'hit-mouse')).toBe(true);
  expect(world.score).toBe(100);
});

test('a stunned thief drops the toy on the floor', () => {
  const world = startedWorld();
  run(world, 61);
  const order = world.orders[0]!;
  order.stage = 'stolen';
  const mouse = addMouse(world, { x: 900, y: 1000 }, { role: 'thief', state: 'flee', carrying: order.id });
  const events: WorldEvent[] = [];
  stunMouse(world, mouse, { x: 1, y: 0 }, events);
  expect(order.stage).toBe('floor');
  expect(order.at).not.toBeNull();
  expect(events.map(e => e.kind)).toContain('toy-dropped');
});

test('the King only takes damage while knocked down, and only from a big ball', () => {
  const world = startedWorld({ mode: { kind: 'campaign', level: 'mouse-king' } });
  summonKing(world, []);
  const events: WorldEvent[] = [];
  kingStruck(world, ball(40), events);
  expect(world.king.hits).toBe(3);
  world.king.phase = 'stunned';
  kingStruck(world, ball(14), events);
  expect(world.king.hits).toBe(3);
  kingStruck(world, ball(30), events);
  expect(world.king.hits).toBe(2);
  expect(events.filter(e => e.kind === 'king-deflect')).toHaveLength(2);
});

test('a charging King trips on a drift', () => {
  const world = startedWorld({ mode: { kind: 'campaign', level: 'mouse-king' } });
  summonKing(world, []);
  Object.assign(world.king, { x: 650, y: 1050, phase: 'charge', dashTo: { x: 900, y: 1050 }, tagged: false });
  world.drifts.push({ id: 999, x: 760, y: 1050, radius: 30, age: 0, life: 10_000 });
  run(world, 20);
  expect(world.king.phase).toBe('stunned');
  expect(world.drifts).toHaveLength(0);
});

test('a charging King knocks a player down and costs a heart', () => {
  const world = startedWorld({ mode: { kind: 'campaign', level: 'mouse-king' } });
  summonKing(world, []);
  place(world, { x: 800, y: 1050 });
  Object.assign(world.king, { x: 650, y: 1050, phase: 'charge', dashTo: { x: 1000, y: 1050 }, tagged: false });
  run(world, 30);
  expect(world.integrity).toBe(2);
  expect(world.players[0]!.stun).toBeGreaterThan(0);
});

test('defeating the King leads to the loot hunt, the finale and a win', () => {
  const world = startedWorld({ mode: { kind: 'campaign', level: 'mouse-king' }, difficulty: 'easy' });
  summonKing(world, []);
  world.king.phase = 'stunned';
  world.king.timer = 600;
  for (let i = 0; i < world.tuning.kingHits; i++) kingStruck(world, ball(30), []);
  expect(world.king.phase).toBe('defeated');
  run(world, 1);
  expect(world.phase).toBe('loot');
  expect(world.loot.length).toBeGreaterThanOrEqual(4);
  for (const item of [...world.loot]) { place(world, item); run(world, 1); }
  expect(world.phase).toBe('finale');
  finishFinale(world);
  expect(world.phase).toBe('won');
});

test('mice find a way around furniture', () => {
  const grid = buildGrid(16, Object.values(FURNITURE));
  const from = { x: 1200, y: 1210 };
  const to = { x: 1200, y: 880 };
  const path = findPath(grid, from, to);
  expect(path).not.toBeNull();
  expect(path!.length).toBeGreaterThan(1);
  expect(path![path!.length - 1]).toEqual(to);
});

test('a thief pressed against a shelf corner still gets round it', () => {
  const world = startedWorld();
  run(world, 61);
  const order = world.orders[0]!;
  order.stage = 'table';
  // Right under the bottom shelf, where the shortest way used to clip its corner and hold the mouse there.
  addMouse(world, { x: 1560.3, y: 985 }, { role: 'thief', state: 'run' });
  run(world, 600);
  expect(order.stage).not.toBe('table');
});

test('a drift landing on a fleeing mouse does not trap it', () => {
  const world = startedWorld();
  // Found by a stress run: the mouse sat just inside the edge of the snow and could not take a step.
  const mouse = addMouse(world, { x: 1467.8, y: 1126.6 }, { role: 'thief', state: 'flee', home: { x: 1600, y: 1238 } });
  world.drifts.push({ id: ++world.serial, x: 1526, y: 1127, radius: 43, age: 0, life: 9999 });
  run(world, 60 * 5);
  expect(world.mice).not.toContain(mouse);
});

test('a mouse whose hole is snowed in runs for another one', () => {
  const world = startedWorld();
  const mouse = addMouse(world, { x: 1700, y: 1200 }, { role: 'thief', state: 'flee', home: { x: 1600, y: 1238 } });
  world.drifts.push({ id: ++world.serial, x: 1600, y: 1230, radius: 45, age: 0, life: 9999 });
  run(world, 60 * 10);
  expect(world.mice).not.toContain(mouse);
  expect(mouse.home).not.toEqual({ x: 1600, y: 1238 });
});

test('a big snowball rolls on through a line of mice and says so', () => {
  const world = startedWorld();
  addMouse(world, { x: 1000, y: 774 }, { role: 'thief', state: 'run' });
  addMouse(world, { x: 1150, y: 774 }, { role: 'thief', state: 'run' });
  place(world, { x: 760, y: 760 });
  world.players[0]!.charge = 40;
  run(world, 1, { throwHeld: true });
  const events = run(world, 40, { aim: { x: 1300, y: 760 } });
  const hits = events.filter(e => e.kind === 'hit-mouse');
  expect(hits.map(e => e.kind === 'hit-mouse' && [e.mice, e.big])).toEqual([[1, true], [2, true]]);
});

test('the King comes after a player on the far side of the belt instead of pulling the lever forever', () => {
  const world = startedWorld({ mode: { kind: 'campaign', level: 'mouse-king' } });
  // Up by the snow pile: the belt lies between this spot and the lever.
  place(world, { x: 919, y: 600 });
  summonKing(world, []);
  let longestCharge = 0;
  let levers = 0;
  for (let t = 0; t < 60 * 30; t++) {
    const events = run(world, 1);
    levers += events.filter(e => e.kind === 'king-lever').length;
    if (world.king.phase === 'charge') longestCharge = Math.max(longestCharge, Math.hypot(world.king.dashTo.x - world.king.dashFrom.x, world.king.dashTo.y - world.king.dashFrom.y));
    place(world, { x: 919, y: 600 });
  }
  expect(longestCharge).toBeGreaterThan(200);
  expect(levers).toBeLessThan(5);
});
