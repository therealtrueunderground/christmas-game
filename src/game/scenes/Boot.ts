import Phaser from 'phaser';
import { WorkshopAudio } from '../WorkshopAudio';
import { prepareAssets } from '../assets/load';
import { frameIndex, images } from '../assets/manifest';
import { element } from '../dom';

function installPanelArt(textures: Phaser.Textures.TextureManager) {
  const stage = element('stage');
  const canvas = document.createElement('canvas');
  const { width, height, frames } = images['panel-frames'];
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  for (const name of frames ?? []) {
    const frame = textures.getFrame('panel-frames', frameIndex('panel-frames', name));
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(frame.source.image as CanvasImageSource, frame.cutX, frame.cutY, frame.cutWidth, frame.cutHeight, 0, 0, width, height);
    stage.style.setProperty(`--art-${name}`, `url("${canvas.toDataURL()}")`);
  }
}

export class Boot extends Phaser.Scene {
  constructor() { super('Boot'); }

  create() {
    void prepareAssets(this.textures).then(recordings => {
      installPanelArt(this.textures);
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
