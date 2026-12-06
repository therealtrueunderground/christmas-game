// One round. The simulation runs at a fixed 60 Hz; this scene feeds it input and draws the result.
import Phaser from 'phaser';
import { WORLD } from '../../config/hall';
import { createFrameClock, advanceFrame, type FrameClock } from '../../sim/frameClock';
import type { World, WorldEvent } from '../../sim/types';
import type { UpgradeId } from '../../sim/upgrades';
import { chooseUpgrade, createWorld, finishFinale, stepWorld, type SessionOptions } from '../../sim/world';
import type { GameAudio } from '../audio';
import { atMusicBox, nextGoal, type Goal } from '../goals';
import { Controls } from '../input/Controls';
import type { Bindings } from '../input/bindings';
import { layoutsFor } from '../input/keyboard';
import type { Hud } from '../ui/Hud';
import { ActorsView } from '../view/ActorsView';
import { Effects } from '../view/Effects';
import { Finale } from '../view/Finale';
import { GoalMarkers } from '../view/GoalMarkers';
import { HallView } from '../view/HallView';
import type { Looks } from '../view/layers';
import { SnowView } from '../view/SnowView';

/** What the round needs from the rest of the app (menus, HUD, sound). */
export type PlayHost = {
  hud: Hud;
  audio: GameAudio;
  hints: () => boolean;
  stageLabel: (world: World) => string;
  pause: () => void;
  upgrade: (choices: readonly UpgradeId[], wave: number, choose: (id: UpgradeId) => void) => void;
  finish: (world: World) => void;
  /** Every step's events, for the trophies. */
  observe: (events: readonly WorldEvent[], world: World) => void;
  looks: () => Looks;
};

export type PlayData = { options: SessionOptions; host: PlayHost; bindings?: Bindings };

export class Play extends Phaser.Scene {
  private bindings?: Bindings;
  private world!: World;
  private host!: PlayHost;
  private clock: FrameClock = createFrameClock();
  private controls!: Controls;
  private hall!: HallView;
  private actors!: ActorsView;
  private snow!: SnowView;
  private effects!: Effects;
  private markers!: GoalMarkers;
  private finale: Finale | null = null;
  private goals: (Goal | null)[] = [];
  private reported = false;
  private offeredWave = 0;

  constructor() {
    super('play');
  }

  init({ options, host, bindings }: PlayData) {
    this.world = createWorld(options);
    this.host = host;
    this.bindings = bindings;
    this.clock = createFrameClock();
    this.finale = null;
    this.reported = false;
    this.offeredWave = 0;
  }

  create() {
    const world = this.world;
    const camera = this.cameras.main.setBounds(0, 0, WORLD.width, WORLD.height).setRoundPixels(true);
    camera.setScroll((WORLD.width - camera.width) / 2, (WORLD.height - camera.height) / 2);
    this.hall = new HallView(this, world);
    this.snow = new SnowView(this, world, this.host.looks);
    this.actors = new ActorsView(this, world, this.host.looks);
    this.markers = new GoalMarkers(this);
    this.effects = new Effects(this, this.host.hud, this.hall, this.host.audio, { hitStop: ms => { this.clock.freeze = Math.max(this.clock.freeze, ms); } });
    const layouts = layoutsFor(world.players.length as 1 | 2, this.bindings);
    this.controls = new Controls(this, layouts);
    this.host.hud.show(this.host.stageLabel(world), layouts, world.players.length > 1);
    // Each shift starts with the workshop's own music; the music box can change it for the shift.
    this.host.audio.workshopTrack = 'music-workshop';
    this.host.audio.playMusic('music-workshop');
    const resumed = () => { this.controls.reset(); this.clock.carry = 0; };
    this.events.on(Phaser.Scenes.Events.RESUME, resumed);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.events.off(Phaser.Scenes.Events.RESUME, resumed);
      this.controls.destroy();
    });
    this.draw(0);
  }

  setBindings(bindings: Bindings) {
    const layouts = layoutsFor(this.world.players.length as 1 | 2, bindings);
    this.controls.setLayouts(layouts);
    this.host.hud.setLayouts(layouts, this.world.players.length > 1);
  }

  /** Esc during play: skips the ending, otherwise opens the pause menu. */
  escape() {
    if (this.finale?.playing) return this.finale.skip();
    const phase = this.world.phase;
    if (phase === 'ready' || phase === 'play' || phase === 'loot') this.host.pause();
  }

  update(_time: number, delta: number) {
    advanceFrame(this.clock, delta, () => this.step());
    this.draw(delta);
  }

  private step() {
    const world = this.world;
    const inputs = this.controls.read();
    if (this.finale?.playing && inputs.some(input => input.action)) this.finale.skip();
    const before = { stage: world.stage, phase: world.phase };
    // The music box is no station of the factory: winding it only changes the music.
    if (world.players.some((player, i) => inputs[i]?.action && atMusicBox(world, player))) this.host.audio.nextTune();
    const events = stepWorld(world, inputs);
    this.effects.play(events, world);
    if (events.length) this.host.observe(events, world);
    if (world.stage !== before.stage || world.phase !== before.phase) this.host.hud.setStageLabel(this.host.stageLabel(world));
    // The King is down: Ayaz Ata comes to the window while the players gather the stolen gifts for him.
    if (world.phase === 'loot') this.finale ??= new Finale(this, this.hall, this.actors, this.host.hud, this.host.audio, () => finishFinale(world));
    for (const event of events) if (event.kind === 'loot-pick') this.finale?.collect(world.players[event.player] ?? event.at);

    switch (world.phase) {
      case 'upgrade':
        if (this.offeredWave === world.wave) break;
        this.offeredWave = world.wave;
        this.host.upgrade(world.upgradeChoices, world.wave, id => {
          chooseUpgrade(world, id);
          this.host.hud.setStageLabel(this.host.stageLabel(world));
        });
        break;
      case 'finale':
        this.finale ??= new Finale(this, this.hall, this.actors, this.host.hud, this.host.audio, () => finishFinale(world));
        this.finale.play();
        break;
      case 'won': case 'lost':
        if (this.reported) break;
        this.reported = true;
        this.time.delayedCall(900, () => this.host.finish(world));
        break;
    }
  }

  /** Draws the current state. Runs every display frame. */
  private draw(delta: number) {
    const world = this.world;
    this.goals = world.players.map(player => nextGoal(world, player));
    const hints = this.host.hints() || world.tutorial;
    this.hall.sync(world);
    this.hall.spinMusicBox(this.host.audio.musicBoxPlaying);
    this.snow.sync(world, id => (id === this.controls.mouseAimer ? this.controls.pointerInWorld() : null));
    this.actors.sync(world);
    const cutscene = Boolean(this.finale?.playing);
    this.markers.sync(this.goals, hints && !cutscene);
    this.host.hud.update(world, this.goals, hints && !cutscene);
    this.followPlayers(delta);
  }

  /**
   * The camera slides to keep the Nutcrackers on screen: up and down on wide screens, sideways on
   * squarer ones (see viewFor). In the finale it looks up at the windows.
   */
  private followPlayers(delta: number) {
    const players = this.world.players;
    const camera = this.cameras.main;
    const travelX = WORLD.width - camera.width, travelY = WORLD.height - camera.height;
    const middleX = players.reduce((sum, p) => sum + p.x, 0) / players.length;
    const middleY = players.reduce((sum, p) => sum + p.y, 0) / players.length;
    const cutscene = Boolean(this.finale?.playing);
    const targetX = cutscene ? travelX / 2 : Phaser.Math.Clamp(middleX - camera.width / 2, 0, travelX);
    const targetY = cutscene ? 0 : Phaser.Math.Clamp(middleY - camera.height / 2 - 40, 0, travelY);
    const ease = Math.min(1, delta / 250);
    camera.setScroll(camera.scrollX + (targetX - camera.scrollX) * ease, camera.scrollY + (targetY - camera.scrollY) * ease);
  }
}
