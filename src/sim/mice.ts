// The Mouse King's helpers. A thief grabs a toy from the belt or the packing table and runs
// for a hole; a saboteur heats the drive until the belt stops. Snowballs stun them,
// drifts block their way, water slows them and ice makes them slide.
import { DRIVE, FLOOR, FURNITURE, MOUSE_HOLES } from '../config/hall';
import { distance, moved, overlaps, scale, slid, sub, unit, type Circle, type Point } from './geometry';
import { buildGrid, findPath } from './nav';
import { pick } from './random';
import { beltPoint } from './factory';
import { breakCombo } from './scoring';
import { driftShapes, surfaceAt } from './snow';
import { seconds, type Mouse, type MouseRole, type Order, type World, type WorldEvent } from './types';
import { STATIONS } from '../config/hall';

export const MOUSE_RADIUS = 16;
/** Height of a mouse's body above its feet, for snowball hits. */
export const MOUSE_BODY = 30;
const SPEED: Record<MouseRole, number> = { thief: 2.6, saboteur: 2.9 };
const CARRY_SPEED = 2;
export const EMERGE_TICKS = 24;
const STUN_TICKS = 90;
const SLIP_TICKS = 40;
const GRAB_REACH = 38;
/** How close to its hole a fleeing mouse has to get to dive in. */
const HIDE_REACH = 20;
const REPATH_TICKS = 30;
const SABOTAGE_SECONDS = 4;
export const SABOTAGE_SPOT: Point = { x: DRIVE.x - 90, y: DRIVE.y + 30 };

const solids = [...Object.values(FURNITURE), DRIVE];
const grid = buildGrid(MOUSE_RADIUS, solids);

const nearestHole = (p: Point) => [...MOUSE_HOLES].sort((a, b) => distance(a, p) - distance(b, p))[0]!;
const stealable = (o: Order) => o.stage === 'belt' || o.stage === 'table';
const toyPosition = (o: Order): Point => (o.stage === 'table' ? { x: STATIONS.packTable.x - 60, y: STATIONS.packTable.y + 30 } : beltPoint(o.travel));

export function summonMouse(world: World, role: MouseRole, events: WorldEvent[]) {
  if (world.mice.some(m => m.role === role)) return false;
  if (role === 'thief' && !world.orders.some(stealable)) return false;
  if (role === 'saboteur' && world.drive.mode === 'hot') return false;
  const home = pick(world.rng, MOUSE_HOLES);
  world.mice.push({ id: ++world.serial, role, state: 'emerge', timer: EMERGE_TICKS, home, x: home.x, y: home.y,
    path: [], repath: 0, carrying: null, vx: 0, vy: 0, facing: home.x > 960 ? -1 : 1 });
  events.push({ kind: 'mouse-out', at: home });
  return true;
}

export function tickRaids(world: World, events: WorldEvent[]) {
  const { thief, saboteur } = world.stage;
  const gap = world.tuning.raidGap;
  if (thief && world.tick >= world.nextThiefAt) {
    world.nextThiefAt = world.tick + (summonMouse(world, 'thief', events) ? seconds(thief.every * gap) : seconds(3));
  }
  if (saboteur && world.tick >= world.nextSaboteurAt) {
    world.nextSaboteurAt = world.tick + (summonMouse(world, 'saboteur', events) ? seconds(saboteur.every * gap) : seconds(3));
  }
}

export function stunMouse(world: World, mouse: Mouse, heading: Point, events: WorldEvent[]) {
  dropLoot(world, mouse, events);
  mouse.state = 'stun';
  mouse.timer = STUN_TICKS;
  mouse.vx = heading.x * 8; mouse.vy = heading.y * 8;
}

function dropLoot(world: World, mouse: Mouse, events: WorldEvent[]) {
  const order = world.orders.find(o => o.id === mouse.carrying);
  mouse.carrying = null;
  if (!order) return;
  order.stage = 'floor';
  order.at = { x: Math.min(FLOOR.right - 30, Math.max(FLOOR.left + 30, mouse.x)), y: Math.min(FLOOR.bottom - 20, Math.max(FLOOR.top + 20, mouse.y)) };
  events.push({ kind: 'toy-dropped', at: order.at });
}

function flee(mouse: Mouse) {
  mouse.state = 'flee';
  mouse.home = nearestHole(mouse);
  mouse.path = []; mouse.repath = 0;
}

/**
 * Drifts in a mouse's way. One that landed right on top of it does not count, so it can walk out
 * of the snow instead of being stuck in it.
 */
const driftsAround = (world: World, mouse: Mouse): Circle[] =>
  driftShapes(world).filter(drift => !overlaps(mouse, MOUSE_RADIUS, drift));

/** A route that ends within `reach` of `goal`, or null when snow or furniture cut it off. */
function routeTo(mouse: Mouse, goal: Point, drifts: readonly Circle[], reach: number) {
  const route = findPath(grid, mouse, goal, drifts);
  if (!route) return null;
  const end = route[route.length - 1] ?? mouse;
  return distance(end, goal) <= reach ? route : null;
}

/** A fleeing mouse whose hole is snowed in runs for the nearest one it can still reach. */
function chooseHole(mouse: Mouse, drifts: readonly Circle[]) {
  const holes = [...MOUSE_HOLES].sort((a, b) => distance(a, mouse) - distance(b, mouse));
  for (const hole of holes) {
    const route = routeTo(mouse, hole, drifts, HIDE_REACH);
    if (route) return { hole, route };
  }
  return null;
}

function walk(world: World, mouse: Mouse, goal: Point, speed: number, out: WorldEvent[]) {
  const drifts = driftsAround(world, mouse);
  if (--mouse.repath <= 0 || !mouse.path.length) {
    const fleeing = mouse.state === 'flee';
    const found = fleeing ? chooseHole(mouse, drifts) : null;
    if (found) mouse.home = found.hole;
    const route = fleeing ? found?.route ?? null : routeTo(mouse, goal, drifts, GRAB_REACH);
    // Snow cut the way to the toy or the drive: the raid is off.
    if (!route && !fleeing) return flee(mouse);
    const target = found?.hole ?? goal;
    // An empty route means the goal is just past the nearest free cell (a toy under the workbench): go straight for it.
    mouse.path = route ? (route.length ? route : [target]) : [];
    mouse.repath = REPATH_TICKS;
  }
  const next = mouse.path[0];
  if (!next) { mouse.vx = mouse.vy = 0; return; }
  const surface = surfaceAt(world, mouse, MOUSE_RADIUS * .5);
  const pace = surface === 'water' ? speed * .5 : speed;
  const gap = sub(next, mouse);
  const step = scale(unit(gap), Math.min(pace, distance(mouse, next)));
  const before = { x: mouse.x, y: mouse.y };
  const result = slid(mouse, step, MOUSE_RADIUS, FLOOR, [...solids, ...drifts]);
  mouse.x = result.pos.x; mouse.y = result.pos.y;
  mouse.vx = step.x; mouse.vy = step.y;
  if (Math.abs(step.x) > .1) mouse.facing = step.x < 0 ? -1 : 1;
  if (result.hit && distance(before, mouse) < pace / 2) mouse.repath = Math.min(mouse.repath, 6);
  else if (distance(mouse, next) < 1) mouse.path.shift();
  if (surface === 'ice' && Math.hypot(step.x, step.y) > .5) {
    mouse.state = 'slip';
    mouse.timer = SLIP_TICKS;
    mouse.vx = step.x * 2.2; mouse.vy = step.y * 2.2;
    out.push({ kind: 'slip', at: { x: mouse.x, y: mouse.y } });
    dropLoot(world, mouse, out);
  }
}

export function tickMice(world: World, out: WorldEvent[]) {
  for (const mouse of [...world.mice]) tickMouse(world, mouse, out);
}

function tickMouse(world: World, mouse: Mouse, out: WorldEvent[]) {
  switch (mouse.state) {
    case 'emerge':
      if (--mouse.timer <= 0) mouse.state = 'run';
      return;
    case 'stun': case 'slip': {
      const result = moved(mouse, { x: mouse.vx, y: mouse.vy }, MOUSE_RADIUS, FLOOR, [...solids, ...driftsAround(world, mouse)]);
      mouse.x = result.pos.x; mouse.y = result.pos.y;
      const drag = mouse.state === 'slip' ? .97 : .8;
      mouse.vx = result.hit ? 0 : mouse.vx * drag; mouse.vy = result.hit ? 0 : mouse.vy * drag;
      if (--mouse.timer > 0) return;
      if (mouse.state === 'slip') { mouse.state = 'stun'; mouse.timer = STUN_TICKS; return; }
      flee(mouse);
      return;
    }
    case 'run':
      if (mouse.role === 'thief') return runThief(world, mouse, out);
      if (world.drive.mode === 'hot') return flee(mouse);
      walk(world, mouse, SABOTAGE_SPOT, SPEED.saboteur, out);
      if (mouse.state === 'run' && distance(mouse, SABOTAGE_SPOT) < 24) {
        mouse.state = 'work';
        out.push({ kind: 'sabotage', at: DRIVE });
      }
      return;
    case 'work':
      if (world.drive.mode === 'hot') return flee(mouse);
      if (world.drive.mode === 'running') world.drive.heat += 1 / seconds(SABOTAGE_SECONDS) * world.tuning.heat;
      return;
    case 'flee':
      walk(world, mouse, mouse.home, mouse.carrying === null ? SPEED[mouse.role] : CARRY_SPEED, out);
      if (mouse.state === 'flee' && distance(mouse, mouse.home) < HIDE_REACH) hide(world, mouse, out);
      return;
    case 'hide':
      return;
  }
}

function runThief(world: World, mouse: Mouse, out: WorldEvent[]) {
  const targets = world.orders.filter(stealable).sort((a, b) => distance(toyPosition(a), mouse) - distance(toyPosition(b), mouse));
  const target = targets[0];
  if (!target) return flee(mouse);
  const at = toyPosition(target);
  if (distance(mouse, at) <= GRAB_REACH) {
    target.stage = 'stolen';
    mouse.carrying = target.id;
    out.push({ kind: 'toy-stolen', at });
    flee(mouse);
    return;
  }
  walk(world, mouse, at, SPEED.thief, out);
}

function hide(world: World, mouse: Mouse, out: WorldEvent[]) {
  const order = world.orders.find(o => o.id === mouse.carrying);
  if (order) {
    order.stage = 'crate'; order.travel = 0; order.at = null;
    world.stolen++;
    out.push({ kind: 'toy-lost', at: mouse.home });
    breakCombo(world, out, mouse.home);
  }
  world.mice = world.mice.filter(m => m !== mouse);
}

/** Living mice a snowball can hit. */
export const targetableMice = (world: World) => world.mice.filter(m => m.state !== 'emerge' && m.state !== 'stun' && m.state !== 'hide');
