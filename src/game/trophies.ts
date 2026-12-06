// Trophies: eight feats a player unlocks once and keeps on this device, and the looks they earn.
// They are worked out from the simulation's events, so the simulation itself knows nothing about them.
import { DRIVE_WARM, HEARTS } from '../sim/world';
import { GOLD_TOYS, type Toy, type World, type WorldEvent } from '../sim/types';

export const TROPHIES = ['fever', 'rhythm', 'cold-calc', 'strike', 'royal-ice', 'keeper', 'flawless', 'ice-show'] as const;
export type TrophyId = typeof TROPHIES[number];

/** The secret one shows only a question mark until it is unlocked. */
export const SECRET: ReadonlySet<TrophyId> = new Set(['ice-show']);

export const TROPHY_ICONS: Record<TrophyId, string> = {
  fever: 'ui/icon_combo.png',
  rhythm: 'toys/gift_box.png',
  'cold-calc': 'props/drive_frozen.png',
  strike: 'fx/snowball.png',
  'royal-ice': 'fx/ice_patch.png',
  keeper: 'toys/toy_dombra.png',
  flawless: 'ui/icon_heart.png',
  'ice-show': 'fx/ice_trail.png',
};

/** Gifts in a row wrapped without one missed beat, and mice slipping in one shift, for those trophies. */
export const RHYTHM_STREAK = 5;
export const ICE_SHOW_SLIPS = 5;
/** Golden snowballs come with this many trophies; the crown with beating the Mouse King. */
export const GOLDEN_SNOW_AT = 3;

export type Style = 'goldenSnow' | 'crown';
export const STYLES: readonly Style[] = ['goldenSnow', 'crown'];

export type TrophyData = {
  /** When each trophy was unlocked (ms since 1970). */
  unlocked: Partial<Record<TrophyId, number>>;
  /** Rare Kazakh toys delivered in any shift, for the keeper of traditions. */
  gold: Toy[];
  kingBeaten: boolean;
  /** Which earned looks are switched on. */
  wearing: Record<Style, boolean>;
};

type Store = Pick<Storage, 'getItem' | 'setItem'>;
const KEY = 'nutcracker.trophies.v1';

const empty = (): TrophyData => ({ unlocked: {}, gold: [], kingBeaten: false, wearing: { goldenSnow: true, crown: true } });

/** Reads saved trophies, dropping anything malformed instead of trusting it. */
export function readTrophies(store: Store = localStorage): TrophyData {
  let raw: unknown;
  try { raw = JSON.parse(store.getItem(KEY) ?? 'null'); } catch { return empty(); }
  if (typeof raw !== 'object' || raw === null) return empty();
  const saved = raw as Partial<TrophyData>;
  const data = empty();
  for (const id of TROPHIES) {
    const at = saved.unlocked?.[id];
    if (typeof at === 'number' && Number.isFinite(at) && at > 0) data.unlocked[id] = at;
  }
  if (Array.isArray(saved.gold)) data.gold = GOLD_TOYS.filter(toy => saved.gold?.includes(toy));
  data.kingBeaten = saved.kingBeaten === true;
  for (const style of STYLES) if (typeof saved.wearing?.[style] === 'boolean') data.wearing[style] = saved.wearing[style];
  return data;
}

export function saveTrophies(data: TrophyData, store: Store = localStorage) {
  try { store.setItem(KEY, JSON.stringify(data)); } catch { /* trophies stay for this session only */ }
}

export const unlockedCount = (data: TrophyData) => TROPHIES.filter(id => data.unlocked[id]).length;

/** Whether a look has been earned (it may still be switched off). */
export function earned(data: TrophyData, style: Style) {
  return style === 'goldenSnow' ? unlockedCount(data) >= GOLDEN_SNOW_AT : data.kingBeaten;
}

export const wearing = (data: TrophyData, style: Style) => earned(data, style) && data.wearing[style];

/**
 * Follows one shift. `observe` gets each step's events and returns the trophies they unlocked,
 * already saved; looks earned along the way are reported once through `rewards`.
 */
export class TrophyTracker {
  private rhythm = [0, 0];
  private missed = [false, false];
  private slips = 0;
  /** Gold toys delivered in this shift, for the result card. */
  readonly goldThisShift = new Set<Toy>();
  readonly unlockedThisShift: TrophyId[] = [];

  constructor(private readonly data: TrophyData, private readonly store: Store = localStorage, private readonly now = () => Date.now()) {}

  observe(events: readonly WorldEvent[], world: World): { trophies: TrophyId[]; rewards: Style[] } {
    const before = STYLES.filter(style => earned(this.data, style));
    const found = new Set<TrophyId>();
    for (const event of events) {
      if ('combo' in event && event.combo >= 2) found.add('fever');
      switch (event.kind) {
        case 'hit-mouse':
          if (event.big && event.mice >= 2) found.add('strike');
          break;
        case 'cool-drive':
          if (event.mice >= 1 && event.heat > DRIVE_WARM) found.add('cold-calc');
          break;
        case 'king-stunned':
          if (event.cause === 'ice') found.add('royal-ice');
          break;
        case 'king-defeated':
          this.data.kingBeaten = true;
          if (world.integrity >= HEARTS) found.add('flawless');
          break;
        case 'slip':
          if (++this.slips >= ICE_SHOW_SLIPS) found.add('ice-show');
          break;
        case 'pack-miss':
          this.missed[event.player] = true;
          break;
        case 'pack-done':
          this.rhythm[event.player] = this.missed[event.player] ? 0 : this.rhythm[event.player]! + 1;
          this.missed[event.player] = false;
          if (this.rhythm[event.player]! >= RHYTHM_STREAK) found.add('rhythm');
          break;
        case 'deliver':
          if (!GOLD_TOYS.includes(event.toy)) break;
          this.goldThisShift.add(event.toy);
          if (!this.data.gold.includes(event.toy)) this.data.gold = GOLD_TOYS.filter(toy => toy === event.toy || this.data.gold.includes(toy));
          if (this.data.gold.length === GOLD_TOYS.length) found.add('keeper');
          break;
      }
    }
    const trophies = TROPHIES.filter(id => found.has(id) && !this.data.unlocked[id]);
    for (const id of trophies) {
      this.data.unlocked[id] = this.now();
      this.unlockedThisShift.push(id);
    }
    const rewards = STYLES.filter(style => earned(this.data, style) && !before.includes(style));
    if (trophies.length || rewards.length || events.some(e => e.kind === 'deliver' || e.kind === 'king-defeated')) saveTrophies(this.data, this.store);
    return { trophies, rewards };
  }
}
