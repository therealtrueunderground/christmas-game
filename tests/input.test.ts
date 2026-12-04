import { expect, test } from 'vitest';
import { advanceFrame, createFrameClock } from '../src/sim/frameClock';
import { TICK_MS } from '../src/sim/world';
import { Gestures } from '../src/game/input/Gestures';

const origin = { x: 100, y: 200 }, right = { x: 180, y: 200 }, target = { x: 650, y: 300 };

test('a moving finger, aim finger and action are independent, with one throw on release', () => {
  const input = new Gestures();
  expect(input.startStick(5, origin)).toBe(true);
  input.moveStick(5, right);
  expect(input.startAim(6, origin)).toBe(true);
  expect(input.startAim(7, origin)).toBe(false);
  input.action();
  input.endAim(7, right);
  expect(input.sample()).toEqual({ move: { x: 1, y: 0 }, commands: [{ kind: 'begin' }, { kind: 'action' }] });
  input.endAim(6, target);
  input.endAim(6, target);
  expect(input.sample().commands).toEqual([{ kind: 'release', aim: target }]);
  expect(input.sample().commands).toEqual([]);
});

test('cancelled touch removes only its own stick, while aim cancellation suppresses a queued throw', () => {
  const input = new Gestures();
  input.startStick(5, origin);
  input.moveStick(5, right);
  input.startAim(6, origin);
  expect(input.sample().commands).toEqual([{ kind: 'begin' }]);
  input.cancel(6);
  input.endAim(6, target);
  expect(input.sample()).toEqual({ move: { x: 1, y: 0 }, commands: [{ kind: 'cancel' }] });
  input.cancel(5);
  expect(input.sample().move).toEqual({ x: 0, y: 0 });
});

test('blur clears queued releases, held movement and actions before the next tick', () => {
  const input = new Gestures();
  input.key('KeyW', true);
  input.startAim(1, origin);
  input.endAim(1, target);
  input.action();
  input.reset();
  expect(input.sample()).toEqual({ move: { x: 0, y: 0 }, commands: [{ kind: 'cancel' }] });
});

test('physical WASD and arrows compose without doubling movement; key repeat cannot double-use', () => {
  const input = new Gestures();
  input.key('KeyD', true);
  input.key('ArrowRight', true);
  input.key('ArrowUp', true);
  input.key('KeyE', true);
  input.key('KeyE', true);
  expect(input.sample()).toEqual({ move: { x: 1, y: -1 }, commands: [{ kind: 'action' }] });
  expect(input.sample().commands).toEqual([]);
});

test('a short movement tap made during hitstop is applied to exactly one tick', () => {
  const clock = createFrameClock();
  const input = new Gestures();
  advanceFrame(clock, TICK_MS, () => 25);
  input.key('KeyD', true);
  input.key('KeyD', false);
  advanceFrame(clock, 25, () => { throw new Error('Input was sampled during the freeze'); });
  advanceFrame(clock, TICK_MS, () => { expect(input.sample().move).toEqual({ x: 1, y: 0 }); return 0; });
  expect(input.sample().move).toEqual({ x: 0, y: 0 });
});

test('hitstop keeps a completed tap even if a later touch is cancelled', () => {
  const clock = createFrameClock();
  const input = new Gestures();
  advanceFrame(clock, TICK_MS, () => 60);
  const read = () => { throw new Error('Input was sampled during the freeze'); };
  input.startAim(1, origin);
  advanceFrame(clock, 20, read);
  input.endAim(1, target);
  input.startAim(2, origin);
  input.cancel(2);
  input.action();
  advanceFrame(clock, 40, read);
  advanceFrame(clock, TICK_MS, () => {
    expect(input.sample().commands).toEqual([{ kind: 'begin' }, { kind: 'release', aim: target }, { kind: 'action' }]);
    return 0;
  });
  expect(input.sample().commands).toEqual([]);
});
