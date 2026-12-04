import Phaser from 'phaser';
import { BIG_CHARGE, MAX_CHARGE, canPack, onSnow } from '../../sim/world';
import type { WorkshopAudio } from '../WorkshopAudio';
import type { Game } from './Game';
import { element } from '../dom';

function text(node: HTMLElement, value: string) {
  if (node.textContent !== value) node.textContent = value;
}

export class UIOverlay extends Phaser.Scene {
  private readonly hud = element('hud');
  private readonly result = element('result');
  private readonly progress = element('progress');
  private readonly motor = element('motor-status');
  private readonly hint = element('hint');
  private readonly action = element<HTMLButtonElement>('restart');
  private readonly soundButton = element<HTMLButtonElement>('sound');
  private activeGame!: Game;
  private audio!: WorkshopAudio;
  private closing = false;

  constructor() { super('UIOverlay'); }

  create({ activeGame, audio }: { activeGame: Game; audio: WorkshopAudio }) {
    this.activeGame = activeGame;
    this.audio = audio;
    this.closing = false;
    this.result.hidden = true;
    this.hud.hidden = false;
    const lifetime = new AbortController();
    const options = { signal: lifetime.signal };
    const transition = (restart: boolean) => {
      if (this.closing) return;
      this.closing = true;
      this.scene.stop();
      if (restart) activeGame.scene.restart({ audio });
      else {
        element<HTMLInputElement>('menu-sound').checked = audio.enabled;
        activeGame.scene.start('Menu', { audio });
      }
    };
    element('exit').addEventListener('click', () => transition(false), options);
    element('result-menu').addEventListener('click', () => transition(false), options);
    this.action.addEventListener('click', () => transition(true), options);
    this.soundButton.addEventListener('click', () => {
      audio.setEnabled(!audio.enabled);
      audio.loop('bgm-workshop');
    }, options);
    this.events.once('shutdown', () => {
      lifetime.abort();
      this.hud.hidden = true;
      this.result.hidden = true;
    });
    this.update();
  }

  update() {
    const { world, controls } = this.activeGame;
    const ready = canPack(world);
    controls.setActionReady(ready);
    text(this.progress, world.packed ? 'Подарок упакован' : `Попадания: ${world.hits} · Очки: ${world.score}`);
    const mode = world.motor.mode;
    text(this.motor, mode === 'hot' ? 'Привод горячий · лента стоит' : mode === 'cooled' ? 'Привод остыл · лента идёт' : 'Лента работает');
    if (this.motor.dataset.mode !== mode) this.motor.dataset.mode = mode;
    const pressed = String(this.audio.enabled);
    if (this.soundButton.getAttribute('aria-pressed') !== pressed) this.soundButton.setAttribute('aria-pressed', pressed);
    this.hint.dataset.charge = world.charge ? (world.charge >= BIG_CHARGE ? 'large' : 'small') : 'none';
    if (world.packed) {
      if (this.result.hidden) {
        element('touch-controls').hidden = true;
        this.result.hidden = false;
        this.action.focus({ preventScroll: true });
      }
      text(this.hint, 'Заказ выполнен.');
    } else if (ready) text(this.hint, controls.hasTouch ? 'Нажмите «Упаковать»' : 'E — упаковать подарок');
    else if (world.ball) text(this.hint, 'Ком катится…');
    else if (world.charge >= MAX_CHARGE) text(this.hint, 'Максимум! Отпусти, чтобы бросить');
    else if (world.charge >= BIG_CHARGE) text(this.hint, 'Большой ком: отпусти для броска');
    else if (world.charge) text(this.hint, 'Катите по снегу или отпустите для броска');
    else if (world.hits) text(this.hint, 'Подойдите к упаковочному столу справа');
    else if (onSnow(world.player)) text(this.hint, controls.hasTouch ? 'Зажми справа, катай по снегу и отпусти' : 'Зажми ЛКМ на снегу, наведи и отпусти');
    else text(this.hint, controls.hasTouch ? 'Левый стик — вернитесь на снег' : 'WASD / стрелки — вернитесь на снег');
  }
}
