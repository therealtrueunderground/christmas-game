import type { Difficulty, DifficultyTuning, LevelId, Stage } from '../config/modes';
import type { Circle, Point } from './geometry';
import type { Random } from './random';
import type { Modifiers, UpgradeId } from './upgrades';

export const TICKS_PER_SECOND = 60;
export const TICK_MS = 1000 / TICKS_PER_SECOND;
export const seconds = (s: number) => Math.round(s * TICKS_PER_SECOND);

export type Toy = 'rabbit' | 'train' | 'tulpar' | 'dombra' | 'yurt' | 'ugolyok';
export const GOLD_TOYS: readonly Toy[] = ['dombra', 'yurt', 'ugolyok'];
export const PLAIN_TOYS: readonly Toy[] = ['rabbit', 'train', 'tulpar'];
export const isGold = (toy: Toy) => GOLD_TOYS.includes(toy);

export type ClientId = 'girl' | 'boy' | 'miner' | 'grandma';
export const CLIENTS: readonly ClientId[] = ['girl', 'boy', 'miner', 'grandma'];

/** Where an order's toy is right now. */
export type OrderStage =
  | 'crate'    // nothing made yet
  | 'parts'    // a player carries the parts
  | 'bench'    // a player hammers it together
  | 'belt'     // riding the conveyor
  | 'table'    // waiting on the packing table
  | 'packing'  // a player wraps it
  | 'toy'      // a player carries the loose toy (picked up after a mouse dropped it)
  | 'floor'    // lying on the floor after a mouse dropped it
  | 'stolen'   // in a mouse's paws
  | 'gift';    // a player carries the wrapped gift

export type Order = {
  id: number; toy: Toy; client: ClientId;
  stage: OrderStage; travel: number; at: Point | null;
  deadline: number; patience: number; perfect: boolean;
};

export type Work =
  | { kind: 'assemble'; orderId: number; done: number }
  /** `missAt`: the tick of the last off-beat press, which keeps the table deaf for a moment (MISS_LOCK). */
  | { kind: 'pack'; orderId: number; start: number; beats: number; perfect: boolean; missAt: number | null };

export type Player = Point & {
  id: 0 | 1; vx: number; vy: number; facing: Point;
  carry: number | null; work: Work | null;
  charge: number; throwHeld: boolean; throwTicks: number;
  stun: number; walked: number;
};

export type PlayerInput = { move: Point; action: boolean; throwHeld: boolean; aim: Point | null };

export type Ball = { id: number; owner: 0 | 1; origin: Point; pos: Point; heading: Point; radius: number;
  speed: number; left: number; hits: number[] };

export type Drift = Circle & { id: number; age: number; life: number };
/** A puddle. `freeze` grows while it is cold; a frozen puddle is ice. A thawed puddle (`spent`) only dries. */
export type Water = Circle & { id: number; age: number; freeze: number; frozen: boolean; spent: boolean };
export type Ice = { id: number; a: Point; b: Point; width: number; age: number; life: number };

export type MouseRole = 'thief' | 'saboteur';
export type MouseState = 'emerge' | 'run' | 'work' | 'flee' | 'stun' | 'slip' | 'hide';
export type Mouse = Point & {
  id: number; role: MouseRole; state: MouseState; timer: number;
  home: Point; path: Point[]; repath: number; carrying: number | null;
  vx: number; vy: number; facing: -1 | 1;
};

export type KingPhase = 'away' | 'enter' | 'stalk' | 'lever' | 'hunt' | 'aim' | 'charge' | 'stunned' | 'recover' | 'defeated';
export type King = Point & {
  phase: KingPhase; timer: number; hits: number; maxHits: number; facing: -1 | 1;
  path: Point[]; repath: number; dashFrom: Point; dashTo: Point; tagged: boolean; arrived: boolean;
};

export type DriveMode = 'running' | 'hot' | 'cooled';
export type Drive = { mode: DriveMode; heat: number; cooledFor: number; belt: number };

export type Loot = Point & { id: number; toy: Toy };

export type Combo = { count: number; timer: number; best: number };

export type SessionMode = { kind: 'campaign'; level: LevelId } | { kind: 'endless' };
export type SessionPhase = 'ready' | 'play' | 'upgrade' | 'loot' | 'finale' | 'won' | 'lost';
export type LossReason = 'integrity' | 'time';

export type World = {
  mode: SessionMode; difficulty: Difficulty; tuning: DifficultyTuning; stage: Stage; players: Player[];
  phase: SessionPhase; tick: number; clock: number; wave: number; lossReason: LossReason | null;
  rng: Random; serial: number;
  orders: Order[]; nextOrderAt: number; delivered: number; stolen: number; integrity: number;
  drive: Drive; balls: Ball[]; drifts: Drift[]; water: Water[]; ice: Ice[];
  mice: Mouse[]; nextThiefAt: number; nextSaboteurAt: number; king: King;
  /** How many stolen gifts lay on the floor when the King fell. */
  loot: Loot[]; lootTotal: number; score: number; combo: Combo; upgrades: UpgradeId[]; upgradeChoices: UpgradeId[]; modifiers: Modifiers;
  tutorial: boolean;
};

export type WorldEvent =
  | { kind: 'roll-start' | 'roll-grow' | 'snow-melt-in-hands' | 'throw' | 'land' | 'steam' | 'freeze' | 'thaw'; at: Point; size?: number }
  /** `ball`: the snowball's id; `mice`: how many mice it has hit so far, this one included. */
  | { kind: 'hit-mouse'; at: Point; points: number; combo: number; ball: number; mice: number; big: boolean }
  /** `mice`: how many mice the snowball hit on its way to the drive; `heat`: how hot the drive was (1 when overheated). */
  | { kind: 'cool-drive'; at: Point; points: number; combo: number; mice: number; heat: number }
  | { kind: 'overheat' | 'sabotage' | 'slip' | 'mouse-out' | 'toy-dropped' | 'toy-stolen' | 'toy-lost'; at: Point }
  | { kind: 'take-parts' | 'assemble-start' | 'assemble-done' | 'pick-toy'; at: Point; player: 0 | 1 }
  | { kind: 'pack-beat'; at: Point; beat: number; perfect: boolean; player: 0 | 1 }
  /** early: pressed before the beat (it can still be hit); late: the beat went by; left: walked away. */
  | { kind: 'pack-miss'; at: Point; player: 0 | 1; reason: 'early' | 'late' | 'left' }
  | { kind: 'pack-done'; at: Point; perfect: boolean; player: 0 | 1; points: number; combo: number }
  | { kind: 'deliver'; at: Point; toy: Toy; client: ClientId; points: number; combo: number; player: 0 | 1 }
  | { kind: 'order-new'; at: Point; client: ClientId }
  | { kind: 'order-expired'; at: Point; client: ClientId }
  | { kind: 'combo-lost'; at: Point; count: number }
  | { kind: 'king-enter' | 'king-lever' | 'king-aim' | 'king-step' | 'king-deflect' | 'king-retreat'; at: Point }
  | { kind: 'king-stunned'; at: Point; points: number; combo: number; cause: 'drift' | 'ice' }
  | { kind: 'king-hit'; at: Point; points: number; combo: number; left: number }
  | { kind: 'king-defeated'; at: Point; points: number }
  | { kind: 'player-hit'; at: Point; player: 0 | 1 }
  | { kind: 'loot-pick'; at: Point; toy: Toy; player: 0 | 1 }
  | { kind: 'wave-done' | 'go' | 'time-up'; at: Point };
