import { expect, test } from 'vitest';
import { createWorld, step, type World } from './world';
import { BENCH, DEN, MOTOR, PACK, CRATES, UNLOAD, WINDOWS } from './layout';
import { BELT_LENGTH, ORDER_TICKS, drawToy, type Order } from './factory';

const rest = { move: { x: 0, y: 0 }, commands: [] } as const;
const tap = { ...rest, commands: [{ kind: 'action' }] } as const;
const tick = (world: World, n: number) => Array.from({ length: n }, () => step(world, rest)).flat();
const at = (world: World, p: { x: number; y: number }) => { world.player = { x: p.x, y: p.y }; return step(world, tap); };
function order(world: World, slot = 0): Order {
  const found = world.orders.find(o => o.slot === slot);
  if (!found) throw new Error(`No order for slot ${slot}`);
  return found;
}
function runBelt(world: World) {
  world.motor.mode = 'normal'; world.motor.cooledAt = world.tick;
  world.mice.forEach(m => { m.stun = 1000; });
  tick(world, 350);
}
function carryToy(world: World) { at(world, CRATES); at(world, BENCH); runBelt(world); at(world, UNLOAD); }
function pack(world: World) {
  const first = at(world, PACK);
  tick(world, 39); const second = step(world, tap);
  tick(world, 39); const third = step(world, tap);
  return [...first, ...second, ...third];
}

test('two order slots work independently; wrong window cannot take a gift', () => {
  const world = createWorld(99, 2);
  expect(world.orders.map(o => o.slot)).toEqual([0, 1]);
  const waiting = order(world, 1).id;
  carryToy(world);
  expect(order(world).stage).toBe('pack');
  expect(order(world, 1).stage).toBe('parts');
  expect(pack(world).filter(e => e.kind === 'pack-pop')).toHaveLength(3);
  expect(order(world).stage).toBe('window');
  expect(at(world, WINDOWS[1]).some(e => e.kind === 'deliver')).toBe(false);
  expect(at(world, WINDOWS[0]).filter(e => e.kind === 'deliver')).toHaveLength(1);
  expect(at(world, WINDOWS[0]).some(e => e.kind === 'deliver')).toBe(false);
  expect(order(world, 1).id).toBe(waiting);
  tick(world, 95);
  expect(world.orders).toHaveLength(2);
});

test('belt holds cargo still during overheating and resumes from the same position', () => {
  const world = createWorld();
  at(world, CRATES); at(world, BENCH);
  tick(world, 50);
  expect(order(world).travel).toBe(0);
  runBelt(world);
  expect(order(world).travel).toBe(BELT_LENGTH);
  expect(order(world).stage).toBe('collect');
});

test('missed rhythm does not consume the toy; perfect beats give a delivery bonus', () => {
  const world = createWorld();
  carryToy(world); at(world, PACK);
  step(world, tap); step(world, tap);
  tick(world, 95);
  expect(order(world).stage).toBe('pack');
  expect(world.carry?.kind).toBe('toy');
  const events = pack(world);
  expect(events.some(e => e.kind === 'pack-done' && e.perfect)).toBe(true);
  const gift = at(world, WINDOWS[0]).find(e => e.kind === 'deliver');
  expect(gift && 'points' in gift ? gift.points : 0).toBe(600);
});

test('gold is a seeded 18% roll with three rare toys; gold delivery is worth triple', () => {
  expect(drawToy(.1799, 0)).toBe('golden-dombra');
  expect(drawToy(.08, .5)).toBe('ornament-yurt');
  expect(drawToy(.08, .99)).toBe('karaganda-coal');
  expect(drawToy(.18, .01)).toBe('rabbit');
  expect(drawToy(.99, .99)).toBe('locomotive');
  const world = createWorld(1); order(world).toy = 'golden-dombra';
  carryToy(world); pack(world);
  const delivery = at(world, WINDOWS[0]).find(e => e.kind === 'deliver');
  expect(delivery).toMatchObject({ gold: true, points: 1800 });
});

test('each expired order clears its own carry and costs one durability, then shifts end once', () => {
  const world = createWorld();
  at(world, CRATES);
  expect(world.carry).not.toBeNull();
  const expired = tick(world, ORDER_TICKS).filter(e => e.kind === 'expire');
  expect(expired).toHaveLength(1);
  expect(world.integrity).toBe(2);
  expect(world.carry).toBeNull();
  tick(world, ORDER_TICKS * 2 + 300);
  expect(world.integrity).toBe(0);
  expect(world.shiftOver).toBe(true);
  const endedAt = world.tick;
  expect(at(world, CRATES)).toEqual([]);
  expect(world.tick).toBe(endedAt);
  expect(createWorld().integrity).toBe(3);
});

function startWagonRaid() {
  const world = createWorld(); const o = order(world); o.toy = 'locomotive';
  at(world, CRATES); at(world, BENCH); o.travel = BELT_LENGTH - 12;
  const thief = world.mice[0]; if (!thief) throw new Error('Missing thief');
  expect(Math.hypot(thief.x - DEN.x, thief.y - DEN.y)).toBeLessThan(6);
  const start = world.tick;
  while (o.part.kind === 'attached' && world.tick < start + 300) step(world, rest);
  expect(o.part).toMatchObject({ kind: 'stolen' });
  return { world, o, thief };
}

test('the thief comes from its den; a hit drops the wagon and the player can return it', () => {
  const { world, o, thief } = startWagonRaid();
  world.player = { x: thief.x + 67, y: thief.y };
  world.ball = { id: 1, pos: world.player, origin: world.player, heading: { x: -1, y: 0 }, radius: 30, speed: 23, remaining: 400, hit: new Set(), combo: 0 };
  tick(world, 3);
  expect(o.part.kind).toBe('dropped');
  if (o.part.kind !== 'dropped') throw new Error('Wagon not on floor');
  const droppedAt = o.part.at;
  expect(at(world, droppedAt).some(e => e.kind === 'pickup')).toBe(true);
  expect(world.carry).toMatchObject({ kind: 'part', frame: 'red-wagon' });
  world.charge = 13;
  step(world, { ...rest, commands: [{ kind: 'release', aim: { x: 1530, y: 920 } }] });
  expect(world.carry?.kind).toBe('part');
  expect(at(world, UNLOAD).some(e => e.kind === 'return-part')).toBe(true);
  expect(o.part.kind).toBe('attached');
});

test('an unchallenged thief reaches the den; a spare saves the order', () => {
  const { world, o, thief } = startWagonRaid();
  tick(world, 250);
  expect(o.part.kind).toBe('lost');
  expect(Math.hypot(thief.x - DEN.x, thief.y - DEN.y)).toBeLessThan(16);
  at(world, CRATES); expect(world.carry?.kind).toBe('part');
  at(world, UNLOAD); expect(o.part.kind).toBe('attached');
});

test('restoring a wagon already at the end makes it collectible even when the drive is hot', () => {
  const { world, o } = startWagonRaid();
  tick(world, 250);
  expect(o.part.kind).toBe('lost');
  o.travel = BELT_LENGTH;
  at(world, CRATES);
  at(world, UNLOAD);
  expect(world.motor.mode).toBe('hot');
  expect(at(world, UNLOAD).some(event => event.kind === 'pickup')).toBe(true);
  expect(world.carry?.kind).toBe('toy');
});

test('saboteur heats the drive only while working and a hit interrupts it', () => {
  const world = createWorld();
  tick(world, 150);
  world.motor.mode = 'normal';
  const sab = world.mice[1]; if (!sab) throw new Error('Missing saboteur');
  Object.assign(sab, { x: MOTOR.x + 81, y: MOTOR.y });
  tick(world, 55);
  expect(world.motor.sabotage).toBeGreaterThan(0);
  expect(world.motor.mode).not.toBe('hot');
  world.player = { x: sab.x + 80, y: sab.y };
  world.ball = { id: 4, pos: world.player, origin: world.player, heading: { x: -1, y: 0 }, radius: 13, speed: 21, remaining: 300, hit: new Set(), combo: 0 };
  tick(world, 7);
  expect(sab.stun).toBeGreaterThan(0);
  expect(world.motor.sabotage).toBe(0);
  expect(world.motor.mode).not.toBe('hot');
  Object.assign(sab, { x: MOTOR.x + 81, y: MOTOR.y, stun: 0 });
  tick(world, 190);
  expect(world.motor.mode).toBe('hot');
});

test('cooling gives the belt time for one full trip even with the saboteur at the drive', () => {
  const world = createWorld();
  at(world, CRATES); at(world, BENCH);
  const [thief, sab] = world.mice;
  if (!thief || !sab) throw new Error('Missing mice');
  thief.stun = 500;
  Object.assign(sab, { x: MOTOR.x + 81, y: MOTOR.y, vx: 0, vy: 0 });
  world.ball = { id: 1, pos: { x: MOTOR.x - 90, y: MOTOR.y }, origin: { x: MOTOR.x - 90, y: MOTOR.y }, heading: { x: 1, y: 0 }, radius: 30, speed: 23, remaining: 300, hit: new Set(), combo: 0 };
  const events = tick(world, 280);
  expect(events.some(event => event.kind === 'cool')).toBe(true);
  expect(order(world).stage).toBe('collect');
  tick(world, 45);
  expect(world.motor.mode).toBe('hot');
});
