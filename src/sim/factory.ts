// The toy line: crate -> workbench -> belt -> packing table -> issue window.
import { BELT_PATH, STATIONS, type StationId } from '../config/hall';
import { distance, type Point } from './geometry';
import { nextRandom, pick } from './random';
import { breakCombo, POINTS, scoreSuccess } from './scoring';
import { CLIENTS, GOLD_TOYS, isGold, PLAIN_TOYS, seconds, type Order, type Player, type World, type WorldEvent } from './types';

const PATIENCE = seconds(55);
const FIRST_TUTORIAL_PATIENCE = seconds(110);
const ASSEMBLE_TICKS = 45;
const BELT_SPEED = 3.2;
const BELT_GAP = 90;
const PICK_REACH = 75;

/** Beat times of the packing rhythm, in ticks after the first press. */
export const PACK_BEATS = [0, 36, 72] as const;
export const BEAT_WINDOW = 11;
export const PERFECT_WINDOW = 5;
/**
 * After an off-beat press the table ignores presses for a moment, and each press in that moment starts
 * it over, so hammering the button never stumbles onto the beat. It is longer than the whole hit window.
 */
export const MISS_LOCK = 24;

/** True while the table ignores presses after an off-beat one (see MISS_LOCK). */
export const packLocked = (work: { missAt: number | null }, tick: number) => work.missAt !== null && tick - work.missAt < MISS_LOCK;

const segments = BELT_PATH.slice(1).map((to, i) => ({ from: BELT_PATH[i]!, to, length: distance(BELT_PATH[i]!, to) }));
export const BELT_LENGTH = segments.reduce((sum, s) => sum + s.length, 0);

export function beltPoint(travel: number): Point {
  let left = Math.max(0, travel);
  for (const s of segments) {
    if (left <= s.length) {
      const u = left / s.length;
      return { x: s.from.x + (s.to.x - s.from.x) * u, y: s.from.y + (s.to.y - s.from.y) * u };
    }
    left -= s.length;
  }
  return { ...BELT_PATH[BELT_PATH.length - 1]! };
}

export const orderById = (world: World, id: number | null) => (id === null ? undefined : world.orders.find(o => o.id === id));
export const patienceLeft = (order: Order, tick: number) => Math.max(0, Math.min(1, (order.deadline - tick) / order.patience));
export const mood = (order: Order, tick: number) => {
  const left = patienceLeft(order, tick);
  return left <= .25 ? 'angry' : left <= .55 ? 'impatient' : 'calm';
};
const near = (player: Player, station: StationId) => distance(player, STATIONS[station]) <= STATIONS[station].reach;

// ---- Orders -------------------------------------------------------------

function newOrder(world: World, events: WorldEvent[]) {
  const gold = nextRandom(world.rng) < world.stage.goldChance;
  const last = world.orders[world.orders.length - 1]?.client;
  const client = pick(world.rng, CLIENTS.filter(c => c !== last));
  const first = world.tutorial && world.delivered === 0 && world.orders.length === 0;
  const patience = Math.round((first ? FIRST_TUTORIAL_PATIENCE : PATIENCE) * world.tuning.patience);
  world.orders.push({ id: ++world.serial, toy: pick(world.rng, gold ? GOLD_TOYS : PLAIN_TOYS), client, stage: 'crate', travel: 0,
    at: null, deadline: world.tick + patience, patience, perfect: false });
  events.push({ kind: 'order-new', at: STATIONS.window, client });
}

function finish(world: World, order: Order) {
  world.orders = world.orders.filter(o => o !== order);
  for (const player of world.players) {
    if (player.carry === order.id) player.carry = null;
    if (player.work?.orderId === order.id) player.work = null;
  }
  for (const mouse of world.mice) if (mouse.carrying === order.id) mouse.carrying = null;
  world.nextOrderAt = Math.max(world.nextOrderAt, world.tick + seconds(world.stage.orderGap));
}

export function tickOrders(world: World, events: WorldEvent[]) {
  if (world.orders.length < world.stage.maxOrders && world.tick >= world.nextOrderAt) {
    newOrder(world, events);
    world.nextOrderAt = world.tick + seconds(world.stage.orderGap);
  }
  for (const order of [...world.orders]) {
    if (world.tick < order.deadline) continue;
    finish(world, order);
    world.integrity = Math.max(0, world.integrity - 1);
    events.push({ kind: 'order-expired', at: STATIONS.window, client: order.client });
    breakCombo(world, events, STATIONS.window);
  }
}

export function tickBelt(world: World) {
  if (world.drive.mode === 'hot') return;
  world.drive.belt += BELT_SPEED;
  const riding = world.orders.filter(o => o.stage === 'belt').sort((a, b) => b.travel - a.travel);
  let limit = BELT_LENGTH;
  for (const order of riding) {
    order.travel = Math.min(order.travel + BELT_SPEED, limit);
    limit = Math.max(0, order.travel - BELT_GAP);
    if (order.travel >= BELT_LENGTH) order.stage = 'table';
  }
}

const beltStartFree = (world: World) => !world.orders.some(o => o.stage === 'belt' && o.travel < BELT_GAP);

// ---- Stations ---------------------------------------------------------------

export type ActionKind = 'take-parts' | 'assemble' | 'pack' | 'pack-beat' | 'deliver' | 'pick-toy' | 'belt-busy';
export type Action = { kind: ActionKind; order: Order; at: Point };

/** What pressing the action button would do right now (also drives the on-screen hint). */
export function availableAction(world: World, player: Player): Action | null {
  if (player.stun || player.charge || world.phase !== 'play') return null;
  const work = player.work;
  if (work) {
    const order = orderById(world, work.orderId);
    return work.kind === 'pack' && order ? { kind: 'pack-beat', order, at: STATIONS.packTable } : null;
  }
  const held = orderById(world, player.carry);
  if (held) {
    if (held.stage === 'parts' && near(player, 'workbench')) {
      return { kind: beltStartFree(world) ? 'assemble' : 'belt-busy', order: held, at: STATIONS.workbench };
    }
    if (held.stage === 'toy' && near(player, 'packTable')) return { kind: 'pack', order: held, at: STATIONS.packTable };
    if (held.stage === 'gift' && near(player, 'window')) return { kind: 'deliver', order: held, at: STATIONS.window };
    return null;
  }
  const loose = world.orders.find(o => o.stage === 'floor' && o.at && distance(player, o.at) <= PICK_REACH);
  if (loose?.at) return { kind: 'pick-toy', order: loose, at: loose.at };
  const ready = world.orders.find(o => o.stage === 'table');
  if (ready && near(player, 'packTable')) return { kind: 'pack', order: ready, at: STATIONS.packTable };
  const waiting = world.orders.filter(o => o.stage === 'crate').sort((a, b) => a.deadline - b.deadline)[0];
  if (waiting && near(player, 'crate')) return { kind: 'take-parts', order: waiting, at: STATIONS.crate };
  return null;
}

export function useStation(world: World, player: Player, events: WorldEvent[]) {
  const action = availableAction(world, player);
  if (!action) return;
  const { order, at } = action;
  const who = player.id;
  switch (action.kind) {
    case 'take-parts':
      order.stage = 'parts'; player.carry = order.id;
      events.push({ kind: 'take-parts', at, player: who });
      break;
    case 'assemble':
      order.stage = 'bench';
      player.work = { kind: 'assemble', orderId: order.id, done: 0 };
      events.push({ kind: 'assemble-start', at, player: who });
      break;
    case 'pick-toy':
      order.stage = 'toy'; order.at = null; player.carry = order.id;
      events.push({ kind: 'pick-toy', at, player: who });
      break;
    case 'pack':
      order.stage = 'packing'; player.carry = null;
      player.work = { kind: 'pack', orderId: order.id, start: world.tick, beats: 1, perfect: true, missAt: null };
      events.push({ kind: 'pack-beat', at, beat: 1, perfect: true, player: who });
      break;
    case 'pack-beat':
      packBeat(world, player, order, events);
      break;
    case 'deliver': {
      const base = (POINTS.deliver + (order.perfect ? POINTS.perfectPack : 0)) * (isGold(order.toy) ? POINTS.goldFactor : 1);
      const { points, combo } = scoreSuccess(world, base);
      world.delivered++;
      events.push({ kind: 'deliver', at, toy: order.toy, client: order.client, points, combo, player: who });
      finish(world, order);
      break;
    }
    case 'belt-busy':
      break;
  }
}

function packBeat(world: World, player: Player, order: Order, events: WorldEvent[]) {
  const work = player.work;
  if (work?.kind !== 'pack') return;
  const beat = PACK_BEATS[work.beats];
  if (beat === undefined) return;
  if (packLocked(work, world.tick)) {
    work.missAt = world.tick;
    return;
  }
  const offset = world.tick - work.start - beat;
  const error = Math.abs(offset);
  if (error > BEAT_WINDOW) {
    work.perfect = false;
    work.missAt = world.tick;
    events.push({ kind: 'pack-miss', at: STATIONS.packTable, player: player.id, reason: offset < 0 ? 'early' : 'late' });
    return;
  }
  work.beats++;
  work.perfect &&= error <= PERFECT_WINDOW;
  events.push({ kind: 'pack-beat', at: STATIONS.packTable, beat: work.beats, perfect: error <= PERFECT_WINDOW, player: player.id });
  if (work.beats < PACK_BEATS.length) return;
  order.stage = 'gift';
  order.perfect = work.perfect;
  player.work = null;
  player.carry = order.id;
  const { points, combo } = work.perfect ? scoreSuccess(world, POINTS.perfectPack) : { points: 0, combo: 0 };
  events.push({ kind: 'pack-done', at: STATIONS.packTable, perfect: work.perfect, player: player.id, points, combo });
}

/** Hands keep working between presses: hammering finishes by itself, a beat let pass gives up the wrapping. */
export function tickWork(world: World, player: Player, events: WorldEvent[]) {
  const work = player.work;
  if (!work) return;
  const order = orderById(world, work.orderId);
  if (!order) { player.work = null; return; }
  if (work.kind === 'assemble') {
    work.done += world.modifiers.handSpeed;
    if (work.done < ASSEMBLE_TICKS) return;
    player.work = null; player.carry = null;
    order.stage = 'belt'; order.travel = 0;
    events.push({ kind: 'assemble-done', at: STATIONS.workbench, player: player.id });
    return;
  }
  const late = world.tick - work.start > (PACK_BEATS[work.beats] ?? 0) + BEAT_WINDOW;
  if (late || !near(player, 'packTable')) {
    player.work = null;
    order.stage = 'table';
    events.push({ kind: 'pack-miss', at: STATIONS.packTable, player: player.id, reason: late ? 'late' : 'left' });
  }
}

export const ASSEMBLE_DURATION = ASSEMBLE_TICKS;
