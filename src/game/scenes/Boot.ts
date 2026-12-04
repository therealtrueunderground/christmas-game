import Phaser from 'phaser';
import { WorkshopAudio } from '../WorkshopAudio';
import { prepareAssets } from '../assets/load';
import { element } from '../dom';

export class Boot extends Phaser.Scene {
  constructor() { super('Boot'); }

  create() {
    void prepareAssets(this.textures).then(recordings => {
      element('loading').hidden = true;
      this.scene.start('Menu', { audio: new WorkshopAudio(recordings) });
    }).catch(error => {
      console.error(error);
      element('loading-message').textContent = 'Не удалось открыть мастерскую.';
      const retry = element<HTMLButtonElement>('retry-load');
      retry.hidden = false;
      retry.addEventListener('click', () => location.reload(), { once: true });
      retry.focus();
    });
  }
}
