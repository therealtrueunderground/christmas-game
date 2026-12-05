type MenuKeys = {
  screen: () => HTMLElement | null;
  escape: () => void;
  shortcut?: (code: string) => boolean;
};

const direction: Readonly<Record<string, number>> = {
  KeyW: -1, ArrowUp: -1, KeyA: -1, ArrowLeft: -1,
  KeyS: 1, ArrowDown: 1, KeyD: 1, ArrowRight: 1,
};

export function bindMenuKeys({ screen, escape, shortcut }: MenuKeys, signal: AbortSignal) {
  window.addEventListener('keydown', event => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.isComposing) return;
    const root = screen();
    const activate = event.code === 'Space' || event.code === 'Enter';
    const move = direction[event.code];
    const consume = () => { event.preventDefault(); event.stopImmediatePropagation(); };
    if (event.code === 'Escape') {
      consume();
      if (!event.repeat) escape();
      return;
    }
    if (root && (activate || move || event.code === 'Tab')) {
      consume();
      if (event.repeat) return;
      const controls = Array.from(root.querySelectorAll<HTMLElement>('button, input[type=checkbox]'))
        .filter(node => !node.matches(':disabled') && !node.closest('[hidden], [inert]'));
      const index = controls.findIndex(node => node === document.activeElement);
      if (activate) { (controls[index] ?? controls[0])?.click(); return; }
      const delta = move ?? (event.shiftKey ? -1 : 1);
      const next = index < 0 ? (delta < 0 ? controls.length - 1 : 0) : (index + delta + controls.length) % controls.length;
      controls[next]?.focus();
    } else if (!event.repeat && shortcut?.(event.code)) consume();
  }, { capture: true, signal });
}
