import { beltPoint, type FactoryEvents } from './factory';
import { distance, type Point } from './geometry';
import { DEN, MOTOR, RAID_PERCH, SABOTAGE_PERCH } from './layout';
import { MOUSE_FADE_TICKS, type Mouse } from './mouse';
import type { World, WorldEvent } from './world';

export type Raid = { orderId: number; mode: 'approach' | 'escape' };
export const SABOTAGE_TICKS = 162;
export const DEN_WARNING_TICKS = 60;
export const DRIVE_FROST_TICKS = 540;
const RESPAWN_TICKS = 360;
const SABOTEUR_RESPAWN_TICKS = 660;
const STUCK_TICKS = 120;
type Role = 'thief' | 'saboteur';
const roles = ['thief', 'saboteur'] as const;
const workPath = [{ x: SABOTAGE_PERCH.x - 4, y: SABOTAGE_PERCH.y - 19 },
  { x: SABOTAGE_PERCH.x + 10, y: SABOTAGE_PERCH.y + 20 }];

export function createDen() {
  return { capacity: 1, pending: new Set<Role>(), signal: null as { role: Role; since: number } | null,
    nextExit: 0, readyAt: { thief: 0, saboteur: 0 } };
}

export const driveProtected = (world: World) => world.tick < world.motor.frostUntil;

export function coolDrive(world: World) {
  world.motor.cooledAt = world.tick;
  world.motor.frostUntil = world.directed ? world.tick + DRIVE_FROST_TICKS : 0;
  world.motor.mode = 'cooled';
  world.motor.sabotage = 0;
}

function steer(mouse: Mouse, ...targets: Point[]) {
  mouse.route = [DEN, ...targets];
  mouse.leg = 1;
  mouse.pathRevision = -1;
  mouse.detour = [];
  mouse.retryAt = 0;
}

export function dispatchRaid(world: World, role: Role) {
  world.den.pending.add(role);
}

function startVisit(world: World, mouse: Mouse, role: Role) {
  Object.assign(mouse, DEN, { rest: 0, vx: 0, vy: 0, lastIce: 0, speed: role === 'thief' ? 2.3 : 2.7 });
  mouse.visit = { phase: 'emerging', since: world.tick, route: 'patrol', stuck: 0 };
  if (role === 'thief') {
    const order = world.orders.find(o => !o.robbed && o.part.kind === 'attached' && (o.stage === 'belt' || o.stage === 'collect'));
    if (order) {
      world.raid = { orderId: order.id, mode: 'approach' };
      mouse.visit.route = 'target'; steer(mouse, { x: RAID_PERCH.x, y: RAID_PERCH.y + 20 });
      return;
    }
  } else if (world.motor.mode !== 'hot' && !driveProtected(world)) {
    mouse.visit.route = 'target'; steer(mouse, ...workPath);
    world.motor.attacking = true;
    return;
  }
  const wide = role === 'thief';
  steer(mouse, { x: 1780, y: wide ? 548 : 502 }, { x: wide ? 1842 : 1840, y: wide ? 636 : 544 }, DEN);
}

function openDen(world: World, events: WorldEvent[]) {
  const { den, mice, tick } = world;
  if (tick < den.nextExit || mice.filter(mouse => !mouse.rest).length >= den.capacity) return;
  const ready = (role: Role) => tick >= den.readyAt[role] && mice[roles.indexOf(role)]?.visit?.phase === 'hidden';
  if (den.signal) {
    const { role, since } = den.signal;
    if (!ready(role) || tick - since < DEN_WARNING_TICKS) return;
    const mouse = mice[roles.indexOf(role)];
    if (!mouse) return;
    den.signal = null;
    den.pending.delete(role);
    startVisit(world, mouse, role);
    return;
  }
  const role = [...den.pending].find(ready);
  if (role) {
    den.signal = { role, since: tick };
    events.push({ kind: 'den-warning', at: DEN });
  }
}

function delayNextExit(world: World, mouse: Mouse) {
  world.den.nextExit = Math.max(world.den.nextExit, world.tick + RESPAWN_TICKS);
  if (mouse.id === 2) world.den.readyAt.saboteur = world.tick + SABOTEUR_RESPAWN_TICKS;
  // An in-progress warning cannot end in a surprise exit after a hit or retreat.
  world.den.signal = null;
}

function headHome(mouse: Mouse) {
  if (mouse.visit) { mouse.visit.route = 'return'; mouse.visit.stuck = 0; }
  steer(mouse, DEN);
}

export function readyRaids(world: World, events: WorldEvent[]) {
  if (world.directed) { openDen(world, events); return; }
  const [thief, saboteur] = world.mice;
  if (thief && world.raid?.mode === 'approach') {
    const order = world.orders.find(o => o.id === world.raid?.orderId);
    if (!order || order.stage !== 'belt' && order.stage !== 'collect') {
      world.raid.mode = 'escape'; steer(thief, DEN);
    }
  }
  if (thief && !world.raid && !thief.stun && !thief.slip && world.tick >= world.nextRaidAt) {
    const order = world.orders.find(o => !o.robbed && (o.stage === 'belt' || o.stage === 'collect'));
    if (order) {
      world.raid = { orderId: order.id, mode: 'approach' };
      Object.assign(thief, DEN, { rest: 0, vx: 0, vy: 0, lastIce: 0, speed: 2.3 });
      steer(thief, RAID_PERCH);
    }
  }
  if (saboteur && world.motor.mode !== 'hot' && !world.motor.attacking && !saboteur.stun && !saboteur.rest) {
    world.motor.attacking = true;
    steer(saboteur, SABOTAGE_PERCH);
  }
}

export function waitingAtTarget(world: World, mouse: Mouse) {
  if (world.directed || mouse.stun || mouse.slip || mouse.rest) return false;
  if (mouse.id === 1 && world.raid?.mode === 'approach' && distance(mouse, RAID_PERCH) < 3) return true;
  return mouse.id === 2 && world.motor.attacking && distance(mouse, SABOTAGE_PERCH) < 4;
}

function finishRaid(world: World, thief: Mouse) {
  world.raid = null;
  world.nextRaidAt = world.tick + 126;
  steer(thief, DEN);
  thief.leg = thief.route.length;
  thief.rest = 126;
  thief.vx = 0; thief.vy = 0;
}

export function finishRaids(world: World, events: WorldEvent[]) {
  if (world.directed) {
    world.mice.forEach(mouse => finishVisit(world, mouse, events));
    return;
  }
  const [thief, saboteur] = world.mice;
  if (thief && world.raid && !thief.stun && !thief.slip) {
    const order = world.orders.find(o => o.id === world.raid?.orderId);
    if (world.raid.mode === 'approach' && order && order.part.kind === 'attached' && !order.robbed && distance(thief, beltPoint(order.travel)) <= 82) {
      steal(world.raid, order, thief, events);
    } else if (world.raid.mode === 'escape' && distance(thief, DEN) <= 15) {
      if (order?.part.kind === 'stolen') order.part = { kind: 'lost' };
      finishRaid(world, thief);
    }
  }
  if (!saboteur || !world.motor.attacking) return;
  if (world.motor.mode === 'hot') {
    world.motor.sabotage = 0;
    world.motor.attacking = false;
    steer(saboteur, DEN);
    return;
  }
  if (world.motor.mode === 'cooled' || saboteur.stun || saboteur.slip || saboteur.rest || distance(saboteur, SABOTAGE_PERCH) > 14) {
    world.motor.sabotage = 0;
    return;
  }
  if (!world.motor.sabotage) events.push({ kind: 'sabotage', at: MOTOR });
  world.motor.sabotage++;
  if (world.motor.sabotage * world.heatRate * world.modifiers.overheatRate < SABOTAGE_TICKS) return;
  world.motor.mode = 'hot'; world.motor.attacking = false; world.motor.sabotage = 0;
  steer(saboteur, DEN);
  events.push({ kind: 'overheat', at: MOTOR });
}

function steal(raid: Raid, order: World['orders'][number], mouse: Mouse, events: WorldEvent[]) {
  order.robbed = true;
  order.part = { kind: 'stolen' };
  order.stage = 'belt';
  raid.mode = 'escape';
  if (mouse.visit) mouse.speed *= .73;
  headHome(mouse);
  events.push({ kind: 'steal', at: { x: mouse.x, y: mouse.y } });
}

function finishVisit(world: World, mouse: Mouse, events: WorldEvent[]) {
  const visit = mouse.visit;
  if (!visit || visit.phase === 'hidden') return;
  const elapsed = world.tick - visit.since;
  if (visit.phase === 'emerging' && elapsed >= MOUSE_FADE_TICKS) visit.phase = 'active';
  const thief = mouse.id === 1;
  const order = thief ? world.orders.find(o => o.id === world.raid?.orderId) : undefined;
  if (visit.phase === 'retreating') {
    if (elapsed < MOUSE_FADE_TICKS) return;
    if (order?.part.kind === 'stolen') order.part = { kind: 'lost' };
    if (thief) world.raid = null;
    delayNextExit(world, mouse);
    visit.phase = 'hidden';
    Object.assign(mouse, DEN, { rest: Infinity, vx: 0, vy: 0, stun: 0, slip: 0 });
    return;
  }
  if (mouse.stun || mouse.slip) { if (!thief) world.motor.sabotage = 0; return; }
  const end = mouse.leg >= mouse.route.length;
  if (visit.route === 'target') {
    if (thief) {
      const available = order?.part.kind === 'attached' && (order.stage === 'belt' || order.stage === 'collect') && !order.robbed;
      if (available && world.raid && distance(mouse, beltPoint(order.travel)) <= 82) steal(world.raid, order, mouse, events);
      else if (!available || end || visit.stuck >= STUCK_TICKS) { world.raid = null; headHome(mouse); }
    } else if (world.motor.mode === 'hot' || driveProtected(world) || visit.stuck >= STUCK_TICKS) {
      world.motor.attacking = false; world.motor.sabotage = 0;
      headHome(mouse);
    } else {
      if (distance(mouse, SABOTAGE_PERCH) <= 29) {
        if (!world.motor.sabotage) events.push({ kind: 'sabotage', at: MOTOR });
        if (++world.motor.sabotage * world.heatRate * world.modifiers.overheatRate >= SABOTAGE_TICKS) {
          world.motor.mode = 'hot'; world.motor.attacking = false; world.motor.sabotage = 0;
          events.push({ kind: 'overheat', at: MOTOR });
          headHome(mouse);
        }
      }
      if (end && visit.route === 'target') steer(mouse, workPath[0]!, workPath[1]!);
    }
  } else if (visit.phase === 'active' && distance(mouse, DEN) <= 37 && (visit.route === 'return' || mouse.leg >= mouse.route.length - 1)) {
    visit.phase = 'retreating'; visit.since = world.tick;
  } else if (visit.stuck >= STUCK_TICKS) headHome(mouse);
}

export function interruptRaid(world: World, mouse: Mouse, events: FactoryEvents) {
  if (mouse.visit) delayNextExit(world, mouse);
  if (mouse.id === 2) {
    world.motor.sabotage = 0;
    if (mouse.visit) { world.motor.attacking = false; headHome(mouse); }
    return;
  }
  if (mouse.id !== 1 || !world.raid) { if (mouse.visit) headHome(mouse); return; }
  const order = world.orders.find(o => o.id === world.raid?.orderId);
  if (order?.part.kind === 'stolen') {
    const at = { x: mouse.x, y: mouse.y };
    order.part = distance(mouse, DEN) <= 15 ? { kind: 'lost' } : { kind: 'dropped', at };
    if (order.part.kind === 'dropped') events.push({ kind: 'drop-part', at });
  }
  world.raid.mode = 'escape';
  if (mouse.visit) mouse.speed = 2.3;
  headHome(mouse);
}
