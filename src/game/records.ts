import type { Rank, RunSummary } from '../sim/scoring';

const key = 'nutcracker.records.v1';
const limit = 5;
type Entry = Pick<RunSummary, 'rank' | 'outcome' | 'score' | 'delivered' | 'activeMs'> & { id: string };

function entry(value: unknown): value is Entry {
  if (typeof value !== 'object' || value === null) return false;
  const e = value as Partial<Entry>;
  return typeof e.id === 'string' && /^[0-9a-f]{32}$/.test(e.id) &&
    (['S', 'A', 'B', 'C'] as Rank[]).some(rank => rank === e.rank) &&
    ['victory', 'integrity', 'timeout'].some(outcome => outcome === e.outcome) &&
    [e.score, e.delivered, e.activeMs].every(n => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0);
}

function read(storage: Pick<Storage, 'getItem'>): Entry[] {
  const raw = storage.getItem(key);
  let value: unknown;
  try { value = raw ? JSON.parse(raw) : []; } catch { return []; }
  return Array.isArray(value) ? value.filter(entry) : [];
}

export function records() {
  try { return read(localStorage).slice(0, limit); } catch { return []; }
}

export function saveRecord(id: string, { rank, outcome, score, delivered, activeMs }: RunSummary) {
  try {
    const previous = read(localStorage).filter(row => row.id !== id);
    const list = [...previous, { id, rank, outcome, score, delivered, activeMs }]
      .sort((a, b) => b.score - a.score || Number(b.outcome === 'victory') - Number(a.outcome === 'victory') ||
        b.delivered - a.delivered || a.activeMs - b.activeMs).slice(0, limit);
    localStorage.setItem(key, JSON.stringify(list));
    return { list, placed: list.some(row => row.id === id) };
  } catch { return null; }
}
