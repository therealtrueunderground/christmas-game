import { describe, expect, it } from 'vitest';
import { levelUnlocked, readRecords, saveEndless, saveLevel, type EndlessEntry } from './records';

function memoryStore(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => void data.set(key, value) };
}

const shift = (score: number, wave = 1): EndlessEntry =>
  ({ score, wave, delivered: 0, players: 1, difficulty: 'normal', date: '2026-12-05T00:00:00.000Z' });

describe('records', () => {
  it('keeps the best score and the most stars for a level', () => {
    const store = memoryStore();
    expect(saveLevel('first-shift', 'easy', { score: 900, stars: 1 }, store)).toBe(true);
    expect(saveLevel('first-shift', 'easy', { score: 500, stars: 2 }, store)).toBe(false);
    expect(readRecords(store).levels['first-shift']?.easy).toEqual({ score: 900, stars: 2 });
  });

  it('ranks endless shifts and keeps the top five', () => {
    const store = memoryStore();
    for (const score of [100, 500, 300, 200, 400]) saveEndless(shift(score), store);
    expect(saveEndless(shift(450), store)).toBe(2);
    expect(saveEndless(shift(50), store)).toBeNull();
    expect(readRecords(store).endless.map(e => e.score)).toEqual([500, 450, 400, 300, 200]);
  });

  it('does not call a shift with no points a record', () => {
    const store = memoryStore();
    expect(saveEndless(shift(0, 2), store)).toBeNull();
    expect(readRecords(store).endless).toEqual([]);
  });

  it('drops malformed saved data instead of trusting it', () => {
    const store = memoryStore({ 'nutcracker.records.v2': JSON.stringify({ levels: { 'first-shift': { easy: { score: -5, stars: 9 } } }, endless: [{ score: 'lots' }] }) });
    expect(readRecords(store)).toEqual({ levels: {}, endless: [] });
    expect(readRecords(memoryStore({ 'nutcracker.records.v2': '{broken' }))).toEqual({ levels: {}, endless: [] });
  });

  it('opens the next level once the previous one is won', () => {
    const store = memoryStore();
    expect(levelUnlocked(readRecords(store), 'first-shift')).toBe(true);
    expect(levelUnlocked(readRecords(store), 'blizzard')).toBe(false);
    saveLevel('first-shift', 'hard', { score: 1200, stars: 1 }, store);
    expect(levelUnlocked(readRecords(store), 'blizzard')).toBe(true);
  });
});
