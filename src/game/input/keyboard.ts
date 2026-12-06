// Key layouts. Two players share one keyboard: the first on the left (WASD), the second on the right (arrows).
// Alone, either layout controls the Nutcracker.

import { t } from '../../i18n';
import type { Bindings } from './bindings';

/** Mouse buttons are bound like keys: Mouse0 is the left button, Mouse1 the middle, Mouse2 the right. */
export const mouseCode = (button: number) => `Mouse${button}`;
export const isMouseCode = (code: string) => /^Mouse[012]$/.test(code);

export type KeyLayout = Readonly<{ up: string[]; down: string[]; left: string[]; right: string[]; action: string[]; snow: string[] }>;

export const LEFT_HANDS: KeyLayout = {
  up: ['KeyW'], down: ['KeyS'], left: ['KeyA'], right: ['KeyD'],
  action: ['KeyE'], snow: ['Space', 'Mouse0'],
};

export const RIGHT_HANDS: KeyLayout = {
  up: ['ArrowUp'], down: ['ArrowDown'], left: ['ArrowLeft'], right: ['ArrowRight'],
  action: ['Enter', 'NumpadEnter'], snow: ['ShiftRight', 'Numpad0'],
};

export const merge = (a: KeyLayout, b: KeyLayout): KeyLayout => ({
  up: [...a.up, ...b.up], down: [...a.down, ...b.down], left: [...a.left, ...b.left], right: [...a.right, ...b.right],
  action: [...a.action, ...b.action], snow: [...a.snow, ...b.snow],
});

export const layoutsFor = (players: 1 | 2, bindings: Bindings = [LEFT_HANDS, RIGHT_HANDS]): KeyLayout[] =>
  players === 1 ? [merge(...bindings)] : [...bindings];

/** Short label for a key code, as printed on the key. */
export function keyName(code: string) {
  if (code === 'Mouse0') return t('key.mouseLeft');
  if (code === 'Mouse1') return t('key.mouseMiddle');
  if (code === 'Mouse2') return t('key.mouseRight');
  const names: Record<string, string> = {
    Space: 'Space', Enter: 'Enter', NumpadEnter: 'Num Enter', ShiftLeft: 'Left Shift', ShiftRight: 'Right Shift', Numpad0: 'Num0', Escape: 'Esc',
    ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→',
  };
  return names[code] ?? code.replace(/^Key/, '');
}

/** Which keys are down right now and which were pressed since the game last asked. */
export class KeyState {
  private readonly down = new Set<string>();
  private readonly pressed = new Set<string>();
  private readonly abort = new AbortController();

  constructor(private readonly gameKeys: ReadonlySet<string>, onKey: (code: string) => void) {
    const signal = this.abort.signal;
    window.addEventListener('keydown', event => {
      onKey(event.code);
      if (!this.gameKeys.has(event.code) || event.altKey || event.ctrlKey || event.metaKey) return;
      event.preventDefault();
      if (!event.repeat) this.pressed.add(event.code);
      this.down.add(event.code);
    }, { signal });
    window.addEventListener('keyup', event => {
      this.down.delete(event.code);
      onKey(event.code);
    }, { signal });
    window.addEventListener('blur', () => this.clear(), { signal });
  }

  isDown = (codes: readonly string[]) => codes.some(code => this.down.has(code));

  /** For inputs that are not keyboard keys (mouse buttons). */
  press(code: string) {
    if (!this.gameKeys.has(code)) return;
    if (!this.down.has(code)) this.pressed.add(code);
    this.down.add(code);
  }

  release(code: string) {
    this.down.delete(code);
  }

  /** True once per key press. */
  take(codes: readonly string[]) {
    const hit = codes.some(code => this.pressed.has(code));
    for (const code of codes) this.pressed.delete(code);
    return hit;
  }

  clear() {
    this.down.clear();
    this.pressed.clear();
  }

  destroy() {
    this.abort.abort();
  }
}
