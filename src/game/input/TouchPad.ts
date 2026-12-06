// On-screen stick and two buttons for phones and tablets. Throws aim automatically.
import type { Point } from '../../sim/geometry';

export class TouchPad {
  private move: Point = { x: 0, y: 0 };
  private actionPressed = false;
  private snowHeld = false;
  private stickPointer: number | null = null;
  private readonly thumb: HTMLElement;
  private readonly abort = new AbortController();

  constructor(private readonly root: HTMLElement, onSnowInput: () => void) {
    root.hidden = false;
    const stick = root.querySelector<HTMLElement>('.touch-stick')!;
    const thumb = this.thumb = root.querySelector<HTMLElement>('.touch-thumb')!;
    const action = root.querySelector<HTMLElement>('[data-touch=action]')!;
    const snow = root.querySelector<HTMLElement>('[data-touch=snow]')!;
    const signal = this.abort.signal;

    const steer = (event: PointerEvent) => {
      const box = stick.getBoundingClientRect();
      const radius = box.width * .37;
      const dx = event.clientX - (box.left + box.width / 2), dy = event.clientY - (box.top + box.height / 2);
      const length = Math.hypot(dx, dy);
      const k = length > radius ? radius / length : 1;
      thumb.style.transform = `translate(${dx * k}px, ${dy * k}px)`;
      this.move = length < radius * .18 ? { x: 0, y: 0 } : { x: dx / Math.max(length, radius), y: dy / Math.max(length, radius) };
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
    stick.addEventListener('lostpointercapture', release, { signal });

    action.addEventListener('pointerdown', event => { event.preventDefault(); this.actionPressed = true; }, { signal });
    snow.addEventListener('pointerdown', event => {
      event.preventDefault();
      this.snowHeld = true;
      onSnowInput();
      snow.setPointerCapture(event.pointerId);
    }, { signal });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
      snow.addEventListener(type, () => {
        this.snowHeld = false;
        onSnowInput();
      }, { signal });
    }
    window.addEventListener('resize', () => this.reset(), { signal });
  }

  read() {
    const action = this.actionPressed;
    this.actionPressed = false;
    return { move: this.move, action, snow: this.snowHeld };
  }

  reset() {
    this.stickPointer = null;
    this.thumb.style.transform = '';
    this.move = { x: 0, y: 0 };
    this.actionPressed = false;
    this.snowHeld = false;
  }

  destroy() {
    this.abort.abort();
    this.root.hidden = true;
  }
}
