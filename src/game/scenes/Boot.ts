// Loads every picture once, then hands over to the menus.
import Phaser from 'phaser';
import { createAnimations, loadAssets, trimCutouts } from '../assets';
import { makeCrownTexture } from '../view/crown';
import { FONT } from '../view/layers';

type BootHooks = { progress: (share: number) => void; ready: () => void; failed: () => void };

export class Boot extends Phaser.Scene {
  private failed = false;

  constructor(private readonly hooks: BootHooks) {
    super('boot');
  }

  preload() {
    this.failed = false;
    this.load.on(Phaser.Loader.Events.PROGRESS, (share: number) => this.hooks.progress(share));
    this.load.on(Phaser.Loader.Events.FILE_LOAD_ERROR, () => { this.failed = true; });
    loadAssets(this);
  }

  async create() {
    if (this.failed) return this.hooks.failed();
    createAnimations(this);
    trimCutouts(this);
    makeCrownTexture(this);
    // Popups and player labels are drawn on the canvas, which cannot swap fonts later like HTML does.
    await document.fonts.load(`bold 16px ${FONT}`).catch(() => undefined);
    this.hooks.ready();
  }
}
