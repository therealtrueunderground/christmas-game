// Helpers shared by the simulation tests.
import type { Point } from './geometry';
import { createWorld, stepWorld, type SessionOptions } from './world';
import type { PlayerInput, World, WorldEvent } from './types';

export const idle: PlayerInput = { move: { x: 0, y: 0 }, action: false, throwHeld: false, aim: null };

export function startedWorld(options: Partial<SessionOptions> = {}): World {
  const world = createWorld({ mode: { kind: 'campaign', level: 'first-shift' }, difficulty: 'normal', players: 1, seed: 7, ...options });
  while (world.phase === 'ready') stepWorld(world, []);
  return world;
}

export function run(world: World, ticks: number, input: Partial<PlayerInput> = {}): WorldEvent[] {
  const events: WorldEvent[] = [];
  for (let i = 0; i < ticks; i++) events.push(...stepWorld(world, [{ ...idle, ...input }]));
  return events;
}

export function press(world: World): WorldEvent[] {
  return stepWorld(world, [{ ...idle, action: true }]);
}

export function place(world: World, at: Point, player = 0) {
  const p = world.players[player]!;
  p.x = at.x; p.y = at.y; p.vx = 0; p.vy = 0;
}
