import { along, clamp, distance, dot, firstContact, hitShape, scale, sub, unit, type Box, type Circle, type Point, type Shape } from './geometry';
import { FLOOR, SOLIDS } from './layout';
import { BIG_CHARGE } from './world';

export type BossPhase = 'dormant' | 'intro' | 'patrol' | 'telegraph_scepter' | 'scepter_strike' |
  'telegraph_charge' | 'charging' | 'stunned' | 'defeated';

export type BossTelegraph = Readonly<
  { attack: 'scepter'; at: Readonly<Point>; radius: number } |
  { attack: 'charge'; from: Readonly<Point>; to: Readonly<Point>; width: number }
>;

// A projectile keeps its id for its entire flight. `from` is its position before this step.
type BossBall = Readonly<{ id: number; pos: Readonly<Point>; from?: Readonly<Point>; radius: number }>;
type BossIce = Readonly<{ a: Readonly<Point>; b: Readonly<Point>; width: number }>;

export type BossSnapshot = Readonly<{
  wave: number;
  player: Readonly<Point>;
  motor: Readonly<Point>;
  drifts: readonly Readonly<Circle>[];
  ice: readonly BossIce[];
  snowballs: readonly BossBall[];
  bounds?: Readonly<Box>;
  solids?: readonly Readonly<Shape>[];
}>;

export type BossState = Readonly<{
  phase: BossPhase;
  phaseMs: number;
  pos: Readonly<Point>;
  facing: -1 | 1;
  hp: number;
  maxHp: number;
  telegraph: BossTelegraph | null;
  contactIds: readonly number[];
  taggedPlayer: boolean;
}>;

export type BossEvent = { at: Readonly<Point> } & (
  { kind: 'boss_entered' | 'boss_step_shake' | 'boss_defeated' | 'boss_player_hit' } |
  { kind: 'boss_telegraph'; telegraph: BossTelegraph; durationMs: number } |
  { kind: 'boss_scepter_overheat'; radius: number } |
  { kind: 'boss_spawn_minions'; count: number } |
  { kind: 'boss_stunned'; cause: 'drift' | 'ice'; durationMs: number } |
  { kind: 'boss_deflected'; ballId: number } |
  { kind: 'boss_damaged'; ballId: number; damage: number; hp: number; strong: true; hitstop: number }
);

const MAX_HP = 300;
const RADIUS = 44;
const PLAYER_RADIUS = 24;
const SCEPTER_RADIUS = 112;
const INTRO_MS = 3000;
export const BOSS_TELEGRAPH_MS = 1500;
export const BOSS_STUN_MS = 3000;
const PATROL_MS = 1700;
const STRIKE_MS = 350;
const STEP_MS = 450;
const PATROL_SPEED = .16;
const CHARGE_SPEED = .8;
const CHARGE_RANGE = 620;
const EPSILON = 1e-8;

export function createBoss(pos: Readonly<Point> = { x: 1640, y: 910 }): BossState {
  return { phase: 'dormant', phaseMs: 0, pos: { ...pos }, facing: -1, hp: MAX_HP, maxHp: MAX_HP,
    telegraph: null, contactIds: [], taggedPlayer: false };
}

function duration(state: BossState) {
  switch (state.phase) {
    case 'intro': return INTRO_MS;
    case 'patrol': return PATROL_MS;
    case 'telegraph_scepter': case 'telegraph_charge': return BOSS_TELEGRAPH_MS;
    case 'scepter_strike': return STRIKE_MS;
    case 'charging': return state.telegraph?.attack === 'charge' ? distance(state.telegraph.from, state.telegraph.to) / CHARGE_SPEED : 0;
    case 'stunned': return BOSS_STUN_MS;
    default: return Infinity;
  }
}

const facing = (dx: number, prior: BossState['facing']) => Math.abs(dx) < EPSILON ? prior : dx < 0 ? -1 as const : 1 as const;

function transition(state: BossState, world: BossSnapshot, events: BossEvent[]): BossState {
  const next = { ...state, phaseMs: 0 };
  switch (state.phase) {
    case 'intro': case 'charging': case 'stunned':
      return { ...next, phase: 'patrol', telegraph: null };
    case 'patrol': {
      const telegraph = { attack: 'scepter', at: { x: world.motor.x, y: world.motor.y }, radius: SCEPTER_RADIUS } as const;
      events.push({ kind: 'boss_telegraph', at: telegraph.at, telegraph, durationMs: BOSS_TELEGRAPH_MS });
      return { ...next, phase: 'telegraph_scepter', telegraph, facing: facing(telegraph.at.x - state.pos.x, state.facing) };
    }
    case 'telegraph_scepter': {
      const zone = state.telegraph;
      if (zone?.attack === 'scepter') events.push({ kind: 'boss_scepter_overheat', at: zone.at, radius: zone.radius });
      events.push({ kind: 'boss_spawn_minions', at: state.pos, count: 2 });
      return { ...next, phase: 'scepter_strike' };
    }
    case 'scepter_strike': {
      const aim = unit(sub(world.player, state.pos));
      const delta = scale(aim.x || aim.y ? aim : { x: state.facing, y: 0 }, CHARGE_RANGE);
      const hit = firstContact(state.pos, delta, RADIUS, world.bounds ?? FLOOR, world.solids ?? SOLIDS);
      const telegraph = { attack: 'charge', from: state.pos, to: along(state.pos, delta, hit?.fraction ?? 1), width: RADIUS * 2 } as const;
      events.push({ kind: 'boss_telegraph', at: state.pos, telegraph, durationMs: BOSS_TELEGRAPH_MS });
      return { ...next, phase: 'telegraph_charge', telegraph, facing: facing(delta.x, state.facing), taggedPlayer: false };
    }
    case 'telegraph_charge': return { ...next, phase: 'charging' };
    default: return state;
  }
}

function sweepCircle(from: Readonly<Point>, delta: Point, center: Readonly<Point>, radius: number) {
  if (distance(from, center) <= radius) return 0;
  return hitShape(from, delta, 0, { ...center, radius })?.fraction ?? Infinity;
}

function iceContact(from: Readonly<Point>, delta: Point, ice: BossIce) {
  const radius = RADIUS + ice.width;
  const ends = Math.min(sweepCircle(from, delta, ice.a, radius), sweepCircle(from, delta, ice.b, radius));
  const length = distance(ice.a, ice.b);
  if (length < EPSILON) return ends;
  const axis = scale(sub(ice.b, ice.a), 1 / length), normal = { x: -axis.y, y: axis.x };
  const rel = sub(from, ice.a);
  const p = { x: dot(rel, axis), y: dot(rel, normal) }, v = { x: dot(delta, axis), y: dot(delta, normal) };
  if (p.x >= 0 && p.x <= length && Math.abs(p.y) <= radius) return 0;
  return Math.min(ends, hitShape(p, v, 0, { left: 0, right: length, top: -radius, bottom: radius })?.fraction ?? Infinity);
}

function chargeTrap(from: Readonly<Point>, delta: Point, world: BossSnapshot) {
  let fraction = Infinity;
  let cause: 'drift' | 'ice' = 'drift';
  for (const drift of world.drifts) fraction = Math.min(fraction, sweepCircle(from, delta, drift, RADIUS + drift.radius));
  for (const strip of world.ice) {
    const hit = iceContact(from, delta, strip);
    if (hit < fraction) { fraction = hit; cause = 'ice'; }
  }
  return Number.isFinite(fraction) ? { fraction, cause } : null;
}

function movement(state: BossState, ms: number, world: BossSnapshot) {
  if (state.phase === 'charging' && state.telegraph?.attack === 'charge') {
    return scale(unit(sub(state.telegraph.to, state.telegraph.from)), CHARGE_SPEED * ms);
  }
  if (state.phase !== 'patrol') return { x: 0, y: 0 };
  const toward = sub(world.player, state.pos);
  const delta = scale(unit(toward), Math.min(PATROL_SPEED * ms, Math.max(0, distance(state.pos, world.player) - 220)));
  const hit = firstContact(state.pos, delta, RADIUS, world.bounds ?? FLOOR, [...(world.solids ?? SOLIDS), ...world.drifts]);
  return scale(delta, hit?.fraction ?? 1);
}

function contacts(state: BossState, delta: Point, world: BossSnapshot, seen: Set<number>, from: number, to: number, openEnd: boolean, events: BossEvent[]): BossState {
  const inSlice = (fraction: number) => openEnd ? fraction < 1 - EPSILON : fraction <= 1;
  const hits = world.snowballs.flatMap(ball => {
    if (seen.has(ball.id)) return [];
    const track = ball.from ? sub(ball.pos, ball.from) : { x: 0, y: 0 };
    const start = along(ball.from ?? ball.pos, track, from);
    const fraction = sweepCircle(start, sub(scale(track, to - from), delta), state.pos, RADIUS + ball.radius);
    return inSlice(fraction) ? [{ fraction, ball }] : [];
  }).sort((a, b) => a.fraction - b.fraction || a.ball.id - b.ball.id);
  const playerHit = state.phase === 'charging' && !state.taggedPlayer
    ? sweepCircle(state.pos, delta, world.player, RADIUS + PLAYER_RADIUS) : Infinity;

  let next = state;
  const tagPlayer = () => {
    if (next.taggedPlayer || !inSlice(playerHit)) return;
    next = { ...next, taggedPlayer: true };
    events.push({ kind: 'boss_player_hit', at: { x: world.player.x, y: world.player.y } });
  };
  for (const { fraction, ball } of hits) {
    if (seen.has(ball.id)) continue;
    if (playerHit <= fraction) tagPlayer();
    seen.add(ball.id);
    const at = along(state.pos, delta, fraction);
    if (next.phase !== 'stunned' || ball.radius < BIG_CHARGE) {
      events.push({ kind: 'boss_deflected', ballId: ball.id, at });
      continue;
    }
    const damage = Math.min(next.hp, next.maxHp / 3), hp = next.hp - damage;
    events.push({ kind: 'boss_damaged', ballId: ball.id, at, damage, hp, strong: true, hitstop: 75 });
    next = { ...next, hp };
    if (hp <= 0) {
      events.push({ kind: 'boss_defeated', at });
      return { ...next, phase: 'defeated', pos: at, phaseMs: 0, telegraph: null };
    }
  }
  tagPlayer();
  return next;
}

// dt uses the frame clock's milliseconds. The caller applies events to the world and consumes the indicated ball ids.
export function stepBoss(state: BossState, dt: number, world: BossSnapshot): { state: BossState; events: BossEvent[] } {
  const events: BossEvent[] = [];
  if (!Number.isFinite(dt) || dt <= 0 || state.phase === 'defeated' || (state.phase === 'dormant' && world.wave !== 3)) {
    return { state, events };
  }
  let next = state;
  if (next.phase === 'dormant') {
    events.push({ kind: 'boss_entered', at: next.pos });
    next = { ...next, phase: 'intro' };
  }
  const active = new Set(world.snowballs.map(ball => ball.id));
  const seen = new Set(next.contactIds.filter(id => active.has(id)));
  let elapsed = 0;
  while (elapsed < dt && next.phase !== 'defeated') {
    const limit = duration(next);
    const slice = Math.min(dt - elapsed, Math.max(0, limit - next.phaseMs));
    const delta = movement(next, slice, world);
    const trap = next.phase === 'charging' && slice > 0 ? chargeTrap(next.pos, delta, world) : null;
    const fraction = trap?.fraction ?? 1;
    const spent = slice * fraction, travel = scale(delta, fraction);
    const end = elapsed + spent;
    const phaseEnd = next.phaseMs + slice + EPSILON >= limit;
    // The new phase owns a contact exactly on the transition, e.g. ice and snow arriving together.
    if (spent > 0) next = contacts(next, travel, world, seen, elapsed / dt, end / dt, !!trap || phaseEnd, events);
    if (next.phase === 'defeated') break;
    if (next.phase === 'patrol' && (travel.x || travel.y)) {
      for (let foot = (Math.floor((next.phaseMs + EPSILON) / STEP_MS) + 1) * STEP_MS; foot <= next.phaseMs + spent + EPSILON; foot += STEP_MS) {
        events.push({ kind: 'boss_step_shake', at: along(next.pos, travel, clamp((foot - next.phaseMs) / spent, 0, 1)) });
      }
    }
    next = { ...next, pos: along(next.pos, travel, 1), phaseMs: next.phaseMs + spent, facing: facing(travel.x, next.facing) };
    elapsed = end;
    if (trap) {
      events.push({ kind: 'boss_stunned', at: next.pos, cause: trap.cause, durationMs: BOSS_STUN_MS });
      next = { ...next, phase: 'stunned', phaseMs: 0, telegraph: null };
    } else if (phaseEnd) next = transition(next, world, events);
  }
  if (next.phase !== 'defeated') next = contacts(next, { x: 0, y: 0 }, world, seen, 1, 1, false, events);
  return { state: { ...next, contactIds: [...seen] }, events };
}
