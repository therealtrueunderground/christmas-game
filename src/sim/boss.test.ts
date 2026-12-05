import { expect, test } from 'vitest';
import { createBoss, stepBoss, type BossSnapshot, type BossState } from './boss';
import { TICK_MS } from './world';

const start = { x: 300, y: 600 };
const world: BossSnapshot = {
  wave: 3, player: { x: 780, y: 600 }, motor: { x: 960, y: 500 },
  drifts: [], ice: [], snowballs: [], solids: [],
};
const step = (state: BossState, dt: number, snapshot: Partial<BossSnapshot> = {}) =>
  stepBoss(state, dt, { ...world, ...snapshot });

function until(phase: BossState['phase']) {
  let state = createBoss(start);
  for (let i = 0; i < 500; i++) {
    state = step(state, TICK_MS).state;
    if (state.phase === phase) return state;
  }
  throw new Error(`Boss never entered ${phase}`);
}

function windup() {
  const state = until('telegraph_charge');
  const charge = state.telegraph;
  if (charge?.attack !== 'charge') throw new Error('Missing charge lane');
  return { state, charge };
}

function charged() {
  const { state, charge } = windup();
  return { state: step(state, 1500).state, charge };
}

function stunned() {
  const { state, charge } = charged();
  return step(state, 100, { drifts: [{ ...charge.from, radius: 35 }] }).state;
}

const ball = (id: number, pos: BossState['pos'], radius = 25) => ({ id, pos, radius });

test('dormant on other waves; intro lasts 180 existing sim ticks and entry fires once', () => {
  const initial = createBoss(start);
  expect(step(initial, 8000, { wave: 2 })).toEqual({ state: initial, events: [] });
  expect(step(initial, 8000, { wave: 4 })).toEqual({ state: initial, events: [] });
  const entry = step(initial, TICK_MS);
  expect(entry.state.phase).toBe('intro');
  expect(entry.events).toEqual([{ kind: 'boss_entered', at: start }]);
  let state = entry.state;
  for (let tick = 1; tick < 179; tick++) {
    const next = step(state, TICK_MS);
    expect(next.events).toEqual([]);
    state = next.state;
  }
  expect(state.phase).toBe('intro');
  expect(step(state, TICK_MS).state.phase).toBe('patrol');
});

test('patrol moves and shakes; scepter warns at a locked drive position for 1500 ms', () => {
  const patrol = step(createBoss(start), 3000).state;
  const walking = step(patrol, 500);
  expect(walking.state.pos).not.toEqual(start);
  expect(walking.events).toEqual([{ kind: 'boss_step_shake', at: expect.any(Object) }]);
  let state = walking.state;
  const events = [];
  for (let i = 0; i < 2000 && state.phase === 'patrol'; i++) {
    const next = step(state, 1);
    state = next.state;
    events.push(...next.events);
  }
  expect(state.phase).toBe('telegraph_scepter');
  expect(events).toContainEqual(expect.objectContaining({ kind: 'boss_telegraph', telegraph: expect.objectContaining({ attack: 'scepter', at: world.motor }), durationMs: 1500 }));
  const almost = step(state, 1499, { motor: { x: 1040, y: 720 } });
  expect(almost.state.phase).toBe('telegraph_scepter');
  expect(almost.events).toEqual([]);
  const strike = step(almost.state, 1);
  expect(strike.state.phase).toBe('scepter_strike');
  expect(strike.events.map(e => e.kind)).toEqual(['boss_scepter_overheat', 'boss_spawn_minions']);
  expect(strike.events[0]).toMatchObject({ at: world.motor });
  expect(strike.events[1]).toMatchObject({ count: 2 });
  expect(step(strike.state, 1).events).toEqual([]);
  expect(until('telegraph_charge').telegraph).toMatchObject({ attack: 'charge' });
});

test('charge lasts through the advertised lane without tracking dodges and recovers after a miss', () => {
  const { state, charge } = windup();
  const dodge = { player: { x: 400, y: 1000 } };
  const almost = step(state, 1499.9999, dodge);
  expect(almost.state.phase).toBe('telegraph_charge');
  const launched = step(almost.state, 1, dodge);
  expect(launched.state.phase).toBe('charging');
  expect(launched.state.telegraph).toEqual(charge);
  const end = step(launched.state, 800, dodge);
  expect(end.state.phase).toBe('patrol');
  expect(end.events.some(e => e.kind === 'boss_player_hit')).toBe(false);
});

test('charge hits a player in the lane once without bending the path', () => {
  const { state, charge } = charged();
  const player = { x: charge.from.x + 100, y: charge.from.y };
  const hit = step(state, 130, { player });
  expect(hit.events.filter(e => e.kind === 'boss_player_hit')).toEqual([{ kind: 'boss_player_hit', at: player }]);
  expect(step(hit.state, 100, { player }).events.some(e => e.kind === 'boss_player_hit')).toBe(false);
  expect(hit.state.pos.y).toBeCloseTo(charge.from.y);
});

test.each(['drift', 'ice'] as const)('sweeps through %s on a long step and remains stunned for 3000 ms', cause => {
  const { state, charge } = charged();
  const x = charge.from.x + 260, y = charge.from.y;
  const trap = cause === 'drift' ? { drifts: [{ x, y, radius: 10 }] }
    : { ice: [{ a: { x, y: y - 110 }, b: { x, y: y + 110 }, width: 4 }] };
  const collision = step(state, 650, trap);
  expect(collision.state.phase).toBe('stunned');
  expect(collision.state.pos.x).toBeLessThan(x);
  expect(collision.state.pos.x).toBeGreaterThan(charge.from.x + 100);
  expect(collision.events).toContainEqual({ kind: 'boss_stunned', cause, at: collision.state.pos, durationMs: 3000 });
  const before = step(collision.state, 2999 - collision.state.phaseMs);
  expect(before.state.phase).toBe('stunned');
  expect(step(before.state, 1).state.phase).toBe('patrol');
});

test('charge reports the first trap, not the first item in the snapshot', () => {
  const { state, charge } = charged();
  const { x, y } = charge.from;
  const next = step(state, 700, {
    drifts: [{ x: x + 470, y, radius: 30 }, { x: x + 420, y, radius: 30 }],
    ice: [{ a: { x: x + 210, y }, b: { x: x + 300, y }, width: 5 }],
  });
  expect(next.events).toContainEqual(expect.objectContaining({ kind: 'boss_stunned', cause: 'ice' }));
});

test('an arena obstacle clips the advertised lane; ice behind it cannot stun', () => {
  const first = windup();
  const before = until('scepter_strike');
  const x = first.charge.from.x + 230, y = first.charge.from.y;
  const snapshot = { solids: [{ left: x, right: x + 20, top: y - 150, bottom: y + 150 }] };
  const wind = step(before, 350, snapshot).state;
  expect(wind.telegraph).toMatchObject({ attack: 'charge', to: { x: expect.any(Number) } });
  if (wind.telegraph?.attack !== 'charge') throw new Error('Missing charge');
  expect(wind.telegraph.to.x).toBeLessThan(x);
  const end = step(wind, 2300, { ...snapshot, ice: [{ a: { x: x + 60, y }, b: { x: x + 80, y }, width: 5 }] });
  expect(end.state.phase).toBe('patrol');
  expect(end.events.some(e => e.kind === 'boss_stunned')).toBe(false);
});

test.each(['intro', 'patrol', 'telegraph_scepter', 'scepter_strike', 'telegraph_charge', 'charging'] as const)(
  'large snowballs bounce during %s without damage or replaying the contact', phase => {
    const state = until(phase);
    const snowballs = [ball(1, state.pos)];
    const hit = step(state, 1, { snowballs });
    expect(hit.state.hp).toBe(state.hp);
    expect(hit.events.filter(e => e.kind === 'boss_deflected')).toEqual([{ kind: 'boss_deflected', ballId: 1, at: state.pos }]);
    expect(step(hit.state, 1, { snowballs }).events.some(e => e.kind === 'boss_deflected')).toBe(false);
  });

test('a small snowball cannot damage even a stunned boss', () => {
  const state = stunned();
  expect(state.phase).toBe('stunned');
  const hit = step(state, 1, { snowballs: [ball(1, state.pos, 24.99)] });
  expect(hit.state.hp).toBe(300);
  expect(hit.events).toEqual([{ kind: 'boss_deflected', ballId: 1, at: state.pos }]);
});

test('swept big snowball damage applies once per projectile and carries 75 ms hitstop', () => {
  const state = stunned();
  const { x, y } = state.pos;
  const snowball = { ...ball(1, { x: x + 160, y }), from: { x: x - 160, y } };
  const hit = step(state, 20, { snowballs: [snowball, snowball] });
  expect(hit.state.hp).toBe(200);
  expect(hit.events).toEqual([{ kind: 'boss_damaged', ballId: 1, at: state.pos, damage: 100, hp: 200, strong: true, hitstop: 75 }]);
  expect(step(hit.state, 20, { snowballs: [snowball] }).events).toEqual([]);
});

test('a projectile that contacts before the trap does not become a second hit during stun', () => {
  const { state, charge } = charged();
  const drifts = [{ x: charge.from.x + 260, y: charge.from.y, radius: 22 }];
  const hit = step(state, 650, { player: { x: 300, y: 1000 }, drifts, snowballs: [ball(7, state.pos)] });
  expect(hit.events.map(e => e.kind)).toEqual(['boss_deflected', 'boss_stunned']);
  expect(hit.state.hp).toBe(300);
});

test('a snowball first touching at the exact collision with a drift hits the newly stunned boss', () => {
  const { state, charge } = charged();
  const { x, y } = charge.from;
  const hit = step(state, 120, {
    player: { x: 300, y: 1000 },
    drifts: [{ x: x + 134, y, radius: 10 }],
    snowballs: [ball(1, { x: x + 149, y })],
  });
  expect(hit.events.map(e => e.kind)).toEqual(['boss_stunned', 'boss_damaged']);
  expect(hit.state.hp).toBe(200);
});

test('winning clamps HP to zero and emits defeat exactly once', () => {
  const state = stunned();
  const snowballs = [1, 2, 3, 4].map(id => ball(id, state.pos, 37));
  const victory = step(state, 10, { snowballs });
  expect(victory.state).toMatchObject({ phase: 'defeated', hp: 0 });
  expect(victory.events.map(e => e.kind)).toEqual(['boss_damaged', 'boss_damaged', 'boss_damaged', 'boss_defeated']);
  expect(step(victory.state, 10000, { snowballs })).toEqual({ state: victory.state, events: [] });
});

test('preserves frozen inputs and produces equal results for identical snapshots', () => {
  const state = stunned();
  Object.freeze(state.pos);
  Object.freeze(state.contactIds);
  Object.freeze(state);
  const snowballs = Object.freeze([Object.freeze(ball(1, state.pos))]);
  const snapshot = Object.freeze({ ...world, snowballs });
  const result = stepBoss(state, 20, snapshot);
  expect(result).toEqual(stepBoss(state, 20, snapshot));
  expect(state.hp).toBe(300);
  expect(result.state.hp).toBe(200);
  for (const dt of [0, -1, Infinity, NaN]) expect(stepBoss(state, dt, snapshot)).toEqual({ state, events: [] });
});
