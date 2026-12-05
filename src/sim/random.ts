/** Small seeded generator (mulberry32) so a session can be replayed in tests. */
export type Random = { seed: number };

export function nextRandom(rng: Random): number {
  rng.seed = (rng.seed + 0x6d2b79f5) >>> 0;
  let t = rng.seed;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function pick<T>(rng: Random, items: readonly T[]): T {
  const item = items[Math.floor(nextRandom(rng) * items.length)];
  if (item === undefined) throw new Error('Cannot pick from an empty list');
  return item;
}
