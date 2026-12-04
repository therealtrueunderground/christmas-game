import Phaser from 'phaser';
import { createWorld, FIELD, step, TICK_MS, type WorldEvent } from '../../sim/world';
import type { SoundId } from '../assets/manifest';
import { InputController } from '../input/InputController';
import type { WorkshopAudio } from '../WorkshopAudio';
import { WorkshopView } from '../WorkshopView';

const cues = { roll: 'sfx-snow-roll', throw: 'sfx-throw', hit: 'sfx-hit', pack: 'sfx-pack' } as const satisfies Partial<Record<WorldEvent['kind'], SoundId>>;

export class Game extends Phaser.Scene {
  world = createWorld();
  controls!: InputController;
  private view!: WorkshopView;
  private audio!: WorkshopAudio;
  private accumulator = 0;

  constructor() { super('Game'); }

  create({ audio }: { audio: WorkshopAudio }) {
    this.audio = audio;
    this.world = createWorld();
    this.accumulator = 0;
    this.view = new WorkshopView(this, this.world);
    const camera = this.cameras.main;
    camera.setBounds(0, 0, FIELD.width, FIELD.height).centerOn(this.world.player.x, this.world.player.y - 165);
    const lerp = matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : .12;
    camera.startFollow(this.view.actor, false, lerp, lerp, 0, 165);
    this.controls = new InputController(this.game, camera);
    this.audio.loop('bgm-workshop');
    this.scene.launch('UIOverlay', { activeGame: this, audio });
    this.events.once('shutdown', () => {
      this.controls.destroy();
      this.audio.stopMusic();
    });
  }

  update(time: number, delta: number) {
    // A background tab must not replay seconds of queued movement when it returns.
    this.accumulator += Math.min(delta, TICK_MS * 5);
    while (this.accumulator >= TICK_MS) {
      for (const event of step(this.world, this.controls.read())) {
        this.view.burst(event);
        if (event.kind !== 'miss') this.audio.cue(cues[event.kind]);
      }
      this.accumulator -= TICK_MS;
    }
    this.view.draw(this.world, this.controls.aim(), time, delta);
  }
}
