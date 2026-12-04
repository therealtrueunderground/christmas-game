import { expect, test } from 'vitest';
import { BENCH, DEN, FLOOR, MOTOR, SOLIDS } from './layout';
import { createMouse, MOUSE_RADIUS, tickMouse, type IceStrip } from './mouse';
import { distance, overlaps, type Box } from './geometry';
import { createWorld, DRIFT_LIMIT, step, shot } from './world';

const idle = { move: { x: 0, y: 0 }, commands: [] } as const;
const snowyTrack = (x: number, y: number): IceStrip[] => [{ id: 1, a: { x: x - 10, y }, b: { x: x + 10, y }, width: 12, expires: 100 }];

test('slip keeps the incoming heading instead of taking the turn', () => {
  const mouse = createMouse(1, [{ x: 700, y: 790 }, { x: 700, y: 805 }, { x: 900, y: 805 }]);
  mouse.vx = 2;
  const ice = snowyTrack(mouse.x, mouse.y);
  expect(tickMouse(mouse, 1, ice, [], 0)).toBe('slip');
  for (let tick = 2; tick <= 15; tick++) tickMouse(mouse, tick, ice, [], 0);
  expect(mouse.x).toBeGreaterThan(750);
  expect(mouse.y).toBe(790);
  expect(mouse.leg).toBe(1);
  expect(mouse.slip).toBeGreaterThan(0);
});

test.each([
  { obst: 'wall', x: 25, y: 900, sign: -1, drifts: [] },
  { obst: 'station', x: MOTOR.x - MOTOR.radius - MOUSE_RADIUS - 1, y: MOTOR.y, sign: 1, drifts: [] },
  { obst: 'drift', x: 795, y: 910, sign: 1, drifts: [{ id: 5, x: 850, y: 910, radius: 30, expires: 400 }] },
])('slip bounces clear of a $obst and ends immediately', ({ x, y, sign, drifts }) => {
  const mouse = createMouse(1, [{ x, y }, { x, y: y + 35 }]);
  mouse.vx = 4 * sign;
  expect(tickMouse(mouse, 1, snowyTrack(x, y), drifts, 0)).toBe('slip');
  expect(mouse.slip).toBe(0);
  expect(mouse.vx * sign).toBeLessThan(0);
  expect(mouse.x).toBeGreaterThanOrEqual(FLOOR.left + MOUSE_RADIUS);
  expect([...SOLIDS, ...drifts].some(s => overlaps(mouse, MOUSE_RADIUS, s))).toBe(false);
});

test('a mouse routes around a drift without entering its footprint', () => {
  const drift = { id: 1, x: 800, y: 865, radius: 40, expires: 750 };
  const mouse = createMouse(1, [{ x: 650, y: 865 }, { x: 980, y: 865 }]);
  let deviation = 0;
  for (let tick = 1; tick < 380; tick++) {
    tickMouse(mouse, tick, [], [drift], 1, []);
    expect(overlaps(mouse, MOUSE_RADIUS, drift)).toBe(false);
    deviation = Math.max(deviation, Math.abs(mouse.y - 865));
    if (mouse.leg === 2) break;
  }
  expect(deviation).toBeGreaterThan(35);
  expect(mouse.x).toBeCloseTo(980);
  expect(drift.expires).toBe(750);
});

test.each([{ x: 430, y: 650 }, { x: 340, y: 520 }])('blocked corridor melts the obstruction even if a wall blocks the direct line (start $x,$y)', start => {
  const walls: Box[] = [{ left: 400, right: 620, top: 320, bottom: 592 }, { left: 400, right: 620, top: 708, bottom: 1080 }];
  const drift = { id: 1, x: 510, y: 650, radius: 40, expires: 1000 };
  const mouse = createMouse(1, [start, { x: 650, y: 650 }]);
  let foundMelt = false;
  for (let tick = 1; tick < 650; tick++) {
    const blocked = drift.expires > tick;
    tickMouse(mouse, tick, [], blocked ? [drift] : [], blocked ? 1 : 2, walls);
    if (blocked) expect(overlaps(mouse, MOUSE_RADIUS, drift)).toBe(false);
    if (drift.expires < 1000) foundMelt = true;
    if (mouse.leg === 2) break;
  }
  expect(foundMelt).toBe(true);
  expect(mouse.x).toBeCloseTo(650);
});

test('fifth drift replaces the oldest; no drift overlaps a station or den', () => {
  const world = createWorld();
  for (const aim of [{ x: 0, y: 650 }, { x: 0, y: 850 }, { x: 285, y: 1080 }, { x: 545, y: 1100 }, { x: 790, y: 1090 }]) {
    world.player = { x: 500, y: 650 };
    step(world, { ...idle, commands: [{ kind: 'begin' }, { kind: 'release', aim }] });
    for (let i = 0; i < 75 && world.ball; i++) step(world, idle);
    expect(world.drifts.length).toBeLessThanOrEqual(DRIFT_LIMIT);
  }
  expect(world.drifts.map(s => s.id)).toEqual([2, 3, 4, 5]);
  for (const at of [DEN, BENCH]) {
    const endsInside = createWorld();
    endsInside.player = { x: at.x + 100, y: at.y };
    endsInside.ball = { id: 1, pos: endsInside.player, origin: endsInside.player, heading: { x: -1, y: 0 }, radius: 13, speed: 20, remaining: 100, hit: new Set(), combo: 0 };
    for (let i = 0; i < 10 && endsInside.ball; i++) step(endsInside, idle);
    expect(endsInside.drifts).toHaveLength(0);
  }
});

test('guide and actual shot stop at the same static obstruction', () => {
  const world = createWorld();
  const plan = shot(world, BENCH, 13);
  expect(plan).not.toBeNull();
  if (!plan) return;
  expect(distance(plan.end, BENCH)).toBeCloseTo(BENCH.radius + 13);
  step(world, { ...idle, commands: [{ kind: 'begin' }, { kind: 'release', aim: BENCH }] });
  const events = Array.from({ length: 70 }, () => step(world, idle)).flat();
  const miss = events.find(e => e.kind === 'miss');
  expect(miss).toBeDefined();
  expect(distance(miss?.at ?? BENCH, plan.end)).toBeCloseTo(0);
});
