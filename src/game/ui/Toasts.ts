// Small notes in the top right corner (a trophy unlocked, a reward earned). They never take the
// focus or catch clicks, so play goes on under them.
import { element } from '../dom';

const SHOW_MS = 3400;
const LEAVE_MS = 300;
const MAX_SHOWN = 3;

export class Toasts {
  private readonly box = element('toasts');

  show(icon: string, heading: string, text: string) {
    const toast = document.createElement('div');
    toast.className = 'toast';
    const image = document.createElement('img');
    image.src = icon;
    image.alt = '';
    const words = document.createElement('div');
    const small = document.createElement('small');
    small.textContent = heading;
    const title = document.createElement('b');
    title.textContent = text;
    words.append(small, title);
    toast.append(image, words);
    this.box.append(toast);
    while (this.box.children.length > MAX_SHOWN) this.box.firstElementChild?.remove();
    window.setTimeout(() => {
      toast.classList.add('leaving');
      window.setTimeout(() => toast.remove(), LEAVE_MS);
    }, SHOW_MS);
  }
}
