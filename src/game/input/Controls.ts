// Turns keyboard, mouse and touch into one PlayerInput per Nutcracker every simulation step.
import type Phaser from 'phaser';
import type { Point } from '../../sim/geometry';
import type { PlayerInput } from '../../sim/types';
import { element } from '../dom';
import { isMouseCode, KeyState, mouseCode, type KeyLayout } from './keyboard';
import { TouchPad } from './TouchPad';
import { touchFirst } from '../device';

export class Controls {
  private readonly codes = new Set<string>();
  private readonly keys: KeyState;
  private readonly touch: TouchPad | null;
  private lastThrowHeld: boolean[] = [];
  private resumeThrowHeld: boolean[] = [];
  /**
   * Whether the player with mouse buttons in their layout aims with the cursor. It follows the
   * cursor as soon as the mouse moves over the hall and stops when they throw from the keyboard.
   */
  private mouseAim = false;
  private readonly abort = new AbortController();

  constructor(private readonly scene: Phaser.Scene, private layouts: KeyLayout[]) {
    this.keys = new KeyState(this.codes, code => {
      this.layouts.forEach((layout, index) => {
        if (layout.snow.includes(code)) this.resumeThrowHeld[index] = false;
      });
    });
    this.setLayouts(layouts);

    const input = scene.input;
    input.mouse?.disableContextMenu();
    // No auto-scroll circle on a middle click: it may be bound to an action.
    scene.game.canvas.addEventListener('mousedown', (event: MouseEvent) => {
      if (event.button === 1) event.preventDefault();
    }, { signal: this.abort.signal });
    input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (pointer.wasTouch) return;
      this.mouseAim = this.mousePlayer >= 0;
      this.keys.press(mouseCode(pointer.button));
    });
    const releaseMouse = (pointer: Phaser.Input.Pointer) => {
      if (pointer.wasTouch) return;
      const code = mouseCode(pointer.button);
      this.keys.release(code);
      this.layouts.forEach((layout, index) => {
        if (layout.snow.includes(code)) this.resumeThrowHeld[index] = false;
      });
    };
    input.on('pointerup', releaseMouse);
    input.on('pointerupoutside', releaseMouse);
    input.on('pointermove', (pointer: Phaser.Input.Pointer) => {
      if (!pointer.wasTouch) this.mouseAim = this.mousePlayer >= 0;
    });
    this.touch = touchFirst ? new TouchPad(element('touch'), () => { this.resumeThrowHeld[0] = false; }) : null;
  }

  setLayouts(layouts: KeyLayout[]) {
    this.layouts = layouts;
    this.codes.clear();
    for (const layout of layouts) {
      for (const code of Object.values(layout).flat()) this.codes.add(code);
    }
    this.keys.clear();
  }

  /** The Nutcracker whose keys include a mouse button, or -1. */
  private get mousePlayer() {
    return this.layouts.findIndex(layout => Object.values(layout).some(codes => codes.some(isMouseCode)));
  }

  read(): PlayerInput[] {
    const mousePlayer = this.mousePlayer;
    const inputs = this.layouts.map((layout, index) => {
      const axis = (minus: string[], plus: string[]) => Number(this.keys.isDown(plus)) - Number(this.keys.isDown(minus));
      let move: Point = { x: axis(layout.left, layout.right), y: axis(layout.up, layout.down) };
      let action = this.keys.take(layout.action);
      let throwHeld = this.keys.isDown(layout.snow);
      // Throwing from the keyboard brings back the lock-on in front of the Nutcracker.
      if (index === mousePlayer && this.keys.isDown(layout.snow.filter(code => !isMouseCode(code)))) this.mouseAim = false;
      const aim = index === mousePlayer && this.mouseAim ? this.pointerInWorld() : null;
      if (index === 0) {
        if (this.touch) {
          const pad = this.touch.read();
          if (pad.move.x || pad.move.y) move = pad.move;
          action ||= pad.action;
          throwHeld ||= pad.snow;
        }
      }
      return { move, action, throwHeld: throwHeld || (this.resumeThrowHeld[index] ?? false), aim };
    });
    this.lastThrowHeld = inputs.map(input => input.throwHeld);
    return inputs;
  }

  pointerInWorld(): Point {
    const pointer = this.scene.input.activePointer;
    const p = this.scene.cameras.main.getWorldPoint(pointer.x, pointer.y);
    return { x: p.x, y: p.y };
  }

  /** Forget held keys, e.g. after the pause menu, so nobody keeps walking. */
  reset() {
    // Keep the hold the simulation last saw, even if blur cleared the physical keys.
    this.resumeThrowHeld = [...this.lastThrowHeld];
    this.keys.clear();
    this.touch?.reset();
  }

  /** Which Nutcracker currently aims with the cursor (its aim line follows it), or -1. */
  get mouseAimer() {
    return this.mouseAim ? this.mousePlayer : -1;
  }

  destroy() {
    this.abort.abort();
    this.keys.destroy();
    this.touch?.destroy();
  }
}
