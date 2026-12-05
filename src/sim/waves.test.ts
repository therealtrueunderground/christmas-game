import { expect, test } from 'vitest';
import { computeModifiers, rollUpgradeChoices, UPGRADES } from './upgrades';
import { chooseUpgrade, createProgression, stepProgression, WAVES, type Progression, type WaveSnapshot } from './waves';
import { TICK_MS } from './world';

const intact: WaveSnapshot = { integrity: 3, activeOrders: 0, bossDefeated: false };
const step = (state: Progression, dtMs: number, patch: Partial<WaveSnapshot> = {}) =>
  stepProgression(state, dtMs, { ...intact, ...patch });

function getChoice(state: Progression) {
  if (state.phase !== 'choosing_upgrade') throw new Error(`Expected an upgrade offer; got ${state.phase}`);
  const [id] = state.choices;
  if (id === undefined) throw new Error('The offer is empty');
  return id;
}

function firstOffer(seed = 1800) {
  return step(createProgression(seed), 65_000).state;
}

function secondWave(seed = 1800) {
  const first = firstOffer(seed);
  return chooseUpgrade(first, getChoice(first)).state;
}

function thirdWave(seed = 1800) {
  const second = step(secondWave(seed), 75_000).state;
  return chooseUpgrade(second, getChoice(second)).state;
}

test('rolls three unique, localized upgrades and excludes already owned ones', () => {
  expect(UPGRADES).toHaveLength(6);
  expect(new Set(UPGRADES.map(upgrade => upgrade.id)).size).toBe(6);
  expect(new Set(UPGRADES.map(upgrade => upgrade.i18nKey)).size).toBe(6);
  const first = rollUpgradeChoices([], 3, 1800);
  expect(first).toHaveLength(3);
  expect(new Set(first.map(upgrade => upgrade.id)).size).toBe(3);
  expect(rollUpgradeChoices([], 3, 1800)).toEqual(first);
  const seeds = Array.from({ length: 16 }, (_, seed) => rollUpgradeChoices([], 3, seed).map(upgrade => upgrade.id).join(','));
  expect(new Set(seeds).size).toBeGreaterThan(4);
  const rest = rollUpgradeChoices(first.map(upgrade => upgrade.id));
  expect(new Set([...first, ...rest].map(upgrade => upgrade.id)).size).toBe(6);
});

test('draws only remaining choices, handling zero and exhausted pools', () => {
  const ids = UPGRADES.map(upgrade => upgrade.id);
  const owned = Object.freeze(ids.slice(1));
  expect(rollUpgradeChoices(owned, 99, 17).map(upgrade => upgrade.id)).toEqual(ids.slice(0, 1));
  expect(rollUpgradeChoices(ids)).toEqual([]);
  expect(rollUpgradeChoices([], 0)).toEqual([]);
  expect(rollUpgradeChoices([], -1)).toEqual([]);
  expect(rollUpgradeChoices([], NaN)).toEqual([]);
  expect(rollUpgradeChoices([], 2.9)).toHaveLength(2);
});

test('modifiers start neutral and each upgrade changes exactly its own multiplier', () => {
  const base = { snowGrowth: 1, iceLength: 1, driftLifetime: 1, overheatRate: 1, partPickupRadius: 1, moveSpeed: 1 };
  expect(computeModifiers([])).toEqual(base);
  const effects = {
    'fast-snow': { snowGrowth: 1.35 }, 'long-ice': { iceLength: 2 }, 'dense-drift': { driftLifetime: 1.5 },
    'thermal-drive': { overheatRate: .7 }, 'parts-magnet': { partPickupRadius: 1.5 }, 'fast-boots': { moveSpeed: 1.18 },
  } as const;
  for (const id of Object.keys(effects) as (keyof typeof effects)[]) expect(computeModifiers([id, id])).toEqual({ ...base, ...effects[id] });
  expect(computeModifiers(UPGRADES.map(upgrade => upgrade.id))).toEqual({
    snowGrowth: 1.35, iceLength: 2, driftLifetime: 1.5, overheatRate: .7, partPickupRadius: 1.5, moveSpeed: 1.18,
  });
});

test('weather, order capacity, gold odds and heat rise across the three waves', () => {
  const configs = Object.values(WAVES);
  expect(configs.map(wave => wave.weather)).toEqual(['calm', 'wind', 'blizzard']);
  expect(configs.map(wave => wave.maxActiveOrders)).toEqual([2, 3, 4]);
  expect(configs.map(wave => wave.orderRefillDelayMs)).toEqual([2200, 1600, 1100]);
  expect(configs.map(wave => wave.goldenChance)).toEqual([.15, .18, .20]);
  expect(configs.map(wave => wave.overheatRate)).toEqual([.85, 1, 1.2]);
  expect(configs.map(wave => wave.thief.intervalMs)).toEqual([22_000, 16_000, 12_000]);
  expect(configs.map(wave => wave.saboteur.intervalMs)).toEqual([30_000, 22_000, 16_000]);
  expect(configs.map(wave => wave.spawnBoss)).toEqual([false, false, true]);
});

test('first raids arrive at 7 s and 15 s, then run on separate wave-relative intervals', () => {
  const advance = (state: Progression, dt: number) => step(state, dt, { activeOrders: 2 });
  const before = advance(createProgression(), 6999);
  expect(before.events).toEqual([]);
  const thief = advance(before.state, 1);
  expect(thief.events).toEqual([{ kind: 'spawn_thief' }]);
  const waiting = advance(thief.state, 7999);
  expect(waiting.events).toEqual([]);
  const saboteur = advance(waiting.state, 1);
  expect(saboteur.events).toEqual([{ kind: 'spawn_saboteur' }]);
  const repeatThief = advance(saboteur.state, 14_000);
  expect(repeatThief.events).toEqual([{ kind: 'spawn_thief' }]);
  const repeatSaboteur = advance(repeatThief.state, 16_000);
  expect(repeatSaboteur.events).toEqual([{ kind: 'spawn_saboteur' }]);
});

test('refill waits for an open slot and restarts the delay when capacity is reached', () => {
  const empty = createProgression();
  const full = step(empty, 3000, { activeOrders: 2 });
  expect(full.events).toEqual([]);
  const waiting = step(full.state, 2199, { activeOrders: 1 });
  expect(waiting.events).toEqual([]);
  const refill = step(waiting.state, 1, { activeOrders: 1 });
  expect(refill.events).toEqual([{ kind: 'order_due' }]);
  const blocked = step(refill.state, 899, { activeOrders: 2 });
  const reopened = step(blocked.state, 2199, { activeOrders: 1 });
  expect([...blocked.events, ...reopened.events]).not.toContainEqual({ kind: 'order_due' });
  expect(step(reopened.state, 1, { activeOrders: 1 }).events).toContainEqual({ kind: 'order_due' });
});

test('overdue dispatches are coalesced rather than flooding a lagged frame', () => {
  const jumped = step(createProgression(), 53_000);
  expect(jumped.events).toEqual([{ kind: 'order_due' }, { kind: 'spawn_thief' }, { kind: 'spawn_saboteur' }]);
  expect(step(jumped.state, 1).events).toEqual([]);
  expect(step(jumped.state, 20_000).events.map(event => event.kind)).toEqual(['upgrade_offered']);
});

test('first two waves stop for one upgrade each; no elapsed time or spawns leak across the modal', () => {
  const near = step(createProgression(132), 64_999);
  expect(near.state.phase).toBe('wave_active');
  const offered = step(near.state, 1500);
  expect(offered.state).toMatchObject({ phase: 'choosing_upgrade', wave: 1, activeMs: 65_000 });
  expect(offered.events).toEqual([{ kind: 'upgrade_offered', wave: 1, choices: expect.any(Array) }]);
  expect(step(offered.state, 300_000)).toEqual({ state: offered.state, events: [] });
  expect(firstOffer(132)).toEqual(offered.state);
  if (offered.state.phase !== 'choosing_upgrade') throw new Error('Missing initial offer');
  const { choices } = offered.state;
  const unavailable = UPGRADES.find(upgrade => !choices.includes(upgrade.id));
  if (!unavailable) throw new Error('Missing unavailable upgrade fixture');
  expect(chooseUpgrade(offered.state, unavailable.id)).toEqual({ state: offered.state, events: [] });
  const id = getChoice(offered.state);
  const next = chooseUpgrade(offered.state, id);
  expect(next.events).toEqual([{ kind: 'upgrade_applied', id }, { kind: 'wave_started', wave: 2, spawnBoss: false }]);
  expect(next.state).toMatchObject({ phase: 'wave_active', wave: 2, waveMs: 0, activeMs: 65_000, ownedIds: [id] });
  expect(chooseUpgrade(next.state, id)).toEqual({ state: next.state, events: [] });
  const secondOffer = step(next.state, 75_000);
  expect(secondOffer.state).toMatchObject({ phase: 'choosing_upgrade', wave: 2, activeMs: 140_000 });
  if (secondOffer.state.phase !== 'choosing_upgrade') throw new Error('Missing second offer');
  expect(secondOffer.state.choices).not.toContain(id);
  const second = getChoice(secondOffer.state);
  const final = chooseUpgrade(secondOffer.state, second);
  expect(final.events).toEqual([{ kind: 'upgrade_applied', id: second }, { kind: 'wave_started', wave: 3, spawnBoss: true }]);
  expect(final.state).toMatchObject({ phase: 'wave_active', wave: 3, waveMs: 0, activeMs: 140_000, ownedIds: [id, second] });
});

test('earlier waves ignore a stale boss signal; wave 3 wins immediately on a kill', () => {
  expect(step(createProgression(), 1000, { bossDefeated: true }).state.phase).toBe('wave_active');
  expect(step(secondWave(), 1000, { bossDefeated: true }).state.phase).toBe('wave_active');
  const win = step(thirdWave(), 32_000, { bossDefeated: true });
  expect(win.state).toMatchObject({ phase: 'victory', wave: 3, waveMs: 32_000, activeMs: 172_000 });
  expect(win.events).toEqual([{ kind: 'victory' }]);
  expect(step(win.state, 999_999, { integrity: 0 })).toEqual({ state: win.state, events: [] });
});

test('a living boss enters overtime at 3:45 without resetting raids or offering an upgrade', () => {
  const near = step(thirdWave(), 84_999, { activeOrders: 4 });
  expect(near.state.phase).toBe('wave_active');
  const overtime = step(near.state, 1, { activeOrders: 4 });
  expect(overtime.state).toMatchObject({ phase: 'overtime', activeMs: 225_000, wave: 3, waveMs: 85_000 });
  expect(overtime.events).toEqual([{ kind: 'overtime_started' }]);
  const raid = step(overtime.state, 2500, { activeOrders: 4 });
  expect(raid.events).toContainEqual({ kind: 'spawn_thief' });
  expect(raid.events).not.toContainEqual({ kind: 'overtime_started' });
  const win = step(raid.state, 0, { bossDefeated: true });
  expect(win.state.phase).toBe('victory');
});

test('deadline is 5:00 active time, with a winning hit accepted at the exact boundary', () => {
  const before = step(thirdWave(), 159_999);
  expect(before.state).toMatchObject({ phase: 'overtime', activeMs: 299_999 });
  const expired = step(before.state, 1);
  expect(expired.state).toMatchObject({ phase: 'defeat', activeMs: 300_000, reason: 'timeout' });
  expect(expired.events).toEqual([{ kind: 'defeat', reason: 'timeout' }]);
  expect(step(expired.state, 0, { bossDefeated: true })).toEqual({ state: expired.state, events: [] });
  expect(step(before.state, 1, { bossDefeated: true }).state.phase).toBe('victory');
  expect(step(before.state, 2, { bossDefeated: true }).state.phase).toBe('defeat');
});

test('losing factory integrity beats a simultaneous boss kill and holds the terminal state', () => {
  const failure = step(thirdWave(), 0, { integrity: 0, bossDefeated: true });
  expect(failure.state).toMatchObject({ phase: 'defeat', reason: 'integrity' });
  expect(failure.events).toEqual([{ kind: 'defeat', reason: 'integrity' }]);
  expect(step(failure.state, 50_000)).toEqual({ state: failure.state, events: [] });
});

test.each([
  { start: createProgression, seconds: 65, phase: 'choosing_upgrade', activeMs: 65_000 },
  { start: secondWave, seconds: 75, phase: 'choosing_upgrade', activeMs: 140_000 },
  { start: thirdWave, seconds: 85, phase: 'overtime', activeMs: 225_000 },
  { start: thirdWave, seconds: 160, phase: 'defeat', activeMs: 300_000 },
])('fixed ticks reach $phase at exactly $activeMs ms', ({ start, seconds, phase, activeMs }) => {
  let state = start();
  for (let tick = 0; tick < seconds * 60 - 1; tick++) state = step(state, TICK_MS, { activeOrders: 4 }).state;
  expect(state.phase).not.toBe(phase);
  expect(step(state, TICK_MS, { activeOrders: 4 }).state).toMatchObject({ phase, activeMs });
});

test.each([
  { start: secondWave, cap: 3, delay: 1600 },
  { start: thirdWave, cap: 4, delay: 1100 },
])('wave capacity $cap applies its own $delay ms refill delay', ({ start, cap, delay }) => {
  const full = step(start(), delay, { activeOrders: cap });
  expect(full.events).toEqual([]);
  const waiting = step(full.state, delay - 1, { activeOrders: cap - 1 });
  expect(waiting.events).toEqual([]);
  expect(step(waiting.state, 1, { activeOrders: cap - 1 }).events).toEqual([{ kind: 'order_due' }]);
});

test('the step is replayable and does not mutate input snapshots or offers', () => {
  const state = Object.freeze(createProgression(440));
  const snapshot = Object.freeze({ ...intact });
  expect(stepProgression(state, 65_000, snapshot)).toEqual(stepProgression(state, 65_000, snapshot));
  expect(state.activeMs).toBe(0);
  for (const dt of [-10, NaN, Infinity]) expect(stepProgression(state, dt, snapshot)).toEqual({ state, events: [] });
  const offer = firstOffer();
  if (offer.phase !== 'choosing_upgrade') throw new Error('Missing offer fixture');
  const frozen = Object.freeze({ ...offer, choices: Object.freeze(offer.choices), ownedIds: Object.freeze(offer.ownedIds) });
  expect(chooseUpgrade(frozen, getChoice(frozen)).state.ownedIds).toHaveLength(1);
  expect(frozen.ownedIds).toEqual([]);
  expect(frozen.choices).toHaveLength(3);
});
