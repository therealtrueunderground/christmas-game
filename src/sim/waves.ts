import { rollUpgradeChoices, type UpgradeId } from './upgrades';

export type WaveNumber = 1 | 2 | 3;
type IntermissionWave = Exclude<WaveNumber, 3>;
// All wave and raid delays are in milliseconds, including initialSpawnDelay.
type RaidTiming = Readonly<{ initialSpawnDelay: number; intervalMs: number }>;

export type WaveConfig = Readonly<{
  durationMs: number;
  maxActiveOrders: number;
  orderRefillDelayMs: number;
  goldenChance: number;
  thief: RaidTiming;
  saboteur: RaidTiming;
  overheatRate: number;
  weather: 'calm' | 'wind' | 'blizzard';
  spawnBoss: boolean;
}>;

export const WAVES = {
  1: { durationMs: 65_000, maxActiveOrders: 2, orderRefillDelayMs: 2200, goldenChance: .15,
    thief: { initialSpawnDelay: 7000, intervalMs: 22_000 }, saboteur: { initialSpawnDelay: 15_000, intervalMs: 30_000 },
    overheatRate: .85, weather: 'calm', spawnBoss: false },
  2: { durationMs: 75_000, maxActiveOrders: 3, orderRefillDelayMs: 1600, goldenChance: .18,
    thief: { initialSpawnDelay: 5000, intervalMs: 16_000 }, saboteur: { initialSpawnDelay: 10_000, intervalMs: 22_000 },
    overheatRate: 1, weather: 'wind', spawnBoss: false },
  3: { durationMs: 85_000, maxActiveOrders: 4, orderRefillDelayMs: 1100, goldenChance: .20,
    thief: { initialSpawnDelay: 3500, intervalMs: 12_000 }, saboteur: { initialSpawnDelay: 7500, intervalMs: 16_000 },
    overheatRate: 1.2, weather: 'blizzard', spawnBoss: true },
} as const satisfies Readonly<Record<WaveNumber, WaveConfig>>;

export const BOSS_DEADLINE_MS = 300_000;
const ACTIVE_START_MS = { 1: 0, 2: WAVES[1].durationMs, 3: WAVES[1].durationMs + WAVES[2].durationMs };
// Leave time to finish orders and build traps before the King starts attacking the drive.
export const BOSS_ARRIVAL_MS = ACTIVE_START_MS[3] + 67_500;
// Repeated 60 Hz ticks can land microscopically short of a whole-millisecond deadline.
const EPSILON = 1e-6;

type DefeatReason = 'integrity' | 'timeout';
type Timers = Readonly<{ refillAtMs: number | null; thiefAtMs: number; saboteurAtMs: number }>;
type Run = Readonly<{ seed: number; ownedIds: readonly UpgradeId[]; waveMs: number; activeMs: number }>;
type Playing = Readonly<{ phase: 'wave_active'; wave: WaveNumber; timers: Timers } |
  { phase: 'overtime'; wave: 3; timers: Timers }>;

export type Progression = Run & (Playing | Readonly<
  { phase: 'choosing_upgrade'; wave: IntermissionWave; choices: readonly UpgradeId[] } |
  { phase: 'victory'; wave: 3 } |
  { phase: 'defeat'; wave: WaveNumber; reason: DefeatReason }
>);

export type WaveSnapshot = Readonly<{ integrity: number; activeOrders: number; bossDefeated: boolean }>;
export type WaveEvent =
  { kind: 'order_due' | 'spawn_thief' | 'spawn_saboteur' | 'overtime_started' | 'victory' } |
  { kind: 'wave_started'; wave: WaveNumber; spawnBoss: boolean } |
  { kind: 'upgrade_offered'; wave: IntermissionWave; choices: readonly UpgradeId[] } |
  { kind: 'upgrade_applied'; id: UpgradeId } |
  { kind: 'defeat'; reason: DefeatReason };

type Result = { state: Progression; events: WaveEvent[] };

function startTimers(wave: WaveNumber): Timers {
  return { refillAtMs: null, thiefAtMs: WAVES[wave].thief.initialSpawnDelay, saboteurAtMs: WAVES[wave].saboteur.initialSpawnDelay };
}

export function createProgression(seed = 0): Progression {
  return { phase: 'wave_active', seed: seed >>> 0, wave: 1, waveMs: 0, activeMs: 0, ownedIds: [], timers: startTimers(1) };
}

function nextRaid(nowMs: number, dueMs: number, intervalMs: number, kind: 'spawn_thief' | 'spawn_saboteur', events: WaveEvent[]) {
  if (nowMs + EPSILON < dueMs) return dueMs;
  events.push({ kind });
  // Keep cadence after a delayed frame but do not replay a backlog of spawns.
  return dueMs + (1 + Math.floor((nowMs + EPSILON - dueMs) / intervalMs)) * intervalMs;
}

// Call once per simulation tick. Spawn/order events request one entity; the game owns capacity and instantiation.
export function stepProgression(state: Progression, dtMs: number, snapshot: WaveSnapshot): Result {
  if (!Number.isFinite(dtMs) || dtMs < 0 || (state.phase !== 'wave_active' && state.phase !== 'overtime')) return { state, events: [] };
  const { wave } = state;
  const config = WAVES[wave], startMs = ACTIVE_START_MS[wave];
  const limitMs = wave === 3 ? BOSS_DEADLINE_MS - startMs : config.durationMs;
  const elapsedMs = state.waveMs + dtMs;
  const reachedLimit = elapsedMs + EPSILON >= limitMs;
  const atOvertimeBoundary = wave === 3 && Math.abs(elapsedMs - config.durationMs) <= EPSILON;
  const waveMs = reachedLimit ? limitMs : atOvertimeBoundary ? config.durationMs : elapsedMs;
  const run = { seed: state.seed, ownedIds: state.ownedIds, waveMs, activeMs: startMs + waveMs };

  if (snapshot.integrity <= 0) {
    return { state: { ...run, phase: 'defeat', wave, reason: 'integrity' }, events: [{ kind: 'defeat', reason: 'integrity' }] };
  }
  if (wave === 3 && snapshot.bossDefeated && elapsedMs <= limitMs + EPSILON) {
    return { state: { ...run, phase: 'victory', wave }, events: [{ kind: 'victory' }] };
  }
  if (reachedLimit) {
    if (wave === 3) return { state: { ...run, phase: 'defeat', wave, reason: 'timeout' }, events: [{ kind: 'defeat', reason: 'timeout' }] };
    const choices = rollUpgradeChoices(state.ownedIds, 3, state.seed + wave - 1).map(upgrade => upgrade.id);
    return { state: { ...run, phase: 'choosing_upgrade', wave, choices }, events: [{ kind: 'upgrade_offered', wave, choices }] };
  }

  const events: WaveEvent[] = [];
  const overtime = wave === 3 && waveMs >= config.durationMs;
  if (overtime && state.phase !== 'overtime') events.push({ kind: 'overtime_started' });
  let refillAtMs = null;
  if (snapshot.activeOrders < config.maxActiveOrders) {
    refillAtMs = state.timers.refillAtMs ?? state.waveMs + config.orderRefillDelayMs;
    if (waveMs + EPSILON >= refillAtMs) {
      events.push({ kind: 'order_due' });
      refillAtMs = waveMs + config.orderRefillDelayMs;
    }
  }
  const timers = {
    refillAtMs,
    thiefAtMs: nextRaid(waveMs, state.timers.thiefAtMs, config.thief.intervalMs, 'spawn_thief', events),
    saboteurAtMs: nextRaid(waveMs, state.timers.saboteurAtMs, config.saboteur.intervalMs, 'spawn_saboteur', events),
  };
  return {
    state: overtime ? { ...run, phase: 'overtime', wave: 3, timers } : { ...run, phase: 'wave_active', wave, timers },
    events,
  };
}

export function chooseUpgrade(state: Progression, id: UpgradeId): Result {
  if (state.phase !== 'choosing_upgrade' || !state.choices.includes(id)) return { state, events: [] };
  const wave = state.wave === 1 ? 2 : 3;
  return {
    state: { phase: 'wave_active', wave, waveMs: 0, activeMs: state.activeMs, seed: state.seed,
      ownedIds: [...state.ownedIds, id], timers: startTimers(wave) },
    events: [{ kind: 'upgrade_applied', id }, { kind: 'wave_started', wave, spawnBoss: WAVES[wave].spawnBoss }],
  };
}
