import { describe, expect, it } from 'vitest';
import { startedWorld } from '../sim/testing';
import type { WorldEvent } from '../sim/types';
import { earned, readTrophies, TrophyTracker, wearing, type TrophyData } from './trophies';

function memoryStore(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => { data.set(key, value); } };
}

const at = { x: 0, y: 0 };
const packDone = (player: 0 | 1 = 0): WorldEvent => ({ kind: 'pack-done', at, perfect: true, player, points: 0, combo: 0 });
const deliver = (toy: 'dombra' | 'yurt' | 'ugolyok' | 'rabbit'): WorldEvent => ({ kind: 'deliver', at, toy, client: 'girl', points: 300, combo: 1, player: 0 });

function tracker(data?: TrophyData) {
  const store = memoryStore();
  const trophies = data ?? readTrophies(store);
  return { store, data: trophies, tracker: new TrophyTracker(trophies, store, () => 1000) };
}

describe('trophies', () => {
  it('unlocks combo fever on the first x2 and only once', () => {
    const { tracker: t, store } = tracker();
    const world = startedWorld();
    const hit: WorldEvent = { kind: 'hit-mouse', at, points: 200, combo: 2, ball: 1, mice: 1, big: false };
    expect(t.observe([hit], world).trophies).toEqual(['fever']);
    expect(t.observe([hit], world).trophies).toEqual([]);
    expect(readTrophies(store).unlocked.fever).toBe(1000);
  });

  it('needs two mice from one big ball for the strike, and a mouse on the way for the cold calculation', () => {
    const { tracker: t } = tracker();
    const world = startedWorld();
    expect(t.observe([{ kind: 'hit-mouse', at, points: 100, combo: 1, ball: 5, mice: 2, big: false }], world).trophies).toEqual([]);
    expect(t.observe([{ kind: 'hit-mouse', at, points: 100, combo: 1, ball: 6, mice: 2, big: true }], world).trophies).toEqual(['strike']);
    expect(t.observe([{ kind: 'cool-drive', at, points: 60, combo: 1, mice: 0, heat: 1 }], world).trophies).toEqual([]);
    expect(t.observe([{ kind: 'cool-drive', at, points: 60, combo: 1, mice: 1, heat: .3 }], world).trophies).toEqual([]);
    expect(t.observe([{ kind: 'cool-drive', at, points: 60, combo: 1, mice: 1, heat: .8 }], world).trophies).toEqual(['cold-calc']);
  });

  it('counts five gifts in a row without a missed beat, per player', () => {
    const { tracker: t } = tracker();
    const world = startedWorld();
    for (let i = 0; i < 4; i++) t.observe([packDone()], world);
    t.observe([{ kind: 'pack-miss', at, player: 0, reason: 'late' }], world);
    expect(t.observe([packDone()], world).trophies).toEqual([]);
    for (let i = 0; i < 4; i++) t.observe([packDone(1)], world);
    expect(t.observe([packDone()], world).trophies).toEqual([]);
    expect(t.observe([packDone(1)], world).trophies).toEqual(['rhythm']);
  });

  it('keeps the rare toys across shifts until all three are delivered', () => {
    const store = memoryStore();
    const world = startedWorld();
    new TrophyTracker(readTrophies(store), store).observe([deliver('dombra'), deliver('rabbit')], world);
    new TrophyTracker(readTrophies(store), store).observe([deliver('yurt')], world);
    const last = new TrophyTracker(readTrophies(store), store);
    expect(last.observe([deliver('ugolyok')], world).trophies).toEqual(['keeper']);
    expect([...last.goldThisShift]).toEqual(['ugolyok']);
  });

  it('gives the crown for beating the King, flawless only with every heart left', () => {
    const { tracker: t, data } = tracker();
    const world = startedWorld({ mode: { kind: 'campaign', level: 'mouse-king' } });
    world.integrity = 2;
    const won: WorldEvent = { kind: 'king-defeated', at, points: 1500 };
    expect(t.observe([won], world)).toEqual({ trophies: [], rewards: ['crown'] });
    expect(wearing(data, 'crown')).toBe(true);
    world.integrity = 3;
    expect(t.observe([won], world).trophies).toEqual(['flawless']);
  });

  it('opens the secret ice show on the fifth slip of a shift and golden snowballs with the third trophy', () => {
    const { tracker: t, data } = tracker();
    const world = startedWorld();
    const slip: WorldEvent = { kind: 'slip', at };
    t.observe([{ kind: 'king-stunned', at, points: 200, combo: 1, cause: 'ice' }], world);
    t.observe([{ kind: 'king-stunned', at, points: 200, combo: 2, cause: 'drift' }], world);
    expect(earned(data, 'goldenSnow')).toBe(false);
    expect(t.observe([slip, slip, slip, slip], world).trophies).toEqual([]);
    expect(t.observe([slip], world)).toEqual({ trophies: ['ice-show'], rewards: ['goldenSnow'] });
    expect(t.unlockedThisShift).toEqual(['royal-ice', 'fever', 'ice-show']);
  });

  it('drops malformed saves', () => {
    const store = memoryStore({ 'nutcracker.trophies.v1': JSON.stringify({ unlocked: { fever: 'yes', strike: 5, nope: 3 }, gold: ['dombra', 'car'], wearing: { crown: false, goldenSnow: 1 } }) });
    expect(readTrophies(store)).toEqual({ unlocked: { strike: 5 }, gold: ['dombra'], kingBeaten: false, wearing: { goldenSnow: true, crown: false } });
    expect(readTrophies(memoryStore({ 'nutcracker.trophies.v1': '{oops' })).unlocked).toEqual({});
  });
});
