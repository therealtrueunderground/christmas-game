import { expect, test } from 'vitest';
import { createWorld, step } from './world';
import { computeModifiers } from './upgrades';
import { BELT_LENGTH, nextAction } from './factory';
import { createRun, running, tickRun, upgradeRun } from './run';
import { BOSS_ARRIVAL_MS } from './waves';
import { breakStreak, createScore, fever, scoreDelivery, scoreShot, summarizeRun } from './scoring';
import { DEN, MOTOR, SABOTAGE_PERCH } from './layout';
import { distance } from './geometry';
import { dispatchRaid } from './raids';

const idle = { move: { x: 0, y: 0 }, commands: [] } as const;

test('equipped boots and gloves change actual travel and snow growth', () => {
  const world = Object.assign(createWorld(), { modifiers: computeModifiers(['fast-boots', 'fast-snow']) });
  step(world, { ...idle, move: { x: 1, y: 0 }, commands: [{ kind: 'begin' }] });
  expect(world.player.x).toBeCloseTo(503.54);
  expect(world.charge).toBeCloseTo(13 + 3.54 * .195 * 1.35);
});

test('the magnet extends pickup radius but does not change the station interaction radius', () => {
  const world = Object.assign(createWorld(), { modifiers: computeModifiers(['parts-magnet']) });
  const order = world.orders[0]!;
  order.part = { kind: 'dropped', at: { x: world.player.x + 102, y: world.player.y } };
  expect(nextAction(world)?.kind).toBe('loot');
});

test('the drive with a thermal upgrade stays cool at the old cutoff', () => {
  const world = Object.assign(createWorld(), { modifiers: computeModifiers(['thermal-drive']) });
  world.motor.mode = 'cooled';
  world.tick = 779;
  expect(step(world, idle).some(e => e.kind === 'overheat')).toBe(false);
  expect(world.motor.mode).not.toBe('hot');
});

test('corner assistance slides off the rail end without pulling across the middle', () => {
  const corner = createWorld();
  const middle = createWorld();
  corner.player = { x: 753, y: 358 };
  middle.player = { x: 1000, y: 358 };
  for (let i = 0; i < 6; i++) for (const world of [corner, middle]) step(world, { ...idle, move: { x: 0, y: 1 } });
  expect(corner.player.x).toBeLessThan(748);
  expect(middle.player.x).toBe(1000);
  expect(middle.player.y).toBeLessThan(360);
});

test('one projectile counts once for fever, and the multiplier awards integer points to actual actions', () => {
  const score = createScore();
  expect(scoreShot(score, 1, 1, 100)).toBe(100);
  expect(scoreShot(score, 1, 2, 300)).toBe(300);
  expect(scoreDelivery(score, 'golden-dombra', 1800)).toBe(1800);
  expect(scoreShot(score, 2, 1, 150)).toBe(225);
  expect(fever(score)).toBe(1.5);
  for (const id of [3, 4]) scoreShot(score, id, 1, 100);
  expect(scoreDelivery(score, 'golden-dombra', 1800)).toBe(3600);
  expect(fever(score)).toBe(2);
  breakStreak(score);
  expect(fever(score)).toBe(1);
  expect(summarizeRun(score, 'victory', 7000, 4, 227001)).toMatchObject({ rank: 'S', rareToys: ['golden-dombra'], maxStrike: 2, maxStreak: 6 });
});

test('waves and the king share the cap, and the first exit cannot occur before 7 seconds', () => {
  const run = createRun(12);
  let first = Infinity;
  const peaks = [0, 0, 0];
  for (let i = 0; i < 17_000 && running(run); i++) {
    for (const order of run.world.orders) order.until = 100000 + order.id * 100;
    tickRun(run, idle);
    const count = run.world.mice.filter(mouse => !mouse.rest).length;
    const wave = run.progression.wave - 1;
    peaks[wave] = Math.max(peaks[wave]!, count);
    if (count) first = Math.min(first, run.progression.activeMs);
    if (run.progression.phase === 'choosing_upgrade') upgradeRun(run, run.progression.choices[0]!);
  }
  expect(first).toBeGreaterThanOrEqual(7000 - 1e-6);
  expect(first).toBeLessThanOrEqual(8100);
  expect(peaks[0]).toBe(1);
  expect(peaks[1]).toBe(2);
  expect(peaks[2]).toBe(2);
});

test('a dispatched saboteur cannot camp at a hot drive', () => {
  const run = createRun(12);
  for (let i = 0; i < 1300; i++) tickRun(run, idle);
  expect(run.world.motor.mode).toBe('hot');
  expect(run.world.motor.attacking).toBe(false);
  const mouse = run.world.mice[1]!;
  expect(distance(mouse, SABOTAGE_PERCH)).toBeGreaterThan(50);
});

test('the next mouse leaves at least six seconds after a retreat; a saboteur waits eleven', () => {
  const run = createRun(12);
  const mouse = run.world.mice[1]!;
  for (let i = 0; i < 1200; i++) tickRun(run, idle);
  let retired = 0;
  let outside = false;
  for (let i = 0; i < 2000 && !retired; i++) {
    tickRun(run, idle);
    if (!mouse.rest) outside = true;
    if (outside && mouse.rest) retired = run.world.tick;
  }
  expect(retired).toBeGreaterThan(0);
  expect(distance(mouse, DEN)).toBeLessThan(1);
  dispatchRaid(run.world, 'saboteur');
  dispatchRaid(run.world, 'thief');
  let first = Infinity;
  let secondSaboteur = Infinity;
  for (let i = 0; i < 1600; i++) {
    tickRun(run, idle);
    if (run.world.mice.some(m => !m.rest)) first = Math.min(first, run.world.tick - retired);
    if (!mouse.rest) secondSaboteur = Math.min(secondSaboteur, run.world.tick - retired);
    if (Number.isFinite(first) && Number.isFinite(secondSaboteur)) break;
  }
  expect(first).toBeGreaterThanOrEqual(360);
  expect(secondSaboteur).toBeGreaterThanOrEqual(660);
  expect(Number.isFinite(secondSaboteur)).toBe(true);
});

test('a thief steals at the end of the belt, slows by 27%, and a hit starts the shared cooldown', () => {
  const run = createRun(12);
  for (let i = 0; i < 300; i++) tickRun(run, idle);
  const { world } = run;
  const order = world.orders[0]!;
  order.stage = 'collect';
  order.travel = BELT_LENGTH;
  const thief = world.mice[0]!;
  dispatchRaid(world, 'thief');
  for (let i = 0; i < 450 && order.part.kind === 'attached'; i++) tickRun(run, idle);
  expect(order.part.kind).toBe('stolen');
  expect(thief.speed).toBeCloseTo(2.3 * .73);
  world.player = { x: thief.x + 67, y: thief.y };
  world.charge = 35;
  tickRun(run, { ...idle, commands: [{ kind: 'release', aim: { x: thief.x, y: thief.y } }] });
  for (let i = 0; i < 6 && !thief.stun; i++) tickRun(run, idle);
  expect(thief.stun).toBeGreaterThan(0);
  expect(order.part.kind).toBe('dropped');
  expect(world.den.nextExit - world.tick).toBeGreaterThanOrEqual(360);
});

test('a freshly cooled drive ignores the king and keeps frost for nine seconds', () => {
  const run = createRun(87);
  const world = run.world;
  if (run.progression.phase !== 'wave_active') throw new Error('expected an active wave');
  run.progression = { ...run.progression, wave: 3, waveMs: 72_000, activeMs: 212_000 };
  world.orders[0]!.until = 100_000;
  world.player = { x: 1050, y: 650 };
  world.motor.mode = 'hot';
  world.charge = 37;
  tickRun(run, { ...idle, commands: [{ kind: 'release', aim: MOTOR }] });
  for (let i = 0; i < 30 && world.motor.mode === 'hot'; i++) tickRun(run, idle);
  expect(world.motor.mode).toBe('cooled');
  const cooledAt = world.tick;
  dispatchRaid(world, 'saboteur');
  run.boss = { ...run.boss, phase: 'telegraph_scepter', phaseMs: 1490, telegraph: { attack: 'scepter', at: MOTOR, radius: 112 } };
  const cue = tickRun(run, idle);
  expect(cue.bossEvents.map(e => e.kind)).toContain('boss_scepter_overheat');
  expect(world.motor.mode).toBe('cooled');
  while (world.tick < cooledAt + 539) tickRun(run, idle);
  expect(world.motor.mode).toBe('cooled');
  expect(world.motor.attacking).toBe(false);
  tickRun(run, idle);
  expect(world.motor.mode).toBe('normal');
});

test('a run freezes at offers and places the boss in the late third wave, not on entry', () => {
  const run = createRun(8);
  expect(run.world.orders).toHaveLength(1);
  const advance = (limit: number) => {
    for (let i = 0; i < 18_000 && running(run) && run.progression.activeMs < limit - 1e-6; i++) {
      // Keep the focus on timing; expiration and delivery have their own behavior tests.
      for (const order of run.world.orders) order.until = 100000;
      tickRun(run, idle);
    }
  };
  advance(65_000);
  expect(run.guide.state.reason).toBe('timeout');
  expect(run.progression.phase).toBe('choosing_upgrade');
  const frozen = run.world.tick;
  tickRun(run, { ...idle, move: { x: 1, y: 0 } });
  expect(run.world.tick).toBe(frozen);
  if (run.progression.phase !== 'choosing_upgrade') throw new Error('missing choice');
  expect(upgradeRun(run, run.progression.choices[0]!)).toBe(true);
  expect(run.world.modifiers).toEqual(computeModifiers(run.progression.ownedIds));
  advance(140_000);
  if (run.progression.phase !== 'choosing_upgrade') throw new Error('missing choice');
  expect(upgradeRun(run, run.progression.choices[0]!)).toBe(true);
  advance(BOSS_ARRIVAL_MS - 1000 / 60);
  expect(run.boss.phase).toBe('dormant');
  expect(run.progression.activeMs).toBeCloseTo(BOSS_ARRIVAL_MS - 1000 / 60);
  expect(tickRun(run, idle).bossEvents.map(e => e.kind)).toEqual(['boss_entered']);
  expect(tickRun(run, idle).bossEvents).toEqual([]);
});
