// Turns keyboard, mouse and touch into one PlayerInput per Nutcracker every simulation step.
import type Phaser from 'phaser';
import type { Point } from '../../sim/geometry';
import type { PlayerInput } from '../../sim/types';
import { element } from '../dom';
import { KeyState, layoutsFor, type KeyLayout } from './keyboard';
import { TouchPad } from './TouchPad';
import { android } from '../android';

export class Controls {
  private readonly layouts: KeyLayout[];
  private readonly keys: KeyState;
  private readonly touch: TouchPad | null;
  private mouseHeld = false;
  /** The first player aims with the cursor only after using the mouse to throw. */
  private mouseAim = false;

  constructor(private readonly scene: Phaser.Scene, players: 1 | 2) {
    this.layouts = layoutsFor(players);
    const codes = new Set(this.layouts.flatMap(l => [...l.up, ...l.down, ...l.left, ...l.right, ...l.action, ...l.snow]));
    this.keys = new KeyState(codes);

    const input = scene.input;
    input.mouse?.disableContextMenu();
    input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (pointer.wasTouch || !pointer.leftButtonDown()) return;
      this.mouseHeld = true;
      this.mouseAim = true;
    });
    input.on('pointerup', (pointer: Phaser.Input.Pointer) => { if (!pointer.wasTouch) this.mouseHeld = false; });
    this.touch = android || navigator.maxTouchPoints > 0 ? new TouchPad(element('touch')) : null;
  }

  read(): PlayerInput[] {
    return this.layouts.map((layout, index) => {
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
      return { move, action, throwHeld, aim };
    });
  }

  pointerInWorld(): Point {
    const pointer = this.scene.input.activePointer;
    const p = this.scene.cameras.main.getWorldPoint(pointer.x, pointer.y);
    return { x: p.x, y: p.y };
  }

  /** Forget held keys, e.g. after the pause menu, so nobody keeps walking. */
  reset() {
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
