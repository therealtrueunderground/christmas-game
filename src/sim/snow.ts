// The twist: snow obeys the room's temperature.
// Pile -> rolled ball -> thrown ball -> drift on the floor -> melts into water ->
// water freezes into ice where it is cold -> ice thaws back to water near the boiler -> water dries.
// A big ball also packs the floor into an ice track behind it.
import { BELT_SOLIDS, COLD_SPOTS, DRIVE, FLOOR, FURNITURE, HOT_SPOTS, onSnowPile } from '../config/hall';
import { add, distance, firstContact, hitShape, magnitude, overlaps, scale, segmentDistance, sub, unit, type Circle, type Point, type Shape } from './geometry';
import { seconds, type Ball, type Ice, type Player, type Water, type World, type WorldEvent } from './types';

export const MIN_BALL = 14;
export const BIG_BALL = 26;
export const MAX_BALL = 40;

const DRIFT_LIFE = seconds(9);
export const WATER_LIFE = seconds(10);
export const FREEZE_AFTER = seconds(2.5);
const ICE_LIFE = seconds(10);
const HEAT_FACTOR = 4;
const MAX_DRIFTS = 5;
const MAX_WATER = 8;
const MAX_ICE = 8;
const GROWTH_PER_PIXEL = .2;
const MELT_IN_HANDS = .05;

/** What a flying snowball bumps into. Belts are low, balls fly over them. */
export const BALL_SOLIDS: readonly Shape[] = [...Object.values(FURNITURE), DRIVE];

export const isHot = (world: World, p: Point) =>
  HOT_SPOTS.some(s => distance(p, s) < s.radius) || (world.drive.mode === 'hot' && distance(p, DRIVE) < 150);

/** How fast a puddle freezes here: 1 by the open window or in a blizzard, slower on a cold night, never by the boiler. */
export function frost(world: World, p: Point) {
  if (isHot(world, p)) return 0;
  if (world.stage.weather === 'blizzard' || COLD_SPOTS.some(s => distance(p, s) < s.radius)) return 1;
  return world.stage.weather === 'night' ? .4 : 0;
}

export const ballSpeed = (radius: number) => 20 + (radius - MIN_BALL) * .2;
const DRAG = .34;
export function ballRange(radius: number) {
  const speed = ballSpeed(radius);
  const ticks = Math.ceil(speed / DRAG);
  return Math.min(700, ticks * (2 * speed - (ticks - 1) * DRAG) / 2);
}

// ---- Surfaces -------------------------------------------------------------

export type Surface = 'floor' | 'water' | 'ice';
export function surfaceAt(world: World, p: Point, radius = 0): Surface {
  if (world.ice.some(ice => segmentDistance(p, ice.a, ice.b) <= ice.width / 2 + radius)) return 'ice';
  const puddle = world.water.find(w => distance(p, w) <= w.radius + radius);
  if (puddle) return puddle.frozen ? 'ice' : 'water';
  return 'floor';
}

/** Drifts are obstacles while they last. */
export const driftShapes = (world: World): Circle[] => world.drifts.map(d => ({ x: d.x, y: d.y, radius: d.radius }));

// ---- Rolling and throwing -------------------------------------------------

export function rollSnow(world: World, player: Player, moved: number, events: WorldEvent[]) {
  if (!player.charge) return;
  if (onSnowPile(player)) {
    const before = player.charge;
    player.charge = Math.min(MAX_BALL, player.charge + moved * GROWTH_PER_PIXEL * world.modifiers.snowGrowth);
    if (Math.floor(before / 4) !== Math.floor(player.charge / 4)) events.push({ kind: 'roll-grow', at: player, size: player.charge });
  } else if (isHot(world, player)) {
    player.charge -= MELT_IN_HANDS * world.tuning.thaw;
    if (player.charge < MIN_BALL) {
      player.charge = 0;
      events.push({ kind: 'snow-melt-in-hands', at: player });
    }
  }
}

export function startRoll(player: Player, events: WorldEvent[]) {
  player.charge = MIN_BALL;
  events.push({ kind: 'roll-start', at: player });
}

export function throwBall(world: World, player: Player, heading: Point, events: WorldEvent[]) {
  const radius = player.charge;
  player.charge = 0;
  player.throwTicks = 14;
  world.balls.push({ id: ++world.serial, owner: player.id, origin: { x: player.x, y: player.y }, pos: { x: player.x, y: player.y - 1 },
    heading, radius, speed: ballSpeed(radius), left: ballRange(radius), hits: [] });
  events.push({ kind: 'throw', at: player, size: radius });
}

/** Where a throw would stop if nothing living is in the way; used by the aim preview. */
export function throwPreview(world: World, from: Point, heading: Point, radius: number) {
  const delta = scale(heading, ballRange(radius));
  const hit = firstContact(from, delta, radius * .5, FLOOR, [...BALL_SOLIDS, ...driftShapes(world)]);
  return add(from, scale(delta, hit?.fraction ?? 1));
}

export type BallTarget = { kind: 'mouse'; id: number } | { kind: 'king' };
type BallHandlers = {
  /** Return true if the ball should stop at this living target. */
  strike: (ball: Ball, target: BallTarget, at: Point) => boolean;
  targets: () => { target: BallTarget; body: Circle }[];
  driveHit: (ball: Ball) => void;
};

export function moveBalls(world: World, events: WorldEvent[], handlers: BallHandlers) {
  for (const ball of [...world.balls]) {
    const step = Math.min(ball.left, ball.speed);
    const delta = scale(ball.heading, step);
    const wall = firstContact(ball.pos, delta, ball.radius * .5, FLOOR, [...BALL_SOLIDS, ...driftShapes(world)]);
    const reach = wall?.fraction ?? 1;
    const struck = handlers.targets()
      .filter(t => !(t.target.kind === 'mouse' && ball.hits.includes(t.target.id)))
      .map(t => ({ ...t, contact: distance(ball.pos, t.body) <= ball.radius + t.body.radius ? 0 : hitShape(ball.pos, delta, ball.radius, t.body)?.fraction }))
      .filter((t): t is typeof t & { contact: number } => t.contact !== undefined && t.contact <= reach)
      .sort((a, b) => a.contact - b.contact);
    let stopped = false;
    for (const t of struck) {
      const at = add(ball.pos, scale(delta, t.contact));
      if (t.target.kind === 'mouse') ball.hits.push(t.target.id);
      if (handlers.strike(ball, t.target, at)) {
        trail(world, ball, at);
        land(world, ball, at, events);
        stopped = true;
        break;
      }
    }
    if (stopped) continue;
    const end = add(ball.pos, scale(delta, reach));
    trail(world, ball, end);
    ball.pos = end;
    ball.left -= step;
    ball.speed = Math.max(0, ball.speed - DRAG);
    if (wall?.shape === DRIVE) { handlers.driveHit(ball); removeBall(world, ball); continue; }
    if (wall?.shape === FURNITURE.boiler) {
      events.push({ kind: 'steam', at: end });
      addWater(world, end, ball.radius * 1.4);
      removeBall(world, ball);
      continue;
    }
    const shape = wall?.shape;
    const drift = shape && 'radius' in shape ? world.drifts.find(d => d.x === shape.x && d.y === shape.y) : undefined;
    if (drift) {
      drift.radius = Math.min(MAX_BALL * 1.4, drift.radius + ball.radius * .25);
      drift.age = 0;
      events.push({ kind: 'land', at: end, size: drift.radius });
      removeBall(world, ball);
      continue;
    }
    if (wall || ball.left <= 0 || ball.speed <= 0) land(world, ball, end, events);
  }
}

function removeBall(world: World, ball: Ball) {
  world.balls = world.balls.filter(b => b !== ball);
}

/** A big ball packs the floor into an ice track (an old-fashioned skating rink trick). */
function trail(world: World, ball: Ball, end: Point) {
  if (ball.radius < BIG_BALL || distance(ball.origin, end) < 40) return;
  const existing = world.ice.find(ice => ice.id === ball.id);
  if (existing) { existing.b = end; existing.age = 0; return; }
  world.ice.push({ id: ball.id, a: ball.origin, b: end, width: ball.radius * 1.1, age: 0, life: Math.round(ICE_LIFE * world.modifiers.iceLife) });
  if (world.ice.length > MAX_ICE) world.ice.shift();
}

function land(world: World, ball: Ball, at: Point, events: WorldEvent[]) {
  removeBall(world, ball);
  const radius = ball.radius * 1.15;
  const blocked = (s: Shape) => overlaps(at, radius * .6, s);
  const outside = at.x < FLOOR.left + radius || at.x > FLOOR.right - radius || at.y < FLOOR.top + radius * .5 || at.y > FLOOR.bottom - radius * .5;
  if (outside || BALL_SOLIDS.some(blocked) || BELT_SOLIDS.some(blocked) || onSnowPile(at)) {
    events.push({ kind: 'land', at, size: 0 });
    return;
  }
  world.drifts.push({ id: ball.id, x: at.x, y: at.y, radius, age: 0, life: Math.round(DRIFT_LIFE * world.modifiers.driftLife) });
  if (world.drifts.length > MAX_DRIFTS) meltDrift(world, world.drifts[0]!, events);
  events.push({ kind: 'land', at, size: radius });
}

function addWater(world: World, at: Point, radius: number) {
  const near = world.water.find(w => !w.frozen && distance(w, at) < w.radius + radius * .5);
  if (near) { near.radius = Math.min(90, Math.max(near.radius, radius)); near.age = 0; return; }
  world.water.push({ id: ++world.serial, x: at.x, y: at.y, radius: Math.min(90, radius), age: 0, freeze: 0, frozen: false, spent: false });
  if (world.water.length > MAX_WATER) world.water.shift();
}

function meltDrift(world: World, drift: World['drifts'][number], events: WorldEvent[]) {
  world.drifts = world.drifts.filter(d => d !== drift);
  addWater(world, drift, drift.radius * 1.35);
  events.push({ kind: 'thaw', at: drift, size: drift.radius });
}

// ---- Temperature ------------------------------------------------------------

export function tickTemperature(world: World, events: WorldEvent[]) {
  const thaw = world.tuning.thaw;
  for (const drift of [...world.drifts]) {
    drift.age += thaw * (isHot(world, drift) ? HEAT_FACTOR : 1);
    if (drift.age >= drift.life) meltDrift(world, drift, events);
  }
  for (const water of [...world.water]) {
    const hot = isHot(world, water);
    if (water.frozen) {
      water.age += thaw * (hot ? 3 : frost(world, water) ? .5 : 1);
      if (water.age >= ICE_LIFE * world.modifiers.iceLife) {
        Object.assign(water, { frozen: false, spent: true, age: WATER_LIFE / 2, freeze: 0 });
        events.push({ kind: 'thaw', at: water, size: water.radius });
      }
      continue;
    }
    const cold = water.spent ? 0 : frost(world, water);
    if (cold) {
      water.freeze += thaw * cold;
      if (water.freeze >= FREEZE_AFTER) {
        Object.assign(water, { frozen: true, age: 0 });
        events.push({ kind: 'freeze', at: water, size: water.radius });
      }
      continue;
    }
    water.age += thaw * (hot ? 3 : 1);
    if (water.age >= WATER_LIFE) {
      world.water = world.water.filter(w => w !== water);
      if (hot) events.push({ kind: 'steam', at: water });
    }
  }
  for (const ice of [...world.ice]) {
    const middle = { x: (ice.a.x + ice.b.x) / 2, y: (ice.a.y + ice.b.y) / 2 };
    ice.age += thaw * (isHot(world, middle) ? 3 : 1);
    if (ice.age < ice.life) continue;
    world.ice = world.ice.filter(i => i !== ice);
    addWater(world, middle, Math.min(60, ice.width));
    events.push({ kind: 'thaw', at: middle });
  }
}

/** Unit vector that turns a facing direction into an aimed throw: snaps to the best target in a 30 degree cone. */
export function autoAim(from: Point, facing: Point, targets: readonly Point[], range: number): Point {
  const forward = unit(facing);
  let best: { heading: Point; score: number } | null = null;
  for (const target of targets) {
    const offset = sub(target, from);
    const length = magnitude(offset);
    if (length < 1 || length > range) continue;
    const heading = scale(offset, 1 / length);
    const cos = heading.x * forward.x + heading.y * forward.y;
    if (cos < Math.cos(Math.PI / 6)) continue;
    const score = cos * 2 - length / range;
    if (!best || score > best.score) best = { heading, score };
  }
  return best?.heading ?? forward;
}

export type { Ice, Water };
