// Everything that makes one session easier or harder lives here, so balance is tuned in one place.

export type Difficulty = 'easy' | 'normal' | 'hard';
export const DIFFICULTIES: readonly Difficulty[] = ['easy', 'normal', 'hard'];

export type DifficultyTuning = Readonly<{
  /** Multiplies how long a client waits. */
  patience: number;
  /** Multiplies how fast the drive heats up. */
  heat: number;
  /** Multiplies the time between mouse raids. */
  raidGap: number;
  /** Big snowballs the stunned King has to take. */
  kingHits: number;
  /** Multiplies how fast snow, water and ice change state. */
  thaw: number;
  /** Multiplies stars thresholds. */
  scoreBar: number;
}>;

export const TUNING: Readonly<Record<Difficulty, DifficultyTuning>> = {
  easy: { patience: 1.45, heat: .7, raidGap: 1.45, kingHits: 2, thaw: .75, scoreBar: .7 },
  normal: { patience: 1, heat: 1, raidGap: 1, kingHits: 3, thaw: 1, scoreBar: 1 },
  hard: { patience: .78, heat: 1.3, raidGap: .72, kingHits: 4, thaw: 1.2, scoreBar: 1.3 },
};

export type Weather = 'dusk' | 'night' | 'blizzard';

/** One stretch of play with a fixed set of threats. A campaign level is one stage, endless mode chains them. */
export type Stage = Readonly<{
  seconds: number;
  maxOrders: number;
  /** Seconds between a delivered or failed order and the next client. */
  orderGap: number;
  goldChance: number;
  /** First raid and the gap between raids, in seconds. `null` means this mouse never comes. */
  thief: Readonly<{ first: number; every: number }> | null;
  saboteur: Readonly<{ first: number; every: number }> | null;
  /** Seconds a working drive runs before it overheats on its own. */
  driveRuns: number;
  weather: Weather;
  king: boolean;
}>;

export type LevelId = 'first-shift' | 'blizzard' | 'mouse-king';
export type Level = Stage & Readonly<{ id: LevelId; tutorial: boolean; stars: readonly [number, number] }>;

export const LEVELS: readonly Level[] = [
  { id: 'first-shift', tutorial: true, seconds: 150, maxOrders: 2, orderGap: 4, goldChance: .15,
    thief: { first: 35, every: 30 }, saboteur: null, driveRuns: 30, weather: 'dusk', king: false, stars: [2500, 4500] },
  { id: 'blizzard', tutorial: false, seconds: 180, maxOrders: 3, orderGap: 3, goldChance: .2,
    thief: { first: 15, every: 20 }, saboteur: { first: 30, every: 30 }, driveRuns: 24, weather: 'blizzard', king: false, stars: [4000, 7500] },
  { id: 'mouse-king', tutorial: false, seconds: 210, maxOrders: 2, orderGap: 4, goldChance: .25,
    thief: null, saboteur: null, driveRuns: 28, weather: 'night', king: true, stars: [5000, 9000] },
];

export const levelById = (id: LevelId) => LEVELS.find(level => level.id === id) ?? LEVELS[0]!;

/** Endless mode: each wave lasts a minute, the King visits every third wave. */
export function endlessStage(wave: number): Stage {
  const step = Math.min(wave - 1, 8);
  return {
    seconds: 60,
    maxOrders: Math.min(4, 2 + Math.floor(step / 2)),
    orderGap: Math.max(1.5, 4 - step * .35),
    goldChance: Math.min(.3, .15 + step * .02),
    thief: { first: 8, every: Math.max(10, 24 - step * 2) },
    saboteur: wave >= 2 ? { first: 20, every: Math.max(14, 32 - step * 2) } : null,
    driveRuns: Math.max(16, 30 - step * 1.5),
    weather: wave % 3 === 2 ? 'blizzard' : 'night',
    king: wave % 3 === 0,
  };
}
