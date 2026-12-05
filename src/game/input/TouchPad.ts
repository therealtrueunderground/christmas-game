// On-screen stick and two buttons for phones and tablets. Throws aim automatically.
import type { Point } from '../../sim/geometry';

const STICK_RADIUS = 56;

export class TouchPad {
  private move: Point = { x: 0, y: 0 };
  private actionPressed = false;
  private snowHeld = false;
  private stickPointer: number | null = null;
  private readonly abort = new AbortController();

  constructor(private readonly root: HTMLElement) {
    root.hidden = false;
    const stick = root.querySelector<HTMLElement>('.touch-stick')!;
    const thumb = root.querySelector<HTMLElement>('.touch-thumb')!;
    const action = root.querySelector<HTMLElement>('[data-touch=action]')!;
    const snow = root.querySelector<HTMLElement>('[data-touch=snow]')!;
    const signal = this.abort.signal;

    const steer = (event: PointerEvent) => {
      const box = stick.getBoundingClientRect();
      const dx = event.clientX - (box.left + box.width / 2), dy = event.clientY - (box.top + box.height / 2);
      const length = Math.hypot(dx, dy);
      const k = length > STICK_RADIUS ? STICK_RADIUS / length : 1;
      thumb.style.transform = `translate(${dx * k}px, ${dy * k}px)`;
      this.move = length < 10 ? { x: 0, y: 0 } : { x: dx / Math.max(length, STICK_RADIUS), y: dy / Math.max(length, STICK_RADIUS) };
    };
    const release = (event: PointerEvent) => {
      if (event.pointerId !== this.stickPointer) return;
      this.stickPointer = null;
      this.move = { x: 0, y: 0 };
      thumb.style.transform = '';
    };
    stick.addEventListener('pointerdown', event => {
      this.stickPointer = event.pointerId;
      stick.setPointerCapture(event.pointerId);
      steer(event);
    }, { signal });
    stick.addEventListener('pointermove', event => { if (event.pointerId === this.stickPointer) steer(event); }, { signal });
    stick.addEventListener('pointerup', release, { signal });
    stick.addEventListener('pointercancel', release, { signal });

    action.addEventListener('pointerdown', event => { event.preventDefault(); this.actionPressed = true; }, { signal });
    snow.addEventListener('pointerdown', event => { event.preventDefault(); this.snowHeld = true; snow.setPointerCapture(event.pointerId); }, { signal });
    for (const type of ['pointerup', 'pointercancel'] as const) snow.addEventListener(type, () => { this.snowHeld = false; }, { signal });
  }

  read() {
    const action = this.actionPressed;
    this.actionPressed = false;
    return { move: this.move, action, snow: this.snowHeld };
  }

  reset() {
    this.move = { x: 0, y: 0 };
    this.actionPressed = false;
    this.snowHeld = false;
  }

  destroy() {
    this.abort.abort();
    this.root.hidden = true;
  }
}
