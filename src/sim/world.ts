export type Point = { x: number; y: number };
export type Command = { kind: 'begin' | 'cancel' | 'action' } | { kind: 'release'; aim: Point };
export type TickInput = { move: Point; commands: readonly Command[] };
export type WorldEvent = { kind: 'roll' | 'throw' | 'hit' | 'miss' | 'pack'; at: Point };

type Mouse = Point & { stun: number };
type Ball = { pos: Point; heading: Point; radius: number; remaining: number; hit: Set<Mouse> };

export const FIELD = { width: 1920, height: 1080 } as const;
export const TICK_MS = 1000 / 60;
export const SNOW = { x: 520, y: 650, radius: 145 } as const;
export const PACK = { x: 1510, y: 720, reach: 100 } as const;
export const MIN_CHARGE = 13;
export const BIG_CHARGE = 25;
export const MAX_CHARGE = 37;
const WALK_PER_TICK = 5;
const ROLL_PER_TICK = 3;
const BALL_PER_TICK = 14;
const PLAYER_RADIUS = 24;
const MOUSE_RADIUS = 23;

const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const advance = (a: Point, heading: Point, length: number): Point => ({ x: a.x + heading.x * length, y: a.y + heading.y * length });
export const onSnow = (p: Point) => distance(p, SNOW) <= SNOW.radius;

export function createWorld() {
  return {
    player: { x: 500, y: 650 }, mice: [{ x: 830, y: 650, stun: 0 }, { x: 980, y: 650, stun: 0 }],
    charge: 0, ball: null as Ball | null, hits: 0, packed: false, throwTicks: 0,
  };
}

export type World = ReturnType<typeof createWorld>;
export const canPack = (world: World) => !world.packed && world.hits > 0 && distance(world.player, PACK) <= PACK.reach;

export function shot(origin: Point, aim: Point, radius: number) {
  const length = distance(origin, aim);
  if (!Number.isFinite(length) || length < 1) return null;
  const heading = { x: (aim.x - origin.x) / length, y: (aim.y - origin.y) / length };
  const edge = (pos: number, d: number, size: number) => d > 0 ? (size - radius - pos) / d : d < 0 ? (radius - pos) / d : Infinity;
  const range = Math.max(0, Math.min(640 + (radius - MIN_CHARGE) * 8, edge(origin.x, heading.x, FIELD.width), edge(origin.y, heading.y, FIELD.height)));
  return { heading, range, end: advance(origin, heading, range) };
}

// Intersect the whole traveled segment so a mouse cannot be skipped between ticks.
function firstContact(a: Point, heading: Point, length: number, center: Point, radius: number): number | null {
  const x = center.x - a.x, y = center.y - a.y;
  const squared = x * x + y * y;
  if (squared <= radius * radius) return 0;
  const along = x * heading.x + y * heading.y;
  const discriminant = radius * radius - (squared - along * along);
  if (discriminant < 0) return null;
  const hit = along - Math.sqrt(discriminant);
  return hit >= 0 && hit <= length ? hit : null;
}

function move(world: World, direction: Point) {
  const length = Math.hypot(direction.x, direction.y);
  if (!Number.isFinite(length) || !length) return;
  const before = world.player;
  const magnitude = (world.charge ? ROLL_PER_TICK : WALK_PER_TICK) / Math.max(1, length);
  const next = advance(before, direction, magnitude);
  world.player = {
    x: clamp(next.x, PLAYER_RADIUS, FIELD.width - PLAYER_RADIUS),
    y: clamp(next.y, PLAYER_RADIUS, FIELD.height - PLAYER_RADIUS),
  };
  if (world.charge && onSnow(before) && onSnow(world.player)) {
    world.charge = Math.min(MAX_CHARGE, world.charge + distance(before, world.player) * .195);
  }
}

function moveBall(world: World, events: WorldEvent[]) {
  const ball = world.ball;
  if (!ball) return;
  const length = Math.min(ball.remaining, BALL_PER_TICK);
  const contacts = world.mice.flatMap(mouse => {
    if (ball.hit.has(mouse) || mouse.stun) return [];
    const hit = firstContact(ball.pos, ball.heading, length, mouse, ball.radius + MOUSE_RADIUS);
    return hit === null ? [] : [{ hit, mouse }];
  }).sort((a, b) => a.hit - b.hit);
  for (const { mouse, hit } of contacts) {
    ball.hit.add(mouse);
    world.hits++;
    mouse.stun = 150;
    events.push({ kind: 'hit', at: advance(ball.pos, ball.heading, hit) });
    if (ball.radius < BIG_CHARGE) {
      world.ball = null;
      return;
    }
  }
  ball.pos = advance(ball.pos, ball.heading, length);
  ball.remaining -= length;
  if (ball.remaining <= 0) {
    if (!ball.hit.size) events.push({ kind: 'miss', at: ball.pos });
    world.ball = null;
  }
}

export function step(world: World, input: TickInput): WorldEvent[] {
  const events: WorldEvent[] = [];
  if (world.packed) return events;
  for (const mouse of world.mice) if (mouse.stun) mouse.stun--;
  if (world.throwTicks) world.throwTicks--;
  for (const command of input.commands) {
    if (command.kind === 'cancel') world.charge = 0;
    if (command.kind === 'begin' && !world.ball && !world.charge && onSnow(world.player)) {
      world.charge = MIN_CHARGE;
      events.push({ kind: 'roll', at: world.player });
    }
    if (command.kind === 'release' && world.charge) {
      const radius = world.charge;
      const plan = shot(world.player, command.aim, radius);
      world.charge = 0;
      if (plan?.range) {
        world.ball = { pos: world.player, heading: plan.heading, radius, remaining: plan.range, hit: new Set() };
        world.throwTicks = 14;
        events.push({ kind: 'throw', at: world.player });
      }
    }
    if (command.kind === 'action' && canPack(world)) {
      world.packed = true;
      world.charge = 0;
      world.ball = null;
      events.push({ kind: 'pack', at: PACK });
      return events;
    }
  }
  move(world, input.move);
  moveBall(world, events);
  return events;
}
