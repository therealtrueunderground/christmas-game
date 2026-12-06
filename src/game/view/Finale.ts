// The ending after the Mouse King falls, as the artist laid it out. Ayaz Ata appears in the open window
// while the players gather what the mice stole, and every gift picked up flies to him. Then the heroes
// cheer at dawn, he thanks them on a card, his sleigh pulls up behind the glass, takes the pile and
// flies off over the windows into the distance, and fireworks follow.
// His bust only ever appears in the window; the sleigh flies behind the glass.
import Phaser from 'phaser';
import { OPEN_WINDOW, WORLD } from '../../config/hall';
import type { Point } from '../../sim/geometry';
import { t } from '../../i18n';
import type { GameAudio } from '../audio';
import { FRAME } from '../assets';
import type { Hud } from '../ui/Hud';
import type { ActorsView } from './ActorsView';
import type { HallView } from './HallView';
import { DEPTH, FONT, standing } from './layers';

const PILE: Point = { x: 660, y: 520 };
const AYAZ_IN: Point = { x: OPEN_WINDOW.x - 10, y: 470 };
/** He is the guest of honour: a head taller than the children. */
const AYAZ_SCALE = 1.3;
/** Where a gift reaches him: his arms. */
const AYAZ_HANDS: Point = { x: AYAZ_IN.x, y: AYAZ_IN.y - 90 };
/** The sleigh waits behind the open window, then arcs off to the right and up, past the last window. */
const SLEIGH_AT: Point = { x: OPEN_WINDOW.x + 40, y: 300 };
const SLEIGH_FROM: Point = { x: OPEN_WINDOW.x - 420, y: 330 };
const SLEIGH_AWAY: Point = { x: 2100, y: 120 };
const GIFTS = 6;

export class Finale {
  private readonly objects: Phaser.GameObjects.GameObject[] = [];
  private readonly ayaz: Phaser.GameObjects.Sprite;
  private done = false;
  /** True once the cutscene itself runs (after the gathering): from then on any key skips it. */
  playing = false;

  constructor(private readonly scene: Phaser.Scene, private readonly hall: HallView, private readonly actors: ActorsView,
    private readonly hud: Hud, private readonly audio: GameAudio, private readonly onDone: () => void) {
    // The King is down: Ayaz Ata rises in the window at once and waits for the gifts.
    this.ayaz = this.keep(scene.add.sprite(AYAZ_IN.x, AYAZ_IN.y + 260, 'client-ayaz', FRAME.client.wait)
      .setOrigin(.5, 1).setScale(AYAZ_SCALE).setDepth(DEPTH.behindGlass));
    scene.tweens.add({ targets: this.ayaz, y: AYAZ_IN.y, duration: 900, ease: 'Sine.easeOut' });
    hud.announce(t('banner.finale'));
  }

  private keep<T extends Phaser.GameObjects.GameObject>(object: T) {
    this.objects.push(object);
    return object;
  }

  private wait(ms: number, then: () => void) {
    this.scene.time.delayedCall(ms, () => { if (!this.done) then(); });
  }

  /** A gift picked up during the gathering flies from the player to Ayaz Ata, who smiles for a moment. */
  collect(from: Point) {
    if (this.done) return;
    this.flyGift(from, AYAZ_HANDS, DEPTH.overlay - 1, () => {
      this.ayaz.setFrame(FRAME.client.happy);
      this.audio.cue('pickup', 1.2);
      this.wait(600, () => { if (!this.playing) this.ayaz.setFrame(FRAME.client.wait); });
    });
  }

  /** The cutscene after the gathering. */
  play() {
    if (this.playing || this.done) return;
    this.playing = true;
    const scene = this.scene;

    // 0-2 s: dawn and the northern lights; the heroes cheer.
    this.hall.setOutside('view-dawn');
    const aurora = this.keep(scene.add.image(WORLD.width / 2, 170, 'aurora').setBlendMode(Phaser.BlendModes.ADD).setAlpha(0)
      .setDepth(DEPTH.outside + 2).setScale(1.3));
    scene.tweens.add({ targets: aurora, alpha: .8, duration: 2000 });
    this.actors.cheer(true);
    this.ayaz.setFrame(FRAME.client.happy);
    const pile = this.keep(scene.add.image(PILE.x, PILE.y, 'gift-pile').setOrigin(.5, .9).setScale(0).setDepth(standing(PILE.y)));
    scene.tweens.add({ targets: pile, scale: 1, duration: 500, ease: 'Back.easeOut' });

    // 2-4.5 s: his thanks on a card in the middle of the screen.
    this.wait(2000, () => this.thank());

    // 4.5-6 s: he leaves the window, his sleigh pulls up behind the glass and the pile flies into it.
    this.wait(4500, () => {
      scene.tweens.add({ targets: this.ayaz, y: AYAZ_IN.y + 300, duration: 700, ease: 'Sine.easeIn' });
      const sleigh = this.keep(scene.add.sprite(SLEIGH_FROM.x, SLEIGH_FROM.y, 'ayaz-sleigh').setOrigin(.5, 1)
        .setDepth(DEPTH.behindGlass + 1).play('ayaz-sleigh'));
      scene.tweens.add({ targets: sleigh, x: SLEIGH_AT.x, y: SLEIGH_AT.y, duration: 900, ease: 'Sine.easeOut',
        onComplete: () => this.loadSleigh(pile, sleigh) });
      this.wait(1500, () => this.flyAway(sleigh));
    });

    // 8-11 s: fireworks and a happy New Year.
    this.wait(8000, () => {
      for (let i = 0; i < 6; i++) this.wait(i * 380, () => this.firework());
      this.wait(300, () => { this.hud.announce(t('banner.new-year')); this.audio.cue('win'); });
    });
    this.wait(11500, () => this.finish());
  }

  private thank() {
    const scene = this.scene;
    const camera = scene.cameras.main;
    const card = this.keep(scene.add.container(camera.width / 2, camera.height / 2, [
      scene.add.image(0, 0, 'thanks-card'),
      scene.add.text(0, -40, t('finale.thanks'), { fontFamily: FONT, fontSize: '58px', fontStyle: 'bold', color: '#ffd45a',
        stroke: '#2a1622', strokeThickness: 10, align: 'center', wordWrap: { width: 520 } }).setOrigin(.5),
      scene.add.text(0, 96, t('finale.signature'), { fontFamily: FONT, fontSize: '40px', color: '#fff4d8',
        stroke: '#2a1622', strokeThickness: 6 }).setOrigin(.5),
    ]).setScrollFactor(0).setDepth(DEPTH.popup).setScale(0));
    scene.tweens.add({ targets: card, scale: 1, duration: 450, ease: 'Back.easeOut' });
    this.audio.cue('deliver');
    this.wait(2200, () => scene.tweens.add({ targets: card, scale: 0, alpha: 0, duration: 300, ease: 'Sine.easeIn' }));
  }

  private loadSleigh(pile: Phaser.GameObjects.Image, sleigh: Phaser.GameObjects.Sprite) {
    for (let i = 0; i < GIFTS; i++) {
      this.wait(i * 120, () => this.flyGift(PILE, { x: sleigh.x - 110, y: sleigh.y - 90 }, DEPTH.overlay - 1, () => this.audio.cue('pickup', 1 + i * .1)));
    }
    this.scene.tweens.add({ targets: pile, scale: 0, delay: GIFTS * 120, duration: 300 });
  }

  /** Up and away to the right; halfway it turns into the small far-off sleigh and fades into the sky. */
  private flyAway(sleigh: Phaser.GameObjects.Sprite) {
    const scene = this.scene;
    const trail = this.keep(scene.add.particles(0, 0, 'sparkle', {
      follow: sleigh, followOffset: { x: -150, y: -40 }, lifespan: 900, speed: { min: 10, max: 60 },
      scale: { start: .6, end: 0 }, blendMode: Phaser.BlendModes.ADD, frequency: 30,
    }).setDepth(DEPTH.behindGlass));
    const start = { x: sleigh.x, y: sleigh.y };
    scene.tweens.addCounter({
      from: 0, to: 1, duration: 3000, ease: 'Sine.easeIn',
      onUpdate: tween => {
        const u = tween.getValue() ?? 0;
        // A gentle arc: along the windows first, then rising.
        sleigh.setPosition(start.x + (SLEIGH_AWAY.x - start.x) * u, start.y + (SLEIGH_AWAY.y - start.y) * u * u);
        if (u > .5 && sleigh.texture.key !== 'ayaz-sleigh-far') sleigh.play('ayaz-sleigh-far');
        if (u > .5) sleigh.setAlpha(1 - (u - .5) * 2);
      },
      onComplete: () => trail.stop(),
    });
  }

  private flyGift(from: Point, to: Point, depth: number, landed: () => void) {
    const gift = this.keep(this.scene.add.image(from.x, from.y - 60, 'gift').setScale(.5).setDepth(depth));
    const lift = Math.min(from.y, to.y) - 160;
    this.scene.tweens.addCounter({
      from: 0, to: 1, duration: 650, ease: 'Sine.easeInOut',
      onUpdate: tween => {
        const u = tween.getValue() ?? 0;
        gift.setPosition(from.x + (to.x - from.x) * u, (1 - u) ** 2 * (from.y - 60) + 2 * u * (1 - u) * lift + u * u * to.y);
      },
      onComplete: () => { gift.destroy(); landed(); },
    });
  }

  private firework() {
    const x = 400 + Math.random() * 1100, y = 90 + Math.random() * 180;
    const burst = this.keep(this.scene.add.image(x, y, 'firework').setBlendMode(Phaser.BlendModes.ADD).setScale(.1)
      .setDepth(DEPTH.outside + 3).setTint(Phaser.Display.Color.HSVToRGB(Math.random(), .5, 1).color));
    this.scene.tweens.add({ targets: burst, scale: .55, alpha: 0, duration: 1200, ease: 'Cubic.easeOut' });
  }

  /** Any key or button skips to the result screen. */
  skip() {
    this.finish();
  }

  private finish() {
    if (this.done) return;
    this.done = true;
    this.actors.cheer(false);
    for (const object of this.objects) if (object.active) object.destroy();
    this.onDone();
  }
}
