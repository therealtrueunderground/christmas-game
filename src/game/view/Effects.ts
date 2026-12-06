// Feedback for everything that happens: popups, particles, screen shake, hit-stop, sounds and HUD messages.
import Phaser from 'phaser';
import { PACK_BEATS } from '../../sim/factory';
import type { Point } from '../../sim/geometry';
import { isGold, type World, type WorldEvent } from '../../sim/types';
import { t, type StringKey } from '../../i18n';
import type { GameAudio } from '../audio';
import type { Hud } from '../ui/Hud';
import type { HallView } from './HallView';
import { DEPTH, FONT } from './layers';

const GOLD = '#ffd45a';
const WHITE = '#ffffff';
const ICE = '#bfe9ff';
const RED = '#ff7a6a';

type Hooks = { hitStop: (ms: number) => void };

export class Effects {
  private readonly snow: Phaser.GameObjects.Particles.ParticleEmitter;
  private readonly steam: Phaser.GameObjects.Particles.ParticleEmitter;
  private readonly smoke: Phaser.GameObjects.Particles.ParticleEmitter;
  private readonly sparks: Phaser.GameObjects.Particles.ParticleEmitter;
  private lastCombo = 0;

  constructor(private readonly scene: Phaser.Scene, private readonly hud: Hud, private readonly hall: HallView,
    private readonly audio: GameAudio, private readonly hooks: Hooks) {
    const burst = (key: string, config: Phaser.Types.GameObjects.Particles.ParticleEmitterConfig) =>
      scene.add.particles(0, 0, key, { emitting: false, ...config }).setDepth(DEPTH.popup - 10);
    this.snow = burst('snowflake', { lifespan: 600, speed: { min: 80, max: 260 }, scale: { start: .7, end: 0 }, gravityY: 400 });
    this.steam = burst('steam', { lifespan: 1300, speedY: { min: -90, max: -40 }, speedX: { min: -30, max: 30 }, scale: { start: .5, end: 1.3 }, alpha: { start: .9, end: 0 } });
    this.smoke = burst('smoke', { lifespan: 1400, speedY: { min: -70, max: -30 }, speedX: { min: -25, max: 25 }, scale: { start: .5, end: 1.2 }, alpha: { start: .9, end: 0 } });
    this.sparks = burst('sparkle', { lifespan: 700, speed: { min: 60, max: 220 }, scale: { start: .8, end: 0 }, blendMode: Phaser.BlendModes.ADD });
  }

  /** A word or a score floating up from a spot in the hall. */
  popup(at: Point, text: string, color = WHITE, size = 34) {
    const label = this.scene.add.text(at.x, at.y - 120, text, {
      fontFamily: FONT, fontSize: `${size}px`, fontStyle: 'bold', color, stroke: '#2a1622', strokeThickness: 7,
    }).setOrigin(.5).setDepth(DEPTH.popup).setScale(.6);
    this.scene.tweens.add({ targets: label, scale: 1, duration: 140, ease: 'Back.easeOut' });
    this.scene.tweens.add({ targets: label, y: label.y - 70, alpha: 0, delay: 600, duration: 600, onComplete: () => label.destroy() });
  }

  private points(at: Point, points: number, combo: number, color = GOLD) {
    this.popup(at, combo >= 2 ? `+${points} ×${combo}` : `+${points}`, color, combo >= 2 ? 40 : 34);
    if (combo > this.lastCombo && combo >= 2) {
      this.hud.bumpCombo();
      this.audio.cue('pickup', 1 + combo * .12);
    }
    this.lastCombo = combo;
  }

  private shake(strength: number, ms = 180) {
    this.scene.cameras.main.shake(ms, strength / 1000);
  }

  private alert(text: StringKey, tone: 'good' | 'warn' | 'bad') {
    this.hud.alert(text, tone);
  }

  play(events: readonly WorldEvent[], world: World) {
    for (const event of events) this.handle(event, world);
    this.metronome(world);
  }

  /** A soft tick on each beat still to be hit while wrapping, so the tempo can be heard, not only seen. */
  private metronome(world: World) {
    for (const player of world.players) {
      const work = player.work;
      if (work?.kind !== 'pack') continue;
      if (world.tick - work.start === PACK_BEATS[work.beats]) this.audio.cue('beat-tick');
    }
  }

  private handle(e: WorldEvent, world: World) {
    const { at } = e;
    switch (e.kind) {
      case 'roll-start': this.snow.explode(6, at.x, at.y); this.audio.cue('roll'); break;
      case 'roll-grow': this.snow.explode(3, at.x, at.y); this.audio.cue('roll', .8 + (e.size ?? 14) / 40); break;
      case 'snow-melt-in-hands': this.steam.explode(4, at.x, at.y - 40); this.popup(at, t('pop.melted'), ICE); this.audio.cue('steam'); break;
      case 'throw': this.audio.cue('throw', 1.2 - (e.size ?? 14) / 80); break;
      case 'land': this.snow.explode(e.size ? 10 : 6, at.x, at.y); break;
      case 'steam': this.steam.explode(5, at.x, at.y - 20); this.audio.cue('steam'); break;
      case 'freeze': this.sparks.explode(6, at.x, at.y); this.popup(at, t('pop.freeze'), ICE, 28); this.audio.cue('freeze'); break;
      case 'thaw': this.steam.explode(2, at.x, at.y); break;

      case 'hit-mouse':
        this.snow.explode(18, at.x, at.y); this.points(at, e.points, e.combo);
        this.hooks.hitStop(60); this.shake(4); this.audio.cue('hit');
        break;
      case 'cool-drive':
        this.steam.explode(14, at.x, at.y - 40); this.points(at, e.points, e.combo, ICE); this.audio.cue('steam', .8);
        break;
      case 'overheat': this.smoke.explode(10, at.x, at.y - 60); this.shake(6, 250); this.alert('alert.overheat', 'bad'); this.audio.cue('fail', .8); break;
      case 'sabotage': this.alert('alert.sabotage', 'warn'); break;
      case 'slip': this.popup(at, t('pop.slip'), ICE, 28); this.sparks.explode(4, at.x, at.y); break;
      case 'mouse-out': this.smoke.explode(4, at.x, at.y); break;
      case 'toy-dropped': this.popup(at, t('pop.dropped'), WHITE, 28); break;
      case 'toy-stolen': this.alert('alert.stolen', 'warn'); break;
      case 'toy-lost': this.alert('alert.lost', 'bad'); this.audio.cue('fail'); break;

      case 'take-parts': case 'pick-toy': case 'assemble-start': this.audio.cue('pickup'); break;
      case 'assemble-done': this.sparks.explode(4, at.x, at.y - 60); break;
      case 'pack-beat':
        this.audio.cue('pack', 1 + e.beat * .15);
        if (e.beat === 1) break;
        this.popup(at, t(e.perfect ? 'pop.perfect' : 'pop.good'), e.perfect ? GOLD : WHITE, e.perfect ? 28 : 24);
        this.sparks.explode(e.perfect ? 8 : 3, at.x, at.y - 60);
        break;
      case 'pack-miss':
        if (e.reason === 'left') break;
        this.popup(at, t(e.reason === 'early' ? 'pop.early' : 'pop.late'), RED, 26);
        this.audio.cue('pack-miss');
        break;
      case 'pack-done': {
        // Over the grade of the last press, which pops up at the same moment.
        const above = { x: at.x, y: at.y - 55 };
        this.sparks.explode(e.perfect ? 24 : 12, at.x, at.y - 60);
        this.audio.cue('pack-done');
        this.hall.wrapped();
        if (e.points) this.points(above, e.points, e.combo); else this.popup(above, t('pop.wrapped'), WHITE, 28);
        break;
      }
      case 'deliver':
        this.hall.celebrate(e.client);
        this.sparks.explode(isGold(e.toy) ? 30 : 12, at.x, at.y - 60);
        this.points(at, e.points, e.combo);
        this.audio.cue('deliver', isGold(e.toy) ? 1.25 : 1);
        break;
      case 'order-new': break;
      case 'order-expired': this.alert('alert.expired', 'bad'); this.shake(5); this.audio.cue('fail'); break;
      case 'combo-lost': this.popup(at, t('pop.combo-lost'), RED, 26); this.lastCombo = 0; break;

      case 'king-enter': this.shake(8, 400); this.alert('alert.king', 'bad'); this.audio.cue('king'); this.audio.playMusic('music-king'); break;
      case 'king-lever': this.alert('alert.lever', 'bad'); break;
      case 'king-aim': break;
      case 'king-step': this.shake(2, 80); break;
      case 'king-deflect':
        this.snow.explode(8, at.x, at.y);
        this.popup(at, t(world.king.phase === 'stunned' ? 'pop.deflect-small' : 'pop.deflect-standing'), WHITE, 28);
        break;
      case 'king-stunned':
        this.snow.explode(24, at.x, at.y - 60); this.points(at, e.points, e.combo); this.alert('alert.king-down', 'good');
        this.hooks.hitStop(120); this.shake(10, 300); this.audio.cue('hit', .7);
        break;
      case 'king-hit':
        this.sparks.explode(16, at.x, at.y); this.points(at, e.points, e.combo);
        this.hooks.hitStop(140); this.shake(12, 300); this.audio.cue('hit', .6);
        break;
      case 'king-defeated':
        this.sparks.explode(40, at.x, at.y); this.popup(at, `+${e.points}`, GOLD, 52); this.alert('alert.king-defeated', 'good');
        this.hooks.hitStop(300); this.shake(16, 500); this.audio.playMusic(this.audio.workshopTrack);
        break;
      case 'king-retreat': this.smoke.explode(12, at.x, at.y - 60); this.audio.playMusic(this.audio.workshopTrack); break;
      case 'player-hit': this.shake(12, 300); this.alert('alert.player-hit', 'bad'); this.hooks.hitStop(100); this.audio.cue('hit', .5); break;
      case 'loot-pick': this.sparks.explode(10, at.x, at.y - 30); this.popup(at, '+100', GOLD, 28); this.audio.cue('pickup', 1.3); break;

      case 'go': this.hud.announce(world.mode.kind === 'endless' ? t('banner.wave', { wave: world.wave }) : t('banner.go')); break;
      case 'time-up': this.hud.announce(t('banner.time-up')); break;
      case 'wave-done': this.hud.announce(t('upgrade.title', { wave: world.wave })); this.audio.cue('win'); break;
    }
  }
}
