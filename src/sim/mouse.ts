import { distance, dot, firstContact, magnitude, moved, overlaps, scale, segmentDistance, sub, unit, zero, type Circle, type Point, type Shape } from './geometry';
import { FLOOR, SOLIDS } from './layout';

export const MOUSE_RADIUS = 23;
export type IceStrip = { id: number; a: Point; b: Point; width: number; expires: number };
export type Drift = Circle & { id: number; expires: number };
export const MOUSE_FADE_TICKS = 24;
export type MouseVisit = { phase: 'hidden' | 'emerging' | 'active' | 'retreating'; since: number;
  route: 'patrol' | 'target' | 'return'; stuck: number };
export type Mouse = Point & {
  id: number; route: readonly Point[]; leg: number; speed: number; vx: number; vy: number; stun: number;
  slip: number; lastIce: number; rest: number; detour: Point[]; pathRevision: number; retryAt: number;
  visit?: MouseVisit;
};

export function createMouse(id: number, route: readonly [Point, ...Point[]]): Mouse {
  return { ...route[0], id, route, leg: 1, speed: id === 1 ? 1.36 : 1.62, vx: 0, vy: 0, stun: 0,
    slip: 0, lastIce: 0, rest: 0, detour: [], pathRevision: -1, retryAt: 0 };
}

const cell = 40;
const cols = Math.floor((FLOOR.right - FLOOR.left) / cell);
const rows = Math.floor((FLOOR.bottom - FLOOR.top) / cell);
const steps = [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1], [-1, -1], [1, -1]] as const;

function routeAround(from: Point, goal: Point, solids: readonly Shape[], drifts: readonly Drift[]): Point[] | null {
  const clear = (a: Point, b: Point) => !firstContact(a, sub(b, a), MOUSE_RADIUS, FLOOR, solids);
  if (clear(from, goal)) return [];
  const centers = new Map<number, Point>();
  const point = (x: number, y: number) => ({ x: FLOOR.left + (x + .5) * cell, y: FLOOR.top + (y + .5) * cell });
  const free = (at: Point) => at.x >= FLOOR.left + MOUSE_RADIUS && at.x <= FLOOR.right - MOUSE_RADIUS &&
    at.y >= FLOOR.top + MOUSE_RADIUS && at.y <= FLOOR.bottom - MOUSE_RADIUS && !solids.some(shape => overlaps(at, MOUSE_RADIUS + 2, shape));
  const queue: number[] = [];
  const prior = new Map<number, number>();
  const startX = Math.floor((from.x - FLOOR.left) / cell), startY = Math.floor((from.y - FLOOR.top) / cell);
  function enqueue(x: number, y: number, parent: number, previous: Point) {
    if (x < 0 || y < 0 || x >= cols || y >= rows) return;
    const id = y * cols + x;
    if (prior.has(id)) return;
    const at = point(x, y);
    if (!free(at) || !clear(previous, at)) return;
    centers.set(id, at); prior.set(id, parent); queue.push(id);
  }
  function trace(end: number) {
    const path: Point[] = [];
    for (let id = end; id >= 0; id = prior.get(id) ?? -1) {
      const at = centers.get(id);
      if (at) path.push(at);
    }
    return path.reverse();
  }
  for (let y = startY - 1; y <= startY + 1; y++) for (let x = startX - 1; x <= startX + 1; x++) enqueue(x, y, -1, from);
  for (let i = 0; i < queue.length; i++) {
    const id = queue[i];
    if (id === undefined) continue;
    const here = centers.get(id);
    if (!here) continue;
    if (clear(here, goal)) return trace(id);
    for (const [dx, dy] of steps) enqueue(id % cols + dx, Math.floor(id / cols) + dy, id, here);
  }
  let thaw: { cell: number; drift: Drift; cost: number } | undefined;
  for (const [id, here] of [[-1, from] as const, ...centers]) for (const drift of drifts) {
    const cost = distance(from, here) + distance(here, drift) + distance(drift, goal);
    if ((!thaw || cost < thaw.cost) && firstContact(here, sub(drift, here), MOUSE_RADIUS, FLOOR, solids)?.shape === drift) {
      thaw = { cell: id, drift, cost };
    }
  }
  return thaw ? [...trace(thaw.cell), thaw.drift] : null;
}

export function tickMouse(mouse: Mouse, now: number, ice: readonly IceStrip[], drifts: Drift[], revision: number, staticSolids = SOLIDS): 'slip' | undefined {
  const mousePoint = { x: mouse.x, y: mouse.y };
  const obstacles = [...staticSolids, ...drifts];
  const velocity = { x: mouse.vx, y: mouse.vy };
  if (mouse.stun) {
    mouse.stun--;
    const movement = moved(mousePoint, velocity, MOUSE_RADIUS, FLOOR, obstacles);
    Object.assign(mouse, movement.pos);
    const next = movement.hit ? zero : scale(velocity, .77);
    mouse.vx = next.x; mouse.vy = next.y;
    return;
  }
  if (mouse.rest) {
    mouse.rest--;
    if (!mouse.rest) {
      const first = mouse.route[0];
      if (first && !obstacles.some(s => overlaps(first, MOUSE_RADIUS, s))) {
        Object.assign(mouse, first); mouse.leg = 1; mouse.lastIce = 0; mouse.pathRevision = -1;
      } else mouse.rest = 12;
    }
    return;
  }
  const strip = ice.find(s => segmentDistance(mousePoint, s.a, s.b) <= s.width + MOUSE_RADIUS * .5);
  let event: 'slip' | undefined;
  if (!mouse.slip && !strip) mouse.lastIce = 0;
  if (!mouse.slip && strip && !mouse.lastIce && magnitude(velocity) > .25) {
    mouse.slip = 46; mouse.lastIce = strip.id; mouse.pathRevision = -1;
    mouse.vx *= 1.85; mouse.vy *= 1.85;
    event = 'slip';
  }
  if (mouse.slip) {
    mouse.slip--;
    const v = { x: mouse.vx, y: mouse.vy };
    const movement = moved(mousePoint, v, MOUSE_RADIUS, FLOOR, obstacles);
    Object.assign(mouse, movement.pos);
    if (movement.hit) {
      const n = movement.hit.normal;
      const bounce = scale(sub(v, scale(n, 2 * dot(v, n))), .24);
      Object.assign(mouse, moved(movement.pos, bounce, MOUSE_RADIUS, FLOOR, obstacles).pos);
      mouse.slip = 0; mouse.vx = bounce.x; mouse.vy = bounce.y; mouse.pathRevision = -1;
    }
    return event;
  }
  const goal = mouse.route[mouse.leg];
  if (!goal) { if (!mouse.visit) mouse.rest = 85; mouse.vx = 0; mouse.vy = 0; return; }
  if (mouse.pathRevision !== revision || mouse.retryAt > 0 && now >= mouse.retryAt) {
    const path = routeAround(mousePoint, goal, obstacles, drifts);
    mouse.detour = path ?? [];
    mouse.pathRevision = revision;
    mouse.retryAt = path === null ? now + 16 : 0;
  }
  const target = mouse.detour[0] ?? goal;
  const gap = sub(target, mousePoint);
  const delta = scale(unit(gap), Math.min(mouse.speed, magnitude(gap)));
  const movement = moved(mousePoint, delta, MOUSE_RADIUS, FLOOR, obstacles);
  Object.assign(mouse, movement.pos);
  mouse.vx = delta.x * (movement.hit?.fraction ?? 1);
  mouse.vy = delta.y * (movement.hit?.fraction ?? 1);
  if (movement.hit) {
    const blocking = drifts.find(drift => drift === movement.hit?.shape);
    if (blocking) blocking.expires = Math.max(now, blocking.expires - 8);
    else if (!mouse.retryAt) mouse.retryAt = now + 16;
  } else if (distance(mouse, target) < .01) {
    if (mouse.detour.length) mouse.detour.shift();
    else { mouse.leg++; mouse.pathRevision = -1; }
  }
  return event;
}
