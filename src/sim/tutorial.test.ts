import { expect, test } from 'vitest';
import { createTutorial, stepTutorial, type TutorialEvent, type TutorialState } from './tutorial';
import { createWorld, step, TICK_MS } from './world';

const advance = (state: TutorialState, dt: number, ...kinds: TutorialEvent['kind'][]) =>
  stepTutorial(state, dt, kinds.map(kind => ({ kind })));
const started = () => advance(createTutorial(), 500, 'skip_intro');

test('the intro takes 5 seconds and cues the lever once', () => {
  const before = advance(createTutorial(), 2449);
  expect(before.state.phase).toBe('intro_king');
  expect(before.events).toEqual([]);
  const pull = advance(before.state, 1);
  expect(pull.events).toEqual([{ kind: 'tutorial_overheat' }]);
  const almost = advance(pull.state, 2549);
  expect(almost.state.phase).toBe('intro_king');
  expect(almost.events).toEqual([]);
  const end = advance(almost.state, 1);
  expect(end).toMatchObject({ state: { phase: 'roll_snow', hintMs: 0, idleMs: 0 }, targetId: 'snow_pile', i18nKey: 'tutorial.roll', canSkip: true, events: [] });
});

test('intro skips in the first 500 ms are discarded, not queued', () => {
  const early = advance(createTutorial(), 499, 'skip_intro', 'skip_tutorial');
  expect(early).toMatchObject({ state: { phase: 'intro_king' }, targetId: null, canSkip: false, events: [] });
  const eligible = advance(early.state, 1);
  expect(eligible).toMatchObject({ state: { phase: 'intro_king' }, canSkip: true });
  const skipped = advance(eligible.state, 0, 'skip_intro');
  expect(skipped).toMatchObject({ state: { phase: 'roll_snow', hintMs: 0 }, events: [{ kind: 'tutorial_overheat' }] });
  expect(advance(skipped.state, 1000, 'skip_intro').state.phase).toBe('roll_snow');
});

test('grow, successful shot, wrapping and delivery advance the highlighted target in order', () => {
  const snow = started();
  const roll = advance(snow.state, 1000, 'roll');
  expect(roll.targetId).toBe('snow_pile');
  const aiming = advance(roll.state, 500, 'grow');
  expect(aiming).toMatchObject({ state: { phase: 'throw_snow', idleMs: 0 }, targetId: 'drive', i18nKey: 'tutorial.throw_drive' });
  const missed = advance(aiming.state, 1000, 'throw', 'miss');
  expect(missed).toMatchObject({ state: { phase: 'throw_snow', idleMs: 1000 }, targetId: 'drive' });
  const hit = advance(missed.state, 2000, 'cool');
  expect(hit).toMatchObject({ state: { phase: 'deliver_first', idleMs: 0 }, targetId: 'packing_table', i18nKey: 'tutorial.pack' });
  const wrapped = advance(hit.state, 2000, 'pack-done');
  expect(wrapped).toMatchObject({ state: { phase: 'deliver_first', idleMs: 0 }, targetId: 'window', i18nKey: 'tutorial.deliver' });
  const end = advance(wrapped.state, 1000, 'deliver');
  expect(end).toMatchObject({ state: { phase: 'completed', reason: 'delivered' }, targetId: null, i18nKey: null, canSkip: false });
  expect(advance(end.state, 1000, 'overheat').state).toBe(end.state);
});

test('a successful fast shot can bypass roll, and a cold drive points at the mouse', () => {
  const fast = advance(createTutorial(), 100, 'grow');
  expect(fast).toMatchObject({ state: { phase: 'throw_snow' }, targetId: 'first_mouse', i18nKey: 'tutorial.throw_mouse', events: [] });
  const prepared = advance(fast.state, 200, 'overheat');
  expect(prepared.targetId).toBe('drive');
  const earlyCool = advance(createTutorial(), 2800, 'cool');
  expect(earlyCool).toMatchObject({ state: { phase: 'deliver_first', motorHot: false }, targetId: 'packing_table', events: [] });
  expect(advance(started().state, 200, 'hit').targetId).toBe('packing_table');
});

test('a fast finish bypasses unseen steps without reheating the drive or regressing', () => {
  const wrapped = advance(createTutorial(), 1100, 'pack-done');
  expect(wrapped).toMatchObject({ state: { phase: 'deliver_first' }, targetId: 'window', events: [] });
  expect(advance(wrapped.state, 200, 'grow', 'hit').targetId).toBe('window');
  const done = advance(createTutorial(), 150, 'deliver', 'roll', 'grow');
  expect(done).toMatchObject({ state: { phase: 'completed', reason: 'delivered' }, targetId: null, events: [] });
});

test('the quiet timeout is 15 seconds without progress, including after a change of target', () => {
  const prior = advance(started().state, 14_999);
  expect(prior.targetId).toBe('snow_pile');
  expect(advance(prior.state, 1)).toMatchObject({ state: { phase: 'completed', reason: 'timeout', hintMs: 15_000 }, targetId: null, i18nKey: null, events: [] });
  const newStep = advance(prior.state, 0, 'grow');
  expect(newStep.state).toMatchObject({ phase: 'throw_snow', idleMs: 0, hintMs: 14_999 });
  const repeated = advance(newStep.state, 14_999, 'grow', 'miss', 'throw');
  expect(repeated.state).toMatchObject({ phase: 'throw_snow', idleMs: 14_999 });
  expect(advance(repeated.state, 1).state).toMatchObject({ phase: 'completed', reason: 'timeout' });
});

test('progress cannot extend active hints past 30 seconds total', () => {
  const rolled = advance(started().state, 12_000, 'grow');
  const hit = advance(rolled.state, 12_000, 'hit');
  const wrapped = advance(hit.state, 5999, 'pack-done');
  expect(wrapped.state).toMatchObject({ phase: 'deliver_first', idleMs: 0, hintMs: 29_999 });
  expect(advance(wrapped.state, 10, 'pack-done')).toMatchObject({ state: { phase: 'completed', reason: 'timeout', hintMs: 30_000 }, targetId: null, events: [] });
});

test('long deltas carry only time left after the intro and stop at the hint deadline', () => {
  const intro = advance(createTutorial(), 4900);
  const active = advance(intro.state, 2100);
  expect(active.state).toMatchObject({ phase: 'roll_snow', idleMs: 2000, hintMs: 2000 });
  expect(advance(active.state, 50_000).state).toMatchObject({ phase: 'completed', reason: 'timeout', hintMs: 15_000 });
});

test('skipping hints does not signal completion of the order or change the world', () => {
  const tutorial = advance(started().state, 1000, 'grow');
  const world = createWorld();
  const before = structuredClone(world);
  const skipped = advance(tutorial.state, 10, 'skip_tutorial');
  expect(skipped).toMatchObject({ state: { phase: 'completed', reason: 'skipped' }, targetId: null, events: [] });
  expect(world).toEqual(before);
  step(world, { move: { x: 0, y: 0 }, commands: [] });
  expect(world.tick).toBe(before.tick + 1);
  expect(world.orders.map(order => order.id)).toEqual(before.orders.map(order => order.id));
});

test('the controller accepts unmodified world events from a real snowball flight', () => {
  const world = createWorld();
  const aim = world.mice[0];
  if (!aim) throw new Error('Missing first mouse');
  let guide = stepTutorial(started().state, TICK_MS, step(world, {
    move: { x: 0, y: 0 }, commands: [{ kind: 'begin' }, { kind: 'release', aim: { x: aim.x, y: aim.y } }],
  }));
  expect(guide.state.phase).toBe('throw_snow');
  for (let tick = 0; tick < 35 && guide.state.phase === 'throw_snow'; tick++) {
    guide = stepTutorial(guide.state, TICK_MS, step(world, { move: { x: 0, y: 0 }, commands: [] }));
  }
  expect(guide.targetId).toBe('packing_table');
});

test('300 existing-clock ticks finish the intro and 900 further idle ticks hide the guide', () => {
  let state = createTutorial();
  for (let n = 0; n < 299; n++) state = advance(state, TICK_MS).state;
  expect(state.phase).toBe('intro_king');
  state = advance(state, TICK_MS).state;
  expect(state).toMatchObject({ phase: 'roll_snow', hintMs: 0 });
  for (let n = 0; n < 899; n++) state = advance(state, TICK_MS).state;
  expect(state.phase).toBe('roll_snow');
  expect(advance(state, TICK_MS).state).toMatchObject({ phase: 'completed', hintMs: 15_000 });
});

test('frozen states/events are replayable and invalid deltas do not advance time', () => {
  const state = Object.freeze(createTutorial());
  const events = Object.freeze([Object.freeze({ kind: 'grow' as const })]);
  expect(stepTutorial(state, 210, events)).toEqual(stepTutorial(state, 210, events));
  for (const dt of [-10, NaN, Infinity]) expect(stepTutorial(state, dt, events).state).toBe(state);
});
