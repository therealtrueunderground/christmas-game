// Which picture of the Nutcracker to show. Kept free of Phaser so it can be tested.
import type { Player } from '../../sim/types';
import { FRAME } from '../assets';

export type Pose =
  | { kind: 'idle'; wobble: boolean }
  | { kind: 'walk' }
  /** Rolling a ball: the pushing frames, which have no ball painted in. */
  | { kind: 'push'; moving: boolean }
  | { kind: 'action'; frame: number; bob: boolean };

/**
 * The "push" and "windup" frames have a snowball painted into them. The ball a player rolls is
 * drawn separately (SnowView) because it grows, so those frames would show a second ball.
 */
export const FRAMES_WITH_SNOWBALL: readonly number[] = [FRAME.nutcracker.push, FRAME.nutcracker.windup];

export function playerPose(player: Pick<Player, 'stun' | 'work' | 'throwTicks' | 'charge'>, moving: boolean): Pose {
  if (player.stun) return { kind: 'idle', wobble: true };
  if (player.work?.kind === 'assemble') return { kind: 'action', frame: FRAME.nutcracker.hammer, bob: true };
  if (player.work?.kind === 'pack') return { kind: 'action', frame: FRAME.nutcracker.hammer, bob: false };
  if (player.throwTicks) return { kind: 'action', frame: FRAME.nutcracker.throw, bob: false };
  if (player.charge) return { kind: 'push', moving };
  return moving ? { kind: 'walk' } : { kind: 'idle', wobble: false };
}
