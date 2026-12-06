// The Mouse King. He pulls the drive lever, then hunts the nearest Nutcracker until nothing stands
// between them, and charges.
// A charge that runs into a drift or onto ice knocks him down; only a big snowball hurts him while he is down.
import { BELT_SOLIDS, DRIVE, FLOOR, FURNITURE, LEVER, THRONE } from '../config/hall';
import { add, distance, firstContact, overlaps, scale, slid, sub, unit, type Point } from './geometry';
import { buildGrid, findPath } from './nav';
import { breakCombo, POINTS, scoreSuccess } from './scoring';
import { BIG_BALL, driftShapes, surfaceAt } from './snow';
import { summonMouse } from './mice';
import { seconds, type Ball, type King, type World, type WorldEvent } from './types';

export const KING_RADIUS = 46;
/** Height of the King's body centre above his feet, for snowball hits. */
export const KING_BODY = 100;
const WALK = 1.7;
const DASH = 9;
const DASH_RANGE = 700;
const STEP_EVERY = 28;
export const TIMING = {
  enter: seconds(2),
  stalk: seconds(6),
  lever: seconds(1.25),
  /** The longest he walks after a player before charging anyway. */
  hunt: seconds(8),
  aim: seconds(1.2),
  stunned: seconds(3),
  recover: seconds(.8),
} as const;
const LEVER_STAND: Point = { x: LEVER.x - 10, y: 1212 };

const solids = [...Object.values(FURNITURE), ...BELT_SOLIDS, DRIVE];
const grid = buildGrid(KING_RADIUS, solids);

export function createKing(maxHits: number): King {
  return { ...THRONE, phase: 'away', timer: 0, hits: maxHits, maxHits, facing: -1, path: [], repath: 0,
    dashFrom: THRONE, dashTo: THRONE, tagged: false, arrived: false };
}

export function summonKing(world: World, events: WorldEvent[]) {
  Object.assign(world.king, createKing(world.tuning.kingHits), { phase: 'enter', timer: TIMING.enter, arrived: true });
  events.push({ kind: 'king-enter', at: THRONE });
}

const set = (king: King, phase: King['phase'], timer = 0) => { king.phase = phase; king.timer = timer; };
const nearestPlayer = (world: World, p: Point) => [...world.players].sort((a, b) => distance(a, p) - distance(b, p))[0]!;

export function tickKing(world: World, events: WorldEvent[]) {
  const king = world.king;
  if (king.phase === 'away' || king.phase === 'defeated') return;
  if (king.timer > 0) king.timer--;
  switch (king.phase) {
    case 'enter':
      if (!king.timer) set(king, 'stalk', TIMING.stalk);
      return;
    case 'stalk':
      walk(world, king, LEVER_STAND, events);
      if (distance(king, LEVER_STAND) < 12 || !king.timer) {
        set(king, 'lever', TIMING.lever);
        king.facing = LEVER.x < king.x ? -1 : 1;
        events.push({ kind: 'king-lever', at: LEVER });
      }
      return;
    case 'lever':
      if (king.timer) return;
      if (world.drive.mode !== 'hot') {
        world.drive.mode = 'hot'; world.drive.heat = 1;
        events.push({ kind: 'overheat', at: DRIVE });
      }
      summonMouse(world, 'thief', events);
      set(king, 'hunt', TIMING.hunt);
      king.path = []; king.repath = 0;
      return;
    case 'hunt': {
      // He cannot cross the belt, so a charge at a player on the other side of it would stop dead. He walks
      // round (over the bridge) until he has a clear run at the nearest player, then charges.
      const target = nearestPlayer(world, king);
      if (clearRun(king, target) || !king.timer) return aim(world, king, events);
      walk(world, king, target, events);
      return;
    }
    case 'aim':
      if (!king.timer) { set(king, 'charge'); king.tagged = false; }
      return;
    case 'charge':
      charge(world, king, events);
      return;
    case 'stunned': case 'recover':
      if (!king.timer) set(king, king.phase === 'stunned' ? 'recover' : 'stalk', king.phase === 'stunned' ? TIMING.recover : TIMING.stalk);
      return;
  }
}

function walk(world: World, king: King, goal: Point, events: WorldEvent[]) {
  // A drift that landed on the King does not hold him; he walks out of it.
  const drifts = driftShapes(world).filter(drift => !overlaps(king, KING_RADIUS, drift));
  if (--king.repath <= 0 || !king.path.length) {
    king.path = findPath(grid, king, goal, drifts) ?? [];
    king.repath = 40;
  }
  const next = king.path[0];
  if (!next) return;
  const step = scale(unit(sub(next, king)), Math.min(WALK, distance(king, next)));
  const before = { x: king.x, y: king.y };
  const result = slid(king, step, KING_RADIUS, FLOOR, [...solids, ...drifts]);
  king.x = result.pos.x; king.y = result.pos.y;
  if (Math.abs(step.x) > .1) king.facing = step.x < 0 ? -1 : 1;
  if (result.hit && distance(before, king) < WALK / 2) king.repath = 0;
  else if (distance(king, next) < 1) king.path.shift();
  if (king.timer % STEP_EVERY === 0) events.push({ kind: 'king-step', at: { x: king.x, y: king.y } });
}

/** Whether a charge at `target` would get there: close enough, and no furniture or belt in the way. */
function clearRun(king: King, target: Point) {
  const gap = sub(target, king);
  const length = Math.hypot(gap.x, gap.y);
  if (length > DASH_RANGE) return false;
  const wall = firstContact(king, gap, KING_RADIUS, FLOOR, solids);
  return !wall || wall.fraction * length >= length - KING_RADIUS - 30;
}

function aim(world: World, king: King, events: WorldEvent[]) {
  const target = nearestPlayer(world, king);
  const heading = unit(sub(target, king));
  const delta = scale(heading.x || heading.y ? heading : { x: king.facing, y: 0 }, DASH_RANGE);
  const wall = firstContact(king, delta, KING_RADIUS, FLOOR, solids);
  king.dashFrom = { x: king.x, y: king.y };
  king.dashTo = add(king, scale(delta, wall?.fraction ?? 1));
  king.facing = delta.x < 0 ? -1 : 1;
  set(king, 'aim', TIMING.aim);
  events.push({ kind: 'king-aim', at: king.dashTo });
}

function charge(world: World, king: King, events: WorldEvent[]) {
  const left = distance(king, king.dashTo);
  const step = scale(unit(sub(king.dashTo, king)), Math.min(DASH, left));
  king.x += step.x; king.y += step.y;
  const drift = world.drifts.find(d => distance(d, king) < d.radius + KING_RADIUS * .7);
  if (drift || surfaceAt(world, king, KING_RADIUS * .4) === 'ice') {
    if (drift) world.drifts = world.drifts.filter(d => d !== drift);
    set(king, 'stunned', TIMING.stunned);
    const { points, combo } = scoreSuccess(world, POINTS.kingStunned);
    events.push({ kind: 'king-stunned', at: { x: king.x, y: king.y }, points, combo, cause: drift ? 'drift' : 'ice' });
    return;
  }
  for (const player of world.players) {
    if (king.tagged || player.stun || distance(player, king) > KING_RADIUS + 22) continue;
    king.tagged = true;
    player.stun = seconds(1);
    const push = scale(unit(sub(player, king)), 14);
    player.vx = push.x; player.vy = push.y;
    world.integrity = Math.max(0, world.integrity - 1);
    events.push({ kind: 'player-hit', at: { x: player.x, y: player.y }, player: player.id });
    breakCombo(world, events, player);
  }
  if (left <= DASH) set(king, 'recover', TIMING.recover);
}

/** A snowball reached the King. Returns true: every ball stops on him. */
export function kingStruck(world: World, ball: Ball, events: WorldEvent[]) {
  const king = world.king;
  const at = { x: king.x, y: king.y - KING_BODY };
  if (king.phase !== 'stunned' || ball.radius < BIG_BALL) {
    events.push({ kind: 'king-deflect', at });
    return true;
  }
  king.hits--;
  if (king.hits > 0) {
    const { points, combo } = scoreSuccess(world, POINTS.kingHit);
    events.push({ kind: 'king-hit', at, points, combo, left: king.hits });
    king.timer = Math.max(king.timer, seconds(1));
    return true;
  }
  set(king, 'defeated');
  world.score += POINTS.kingDefeated;
  events.push({ kind: 'king-defeated', at, points: POINTS.kingDefeated });
  return true;
}

export function retreatKing(world: World, events: WorldEvent[]) {
  if (world.king.phase === 'away' || world.king.phase === 'defeated') return;
  events.push({ kind: 'king-retreat', at: { x: world.king.x, y: world.king.y } });
  world.king.phase = 'away';
  world.integrity = Math.max(0, world.integrity - 1);
}

export const kingActive = (king: King) => king.phase !== 'away' && king.phase !== 'defeated';
