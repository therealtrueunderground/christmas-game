// The twist on screen: snowballs in hands and in flight, drifts, puddles and ice.
// Puddles have no picture in the art pack yet, so they are drawn as soft ellipses (see docs/art/ASSET_MAP.md).
import Phaser from 'phaser';
import { distance } from '../../sim/geometry';
import { BIG_BALL, FREEZE_AFTER, throwPreview, WATER_LIFE } from '../../sim/snow';
import type { Ball, Drift, Ice, World } from '../../sim/types';
import { aimFor } from '../../sim/world';
import { DEPTH, PLAYER_COLORS, Pool, standing } from './layers';

/** The ball in snowball.png is about 80 px across; drift.png's mound about 110 px. */
const BALL_ART = 80;
const DRIFT_ART = 110;
/** How high a thrown ball flies above its shadow. */
const FLIGHT = 46;
const ICE_ART = { width: 128, height: 48 };
const ICE_ALPHA = .55;

export class SnowView {
  private readonly balls: Pool<Ball, Phaser.GameObjects.Container>;
  private readonly drifts: Pool<Drift, Phaser.GameObjects.Image>;
  private readonly ice: Pool<Ice, Phaser.GameObjects.TileSprite>;
  private readonly puddles: Phaser.GameObjects.Graphics;
  private readonly frozen: Phaser.GameObjects.Graphics;
  private readonly aim: Phaser.GameObjects.Graphics;
  private readonly held: Phaser.GameObjects.Image[];

  constructor(private readonly scene: Phaser.Scene, world: World) {
    this.puddles = scene.add.graphics().setDepth(DEPTH.floorDecal);
    this.frozen = scene.add.graphics().setDepth(DEPTH.floorDecal + 1);
    this.aim = scene.add.graphics().setDepth(DEPTH.telegraph);
    this.held = world.players.map(() => scene.add.image(0, 0, 'snowball').setOrigin(.5, .9).setVisible(false));

    this.balls = new Pool(
      () => scene.add.container(0, 0, [
        scene.add.ellipse(0, 0, 40, 14, 0x000000, .25),
        scene.add.image(0, -FLIGHT, 'snowball'),
      ]),
      (container, ball) => {
        const size = ball.radius * 2 / BALL_ART;
        container.setPosition(ball.pos.x, ball.pos.y).setDepth(standing(ball.pos.y));
        (container.list[0] as Phaser.GameObjects.Ellipse).setScale(size * 1.6);
        (container.list[1] as Phaser.GameObjects.Image).setScale(size).setAngle(ball.left * 2);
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
    // ice_trail.png is an opaque swatch, so it is tiled along the track and kept see-through.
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
    this.drawWater(world);
    this.drawHands(world, mouseAim);
  }

  private drawWater(world: World) {
    const water = this.puddles.clear();
    const ice = this.frozen.clear();
    const shimmer = .06 * Math.sin(this.scene.time.now / 300);
    for (const puddle of world.water) {
      const rx = puddle.radius, ry = puddle.radius * .55;
      if (puddle.frozen) {
        ice.fillStyle(0xcdeeff, .7).fillEllipse(puddle.x, puddle.y, rx * 2, ry * 2);
        ice.lineStyle(3, 0xffffff, .9).strokeEllipse(puddle.x, puddle.y, rx * 2, ry * 2);
        ice.lineStyle(2, 0xffffff, .8).lineBetween(puddle.x - rx * .4, puddle.y - ry * .2, puddle.x + rx * .1, puddle.y - ry * .5);
      } else {
        const fading = Math.min(1, (WATER_LIFE - puddle.age) / 120);
        water.fillStyle(0x3d78c9, (.42 + shimmer) * fading).fillEllipse(puddle.x, puddle.y, rx * 2, ry * 2);
        water.lineStyle(2, 0x9cd2ff, .5 * fading).strokeEllipse(puddle.x, puddle.y - 2, rx * 1.6, ry * 1.4);
        // A puddle about to freeze shows a frosty rim.
        if (puddle.freeze > 0) water.lineStyle(4, 0xe8f7ff, Math.min(1, puddle.freeze / FREEZE_AFTER)).strokeEllipse(puddle.x, puddle.y, rx * 2, ry * 2);
      }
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
        .setAngle(player.walked * 3);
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
