// Best results on this device: stars and score for every level and difficulty, top five endless shifts.
import { DIFFICULTIES, LEVELS, type Difficulty, type LevelId } from '../config/modes';

const KEY = 'nutcracker.records.v2';
const ENDLESS_LIMIT = 5;

export type LevelBest = { score: number; stars: number };
export type EndlessEntry = { score: number; wave: number; delivered: number; players: 1 | 2; difficulty: Difficulty; date: string };
export type Records = {
  levels: Partial<Record<LevelId, Partial<Record<Difficulty, LevelBest>>>>;
  endless: EndlessEntry[];
};

type Store = Pick<Storage, 'getItem' | 'setItem'>;

const empty = (): Records => ({ levels: {}, endless: [] });
const count = (n: unknown, max = Number.MAX_SAFE_INTEGER): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0 && n <= max;

/** Reads saved records, dropping anything malformed instead of trusting it. */
export function readRecords(store: Store = localStorage): Records {
  let raw: unknown;
  try { raw = JSON.parse(store.getItem(KEY) ?? 'null'); } catch { return empty(); }
  if (typeof raw !== 'object' || raw === null) return empty();
  const data = raw as Partial<Records>;
  const records = empty();
  for (const level of LEVELS) {
    for (const difficulty of DIFFICULTIES) {
      const best = data.levels?.[level.id]?.[difficulty];
      if (best && count(best.score) && count(best.stars, 3)) (records.levels[level.id] ??= {})[difficulty] = { score: best.score, stars: best.stars };
    }
  }
  if (Array.isArray(data.endless)) {
    records.endless = data.endless.filter((e): e is EndlessEntry =>
      typeof e === 'object' && e !== null && count(e.score) && count(e.wave) && count(e.delivered) &&
      (e.players === 1 || e.players === 2) && DIFFICULTIES.includes(e.difficulty) && typeof e.date === 'string',
    ).slice(0, ENDLESS_LIMIT);
  }
  return records;
}

function write(records: Records, store: Store) {
  try { store.setItem(KEY, JSON.stringify(records)); } catch { /* private mode or full storage: records stay in memory for this session */ }
}

/** Returns true when this is a new best for the level and difficulty. */
export function saveLevel(level: LevelId, difficulty: Difficulty, result: LevelBest, store: Store = localStorage) {
  const records = readRecords(store);
  const best = records.levels[level]?.[difficulty];
  const better = !best || result.score > best.score;
  (records.levels[level] ??= {})[difficulty] = { score: Math.max(result.score, best?.score ?? 0), stars: Math.max(result.stars, best?.stars ?? 0) };
  write(records, store);
  return better;
}

/** Returns the place (1-5) the shift took in the table, or null if it did not make it. A shift with no points is not a record. */
export function saveEndless(entry: EndlessEntry, store: Store = localStorage) {
  if (entry.score <= 0) return null;
  const records = readRecords(store);
  const list = [...records.endless, entry].sort((a, b) => b.score - a.score || b.wave - a.wave).slice(0, ENDLESS_LIMIT);
  records.endless = list;
  write(records, store);
  const place = list.indexOf(entry);
  return place < 0 ? null : place + 1;
}

/** A level is open once the previous one has been won on any difficulty. */
export function levelUnlocked(records: Records, level: LevelId) {
  const index = LEVELS.findIndex(l => l.id === level);
  if (index <= 0) return true;
  const previous = records.levels[LEVELS[index - 1]!.id];
  return DIFFICULTIES.some(d => (previous?.[d]?.stars ?? 0) > 0);
}
