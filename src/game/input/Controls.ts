// Turns keyboard, mouse and touch into one PlayerInput per Nutcracker every simulation step.
import type Phaser from 'phaser';
import type { Point } from '../../sim/geometry';
import type { PlayerInput } from '../../sim/types';
import { element } from '../dom';
import { KeyState, type KeyLayout } from './keyboard';
import { TouchPad } from './TouchPad';
import { touchFirst } from '../device';

export class Controls {
  private readonly codes = new Set<string>();
  private readonly keys: KeyState;
  private readonly touch: TouchPad | null;
  private mouseHeld = false;
  private lastThrowHeld: boolean[] = [];
  private resumeThrowHeld: boolean[] = [];
  /** The first player aims with the cursor only after using the mouse to throw. */
  private mouseAim = false;

  constructor(private readonly scene: Phaser.Scene, private layouts: KeyLayout[]) {
    this.keys = new KeyState(this.codes, code => {
      this.layouts.forEach((layout, index) => {
        if (layout.snow.includes(code)) this.resumeThrowHeld[index] = false;
      });
    });
    this.setLayouts(layouts);

    const input = scene.input;
    input.mouse?.disableContextMenu();
    input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (pointer.wasTouch || !pointer.leftButtonDown()) return;
      this.mouseHeld = true;
      this.mouseAim = true;
    });
    const releaseMouse = (pointer: Phaser.Input.Pointer) => {
      if (pointer.wasTouch) return;
      this.mouseHeld = false;
      this.resumeThrowHeld[0] = false;
    };
    input.on('pointerup', releaseMouse);
    input.on('pointerupoutside', releaseMouse);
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

  read(): PlayerInput[] {
    const inputs = this.layouts.map((layout, index) => {
      const axis = (minus: string[], plus: string[]) => Number(this.keys.isDown(plus)) - Number(this.keys.isDown(minus));
      let move: Point = { x: axis(layout.left, layout.right), y: axis(layout.up, layout.down) };
      let action = this.keys.take(layout.action);
      let throwHeld = this.keys.isDown(layout.snow);
      if (throwHeld) this.mouseAim = false;
      let aim: Point | null = null;
      if (index === 0) {
        throwHeld ||= this.mouseHeld;
        if (this.mouseAim) aim = this.pointerInWorld();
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
    this.mouseHeld = false;
    this.touch?.reset();
  }

  /** Whether the first player currently aims with the cursor (shows the aim line). */
  get aimingWithMouse() {
    return this.mouseAim;
  }

  destroy() {
    this.keys.destroy();
    this.touch?.destroy();
  }
}
