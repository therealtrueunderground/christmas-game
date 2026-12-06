// The twist on screen: snowballs in hands and in flight, drifts, puddles and ice.
import Phaser from 'phaser';
import { distance } from '../../sim/geometry';
import { BIG_BALL, FREEZE_AFTER, throwPreview, WATER_LIFE } from '../../sim/snow';
import type { Ball, Drift, Ice, Water, World } from '../../sim/types';
import { aimFor } from '../../sim/world';
import { DEPTH, PLAYER_COLORS, Pool, standing, type Looks } from './layers';

/** The ball in snowball.png is about 80 px across; drift.png's mound about 110 px. */
const BALL_ART = 80;
const DRIFT_ART = 110;
/** How high a thrown ball flies above its shadow. */
const FLIGHT = 46;
const ICE_ART = { width: 128, height: 48 };
const ICE_ALPHA = .55;
/** The puddle's width inside water_puddle.png and ice_patch.png. */
const PUDDLE_ART = 246;
/**
 * As drawn, the artist's puddle and ice read as snow on the warm floor, so they are tinted:
 * water a clear blue, ice a pale blue, both different from a white snowdrift.
 */
const WATER_TINT = 0x8cc4ff;
const ICE_TINT = 0xd8f2ff;
/** Golden snowballs, a trophy reward: the ball is gilded and leaves a trail of sparks. */
const GOLD_TINT = 0xffe08a;
const GOLD_SPARKS = [0xffd45a, 0xfff1b0, 0xffb84a];

export class SnowView {
  private readonly balls: Pool<Ball, Phaser.GameObjects.Container>;
  private readonly drifts: Pool<Drift, Phaser.GameObjects.Image>;
  private readonly ice: Pool<Ice, Phaser.GameObjects.TileSprite>;
  private readonly water: Pool<Water, Phaser.GameObjects.Image>;
  /** A frosty rim on a puddle that is about to freeze. */
  private readonly frost: Phaser.GameObjects.Graphics;
  private readonly aim: Phaser.GameObjects.Graphics;
  private readonly held: Phaser.GameObjects.Image[];
  private readonly sparks: Phaser.GameObjects.Particles.ParticleEmitter;

  constructor(scene: Phaser.Scene, world: World, private readonly looks: () => Looks) {
    this.sparks = scene.add.particles(0, 0, 'sparkle', {
      lifespan: 700, speed: { min: 10, max: 70 }, scale: { start: .8, end: 0 }, alpha: { start: 1, end: 0 },
      tint: GOLD_SPARKS, blendMode: Phaser.BlendModes.ADD, emitting: false,
    }).setDepth(DEPTH.lamplight - 1);
    this.frost = scene.add.graphics().setDepth(DEPTH.floorDecal + 2);
    this.aim = scene.add.graphics().setDepth(DEPTH.telegraph);
    this.held = world.players.map(() => scene.add.image(0, 0, 'snowball').setOrigin(.5, .9).setVisible(false));

    this.balls = new Pool(
      () => scene.add.container(0, 0, [
        scene.add.ellipse(0, 0, 40, 14, 0x000000, .25),
        scene.add.image(0, -FLIGHT, 'snowball'),
      ]),
      (container, ball) => {
        const size = ball.radius * 2 / BALL_ART;
        const golden = this.looks().goldenSnow;
        container.setPosition(ball.pos.x, ball.pos.y).setDepth(standing(ball.pos.y));
        (container.list[0] as Phaser.GameObjects.Ellipse).setScale(size * 1.6);
        (container.list[1] as Phaser.GameObjects.Image).setScale(size).setAngle(ball.left * 2).setTint(golden ? GOLD_TINT : 0xffffff);
        if (golden) this.sparks.emitParticleAt(ball.pos.x, ball.pos.y - FLIGHT, 3);
      },
    );
    this.drifts = new Pool(
      () => scene.add.image(0, 0, 'drift').setOrigin(.5, .7),
      (image, drift) => {
        const melting = Math.max(0, (drift.age / drift.life - .7) / .3);
        image.setPosition(drift.x, drift.y).setDepth(standing(drift.y))
          .setScale(drift.radius * 2 / DRIFT_ART * (1 - melting * .35))
          .setTint(melting ? Phaser.Display.Color.GetColor(255 - melting * 60, 255 - melting * 30, 255) : 0xffffff);
      },
    );
    // Puddles and frozen puddles: the artist's pictures, tinted (see WATER_TINT). A drying puddle fades.
    this.water = new Pool(
      () => scene.add.image(0, 0, 'puddle'),
      (image, puddle) => {
        const fading = puddle.frozen ? 1 : Math.min(1, (WATER_LIFE - puddle.age) / 120);
        image.setTexture(puddle.frozen ? 'ice-patch' : 'puddle').setPosition(puddle.x, puddle.y)
          .setScale(puddle.radius * 2 / PUDDLE_ART).setTint(puddle.frozen ? ICE_TINT : WATER_TINT).setAlpha(fading)
          .setDepth(puddle.frozen ? DEPTH.floorDecal + 1 : DEPTH.floorDecal);
      },
    );
    // ice_trail.png is a short strip of ice, tiled along the track and kept see-through.
    this.ice = new Pool(
      () => scene.add.tileSprite(0, 0, ICE_ART.width, ICE_ART.height, 'ice').setTint(0xc8ecff).setDepth(DEPTH.floorDecal + 2),
      (strip, ice) => {
        strip.setPosition((ice.a.x + ice.b.x) / 2, (ice.a.y + ice.b.y) / 2)
          .setRotation(Math.atan2(ice.b.y - ice.a.y, ice.b.x - ice.a.x))
          .setSize(Math.max(ice.width, distance(ice.a, ice.b)), ice.width)
          .setTileScale(ice.width / ICE_ART.height)
          .setAlpha(ICE_ALPHA * Math.min(1, (ice.life - ice.age) / 120));
      },
    );
  }

  sync(world: World, mouseAim: (playerId: number) => { x: number; y: number } | null) {
    this.balls.sync(world.balls);
    this.drifts.sync(world.drifts);
    this.ice.sync(world.ice);
    this.water.sync(world.water);
    this.drawFrost(world);
    this.drawHands(world, mouseAim);
  }

  /** A puddle about to freeze shows a frosty rim that thickens as it gets there. */
  private drawFrost(world: World) {
    const g = this.frost.clear();
    for (const puddle of world.water) {
      if (puddle.frozen || puddle.freeze <= 0) continue;
      g.lineStyle(4, 0xe8f7ff, Math.min(1, puddle.freeze / FREEZE_AFTER))
        .strokeEllipse(puddle.x, puddle.y, puddle.radius * 2, puddle.radius * .5);
    }
  }

  /** The ball each Nutcracker is rolling, and a dotted line to where it would land. */
  private drawHands(world: World, mouseAim: (playerId: number) => { x: number; y: number } | null) {
    const g = this.aim.clear();
    world.players.forEach((player, i) => {
      const ball = this.held[i]!;
      ball.setVisible(player.charge > 0);
      if (!player.charge) return;
      const facing = player.facing.x < 0 ? -1 : 1;
      ball.setPosition(player.x + facing * 44, player.y + 4).setScale(player.charge * 2 / BALL_ART).setDepth(standing(player.y) + 2)
        .setAngle(player.walked * 3).setTint(this.looks().goldenSnow ? GOLD_TINT : 0xffffff);
      const heading = aimFor(world, player, mouseAim(player.id));
      const end = throwPreview(world, player, heading, player.charge);
      const color = player.charge >= BIG_BALL ? 0xffe27a : PLAYER_COLORS[player.id];
      const length = distance(player, end);
      for (let d = 30; d < length; d += 28) {
        g.fillStyle(color, .85).fillCircle(player.x + heading.x * d, player.y + heading.y * d, 5);
      }
      g.lineStyle(4, color, .9).strokeCircle(end.x, end.y, player.charge * .8);
    });
  }
}
