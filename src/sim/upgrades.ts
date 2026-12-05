export type PlayerModifiers = {
  snowGrowth: number;
  iceLength: number;
  driftLifetime: number;
  overheatRate: number;
  partPickupRadius: number;
  moveSpeed: number;
};

export const UPGRADES = [
  { id: 'fast-snow', i18nKey: 'upgrades.fastSnow', modifier: 'snowGrowth', multiplier: 1.35 },
  { id: 'long-ice', i18nKey: 'upgrades.longIce', modifier: 'iceLength', multiplier: 2 },
  { id: 'dense-drift', i18nKey: 'upgrades.denseDrift', modifier: 'driftLifetime', multiplier: 1.5 },
  { id: 'thermal-drive', i18nKey: 'upgrades.thermalDrive', modifier: 'overheatRate', multiplier: .7 },
  { id: 'parts-magnet', i18nKey: 'upgrades.partsMagnet', modifier: 'partPickupRadius', multiplier: 1.5 },
  { id: 'fast-boots', i18nKey: 'upgrades.fastBoots', modifier: 'moveSpeed', multiplier: 1.18 },
] as const satisfies readonly { id: string; i18nKey: string; modifier: keyof PlayerModifiers; multiplier: number }[];

export type Upgrade = typeof UPGRADES[number];
export type UpgradeId = Upgrade['id'];

// The session supplies a seed; no ambient randomness so replaying an offer gives the same cards.
export function rollUpgradeChoices(ownedIds: readonly UpgradeId[], count = 3, seed = 0): Upgrade[] {
  if (!Number.isFinite(count) || count < 1) return [];
  const pool = UPGRADES.filter(upgrade => !ownedIds.includes(upgrade.id));
  const size = Math.min(Math.floor(count), pool.length);
  const choices: Upgrade[] = [];
  let rng = seed >>> 0;
  while (choices.length < size) {
    rng = (rng + 0x6d2b79f5) >>> 0;
    // Mulberry32 mixes nearby seeds before picking from the shrinking pool.
    let word = Math.imul(rng ^ rng >>> 15, rng | 1);
    word ^= word + Math.imul(word ^ word >>> 7, word | 61);
    const unit = ((word ^ word >>> 14) >>> 0) / 0x100000000;
    choices.push(...pool.splice(Math.floor(unit * pool.length), 1));
  }
  return choices;
}

export function computeModifiers(ownedIds: readonly UpgradeId[]): PlayerModifiers {
  const modifiers: PlayerModifiers = { snowGrowth: 1, iceLength: 1, driftLifetime: 1, overheatRate: 1, partPickupRadius: 1, moveSpeed: 1 };
  for (const upgrade of UPGRADES) {
    if (ownedIds.includes(upgrade.id)) modifiers[upgrade.modifier] *= upgrade.multiplier;
  }
  return modifiers;
}
