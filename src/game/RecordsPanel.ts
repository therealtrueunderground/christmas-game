import { element } from './dom';
import { records } from './records';

export function timeLabel(ms: number) {
  const seconds = Math.floor((ms + 1e-6) / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

export function recordsPanel(signal: AbortSignal) {
  const root = element('records-screen');
  const back = element('records-back');
  let previous: { screen: HTMLElement; trigger: HTMLElement } | null = null;
  const close = (restore = true) => {
    if (!previous) return;
    root.hidden = true;
    previous.screen.inert = false;
    if (restore) previous.trigger.focus({ preventScroll: true });
    previous = null;
  };
  back.addEventListener('click', () => close(), { signal });
  signal.addEventListener('abort', () => close(false), { once: true });
  return {
    root,
    close,
    open(screen: HTMLElement, trigger: HTMLElement) {
      if (previous) return;
      previous = { screen, trigger };
      const list = records();
      element('records-empty').hidden = list.length > 0;
      element('records').replaceChildren(...list.map(row => {
        const li = document.createElement('li');
        li.textContent = `${row.rank} · ${row.score} очков · ${timeLabel(row.activeMs)}`;
        return li;
      }));
      screen.inert = true;
      root.hidden = false;
      back.focus({ preventScroll: true });
    },
  };
}
