import Phaser from 'phaser';
import { createWorld, FIELD, MAX_CHARGE, MIN_CHARGE, step } from '../../sim/world';
import { advanceFrame, createFrameClock } from '../../sim/frameClock';
import { InputController } from '../input/InputController';
import type { WorkshopAudio } from '../WorkshopAudio';
import { WorkshopView } from '../WorkshopView';

export class Game extends Phaser.Scene {
  world = createWorld();
  controls!: InputController;
  private view!: WorkshopView;
  private audio!: WorkshopAudio;
  private clock = createFrameClock();

  constructor() { super('Game'); }

  create({ audio }: { audio: WorkshopAudio }) {
    this.audio = audio;
    this.world = createWorld(crypto.getRandomValues(new Uint32Array(1))[0]);
    this.clock = createFrameClock();
    this.view = new WorkshopView(this, this.world);
    const camera = this.cameras.main;
    camera.setBounds(0, 0, FIELD.width, FIELD.height).centerOn(this.world.player.x, this.world.player.y - 140);
    const lerp = matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : .12;
    camera.startFollow(this.view.actor, false, lerp, lerp, 0, 140).setDeadzone(200, 120);
    this.controls = new InputController(this.game, camera);
    this.audio.loop('bgm-workshop');
    this.scene.launch('UIOverlay', { activeGame: this, audio });
    this.events.once('shutdown', () => {
      this.controls.destroy();
      this.audio.stopMusic();
    });
  }

  update(time: number, delta: number) {
    advanceFrame(this.clock, delta, () => {
      let stop = 0;
      for (const event of step(this.world, this.controls.read())) {
        this.view.burst(event);
        switch (event.kind) {
          case 'hit': this.audio.cue('sfx-hit', 1 + .17 * Math.min(event.combo - 1, 5)); stop += event.hitstop; break;
          case 'cool': this.audio.cue('sfx-steam'); stop += event.hitstop; break;
          case 'grow': this.audio.cue('sfx-snow-roll', 1.15 - .55 * (event.radius - MIN_CHARGE) / (MAX_CHARGE - MIN_CHARGE)); break;
          case 'roll': this.audio.cue('sfx-snow-roll', 1.2); break;
          case 'throw': this.audio.cue('sfx-throw'); break;
          case 'pickup': case 'assemble': case 'return-part': this.audio.cue('sfx-pickup'); break;
          case 'pack-pop': this.audio.cue('sfx-pack', .94 + event.beats * .13); break;
          case 'deliver': this.audio.cue(event.gold ? 'sfx-gold-deliver' : 'sfx-deliver'); break;
          case 'expire': this.audio.cue('sfx-hit', .67); break;
        }
      }
      return stop;
    });
    this.view.draw(this.world, this.controls.aim(), time, delta);
  }
}
