import { along, clamp, distance, dot, firstContact, hitShape, magnitude, moved, overlaps, scale, sub, type Point } from './geometry';
import { DEN, FLOOR, MOTOR, MOUSE_ROUTES, SNOW, SOLIDS, SPAWN } from './layout';
import { createMouse, MOUSE_RADIUS, tickMouse, type Drift, type IceStrip } from './mouse';
import { createFactory, tickFactory, useStation, type FactoryEvent } from './factory';
import { coolDrive, createDen, driveProtected, finishRaids, interruptRaid, readyRaids, waitingAtTarget, type Raid } from './raids';
import { computeModifiers } from './upgrades';

export type { Point } from './geometry';
export { FIELD, PACK, SNOW } from './layout';
export type Command = { kind: 'begin' | 'cancel' | 'action' } | { kind: 'release'; aim: Point };
export type TickInput = { move: Point; commands: readonly Command[] };
export type WorldEvent = FactoryEvent
  | { kind: 'roll' | 'throw' | 'miss' | 'slip' | 'overheat' | 'den-warning'; at: Point }
  | { kind: 'grow' | 'drift' | 'thaw'; at: Point; radius: number }
  | { kind: 'hit' | 'cool'; at: Point; combo: number; points: number; hitstop: number; heading: Point; shotId: number };

export type Flight = { id: number; from: Point; pos: Point; radius: number };
type Intercept = (flight: Flight | null) => boolean;

type Ball = { id: number; origin: Point; pos: Point; heading: Point; radius: number; speed: number; remaining: number; hit: Set<number>; combo: number };
type Motor = { mode: 'hot' | 'cooled' | 'normal'; belt: number; cooledAt: number; frostUntil: number; sabotage: number; attacking: boolean };

export const TICK_MS = 1000 / 60;
export const MIN_CHARGE = 13;
export const BIG_CHARGE = 25;
export const MAX_CHARGE = 37;
export const DRIFT_LIMIT = 4;
export const DRIFT_TICKS = 480;
export const ICE_TICKS = 220;
const PLAYER_RADIUS = 24;

export const onSnow = (p: Point) => distance(p, SNOW) <= SNOW.radius;

export function createWorld(seed = 9001, slots: 0 | 1 | 2 = 1) {
  return {
    ...createFactory(seed, slots),
    player: { ...SPAWN } as Point, mice: MOUSE_ROUTES.map((route, i) => createMouse(i + 1, route)),
    charge: 0, ball: null as Ball | null, ice: [] as IceStrip[], drifts: [] as Drift[],
    tick: 0, hits: 0, score: 0, throwTicks: 0, serial: 0, driftRevision: 0,
    motor: { mode: 'hot', belt: 0, cooledAt: 0, frostUntil: 0, sabotage: 0, attacking: false } as Motor,
    raid: null as Raid | null, nextRaidAt: 0,
    directed: slots === 0, den: createDen(), heatRate: 1, modifiers: computeModifiers([]),
  };
}

export type World = ReturnType<typeof createWorld>;

const ballSpeed = (radius: number) => 21 + (radius - MIN_CHARGE) * .19;
const slowdown = .34;
function ballRange(r: number) {
  const speed = ballSpeed(r);
  const ticks = Math.ceil(speed / slowdown);
  return Math.min(640 + (r - MIN_CHARGE) * 10, ticks * (2 * speed - (ticks - 1) * slowdown) / 2);
}

export function shot(world: World, aim: Point, radius: number) {
  const offset = sub(aim, world.player);
  const length = magnitude(offset);
  if (!Number.isFinite(length) || length < 1) return null;
  const heading = scale(offset, 1 / length);
  const range = ballRange(radius);
  const delta = scale(heading, range);
  const wall = firstContact(world.player, delta, radius, FLOOR, [...SOLIDS, ...world.drifts]);
  let until = wall?.fraction ?? 1;
  if (radius < BIG_CHARGE) {
    for (const mouse of world.mice) {
      if (mouse.stun || mouse.rest) continue;
      const hit = hitShape(world.player, delta, radius, { ...mouse, radius: MOUSE_RADIUS });
      if (hit) until = Math.min(until, hit.fraction);
    }
  }
  return { heading, range, visibleRange: range * until, end: along(world.player, delta, until) };
}

function snowDistance(a: Point, b: Point) {
  const d = sub(b, a), rel = sub(a, SNOW);
  const length = magnitude(d);
  if (!length) return 0;
  const u = scale(d, 1 / length), projection = dot(rel, u);
  const d2 = SNOW.radius ** 2 - (dot(rel, rel) - projection ** 2);
  if (d2 <= 0) return 0;
  const root = Math.sqrt(d2);
  return clamp(root - projection, 0, length) - clamp(-root - projection, 0, length);
}

function movePlayer(world: World, direction: Point, events: WorldEvent[]) {
  const length = magnitude(direction);
  if (!Number.isFinite(length) || !length) return;
  const before = world.player;
  const delta = scale(direction, world.modifiers.moveSpeed * (world.charge ? 3 : 5) / Math.max(1, length));
  const solids = [...SOLIDS, ...world.drifts];
  const first = moved(before, delta, PLAYER_RADIUS, FLOOR, solids);
  world.player = first.pos;
  let growth = world.charge ? snowDistance(before, first.pos) : 0;
  if (first.hit) {
    const remainder = scale(delta, 1 - first.hit.fraction);
    const tangent = { x: -first.hit.normal.y, y: first.hit.normal.x };
    const shape = first.hit.shape;
    let slide = sub(remainder, scale(first.hit.normal, dot(remainder, first.hit.normal)));
    if (shape && !('radius' in shape)) {
      const [near, far, at] = tangent.x ? [shape.left, shape.right, first.pos.x] : [shape.top, shape.bottom, first.pos.y];
      const edge = at <= near + 7 ? -1 : at >= far - 7 ? 1 : 0;
      if (edge && Math.abs(dot(slide, tangent)) < .8) slide = scale(tangent, edge * (tangent.x || tangent.y) * magnitude(remainder) * .65);
    }
    world.player = moved(first.pos, slide, PLAYER_RADIUS, FLOOR, solids).pos;
    if (world.charge) growth += snowDistance(first.pos, world.player);
  }
  if (world.charge && growth) {
    const prior = world.charge;
    world.charge = Math.min(MAX_CHARGE, prior + growth * .195 * world.modifiers.snowGrowth);
    if (Math.floor(prior / 3) !== Math.floor(world.charge / 3) || prior < MAX_CHARGE && world.charge === MAX_CHARGE) {
      events.push({ kind: 'grow', at: world.player, radius: world.charge });
    }
  }
}

function trail(world: World, ball: Ball, end: Point) {
  if (distance(ball.origin, end) < 6) return;
  const extension = scale(ball.heading, (1 - world.modifiers.iceLength) * distance(ball.origin, end));
  const start = moved(ball.origin, extension, ball.radius * .59, FLOOR, SOLIDS).pos;
  const prior = world.ice.find(ice => ice.id === ball.id);
  if (prior) { prior.a = start; prior.b = end; prior.expires = world.tick + ICE_TICKS; }
  else world.ice.push({ id: ball.id, a: start, b: end, width: ball.radius * .59, expires: world.tick + ICE_TICKS });
}

function settle(world: World, ball: Ball, at: Point, events: WorldEvent[]) {
  if (!ball.combo) events.push({ kind: 'miss', at });
  const radius = ball.radius * .92;
  const inside = at.x >= FLOOR.left + radius && at.x <= FLOOR.right - radius && at.y >= FLOOR.top + radius && at.y <= FLOOR.bottom - radius;
  const clear = inside && !overlaps(at, radius, SNOW) && ![...SOLIDS, DEN, ...world.drifts].some(s => overlaps(at, radius + 2, s)) &&
    distance(at, world.player) >= radius + PLAYER_RADIUS && world.mice.every(m => m.rest || distance(at, m) >= radius + MOUSE_RADIUS);
  if (clear) {
    if (world.drifts.length >= DRIFT_LIMIT) {
      const oldest = world.drifts.shift();
      if (oldest) events.push({ kind: 'thaw', at: oldest, radius: oldest.radius });
    }
    world.drifts.push({ ...at, radius, id: ball.id, expires: world.tick + Math.round(DRIFT_TICKS * world.modifiers.driftLifetime) });
    world.driftRevision++;
    events.push({ kind: 'drift', at, radius });
  }
  world.ball = null;
}

function strike(world: World, ball: Ball, kind: 'hit' | 'cool', at: Point, events: WorldEvent[]) {
  const combo = ++ball.combo;
  const points = (kind === 'hit' ? 100 : 150) * combo;
  const hitstop = combo === 1 ? 25 : combo === 2 ? 35 : 0;
  world.score += points;
  events.push({ kind, at, combo, points, hitstop, heading: ball.heading, shotId: ball.id });
}

function moveBall(world: World, events: WorldEvent[], intercept?: Intercept) {
  const ball = world.ball;
  if (!ball) { intercept?.(null); return; }
  const length = Math.min(ball.remaining, ball.speed);
  const delta = scale(ball.heading, length);
  const wall = firstContact(ball.pos, delta, ball.radius, FLOOR, [...SOLIDS, ...world.drifts]);
  const limit = wall?.fraction ?? 1;
  const contacts = world.mice.flatMap(mouse => {
    if (ball.hit.has(mouse.id) || mouse.stun || mouse.rest) return [];
    const fraction = distance(ball.pos, mouse) < ball.radius + MOUSE_RADIUS ? 0 :
      hitShape(ball.pos, delta, ball.radius, { ...mouse, radius: MOUSE_RADIUS })?.fraction;
    return fraction !== undefined && (wall ? fraction < limit : fraction <= limit) ? [{ fraction, mouse }] : [];
  }).sort((a, b) => a.fraction - b.fraction);
  const interceptedEnd = ball.radius < BIG_CHARGE ? contacts[0]?.fraction ?? limit : limit;
  if (intercept?.({ id: ball.id, from: ball.pos, pos: along(ball.pos, delta, interceptedEnd), radius: ball.radius })) {
    world.ball = null;
    return;
  }
  for (const { fraction, mouse } of contacts) {
    const at = along(ball.pos, delta, fraction);
    ball.hit.add(mouse.id);
    world.hits++;
    mouse.stun = 94; mouse.slip = 0; mouse.pathRevision = -1;
    mouse.vx = ball.heading.x * 11; mouse.vy = ball.heading.y * 11;
    strike(world, ball, 'hit', { x: mouse.x, y: mouse.y }, events);
    interruptRaid(world, mouse, events);
    if (ball.radius < BIG_CHARGE) { trail(world, ball, at); settle(world, ball, at, events); return; }
  }
  const end = along(ball.pos, delta, limit);
  trail(world, ball, end);
  if (wall?.shape === MOTOR && world.motor.mode === 'hot') {
    coolDrive(world);
    strike(world, ball, 'cool', MOTOR, events);
    world.ball = null;
    return;
  }
  ball.pos = end;
  ball.remaining -= length;
  ball.speed = Math.max(0, ball.speed - slowdown);
  if (wall || ball.remaining <= 1e-6 || !ball.speed) settle(world, ball, end, events);
}

export function step(world: World, input: TickInput, intercept?: Intercept): WorldEvent[] {
  const events: WorldEvent[] = [];
  if (world.shiftOver) return events;
  world.tick++;
  if (world.throwTicks) world.throwTicks--;
  world.ice = world.ice.filter(ice => ice.expires > world.tick);
  const count = world.drifts.length;
  world.drifts = world.drifts.filter(drift => drift.expires > world.tick);
  if (count !== world.drifts.length) world.driftRevision++;
  if (world.motor.mode !== 'hot') {
    const cooledFor = world.tick - Math.max(world.motor.cooledAt, world.motor.frostUntil);
    const resistance = world.heatRate * world.modifiers.overheatRate;
    if (cooledFor * resistance >= (world.directed ? 2160 : 780)) { world.motor.mode = 'hot'; events.push({ kind: 'overheat', at: MOTOR }); }
    else { world.motor.mode = (world.directed ? driveProtected(world) : cooledFor < 150) ? 'cooled' : 'normal'; world.motor.belt += 2.6; }
  }
  tickFactory(world, world.motor.mode === 'hot', events);
  if (world.shiftOver) { world.ball = null; world.charge = 0; return events; }
  let actionUsed = false;
  for (const command of input.commands) {
    if (command.kind === 'cancel') world.charge = 0;
    if (command.kind === 'begin' && !world.ball && !world.charge && onSnow(world.player)) {
      world.charge = MIN_CHARGE;
      events.push({ kind: 'roll', at: world.player });
    }
    if (command.kind === 'release' && world.charge) {
      const radius = world.charge;
      const plan = shot(world, command.aim, radius);
      world.charge = 0;
      if (plan?.range) {
        world.ball = { id: ++world.serial, origin: world.player, pos: world.player, heading: plan.heading, radius,
          remaining: plan.range, speed: ballSpeed(radius), hit: new Set(), combo: 0 };
        world.throwTicks = 14;
        events.push({ kind: 'throw', at: world.player });
      }
    }
    if (command.kind === 'action' && !actionUsed) {
      actionUsed = true;
      useStation(world, events);
    }
  }
  movePlayer(world, input.move, events);
  readyRaids(world, events);
  for (const mouse of world.mice) {
    if (waitingAtTarget(world, mouse)) continue;
    const before = { x: mouse.x, y: mouse.y };
    if (tickMouse(mouse, world.tick, world.ice, world.drifts, world.driftRevision)) events.push({ kind: 'slip', at: { x: mouse.x, y: mouse.y } });
    if (mouse.visit && !mouse.rest && !mouse.stun) mouse.visit.stuck = distance(mouse, before) < .01 ? mouse.visit.stuck + 1 : 0;
  }
  moveBall(world, events, intercept);
  finishRaids(world, events);
  return events;
}
