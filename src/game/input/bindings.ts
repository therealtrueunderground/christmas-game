import { isMouseCode, LEFT_HANDS, RIGHT_HANDS, type KeyLayout } from './keyboard';

export const ACTIONS = ['up', 'down', 'left', 'right', 'action', 'snow'] as const;
export type BindingAction = typeof ACTIONS[number];
export type BindingPlayer = 0 | 1;
export type Bindings = readonly [KeyLayout, KeyLayout];

export const DEFAULT_BINDINGS: Bindings = [LEFT_HANDS, RIGHT_HANDS];

const slots = ([0, 1] as const).flatMap(player => ACTIONS.map(action => ({ player, action })));

// Physical typing, movement and keypad keys. Browser/system keys and the pause shortcut stay reserved.
const keyGroups = [
  /^(?:Key[A-Z]|Digit[0-9]|Arrow(?:Up|Down|Left|Right))$/,
  /^Numpad(?:[0-9]|Add|Subtract|Multiply|Divide|Decimal|Comma|Enter|Equal|ParenLeft|ParenRight)$/,
  /^(?:Space|Enter|Shift(?:Left|Right)|Backspace|Delete|Insert|Home|End|PageUp|PageDown)$/,
  /^(?:Backquote|Backslash|BracketLeft|BracketRight|Comma|Equal|IntlBackslash|IntlRo|IntlYen|Minus|Period|Quote|Semicolon|Slash)$/,
  /^Mouse[012]$/,
];
const bindable = (code: unknown): code is string => typeof code === 'string' && code === code.trim() && code !== 'KeyP'
  && keyGroups.some(group => group.test(code));

export function rebind(bindings: Bindings, player: BindingPlayer, action: BindingAction, code: string) {
  if (!bindable(code)) return { bindings, reason: 'reserved' } as const;
  const updated: [KeyLayout, KeyLayout] = [...bindings];
  updated[player] = { ...bindings[player], [action]: [code, ...bindings[player][action].slice(1).filter(key => key !== code)] };
  const taken = slots.find(slot => (slot.player !== player || slot.action !== action)
    && bindings[slot.player][slot.action].includes(code));
  if (taken) {
    updated[taken.player] = {
      ...updated[taken.player],
      [taken.action]: bindings[taken.player][taken.action].filter(key => key !== code),
    };
  }
  return { bindings: parseBindings(updated), taken } as const;
}

export function parseBindings(raw: unknown): Bindings {
  const result: [Record<BindingAction, string[]>, Record<BindingAction, string[]>] =
    [{ ...LEFT_HANDS }, { ...RIGHT_HANDS }];
  const used = new Set<string>();
  const missing = slots.filter(({ player, action }) => {
    const layout: unknown = Array.isArray(raw) ? raw[player] : undefined;
    const codes: unknown = layout && typeof layout === 'object' && Object.hasOwn(layout, action)
      ? (layout as Record<string, unknown>)[action] : undefined;
    const values: unknown[] = Array.isArray(codes) ? [...codes] : [];
    if (!values.every(bindable)) return true;
    const unique = [...new Set(values)].filter(code => !used.has(code));
    if (!unique.length) return true;
    result[player][action] = unique;
    for (const code of unique) used.add(code);
    return false;
  });
  for (const { player, action } of missing) {
    result[player][action] = DEFAULT_BINDINGS[player][action].filter(code => !used.has(code));
    for (const code of result[player][action]) used.add(code);
  }
  // Keys saved before mouse buttons could be bound have none: the default mouse button goes back where it was.
  for (const { player, action } of slots) {
    for (const code of DEFAULT_BINDINGS[player][action].filter(isMouseCode)) {
      if (used.has(code)) continue;
      result[player][action] = [...result[player][action], code];
      used.add(code);
    }
  }
  return result;
}
