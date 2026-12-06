// One play session: creation, the fixed 60 Hz step, and how it ends.
import { BELT_FLOW, BELT_SOLIDS, DRIVE, FLOOR, FURNITURE, onSnowPile, PLAYER_STARTS, STATIONS } from '../config/hall';
import { endlessStage, levelById, TUNING, type Difficulty } from '../config/modes';
import { distance, moved, overlaps, scale, sub, unit, type Point } from './geometry';
import { availableAction, tickBelt, tickOrders, tickWork, useStation } from './factory';
import { createKing, KING_BODY, KING_RADIUS, kingActive, kingStruck, retreatKing, summonKing, tickKing } from './king';
import { MOUSE_BODY, MOUSE_RADIUS, stunMouse, targetableMice, tickMice, tickRaids } from './mice';
import { nextRandom } from './random';
import { createCombo, POINTS, scoreSuccess, tickCombo } from './scoring';
import { autoAim, ballRange, BIG_BALL, driftShapes, moveBalls, rollSnow, startRoll, surfaceAt, throwBall, tickTemperature, type BallTarget } from './snow';
import { modifiersFor, rollUpgrades, type UpgradeId } from './upgrades';
import { seconds, type Player, type PlayerInput, type SessionMode, type World, type WorldEvent } from './types';

export const PLAYER_RADIUS = 18;
const WALK_SPEED = 4.6;
const READY_TICKS = seconds(2);
const KING_ARRIVES = seconds(10);
const LOOT_TIMEOUT = seconds(25);
const LOOT_REACH = 55;
export const HEARTS = 3;

/** Stepping over the belt: slower, and it carries you along. */
const ON_BELT_SPEED = .5;
const BELT_PUSH = 1.6;

const walkSolids = [...Object.values(FURNITURE), DRIVE];

export type SessionOptions = { mode: SessionMode; difficulty: Difficulty; players: 1 | 2; seed: number };

export function createWorld({ mode, difficulty, players, seed }: SessionOptions): World {
  const stage = mode.kind === 'campaign' ? levelById(mode.level) : endlessStage(1);
  const tuning = TUNING[difficulty];
  const world: World = {
    mode, difficulty, tuning, stage, phase: 'ready', tick: 0, clock: READY_TICKS, wave: 1, lossReason: null,
    rng: { seed: seed >>> 0 }, serial: 0,
    players: PLAYER_STARTS.slice(0, players).map((p, i) => createPlayer(i as 0 | 1, p)),
    orders: [], nextOrderAt: seconds(1), delivered: 0, stolen: 0, integrity: HEARTS,
    drive: { mode: 'running', heat: 0, cooledFor: 0, belt: 0 },
    balls: [], drifts: [], water: [], ice: [], mice: [], nextThiefAt: 0, nextSaboteurAt: 0,
    king: createKing(tuning.kingHits), loot: [], lootTotal: 0, score: 0, combo: createCombo(),
    upgrades: [], upgradeChoices: [], modifiers: modifiersFor([]),
    tutorial: mode.kind === 'campaign' && levelById(mode.level).tutorial,
  };
  scheduleRaids(world);
  return world;
}

function createPlayer(id: 0 | 1, at: Point): Player {
  return { id, x: at.x, y: at.y, vx: 0, vy: 0, facing: { x: 0, y: -1 }, carry: null, work: null,
    charge: 0, throwHeld: false, throwTicks: 0, stun: 0, walked: 0 };
}

function scheduleRaids(world: World) {
  const { thief, saboteur } = world.stage;
  world.nextThiefAt = world.tick + (thief ? seconds(thief.first * world.tuning.raidGap) : Infinity);
  world.nextSaboteurAt = world.tick + (saboteur ? seconds(saboteur.first * world.tuning.raidGap) : Infinity);
}

const playing = (world: World) => world.phase === 'play';

export function stepWorld(world: World, inputs: readonly PlayerInput[]): WorldEvent[] {
  const events: WorldEvent[] = [];
  switch (world.phase) {
    case 'ready':
      if (--world.clock > 0) return events;
      world.phase = 'play';
      world.clock = seconds(world.stage.seconds);
      events.push({ kind: 'go', at: world.players[0]! });
      return events;
    case 'play': case 'loot':
      break;
    default:
      return events;
  }
  world.tick++;
  world.players.forEach((player, i) => stepPlayer(world, player, inputs[i] ?? idleInput, events));
  tickDrive(world, events);
  tickTemperature(world, events);
  moveBalls(world, events, {
    targets: () => [
      ...targetableMice(world).map(m => ({ target: { kind: 'mouse', id: m.id } as BallTarget, body: { x: m.x, y: m.y - MOUSE_BODY, radius: MOUSE_RADIUS } })),
      ...(kingActive(world.king) ? [{ target: { kind: 'king' } as BallTarget, body: { x: world.king.x, y: world.king.y - KING_BODY, radius: KING_RADIUS } }] : []),
    ],
    strike: (ball, target, at) => {
      if (target.kind === 'king') return kingStruck(world, ball, events);
      const mouse = world.mice.find(m => m.id === target.id);
      if (!mouse) return false;
      stunMouse(world, mouse, ball.heading, events);
      const { points, combo } = scoreSuccess(world, POINTS.hitMouse);
      events.push({ kind: 'hit-mouse', at, points, combo, ball: ball.id, mice: ball.hits.length, big: ball.radius >= BIG_BALL });
      return ball.radius < BIG_BALL;
    },
    driveHit: ball => coolDrive(world, ball.pos, events, ball.hits.length),
  });
  if (world.phase === 'loot') {
    tickLoot(world, events);
    return events;
  }
  tickOrders(world, events);
  tickBelt(world);
  tickRaids(world, events);
  tickMice(world, events);
  tickKing(world, events);
  tickCombo(world, events);
  tickSession(world, events);
  return events;
}

const idleInput: PlayerInput = { move: { x: 0, y: 0 }, action: false, throwHeld: false, aim: null };

// ---- Players ----------------------------------------------------------------

function stepPlayer(world: World, player: Player, input: PlayerInput, events: WorldEvent[]) {
  if (player.throwTicks) player.throwTicks--;
  if (player.stun) {
    player.stun--;
    slideTo(world, player, { x: player.vx * .85, y: player.vy * .85 });
    player.charge = 0;
    player.throwHeld = input.throwHeld;
    return;
  }
  tickWork(world, player, events);
  if (input.action && playing(world)) useStation(world, player, events);
  const busy = player.work?.kind === 'assemble';
  const move = busy ? { x: 0, y: 0 } : input.move;
  const length = Math.hypot(move.x, move.y);
  if (length > .01) player.facing = scale(move, 1 / length);

  const surface = surfaceAt(world, player, PLAYER_RADIUS * .3);
  const belt = BELT_SOLIDS.findIndex(b => overlaps(player, 0, b));
  const speed = WALK_SPEED * world.modifiers.moveSpeed * (player.charge ? .65 : 1) * (surface === 'water' ? .7 : 1) * (belt >= 0 ? ON_BELT_SPEED : 1);
  const target = scale(move, speed / Math.max(1, length));
  const grip = surface === 'ice' ? .05 : 1;
  player.vx += (target.x - player.vx) * grip;
  player.vy += (target.y - player.vy) * grip;
  const before = { x: player.x, y: player.y };
  const push = belt >= 0 && world.drive.mode !== 'hot' ? scale(BELT_FLOW[belt]!, BELT_PUSH) : { x: 0, y: 0 };
  slideTo(world, player, { x: player.vx + push.x, y: player.vy + push.y });
  const travelled = distance(before, player);
  player.walked += travelled;
  rollSnow(world, player, travelled, events);

  // Throwing: hold to roll a ball on the snow heap, let go to throw.
  const canRoll = !player.carry && !player.work && onSnowPile(player) && playing(world);
  if (input.throwHeld && !player.charge && canRoll) startRoll(player, events);
  if (!input.throwHeld && player.charge) throwBall(world, player, aimFor(world, player, input.aim), events);
  player.throwHeld = input.throwHeld;
}

function slideTo(world: World, player: Player, delta: Point) {
  const result = moved(player, delta, PLAYER_RADIUS, FLOOR, [...walkSolids, ...driftShapes(world)]);
  player.x = result.pos.x; player.y = result.pos.y;
  if (result.hit) {
    // Slide along the obstacle instead of sticking to it.
    const n = result.hit.normal;
    const rest = scale(delta, 1 - result.hit.fraction);
    const along = { x: rest.x - n.x * (rest.x * n.x + rest.y * n.y), y: rest.y - n.y * (rest.x * n.x + rest.y * n.y) };
    const second = moved(player, along, PLAYER_RADIUS, FLOOR, [...walkSolids, ...driftShapes(world)]);
    player.x = second.pos.x; player.y = second.pos.y;
    if (surfaceAt(world, player) === 'ice') { player.vx *= .3; player.vy *= .3; }
  }
}

/** Mouse players aim with the cursor; keyboard and touch players get a gentle lock-on in front of them. */
export function aimFor(world: World, player: Player, aim: Point | null): Point {
  if (aim) {
    const offset = sub(aim, player);
    if (Math.hypot(offset.x, offset.y) > 4) return unit(offset);
  }
  return autoAim(player, player.facing, aimTargets(world), ballRange(player.charge || 20));
}

export function aimTargets(world: World): Point[] {
  const targets: Point[] = targetableMice(world).map(m => ({ x: m.x, y: m.y - MOUSE_BODY }));
  if (world.drive.mode === 'hot' || world.drive.heat > DRIVE_WARM) targets.push(DRIVE);
  if (kingActive(world.king)) targets.push({ x: world.king.x, y: world.king.y - KING_BODY });
  return targets;
}

// ---- Drive ------------------------------------------------------------------

export const COOLED_TICKS = seconds(5);
/** From this heat on the drive counts as overheating: snowballs home in on it. */
export const DRIVE_WARM = .55;

function tickDrive(world: World, events: WorldEvent[]) {
  const drive = world.drive;
  if (drive.mode === 'cooled') {
    if (--drive.cooledFor <= 0) drive.mode = 'running';
    return;
  }
  if (drive.mode !== 'running' || world.phase !== 'play') return;
  drive.heat += world.tuning.heat * world.modifiers.driveHeat / seconds(world.stage.driveRuns);
  if (drive.heat >= 1) {
    drive.heat = 1;
    drive.mode = 'hot';
    events.push({ kind: 'overheat', at: DRIVE });
  }
}

function coolDrive(world: World, at: Point, events: WorldEvent[], mice: number) {
  const drive = world.drive;
  const wasHot = drive.mode === 'hot';
  const heat = drive.mode === 'cooled' ? 0 : drive.heat;
  drive.mode = 'cooled'; drive.heat = 0; drive.cooledFor = COOLED_TICKS;
  for (const mouse of world.mice) if (mouse.role === 'saboteur' && mouse.state === 'work') stunMouse(world, mouse, { x: -1, y: 0 }, events);
  const { points, combo } = scoreSuccess(world, wasHot ? POINTS.coolHotDrive : POINTS.coolDrive);
  events.push({ kind: 'cool-drive', at, points, combo, mice, heat });
}

// ---- Timers, waves and endings --------------------------------------------

function tickSession(world: World, events: WorldEvent[]) {
  if (world.integrity <= 0) return lose(world, 'integrity');
  const kingDue = world.stage.king && !world.king.arrived &&
    seconds(world.stage.seconds) - world.clock >= KING_ARRIVES;
  if (kingDue) summonKing(world, events);
  if (world.king.phase === 'defeated') return world.mode.kind === 'campaign' ? startLoot(world) : endWave(world, events);
  if (--world.clock > 0) return;
  events.push({ kind: 'time-up', at: STATIONS.window });
  if (world.mode.kind === 'campaign') {
    if (world.stage.king) return lose(world, 'time');
    world.score += POINTS.heartLeft * world.integrity;
    world.phase = 'won';
    return;
  }
  retreatKing(world, events);
  if (world.integrity <= 0) return lose(world, 'integrity');
  endWave(world, events);
}

function lose(world: World, reason: World['lossReason']) {
  world.phase = 'lost';
  world.lossReason = reason;
}

function endWave(world: World, events: WorldEvent[]) {
  events.push({ kind: 'wave-done', at: STATIONS.window });
  clearThreats(world);
  world.upgradeChoices = rollUpgrades(world.upgrades, world.rng);
  if (world.upgradeChoices.length) world.phase = 'upgrade';
  else nextWave(world);
}

export function chooseUpgrade(world: World, id: UpgradeId) {
  if (world.phase !== 'upgrade' || !world.upgradeChoices.includes(id)) return false;
  world.upgrades.push(id);
  world.modifiers = modifiersFor(world.upgrades);
  nextWave(world);
  return true;
}

function nextWave(world: World) {
  world.wave++;
  world.stage = endlessStage(world.wave);
  world.upgradeChoices = [];
  world.king = createKing(world.tuning.kingHits);
  world.phase = 'ready';
  world.clock = READY_TICKS;
  scheduleRaids(world);
}

function clearThreats(world: World) {
  world.mice = [];
  for (const order of world.orders) if (order.stage === 'stolen') { order.stage = 'crate'; order.travel = 0; }
}

// ---- After the King falls: pick up what his mice stole --------------------------

function startLoot(world: World) {
  world.phase = 'loot';
  world.clock = LOOT_TIMEOUT;
  clearThreats(world);
  for (const player of world.players) { player.work = null; player.charge = 0; }
  const count = Math.max(4, Math.min(8, world.stolen + 3));
  const toys = ['rabbit', 'train', 'tulpar', 'dombra', 'yurt', 'ugolyok'] as const;
  for (let i = 0; i < count; i++) {
    let spot: Point = world.king;
    for (let attempt = 0; attempt < 12; attempt++) {
      const angle = nextRandom(world.rng) * Math.PI * 2, reach = 90 + nextRandom(world.rng) * 140;
      const candidate = { x: world.king.x + Math.cos(angle) * reach, y: world.king.y + Math.sin(angle) * reach * .7 };
      const inside = candidate.x > FLOOR.left + 30 && candidate.x < FLOOR.right - 30 && candidate.y > FLOOR.top + 30 && candidate.y < FLOOR.bottom - 20;
      if (inside && !walkSolids.some(s => overlaps(candidate, 30, s))) { spot = candidate; break; }
    }
    world.loot.push({ id: ++world.serial, x: spot.x, y: spot.y, toy: toys[i % toys.length]! });
  }
  world.lootTotal = world.loot.length;
}

function tickLoot(world: World, events: WorldEvent[]) {
  for (const player of world.players) {
    for (const item of [...world.loot]) {
      if (distance(player, item) > LOOT_REACH) continue;
      world.loot = world.loot.filter(l => l !== item);
      world.score += 100;
      events.push({ kind: 'loot-pick', at: item, toy: item.toy, player: player.id });
    }
  }
  if (!world.loot.length || --world.clock <= 0) {
    world.loot = [];
    world.phase = 'finale';
  }
}

/** The view calls this when Ayaz Ata has flown away. */
export function finishFinale(world: World) {
  if (world.phase !== 'finale') return;
  world.score += POINTS.heartLeft * world.integrity;
  world.phase = 'won';
}

export { availableAction };
