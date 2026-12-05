// Endless mode offers one upgrade between waves.
import { nextRandom, type Random } from './random';

export type Modifiers = {
  snowGrowth: number;
  iceLife: number;
  driftLife: number;
  driveHeat: number;
  handSpeed: number;
  moveSpeed: number;
};

export const UPGRADES = [
  { id: 'fast-snow', modifier: 'snowGrowth', multiplier: 1.35 },
  { id: 'long-ice', modifier: 'iceLife', multiplier: 1.6 },
  { id: 'dense-drift', modifier: 'driftLife', multiplier: 1.5 },
  { id: 'thermal-drive', modifier: 'driveHeat', multiplier: .7 },
  { id: 'quick-hands', modifier: 'handSpeed', multiplier: 1.4 },
  { id: 'fast-boots', modifier: 'moveSpeed', multiplier: 1.18 },
] as const satisfies readonly { id: string; modifier: keyof Modifiers; multiplier: number }[];

export type UpgradeId = typeof UPGRADES[number]['id'];

export function rollUpgrades(owned: readonly UpgradeId[], rng: Random, count = 3): UpgradeId[] {
  const pool: UpgradeId[] = UPGRADES.map(u => u.id).filter(id => !owned.includes(id));
  const choices: UpgradeId[] = [];
  while (choices.length < count && pool.length) choices.push(...pool.splice(Math.floor(nextRandom(rng) * pool.length), 1));
  return choices;
}

export function modifiersFor(owned: readonly UpgradeId[]): Modifiers {
  const result: Modifiers = { snowGrowth: 1, iceLife: 1, driftLife: 1, driveHeat: 1, handSpeed: 1, moveSpeed: 1 };
  for (const upgrade of UPGRADES) if (owned.includes(upgrade.id)) result[upgrade.modifier] *= upgrade.multiplier;
  return result;
}
