import { clamp, distance, type Point } from './geometry';
import { BELT, BENCH, CRATES, PACK, UNLOAD, WINDOWS } from './layout';

const rare = ['golden-dombra', 'ornament-yurt', 'karaganda-coal'] as const;
export type Toy = 'rabbit' | 'locomotive' | typeof rare[number];
export type ItemFrame = Toy | 'red-wagon' | 'wrapped-gift';
export type Part = { kind: 'attached' | 'stolen' | 'lost' | 'held' } | { kind: 'dropped'; at: Point };
export type Order = {
  id: number; slot: 0 | 1; toy: Toy; until: number; patienceTicks?: number; stage: 'parts' | 'bench' | 'belt' | 'collect' | 'pack' | 'window';
  part: Part; travel: number; robbed: boolean; perfect: boolean;
};
export type Carry = { kind: 'materials' | 'toy' | 'gift' | 'part'; orderId: number; frame: ItemFrame };
export type Rhythm = { orderId: number; start: number; beats: number; perfect: boolean };
export type FactoryState = {
  orders: Order[]; carry: Carry | null; rhythm: Rhythm | null; integrity: number; delivered: number; shiftOver: boolean;
  nextOrderAt: number; orderSeq: number; rng: number; orderLimit: 0 | 1 | 2;
};
type Board = FactoryState & { player: Point; tick: number; score: number; directed?: boolean; modifiers?: { partPickupRadius: number } };

export type FactoryEvent =
  | { kind: 'pickup'; at: Point; to: Point; frame: ItemFrame | 'materials'; gold: boolean }
  | { kind: 'assemble' | 'return-part' | 'pack-miss' | 'steal' | 'drop-part' | 'sabotage'; at: Point }
  | { kind: 'pack-pop'; at: Point; beats: number }
  | { kind: 'pack-done'; at: Point; perfect: boolean }
  | { kind: 'deliver'; at: Point; from: Point; slot: 0 | 1; orderId: number; gold: boolean; points: number; toy: Toy }
  | { kind: 'expire'; at: Point; slot: 0 | 1; orderId: number };

export type FactoryEvents = Pick<FactoryEvent[], 'push'>;
export const ORDER_TICKS = 2700;
export const RHYTHM_TICKS = 90;
export const BEATS = [0, 40, 80] as const;
const beltTurn = BELT[1].x - BELT[0].x;
export const BELT_LENGTH = beltTurn + BELT[2].y - BELT[1].y;
export const TOY_NAME: Readonly<Record<Toy, string>> = {
  rabbit: 'Заяц', locomotive: 'Паровоз', 'golden-dombra': 'Золотая домбра', 'ornament-yurt': 'Ёлочная юрта', 'karaganda-coal': 'Карагандинский уголёк',
};
export const isGold = (toy: Toy) => toy !== 'rabbit' && toy !== 'locomotive';
export const partFrame = (order: Order): ItemFrame => order.toy === 'locomotive' ? 'red-wagon' : order.toy;
export const beltPoint = (distance: number): Point => ({ x: BELT[0].x + Math.min(distance, beltTurn), y: BELT[0].y + Math.max(0, distance - beltTurn) });
export const patience = (order: Order, tick: number) => clamp((order.until - tick) / (order.patienceTicks ?? ORDER_TICKS), 0, 1);
export const mood = (order: Order, tick: number) => patience(order, tick) <= .25 ? 'angry' : patience(order, tick) <= .55 ? 'impatient' : 'calm';

export function drawToy(chance: number, pick: number, goldenChance = .18): Toy {
  if (chance < goldenChance) return rare[Math.floor(pick * rare.length)] ?? rare[0];
  return pick < .5 ? 'rabbit' : 'locomotive';
}

function random(state: FactoryState) {
  state.rng = (Math.imul(state.rng, 1664525) + 1013904223) >>> 0;
  return state.rng / 0x100000000;
}

export function queueOrder(state: FactoryState, tick: number, slot: 0 | 1, goldenChance = .18, patienceTicks = ORDER_TICKS) {
  const toy = drawToy(random(state), random(state), goldenChance);
  state.orders.push({ id: ++state.orderSeq, slot, toy, until: tick + patienceTicks, patienceTicks, stage: 'parts',
    part: { kind: 'attached' }, travel: 0, robbed: false, perfect: false });
}

function fillOrders(state: FactoryState, tick: number) {
  while (state.orders.length < state.orderLimit) {
    const slot: 0 | 1 = state.orderLimit === 1 ? (state.orderSeq % 2 === 0 ? 0 : 1) : state.orders.some(o => o.slot === 0) ? 1 : 0;
    queueOrder(state, tick, slot);
  }
}

export function createFactory(seed: number, orderLimit: FactoryState['orderLimit']): FactoryState {
  const state: FactoryState = { orders: [], carry: null, rhythm: null, integrity: 3, delivered: 0, shiftOver: false,
    nextOrderAt: 0, orderSeq: 0, rng: seed >>> 0, orderLimit };
  fillOrders(state, 0);
  return state;
}

function removeOrder(world: Board, order: Order) {
  world.orders = world.orders.filter(o => o.id !== order.id);
  if (world.carry?.orderId === order.id) world.carry = null;
  if (world.rhythm?.orderId === order.id) world.rhythm = null;
  world.nextOrderAt = world.tick + 84;
}

export function tickFactory(world: Board, hot: boolean, events: FactoryEvents) {
  for (const order of world.orders) {
    if (order.until > world.tick) continue;
    removeOrder(world, order);
    world.integrity--;
    events.push({ kind: 'expire', at: WINDOWS[order.slot], slot: order.slot, orderId: order.id });
    if (!world.integrity) {
      world.shiftOver = true; world.orders = []; world.carry = null; world.rhythm = null;
      return;
    }
  }
  if (!world.directed && world.tick >= world.nextOrderAt) fillOrders(world, world.tick);
  if (world.rhythm && (world.tick - world.rhythm.start >= RHYTHM_TICKS || distance(world.player, PACK) > PACK.reach)) {
    world.rhythm = null;
    events.push({ kind: 'pack-miss', at: PACK });
  }
  if (hot) return;
  for (const order of world.orders) {
    if (order.stage !== 'belt') continue;
    const ahead = world.orders.filter(o => o.id !== order.id && o.stage === 'belt' && o.travel > order.travel);
    const limit = Math.min(BELT_LENGTH, ...ahead.map(o => o.travel - 66));
    order.travel = Math.max(order.travel, Math.min(limit, order.travel + 2.6));
    if (order.travel === BELT_LENGTH && order.part.kind === 'attached') order.stage = 'collect';
  }
}

type Station = Point & { reach: number };
export type Action = { kind: 'loot' | 'deliver' | 'pack' | 'assemble' | 'materials' | 'collect' | 'return' | 'spare'; order: Order; at: Point };

export function nextAction(world: Board): Action | null {
  if (world.shiftOver) return null;
  const near = (p: Station) => distance(world.player, p) <= p.reach;
  const held = world.carry;
  if (!held) {
    for (const order of world.orders) {
      if (order.part.kind === 'dropped' && distance(world.player, order.part.at) <= 78 * (world.modifiers?.partPickupRadius ?? 1)) return { kind: 'loot', order, at: order.part.at };
    }
    const item = world.orders.find(o => o.stage === 'collect');
    if (item && near(UNLOAD)) return { kind: 'collect', order: item, at: UNLOAD };
    const lost = world.orders.find(o => o.part.kind === 'lost');
    if (lost && near(CRATES)) return { kind: 'spare', order: lost, at: CRATES };
    const parts = world.orders.find(o => o.stage === 'parts');
    return parts && near(CRATES) ? { kind: 'materials', order: parts, at: CRATES } : null;
  }
  const order = world.orders.find(o => o.id === held.orderId);
  if (!order) return null;
  const window = WINDOWS[order.slot];
  if (held.kind === 'gift' && near(window)) return { kind: 'deliver', order, at: window };
  if (held.kind === 'toy' && near(PACK)) return { kind: 'pack', order, at: PACK };
  if (held.kind === 'part' && near(UNLOAD)) return { kind: 'return', order, at: UNLOAD };
  if (held.kind === 'materials' && near(BENCH) && !world.orders.some(o => o.stage === 'belt' && o.travel < 66)) return { kind: 'assemble', order, at: BENCH };
  return null;
}

export function useStation(world: Board, events: FactoryEvents) {
  const action = nextAction(world);
  if (!action) return;
  const { order, at, kind } = action;
  const gold = isGold(order.toy);
  const pick = (held: Carry['kind'], frame: ItemFrame) => {
    world.carry = { kind: held, orderId: order.id, frame };
    events.push({ kind: 'pickup', at, to: world.player, frame: held === 'materials' ? 'materials' : frame, gold });
  };
  switch (kind) {
    case 'loot': case 'spare':
      order.part = { kind: 'held' }; pick('part', partFrame(order)); break;
    case 'materials':
      order.stage = 'bench'; pick('materials', partFrame(order)); break;
    case 'assemble':
      order.stage = 'belt'; world.carry = null; events.push({ kind: 'assemble', at }); break;
    case 'collect':
      order.stage = 'pack'; pick('toy', order.toy); break;
    case 'return':
      order.part = { kind: 'attached' };
      if (order.travel === BELT_LENGTH) order.stage = 'collect';
      world.carry = null;
      events.push({ kind: 'return-part', at });
      break;
    case 'pack': {
      const meter = world.rhythm;
      if (!meter) {
        world.rhythm = { orderId: order.id, start: world.tick, beats: 1, perfect: true };
        events.push({ kind: 'pack-pop', at, beats: 1 });
        break;
      }
      const beat = BEATS[meter.beats];
      if (beat === undefined) break;
      const error = Math.abs(world.tick - meter.start - beat);
      if (error > 9) { meter.perfect = false; events.push({ kind: 'pack-miss', at }); break; }
      meter.beats++;
      meter.perfect &&= error <= 4;
      events.push({ kind: 'pack-pop', at, beats: meter.beats });
      if (meter.beats === BEATS.length) {
        order.stage = 'window'; order.perfect = meter.perfect;
        world.rhythm = null; world.carry = { kind: 'gift', orderId: order.id, frame: 'wrapped-gift' };
        events.push({ kind: 'pack-done', at, perfect: order.perfect });
      }
      break;
    }
    case 'deliver': {
      const points = (500 + (order.perfect ? 100 : 0)) * (gold ? 3 : 1);
      world.score += points; world.delivered++;
      events.push({ kind: 'deliver', at, from: world.player, slot: order.slot, orderId: order.id, gold, points, toy: order.toy });
      removeOrder(world, order);
      break;
    }
  }
}
