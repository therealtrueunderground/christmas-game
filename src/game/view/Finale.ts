// The ending after the Mouse King falls. The toys the mice stole are piled up, Ayaz Ata leans in
// through the open window, takes them, hands them to the children outside and flies off into the dawn.
// His sprite is a bust, which is why he only ever appears in a window.
import Phaser from 'phaser';
import { OPEN_WINDOW, WORLD } from '../../config/hall';
import type { Point } from '../../sim/geometry';
import { CLIENTS } from '../../sim/types';
import { t } from '../../i18n';
import type { GameAudio } from '../audio';
import { clientKey, FRAME } from '../assets';
import type { Hud } from '../ui/Hud';
import type { HallView } from './HallView';
import { DEPTH, standing } from './layers';

const PILE: Point = { x: 660, y: 520 };
const AYAZ_IN: Point = { x: OPEN_WINDOW.x - 10, y: 470 };
/** He is the guest of honour: a head taller than the children. */
const AYAZ_SCALE = 1.3;
/** Children wait behind the big window panes, each in a different one. */
const CHILD_SPOTS = [470, 690, 1240, 1450];
const GIFTS = 6;

export class Finale {
  private readonly objects: Phaser.GameObjects.GameObject[] = [];
  private done = false;

  constructor(private readonly scene: Phaser.Scene, private readonly hall: HallView, private readonly hud: Hud,
    private readonly audio: GameAudio, private readonly onDone: () => void) {
    this.run();
  }

  private keep<T extends Phaser.GameObjects.GameObject>(object: T) {
    this.objects.push(object);
    return object;
  }

  private wait(ms: number, then: () => void) {
    this.scene.time.delayedCall(ms, () => { if (!this.done) then(); });
  }

  private run() {
    const scene = this.scene;
    this.hall.setOutside('view-dawn');
    this.keep(scene.add.image(WORLD.width / 2, 170, 'aurora').setBlendMode(Phaser.BlendModes.ADD).setAlpha(0).setDepth(DEPTH.outside + 2))
      .setScale(1.3);
    scene.tweens.add({ targets: this.objects[0], alpha: .8, duration: 2000 });

    const pile = this.keep(scene.add.image(PILE.x, PILE.y, 'gift-pile').setOrigin(.5, .9).setScale(0).setDepth(standing(PILE.y)));
    scene.tweens.add({ targets: pile, scale: 1, duration: 500, ease: 'Back.easeOut' });

    const ayaz = this.keep(scene.add.sprite(AYAZ_IN.x, AYAZ_IN.y + 260, 'client-ayaz', FRAME.client.wait)
      .setOrigin(.5, 1).setScale(AYAZ_SCALE).setDepth(DEPTH.behindGlass));
    this.wait(900, () => {
      this.hud.announce(t('banner.finale'));
      scene.tweens.add({ targets: ayaz, y: AYAZ_IN.y, duration: 900, ease: 'Sine.easeOut' });
    });

    // Gifts fly from the pile into his arms.
    this.wait(2200, () => {
      for (let i = 0; i < GIFTS; i++) {
        this.wait(i * 220, () => this.flyGift(PILE, { x: AYAZ_IN.x, y: AYAZ_IN.y - 90 }, standing(PILE.y) + 10, () => {
          ayaz.setFrame(FRAME.client.happy);
          this.audio.cue('pickup', 1 + i * .1);
        }));
      }
      scene.tweens.add({ targets: pile, scale: 0, delay: GIFTS * 220, duration: 400 });
    });

    // Children appear behind the windows and each gets a gift.
    this.wait(4200, () => {
      CLIENTS.forEach((client, i) => {
        const x = CHILD_SPOTS[i]!;
        const child = this.keep(scene.add.sprite(x, 640, clientKey(client), FRAME.client.wait).setOrigin(.5, 1).setDepth(DEPTH.behindGlass));
        this.wait(i * 450, () => {
          scene.tweens.add({ targets: child, y: 440, duration: 500, ease: 'Back.easeOut' });
          this.wait(500, () => this.flyGift({ x: AYAZ_IN.x, y: AYAZ_IN.y - 90 }, { x, y: 330 }, DEPTH.behindGlass + 1, () => {
            child.setFrame(FRAME.client.happy);
            this.audio.cue('deliver', 1 + i * .08);
          }));
        });
      });
    });

    // He waves goodbye and flies up into the sky, fireworks follow.
    this.wait(7600, () => {
      const trail = this.keep(scene.add.particles(0, 0, 'sparkle', {
        follow: ayaz, followOffset: { x: 0, y: -100 }, lifespan: 900, speed: { min: 10, max: 60 },
        scale: { start: .6, end: 0 }, blendMode: Phaser.BlendModes.ADD, frequency: 30,
      }).setDepth(DEPTH.behindGlass - 1));
      scene.tweens.add({ targets: ayaz, y: -150, x: AYAZ_IN.x + 200, scale: AYAZ_SCALE / 2, duration: 2200, ease: 'Sine.easeIn',
        onComplete: () => { trail.stop(); } });
      for (let i = 0; i < 6; i++) this.wait(600 + i * 380, () => this.firework());
      this.wait(1500, () => { this.hud.announce(t('banner.new-year')); this.audio.cue('win'); });
    });
    this.wait(11500, () => this.finish());
  }

  private flyGift(from: Point, to: Point, depth: number, landed: () => void) {
    const gift = this.scene.add.image(from.x, from.y - 60, 'gift').setScale(.5).setDepth(depth);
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
    for (const object of this.objects) object.destroy();
    this.onDone();
  }
}
