import Phaser from 'phaser';
import { FIELD, MAX_CHARGE, MIN_CHARGE, type TickInput } from '../../sim/world';
import { advanceFrame, createFrameClock } from '../../sim/frameClock';
import { createRun, running, tickRun, upgradeRun, type Run } from '../../sim/run';
import { fever } from '../../sim/scoring';
import { WAVES } from '../../sim/waves';
import type { BossEvent } from '../../sim/boss';
import type { TutorialSkipEvent } from '../../sim/tutorial';
import type { UpgradeId } from '../../sim/upgrades';
import { WINDOWS } from '../../sim/layout';
import { InputController } from '../input/InputController';
import { BossView } from '../entities/BossView';
import { TutorialGuide } from '../entities/TutorialGuide';
import type { WorkshopAudio } from '../WorkshopAudio';
import { WorkshopView } from '../WorkshopView';
import { element } from '../dom';

const idle: TickInput = { move: { x: 0, y: 0 }, commands: [] };

export class Game extends Phaser.Scene {
  run!: Run;
  controls!: InputController;
  private view!: WorkshopView;
  private bossView!: BossView;
  private tutorial!: TutorialGuide;
  private audio!: WorkshopAudio;
  private clock = createFrameClock();
  private skip: TutorialSkipEvent[] = [];
  private reduced = false;
  private viewTime = 0;
  private freshFrame = false;
  manualPause = false;
  attentionPaused = false;

  get world() { return this.run.world; }
  get intro() { return this.run.guide.state.phase === 'intro_king'; }
  get paused() { return this.manualPause || this.attentionPaused; }
  private get followLerp() { return this.reduced ? 1 : .12; }

  constructor() { super('Game'); }

  create({ audio }: { audio: WorkshopAudio }) {
    this.audio = audio;
    this.run = createRun(crypto.getRandomValues(new Uint32Array(1))[0]!);
    this.clock = createFrameClock();
    this.skip = [];
    this.viewTime = 0;
    this.freshFrame = false;
    this.manualPause = this.attentionPaused = false;
    this.reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.view = new WorkshopView(this, this.world, this.reduced);
    const hud = element('hud-row');
    this.bossView = new BossView(this, { name: 'Мышиный Король', reducedMotion: this.reduced, hudTop: () => {
      const canvas = this.game.canvas.getBoundingClientRect();
      return Math.max(74, (hud.getBoundingClientRect().bottom - canvas.top + 10) * this.scale.gameSize.height / Math.max(1, canvas.height));
    } });
    const camera = this.cameras.main;
    camera.setBounds(0, 0, FIELD.width, FIELD.height).centerOn(1380, 470);
    this.controls = new InputController(this.game, camera);
    this.controls.setPlaying(false);
    this.tutorial = new TutorialGuide(this, { reducedMotion: this.reduced, hudAnchor: hud,
      onSkip: event => this.skip.push(event), isPaused: () => this.paused });
    this.tutorial.draw(this.run.guide);
    const lifetime = new AbortController();
    const options = { signal: lifetime.signal };
    window.addEventListener('blur', () => this.setAttention(true), options);
    window.addEventListener('focus', () => this.setAttention(document.hidden), options);
    document.addEventListener('visibilitychange', () => this.setAttention(document.hidden || !document.hasFocus()), options);
    this.syncMusic();
    this.scene.launch('UIOverlay', { activeGame: this, audio });
    this.events.once('shutdown', () => {
      lifetime.abort();
      this.tutorial.destroy();
      this.bossView.destroy();
      this.controls.destroy();
      this.audio.stopRound();
      this.audio.setPaused(false);
    });
    this.setAttention(document.hidden || !document.hasFocus());
  }

  setManualPause(value: boolean) {
    const was = this.paused;
    if (this.world.shiftOver || this.attentionPaused) return;
    this.manualPause = value;
    this.applyPause(was);
  }

  private setAttention(value: boolean) {
    const was = this.paused;
    this.attentionPaused = value;
    this.applyPause(was);
  }

  private applyPause(was: boolean) {
    const paused = this.paused;
    if (paused === was) return;
    this.controls.setPlaying(!paused && !this.intro && running(this.run));
    this.audio.setPaused(paused);
    // Phaser still pre-renders the camera of a paused scene.
    this.cameras.main.setLerp(paused ? 0 : this.followLerp);
    if (paused) this.sys.pause();
    else {
      this.clock.partial = 0;
      this.freshFrame = true;
      this.sys.resume();
    }
  }

  selectUpgrade(id: UpgradeId) {
    if (this.paused || !upgradeRun(this.run, id)) return false;
    this.controls.setPlaying(true);
    this.audio.cue('sfx-deliver', 1.1);
    return true;
  }

  syncMusic() {
    this.audio.loop(this.run.boss.phase === 'dormant' ? 'bgm-workshop' : 'bgm-boss');
  }

  update(_time: number, delta: number) {
    if (this.paused) return;
    if (this.freshFrame) { this.freshFrame = false; delta = 0; }
    const bossEvents: BossEvent[] = [];
    const wasIntro = this.intro;
    this.viewTime += delta;
    if (running(this.run)) advanceFrame(this.clock, delta, () => {
      if (!running(this.run)) return 0;
      const tick = tickRun(this.run, this.intro ? idle : this.controls.read(), this.skip.splice(0));
      bossEvents.push(...tick.bossEvents);
      for (const event of tick.worldEvents) {
        this.view.burst(event);
        switch (event.kind) {
          case 'hit':
            this.audio.cue('sfx-hit', 1 + .17 * Math.min(event.combo - 1, 5));
            if (event.combo >= 2 && !this.reduced) this.cameras.main.shake(90, .0025, true);
            break;
          case 'cool': case 'overheat': this.audio.cue('sfx-steam', event.kind === 'overheat' ? .72 : 1); break;
          case 'grow': this.audio.cue('sfx-snow-roll', 1.15 - .55 * (event.radius - MIN_CHARGE) / (MAX_CHARGE - MIN_CHARGE)); break;
          case 'roll': this.audio.cue('sfx-snow-roll', 1.2); break;
          case 'throw': this.audio.cue('sfx-throw'); break;
          case 'pickup': case 'assemble': case 'return-part': this.audio.cue('sfx-pickup'); break;
          case 'pack-pop': this.audio.cue('sfx-pack', .94 + event.beats * .13); break;
          case 'miss': case 'drift': case 'thaw': case 'slip': case 'steal': case 'drop-part': case 'pack-miss': case 'pack-done':
            this.audio.cue(`sfx-${event.kind}`); break;
          case 'deliver': this.audio.cue(event.gold ? 'sfx-gold-deliver' : 'sfx-deliver'); break;
          case 'expire': case 'sabotage': this.audio.cue('sfx-hit', .67); break;
          case 'den-warning': this.audio.cue('sfx-pack', 1.85); break;
        }
      }
      if (!running(this.run)) { this.controls.setPlaying(false); this.world.charge = 0; }
      return tick.stop;
    });
    if (wasIntro && !this.intro) {
      this.controls.setPlaying(running(this.run));
      this.cameras.main.centerOn(this.world.player.x, this.world.player.y - 140)
        .startFollow(this.view.actor, false, this.followLerp, this.followLerp, 0, 140).setDeadzone(200, 120);
    }
    for (const event of bossEvents) {
      switch (event.kind) {
        case 'boss_entered': this.syncMusic(); this.audio.cue('sfx-boss-laugh'); break;
        case 'boss_telegraph': this.audio.cue('sfx-pack', .64); break;
        case 'boss_stunned': this.audio.cue('sfx-hit', .77); break;
        case 'boss_deflected': this.audio.cue('sfx-throw', .83); break;
        case 'boss_damaged': case 'boss_player_hit': this.audio.cue('sfx-hit', .6); break;
        case 'boss_defeated': this.audio.cue('sfx-gold-deliver'); break;
      }
      if (!this.reduced && (event.kind === 'boss_damaged' || event.kind === 'boss_player_hit' || event.kind === 'boss_step_shake') &&
          this.cameras.main.worldView.contains(event.at.x, event.at.y)) {
        this.cameras.main.shake(100, event.kind === 'boss_step_shake' ? .0014 : .004, event.kind !== 'boss_step_shake');
      }
    }
    const order = this.world.orders.find(o => o.id === this.world.carry?.orderId) ?? this.world.orders[0];
    const mouse = this.world.mice.find(m => !m.rest && !m.stun);
    this.tutorial.draw(this.run.guide, { first_mouse: mouse ? { ...mouse, height: 70 } : null,
      window: order ? { ...WINDOWS[order.slot], height: 124 } : null }, this.controls.hasTouch);
    this.view.draw(this.world, this.intro || !running(this.run) ? null : this.controls.aim(), this.viewTime, delta,
      WAVES[this.run.progression.wave].weather, fever(this.run.score));
    this.bossView.draw(this.run.boss, bossEvents, delta);
  }
}
