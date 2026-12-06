import { afterEach, expect, test, vi } from 'vitest';
import type Phaser from 'phaser';
import { LEFT_HANDS, RIGHT_HANDS } from './keyboard';

vi.mock('../device', () => ({ touchFirst: true }));

afterEach(() => vi.unstubAllGlobals());

test('resume holds snow independently until each player uses a current throw control', async () => {
  const keyboard = new EventTarget();
  vi.stubGlobal('window', keyboard);
  const snow = Object.assign(new EventTarget(), { setPointerCapture() {} });
  const touch = {
    querySelector: (selector: string) => selector === '[data-touch=snow]' ? snow
      : Object.assign(new EventTarget(), { style: {} }),
  };
  vi.stubGlobal('document', { getElementById: () => touch });
  const { Controls } = await import('./Controls');
  const pointerListeners = new Map<string, (pointer: object) => void>();
  const scene = { input: {
    on: (name: string, listener: (pointer: object) => void) => pointerListeners.set(name, listener),
    activePointer: { x: 0, y: 0 },
  }, game: { canvas: new EventTarget() }, cameras: { main: { getWorldPoint: () => ({ x: 0, y: 0 }) } } } as unknown as Phaser.Scene;
  const controls = new Controls(scene, [LEFT_HANDS, RIGHT_HANDS]);
  const key = (type: string, code: string) => keyboard.dispatchEvent(Object.assign(new Event(type), { code }));
  const held = () => controls.read().map(input => input.throwHeld);
  try {
    key('keydown', 'Space');
    key('keydown', 'Numpad0');
    expect(held()).toEqual([true, true]);
    keyboard.dispatchEvent(new Event('blur'));
    controls.setLayouts([{ ...LEFT_HANDS, snow: ['KeyQ', 'Mouse0'] }, RIGHT_HANDS]);
    controls.reset();
    expect(held()).toEqual([true, true]);

    key('keyup', 'Space');
    key('keydown', 'KeyW');
    expect(held()).toEqual([true, true]);
    key('keydown', 'KeyQ');
    expect(held()).toEqual([true, true]);
    key('keyup', 'KeyQ');
    expect(held()).toEqual([false, true]);
    pointerListeners.get('pointerup')?.({ wasTouch: false, button: 0 });
    expect(held()).toEqual([false, true]);
    key('keyup', 'ShiftRight');
    expect(held()).toEqual([false, false]);

    key('keydown', 'KeyQ');
    expect(held()).toEqual([true, false]);
    controls.reset();
    pointerListeners.get('pointerup')?.({ wasTouch: true, button: 0 });
    expect(held()).toEqual([true, false]);
    pointerListeners.get('pointerupoutside')?.({ wasTouch: false, button: 0 });
    expect(held()).toEqual([false, false]);

    pointerListeners.get('pointerdown')?.({ wasTouch: false, button: 0 });
    expect(held()).toEqual([true, false]);
    controls.reset();
    expect(held()).toEqual([true, false]);
    pointerListeners.get('pointerup')?.({ wasTouch: false, button: 0 });
    expect(held()).toEqual([false, false]);

    snow.dispatchEvent(new Event('pointerdown'));
    expect(held()).toEqual([true, false]);
    controls.reset();
    expect(held()).toEqual([true, false]);
    snow.dispatchEvent(new Event('pointerup'));
    expect(held()).toEqual([false, false]);
  } finally {
    controls.destroy();
  }
});

test('a mouse button works as whatever key it is bound to, and the cursor aims for its player', async () => {
  vi.doMock('../device', () => ({ touchFirst: false }));
  vi.resetModules();
  const keyboard = new EventTarget();
  vi.stubGlobal('window', keyboard);
  const { Controls } = await import('./Controls');
  const pointerListeners = new Map<string, (pointer: object) => void>();
  const scene = { input: {
    on: (name: string, listener: (pointer: object) => void) => pointerListeners.set(name, listener),
    activePointer: { x: 0, y: 0 },
  }, game: { canvas: new EventTarget() }, cameras: { main: { getWorldPoint: () => ({ x: 640, y: 480 }) } } } as unknown as Phaser.Scene;
  const right = { ...RIGHT_HANDS, action: ['Enter', 'Mouse2'] };
  const controls = new Controls(scene, [LEFT_HANDS, right]);
  try {
    expect(controls.read().map(input => input.aim)).toEqual([null, null]);
    pointerListeners.get('pointermove')?.({ wasTouch: false });
    // The cursor aims for the first player, whose throw is on the left button.
    expect(controls.read().map(input => input.aim)).toEqual([{ x: 640, y: 480 }, null]);
    pointerListeners.get('pointerdown')?.({ wasTouch: false, button: 2 });
    expect(controls.read().map(input => input.action)).toEqual([false, true]);
    expect(controls.read().map(input => input.action)).toEqual([false, false]);
    pointerListeners.get('pointerup')?.({ wasTouch: false, button: 2 });
    // Throwing from the keyboard brings the lock-on back until the mouse moves again.
    keyboard.dispatchEvent(Object.assign(new Event('keydown'), { code: 'Space' }));
    expect(controls.read()[0]?.aim).toBeNull();
    keyboard.dispatchEvent(Object.assign(new Event('keyup'), { code: 'Space' }));
    expect(controls.read()[0]?.aim).toBeNull();
    pointerListeners.get('pointermove')?.({ wasTouch: false });
    expect(controls.read()[0]?.aim).toEqual({ x: 640, y: 480 });
  } finally {
    controls.destroy();
  }
});
