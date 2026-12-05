// One combo counter for everything the player does well. Each success inside the window
// raises the multiplier (x2, x3 ... x5); five quiet seconds or a failure resets it.
import type { Level } from '../config/modes';
import { seconds, type Combo, type World, type WorldEvent } from './types';

export const COMBO_WINDOW = seconds(5);
export const COMBO_CAP = 5;

export const POINTS = {
  hitMouse: 100,
  coolHotDrive: 150,
  coolDrive: 60,
  perfectPack: 100,
  deliver: 300,
  goldFactor: 3,
  kingStunned: 200,
  kingHit: 400,
  kingDefeated: 1500,
  heartLeft: 300,
} as const;

export const createCombo = (): Combo => ({ count: 0, timer: 0, best: 0 });
export const multiplier = (combo: Combo) => Math.max(1, Math.min(COMBO_CAP, combo.count));

/** Counts one success and returns the points it is worth with the current multiplier. */
export function scoreSuccess(world: World, base: number) {
  const combo = world.combo;
  combo.count++;
  combo.best = Math.max(combo.best, combo.count);
  combo.timer = COMBO_WINDOW;
  const points = base * multiplier(combo);
  world.score += points;
  return { points, combo: multiplier(combo) };
}

export function breakCombo(world: World, events: WorldEvent[], at = world.players[0] ?? { x: 0, y: 0 }) {
  if (world.combo.count >= 2) events.push({ kind: 'combo-lost', at, count: world.combo.count });
  world.combo.count = 0;
  world.combo.timer = 0;
}

export function tickCombo(world: World, events: WorldEvent[]) {
  if (!world.combo.timer) return;
  world.combo.timer--;
  if (!world.combo.timer) breakCombo(world, events);
}

/** 0-3 stars. A level has to be won to earn any. */
export function starsFor(level: Level, scoreBar: number, score: number, won: boolean) {
  if (!won) return 0;
  const [two, three] = level.stars.map(n => n * scoreBar) as [number, number];
  return score >= three ? 3 : score >= two ? 2 : 1;
}
