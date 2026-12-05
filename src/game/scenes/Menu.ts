import Phaser from 'phaser';
import { createWorld, FIELD } from '../../sim/world';
import type { WorkshopAudio } from '../WorkshopAudio';
import { WorkshopView } from '../WorkshopView';
import { element } from '../dom';
import { bindMenuKeys } from '../input/menuKeys';
import { recordsPanel } from '../RecordsPanel';

export class Menu extends Phaser.Scene {
  constructor() { super('Menu'); }

  create({ audio }: { audio: WorkshopAudio }) {
    new WorkshopView(this, createWorld());
    this.cameras.main.setBounds(0, 0, FIELD.width, FIELD.height).centerOn(745, 385);
    const menu = element('menu');
    const play = element<HTMLButtonElement>('play');
    const sound = element<HTMLInputElement>('menu-sound');
    const lifetime = new AbortController();
    menu.hidden = false;
    play.focus({ preventScroll: true });
    const records = recordsPanel(lifetime.signal);
    const recordsButton = element('menu-records');
    recordsButton.addEventListener('click', () => records.open(menu, recordsButton), { signal: lifetime.signal });
    bindMenuKeys({ screen: () => records.root.hidden ? menu : records.root, escape: () => records.close() }, lifetime.signal);
    play.addEventListener('click', () => {
      audio.setEnabled(sound.checked);
      this.scene.start('Game', { audio });
    }, { once: true, signal: lifetime.signal });
    this.events.once('shutdown', () => { lifetime.abort(); menu.hidden = true; });
  }
}
