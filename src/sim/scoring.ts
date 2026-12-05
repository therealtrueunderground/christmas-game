import { isGold, type Toy } from './factory';

export type RunScore = ReturnType<typeof createScore>;
export type Rank = 'S' | 'A' | 'B' | 'C';
export type RunSummary = Readonly<{
  outcome: 'victory' | 'integrity' | 'timeout'; rank: Rank; score: number; delivered: number;
  rareToys: readonly Toy[]; maxStrike: number; maxStreak: number; activeMs: number;
}>;

export function createScore() {
  return { streak: 0, maxStreak: 0, maxStrike: 0, lastShot: 0, shotMultiplier: 1, rareToys: new Set<Toy>() };
}

export const fever = ({ streak }: RunScore) => streak >= 6 ? 2 : streak >= 3 ? 1.5 : 1;

export function breakStreak(score: RunScore) { score.streak = 0; }

function perfect(score: RunScore) {
  score.maxStreak = Math.max(score.maxStreak, ++score.streak);
  return fever(score);
}

export function scoreShot(score: RunScore, id: number, combo: number, points: number) {
  if (score.lastShot !== id) {
    score.lastShot = id;
    score.shotMultiplier = perfect(score);
  }
  score.maxStrike = Math.max(score.maxStrike, combo);
  return Math.round(points * score.shotMultiplier);
}

export function scoreDelivery(score: RunScore, toy: Toy, points: number) {
  if (isGold(toy)) score.rareToys.add(toy);
  return Math.round(points * perfect(score));
}

export function summarizeRun(score: RunScore, outcome: RunSummary['outcome'], points: number, delivered: number, activeMs: number): RunSummary {
  const rank = outcome === 'victory' && delivered >= 4 && points >= 5000 ? 'S'
    : outcome === 'victory' && delivered >= 2 && points >= 2500 ? 'A'
    : outcome === 'victory' || delivered >= 2 ? 'B' : 'C';
  return { outcome, rank, score: points, delivered, activeMs: Math.round(activeMs), rareToys: [...score.rareToys],
    maxStrike: score.maxStrike, maxStreak: score.maxStreak };
}
