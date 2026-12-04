import { beltPoint, type FactoryEvents } from './factory';
import { distance, type Point } from './geometry';
import { DEN, MOTOR, RAID_PERCH, SABOTAGE_PERCH } from './layout';
import type { Mouse } from './mouse';
import type { World, WorldEvent } from './world';

export type Raid = { orderId: number; mode: 'approach' | 'escape' };
export const SABOTAGE_TICKS = 162;

function steer(mouse: Mouse, target: Point) {
  mouse.route = [DEN, target];
  mouse.leg = 1;
  mouse.pathRevision = -1;
  mouse.detour = [];
  mouse.retryAt = 0;
}

export function readyRaids(world: World) {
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
  if (mouse.stun || mouse.slip || mouse.rest) return false;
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
  const [thief, saboteur] = world.mice;
  if (thief && world.raid && !thief.stun && !thief.slip) {
    const order = world.orders.find(o => o.id === world.raid?.orderId);
    if (world.raid.mode === 'approach' && order && order.part.kind === 'attached' && !order.robbed && distance(thief, beltPoint(order.travel)) <= 82) {
      order.robbed = true;
      order.part = { kind: 'stolen' };
      order.stage = 'belt';
      world.raid.mode = 'escape';
      steer(thief, DEN);
      events.push({ kind: 'steal', at: { x: thief.x, y: thief.y } });
    } else if (world.raid.mode === 'escape' && distance(thief, DEN) <= 15) {
      if (order?.part.kind === 'stolen') order.part = { kind: 'lost' };
      finishRaid(world, thief);
    }
  }
  if (!saboteur || !world.motor.attacking) return;
  if (world.motor.mode === 'hot') {
    world.motor.attacking = false;
    world.motor.sabotage = 0;
    steer(saboteur, DEN);
    return;
  }
  if (world.motor.mode === 'cooled' || saboteur.stun || saboteur.slip || saboteur.rest || distance(saboteur, SABOTAGE_PERCH) > 14) {
    world.motor.sabotage = 0;
    return;
  }
  if (!world.motor.sabotage) events.push({ kind: 'sabotage', at: MOTOR });
  world.motor.sabotage++;
  if (world.motor.sabotage < SABOTAGE_TICKS) return;
  world.motor.mode = 'hot'; world.motor.attacking = false; world.motor.sabotage = 0;
  steer(saboteur, DEN);
  events.push({ kind: 'overheat', at: MOTOR });
}

export function interruptRaid(world: World, mouse: Mouse, events: FactoryEvents) {
  if (mouse.id === 2) { world.motor.sabotage = 0; return; }
  if (!world.raid) return;
  const order = world.orders.find(o => o.id === world.raid?.orderId);
  if (order?.part.kind === 'stolen') {
    const at = { x: mouse.x, y: mouse.y };
    order.part = distance(mouse, DEN) <= 15 ? { kind: 'lost' } : { kind: 'dropped', at };
    if (order.part.kind === 'dropped') events.push({ kind: 'drop-part', at });
  }
  world.raid.mode = 'escape';
  steer(mouse, DEN);
}
