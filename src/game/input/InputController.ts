import type Phaser from 'phaser';
import type { Point, TickInput } from '../../sim/world';
import { element } from '../dom';
import { gameplayKeys, Gestures } from './Gestures';

export class InputController {
  private readonly gestures = new Gestures();
  private readonly lifetime = new AbortController();
  private readonly touch = element('touch-controls');
  private readonly stick = element('stick');
  private readonly thumb = element('thumb');
  private readonly action = element<HTMLButtonElement>('action');
  private readonly canvas: HTMLCanvasElement;
  private touchMode = navigator.maxTouchPoints > 0 || matchMedia('(pointer: coarse)').matches;
  private playing = true;

  constructor(game: Phaser.Game, private readonly camera: Phaser.Cameras.Scene2D.Camera) {
    this.canvas = game.canvas;
    const options = { signal: this.lifetime.signal };
    this.touch.hidden = !this.touchMode;
    const aimButton = element<HTMLButtonElement>('touch-aim');
    const aimTargets: HTMLElement[] = [this.canvas, aimButton];
    for (const target of aimTargets) {
      target.addEventListener('pointerdown', this.aimDown, options);
      target.addEventListener('pointermove', this.aimMove, options);
      target.addEventListener('pointerup', e => this.gestures.endAim(e.pointerId, this.client(e)), options);
    }
    const keyAim = (e: KeyboardEvent, down: boolean) => {
      if (!this.playing || e.code !== 'Space' && e.code !== 'Enter') return;
      e.preventDefault();
      const rect = aimButton.getBoundingClientRect();
      const there = this.gestures.aim ?? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
      if (down && !e.repeat) this.gestures.startAim(-2, there);
      else if (!down) this.gestures.endAim(-2, there);
    };
    aimButton.addEventListener('keydown', e => keyAim(e, true), options);
    aimButton.addEventListener('keyup', e => keyAim(e, false), options);
    aimButton.addEventListener('blur', () => this.gestures.cancel(-2), options);
    this.stick.addEventListener('pointerdown', this.stickDown, options);
    this.stick.addEventListener('pointermove', e => this.gestures.moveStick(e.pointerId, this.client(e)), options);
    this.stick.addEventListener('pointerup', e => this.gestures.endStick(e.pointerId), options);
    for (const target of [this.stick, ...aimTargets]) {
      target.addEventListener('pointercancel', this.cancelPointer, options);
      target.addEventListener('lostpointercapture', this.cancelPointer, options);
    }
    this.action.addEventListener('click', () => { if (this.playing) this.gestures.action(); }, options);
    window.addEventListener('keydown', this.keyDown, options);
    window.addEventListener('keyup', e => this.gestures.key(e.code, false), options);
    window.addEventListener('blur', () => this.gestures.reset(), options);
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.gestures.reset(); }, options);
  }

  get hasTouch() { return this.touchMode; }

  setPlaying(playing: boolean) {
    if (this.playing === playing) return;
    this.playing = playing;
    this.reset();
    this.showTouch(playing);
  }

  showTouch(playing: boolean) { this.touch.hidden = !playing || !this.touchMode; }

  reset() {
    this.gestures.reset();
    this.thumb.style.translate = '';
  }

  read(): TickInput {
    const { x, y } = this.gestures.stickOffset;
    this.thumb.style.translate = `${x * .56}px ${y * .56}px`;
    const input = this.gestures.sample();
    return { move: input.move, commands: input.commands.map(command =>
      command.kind === 'release' ? { kind: 'release', aim: this.toWorld(command.aim) } : command) };
  }

  aim(): Point | null {
    return this.gestures.aim && this.toWorld(this.gestures.aim);
  }

  setActionReady(ready: boolean, label = 'Действие') {
    this.action.disabled = !ready;
    if (this.action.textContent !== label) this.action.textContent = label;
  }

  destroy() {
    this.lifetime.abort();
    this.gestures.reset();
    this.thumb.style.translate = '';
    this.touch.hidden = true;
    this.action.disabled = true;
  }

  private client(e: PointerEvent): Point { return { x: e.clientX, y: e.clientY }; }

  private toWorld(at: Point): Point {
    const rect = this.canvas.getBoundingClientRect();
    return this.camera.getWorldPoint((at.x - rect.left) / rect.width * this.canvas.width,
      (at.y - rect.top) / rect.height * this.canvas.height);
  }

  private keyDown = (e: KeyboardEvent) => {
    if (!this.playing || e.altKey || e.ctrlKey || e.metaKey || !gameplayKeys.has(e.code)) return;
    e.preventDefault();
    if (!e.repeat) this.gestures.key(e.code, true);
  };

  private aimDown = (e: PointerEvent) => {
    if (e.button !== 0 || !this.playing) return;
    if (e.pointerType === 'touch') {
      this.touchMode = true;
      this.touch.hidden = false;
      const rect = this.canvas.getBoundingClientRect();
      if (e.clientX < rect.left + rect.width / 2) return;
    }
    const target = e.currentTarget;
    if (target instanceof HTMLElement && this.gestures.startAim(e.pointerId, this.client(e))) target.setPointerCapture(e.pointerId);
  };

  private aimMove = (e: PointerEvent) => this.gestures.moveAim(e.pointerId, this.client(e), e.pointerType !== 'touch');

  private stickDown = (e: PointerEvent) => {
    if (e.button !== 0 || !this.playing) return;
    if (this.gestures.startStick(e.pointerId, this.client(e))) this.stick.setPointerCapture(e.pointerId);
  };

  private cancelPointer = (e: PointerEvent) => this.gestures.cancel(e.pointerId);
}
