import { describe, expect, test } from 'vitest';
import type { Player } from '../../sim/types';
import { FRAMES_WITH_SNOWBALL, playerPose } from './pose';

type PoseInput = Pick<Player, 'stun' | 'work' | 'throwTicks' | 'charge'>;
const player = (patch: Partial<PoseInput> = {}): PoseInput => ({ stun: 0, work: null, throwTicks: 0, charge: 0, ...patch });

describe('Nutcracker pose', () => {
  const cases: [string, PoseInput][] = [
    ['rolling a snowball', player({ charge: 30 })],
    ['packing a gift', player({ work: { kind: 'pack', orderId: 1, start: 0, beats: 0, perfect: true, missAt: null } })],
    ['assembling a toy', player({ work: { kind: 'assemble', orderId: 1, done: 0 } })],
    ['throwing', player({ throwTicks: 5 })],
    ['standing', player()],
  ];

  for (const [name, state] of cases) {
    for (const moving of [false, true]) {
      test(`${name}${moving ? ' while moving' : ''} never shows the frames with a painted snowball`, () => {
        const pose = playerPose(state, moving);
        if (pose.kind === 'action') expect(FRAMES_WITH_SNOWBALL).not.toContain(pose.frame);
      });
    }
  }

  test('rolling uses the pushing frames, which have no ball painted in, so only the drawn ball is seen', () => {
    expect(playerPose(player({ charge: 30 }), true)).toEqual({ kind: 'push', moving: true });
    expect(playerPose(player({ charge: 30 }), false)).toEqual({ kind: 'push', moving: false });
  });
});
