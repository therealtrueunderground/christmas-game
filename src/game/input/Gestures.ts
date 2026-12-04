import type { Command, Point, TickInput } from '../../sim/world';

const zero = { x: 0, y: 0 };
const radius = 48;
const deadzone = 6;
export const gameplayKeys = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight', 'KeyE']);

export class Gestures {
  private readonly keys = new Set<string>();
  private commands: Command[] = [];
  private stick: { id: number; origin: Point; delta: Point } | null = null;
  private aimId: number | null = null;
  aim: Point | null = null;

  get stickOffset(): Point { return this.stick?.delta ?? zero; }
  get aiming(): boolean { return this.aimId !== null; }

  key(code: string, down: boolean) {
    if (down) {
      if (code === 'KeyE' && !this.keys.has(code)) this.action();
      this.keys.add(code);
    } else this.keys.delete(code);
  }

  action() { this.commands.push({ kind: 'action' }); }

  startStick(id: number, origin: Point): boolean {
    if (this.stick || this.aimId === id) return false;
    this.stick = { id, origin, delta: zero };
    return true;
  }

  moveStick(id: number, at: Point) {
    if (this.stick?.id !== id) return;
    const x = at.x - this.stick.origin.x, y = at.y - this.stick.origin.y;
    const scale = Math.max(1, Math.hypot(x, y) / radius);
    this.stick.delta = { x: x / scale, y: y / scale };
  }

  endStick(id: number) {
    if (this.stick?.id === id) this.stick = null;
  }

  startAim(id: number, at: Point): boolean {
    if (this.aimId !== null || this.stick?.id === id) return false;
    this.aimId = id;
    this.aim = at;
    this.commands.push({ kind: 'begin' });
    return true;
  }

  moveAim(id: number, at: Point, hover: boolean) {
    if (this.aimId === id || (hover && this.aimId === null)) this.aim = at;
  }

  endAim(id: number, at: Point) {
    if (this.aimId !== id) return;
    this.aimId = null;
    this.aim = at;
    this.commands.push({ kind: 'release', aim: at });
  }

  cancel(id: number) {
    this.endStick(id);
    if (this.aimId !== id) return;
    this.aimId = null;
    this.aim = null;
    this.commands = this.commands.filter(c => c.kind !== 'begin' && c.kind !== 'release');
    this.commands.push({ kind: 'cancel' });
  }

  reset() {
    this.keys.clear();
    this.stick = null;
    this.aimId = null;
    this.aim = null;
    this.commands = [{ kind: 'cancel' }];
  }

  sample(): TickInput {
    const has = (a: string, b: string) => Number(this.keys.has(a) || this.keys.has(b));
    let move = { x: has('KeyD', 'ArrowRight') - has('KeyA', 'ArrowLeft'), y: has('KeyS', 'ArrowDown') - has('KeyW', 'ArrowUp') };
    const { x, y } = this.stickOffset;
    const length = Math.hypot(x, y);
    if (!move.x && !move.y && length > deadzone) {
      const strength = Math.min(1, (length - deadzone) / (radius - deadzone));
      move = { x: x / length * strength, y: y / length * strength };
    }
    const commands = this.commands;
    this.commands = [];
    return { move, commands };
  }
}
