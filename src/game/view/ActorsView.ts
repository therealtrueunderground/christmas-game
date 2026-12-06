// Everyone who moves: the Nutcrackers, the mice and the Mouse King.
import Phaser from 'phaser';
import { orderById } from '../../sim/factory';
import type { King, Mouse, Player, World } from '../../sim/types';
import { FRAME, toyKey } from '../assets';
import { TIMING } from '../../sim/king';
import { EMERGE_TICKS } from '../../sim/mice';
import { CROWN_KEY, measureHeadTops, type HeadTops } from './crown';
import { DEPTH, FONT, PLAYER_CSS, Pool, standing, type Looks } from './layers';
import { playerPose } from './pose';

/** Characters are drawn a bit larger than the pack's 1:1 so the heroes read well next to the furniture. */
const SCALE = 1.3;
/**
 * Each hero's pictures: the Nutcracker, and the ballerina as the second player. Animation keys match
 * the sheet keys. Both action sheets keep the throw in frame 2 and the work at a station in frame 3.
 */
/** `emotions` is the sheet, `joy` its cheering animation. */
type Skin = { idle: string; walk: string; actions: string; push: string; emotions: string; joy: string };
const SKINS: readonly Skin[] = [
  { idle: 'nutcracker-idle', walk: 'nutcracker-walk', actions: 'nutcracker-actions', push: 'nutcracker-push', emotions: 'nutcracker-emotions', joy: 'nutcracker-joy' },
  { idle: 'ballerina-idle', walk: 'ballerina-walk', actions: 'ballerina-actions', push: 'ballerina-push', emotions: 'ballerina-emotions', joy: 'ballerina-joy' },
];

/** In mouse_king_dash_wide.png the King's feet are at 39% of the width, the sword sticking out ahead. */
const LUNGE_FEET = .39;
const CARRY_HEIGHT = 200;
const KING_FADE_MS = 600;

type PlayerSprites = {
  body: Phaser.GameObjects.Sprite; shadow: Phaser.GameObjects.Ellipse; item: Phaser.GameObjects.Image;
  crown: Phaser.GameObjects.Image; label: Phaser.GameObjects.Text | null; facing: -1 | 1;
};
/** The crown sits this far below the top of the plume, on the shako itself (frame pixels). */
const CROWN_DROP = 22;
/** Sheets are drawn from 95% of their height (see the sprites' origin). */
const FRAME_SIZE = 160;
type MouseSprites = { body: Phaser.GameObjects.Sprite; shadow: Phaser.GameObjects.Ellipse; loot: Phaser.GameObjects.Image };

export class ActorsView {
  private readonly players: PlayerSprites[];
  private readonly mice: Pool<Mouse, Phaser.GameObjects.Container>;
  private readonly mouseParts = new Map<number, MouseSprites>();
  private readonly king: Phaser.GameObjects.Sprite;
  private readonly kingShadow: Phaser.GameObjects.Ellipse;
  private readonly telegraph: Phaser.GameObjects.Graphics;
  private readonly dizzy: Phaser.GameObjects.Particles.ParticleEmitter;
  private world: World;
  private kingLeftAt: number | null = null;
  private readonly headTops: HeadTops;
  /** In the finale the heroes cheer instead of doing whatever they did. */
  private cheering = false;

  constructor(private readonly scene: Phaser.Scene, world: World, private readonly looks: () => Looks) {
    this.world = world;
    const coop = world.players.length > 1;
    this.players = world.players.map(player => ({
      shadow: scene.add.ellipse(0, 0, 80, 26, 0x000000, .28),
      body: scene.add.sprite(player.x, player.y, SKINS[player.id]!.idle).setOrigin(.5, .95).setScale(SCALE),
      item: scene.add.image(0, 0, 'gift').setScale(.55).setVisible(false),
      crown: scene.add.image(0, 0, CROWN_KEY).setOrigin(.5, 1).setScale(SCALE).setVisible(false),
      label: coop ? scene.add.text(0, 0, `P${player.id + 1}`, { fontFamily: FONT, fontSize: '26px', fontStyle: 'bold', color: '#ffffff',
        stroke: PLAYER_CSS[player.id], strokeThickness: 6 }).setOrigin(.5, 1) : null,
      facing: 1,
    }));

    this.headTops = measureHeadTops(scene, SKINS.flatMap(skin => [skin.idle, skin.walk, skin.actions, skin.push, skin.emotions]));
    this.mice = new Pool(mouse => this.createMouse(mouse), (container, mouse) => this.updateMouse(container, mouse));

    this.kingShadow = scene.add.ellipse(0, 0, 180, 48, 0x000000, .3).setVisible(false);
    this.king = scene.add.sprite(0, 0, 'king', FRAME.king.walkA).setOrigin(.5, .95).setScale(SCALE).setVisible(false);
    this.telegraph = scene.add.graphics().setDepth(DEPTH.telegraph);
    this.dizzy = scene.add.particles(0, 0, 'sparkle', {
      lifespan: 700, speed: { min: 20, max: 50 }, scale: { start: .5, end: 0 }, blendMode: Phaser.BlendModes.ADD, frequency: 90, emitting: false,
    }).setDepth(DEPTH.overlay - 1);
  }

  sync(world: World) {
    this.world = world;
    world.players.forEach((player, i) => this.drawPlayer(world, player, this.players[i]!));
    this.mice.sync(world.mice);
    this.drawKing(world.king, world.phase === 'finale' || world.phase === 'won');
  }

  // ---- Nutcrackers -------------------------------------------------------------

  private drawPlayer(world: World, player: Player, s: PlayerSprites) {
    const { body, shadow, item, label } = s;
    if (Math.abs(player.facing.x) > .2) s.facing = player.facing.x < 0 ? -1 : 1;
    const moving = Math.hypot(player.vx, player.vy) > .6;
    const pose = playerPose(player, moving);
    const skin = SKINS[player.id]!;

    body.setPosition(player.x, player.y).setFlipX(s.facing < 0).setDepth(standing(player.y)).setAngle(0);
    if (this.cheering) {
      body.play(skin.joy, true);
    } else if (pose.kind === 'push') {
      if (pose.moving) body.play(skin.push, true); else body.stop().setTexture(skin.push, 0);
    } else if (pose.kind === 'walk') {
      body.play(skin.walk, true);
    } else if (pose.kind === 'idle') {
      body.stop().setTexture(skin.idle);
      if (pose.kind === 'idle' && pose.wobble) body.setAngle(Math.sin(this.scene.time.now / 50) * 8);
    } else {
      body.stop().setTexture(skin.actions, pose.frame);
      if (pose.bob) body.y -= Math.abs(Math.sin(this.scene.time.now / 70)) * 6;
    }
    shadow.setPosition(player.x, player.y).setDepth(standing(player.y) - 1);
    this.placeCrown(s);

    const held = orderById(world, player.carry);
    item.setVisible(Boolean(held));
    if (held) {
      item.setTexture(held.stage === 'parts' ? 'parts' : held.stage === 'gift' ? 'gift' : toyKey(held.toy))
        .setPosition(player.x, player.y - CARRY_HEIGHT + Math.sin(this.scene.time.now / 160) * 3)
        .setDepth(standing(player.y) + 1);
    }
    label?.setPosition(player.x, player.y - CARRY_HEIGHT - (held ? 40 : 0)).setDepth(DEPTH.popup - 1);
  }

  /** The trophy crown follows the top of the head in every frame, turned and tilted with the body. */
  private placeCrown({ body, crown }: PlayerSprites) {
    const top = this.looks().crown ? this.headTops.get(`${body.texture.key}:${body.frame.name}`) : undefined;
    crown.setVisible(Boolean(top) && body.visible);
    if (!top) return;
    const side = body.flipX ? -1 : 1;
    const local = new Phaser.Math.Vector2((top.x - FRAME_SIZE / 2) * side * SCALE, (top.y + CROWN_DROP - FRAME_SIZE * .95) * SCALE)
      .rotate(body.rotation);
    crown.setPosition(body.x + local.x, body.y + local.y).setRotation(body.rotation).setFlipX(body.flipX).setDepth(body.depth + .5);
  }

  cheer(on: boolean) {
    this.cheering = on;
  }

  // ---- Mice ------------------------------------------------------------------

  private createMouse(mouse: Mouse) {
    const parts: MouseSprites = {
      shadow: this.scene.add.ellipse(0, 0, 54, 16, 0x000000, .28),
      body: this.scene.add.sprite(0, 0, mouse.role).setOrigin(.5, .9).setScale(SCALE),
      loot: this.scene.add.image(0, -95, 'gift').setScale(.45).setVisible(false),
    };
    this.mouseParts.set(mouse.id, parts);
    const container = this.scene.add.container(mouse.x, mouse.y, [parts.shadow, parts.body, parts.loot]);
    container.once(Phaser.GameObjects.Events.DESTROY, () => this.mouseParts.delete(mouse.id));
    return container;
  }

  private updateMouse(container: Phaser.GameObjects.Container, mouse: Mouse) {
    const parts = this.mouseParts.get(mouse.id)!;
    const { body, loot } = parts;
    container.setPosition(mouse.x, mouse.y).setDepth(standing(mouse.y));
    body.setFlipX(mouse.facing < 0).setAngle(0);
    const stunFrame = mouse.role === 'thief' ? FRAME.thief.stun : FRAME.saboteur.stun;
    switch (mouse.state) {
      case 'emerge': {
        const out = 1 - mouse.timer / EMERGE_TICKS;
        body.stop().setFrame(0);
        container.setAlpha(out).setScale(.6 + .4 * out);
        return;
      }
      case 'stun':
        body.stop().setFrame(stunFrame);
        break;
      case 'slip':
        body.stop().setFrame(stunFrame).setAngle(Math.sin(this.scene.time.now / 40) * 25);
        break;
      case 'work':
        body.play('saboteur-step', true);
        body.x = Math.sin(this.scene.time.now / 60) * 3;
        break;
      default:
        if (mouse.carrying !== null) body.stop().setFrame(FRAME.thief.carry);
        else body.play(mouse.role === 'thief' ? 'thief-run' : 'saboteur-step', true);
    }
    container.setAlpha(1).setScale(1);
    if (mouse.state !== 'work') body.x = 0;
    const stolen = orderById(this.world, mouse.carrying);
    loot.setVisible(Boolean(stolen));
    if (stolen) loot.setTexture(toyKey(stolen.toy));
  }

  // ---- The Mouse King ----------------------------------------------------------

  private drawKing(king: King, leaving: boolean) {
    const g = this.telegraph.clear();
    const visible = king.phase !== 'away';
    this.king.setVisible(visible);
    this.kingShadow.setVisible(visible);
    this.dizzy.emitting = visible && king.phase === 'stunned';
    if (!visible) return;

    const now = this.scene.time.now;
    this.king.setPosition(king.x, king.y).setFlipX(king.facing < 0).setDepth(standing(king.y)).setAngle(0).setAlpha(1).setOrigin(.5, .95);
    this.kingShadow.setPosition(king.x, king.y).setDepth(standing(king.y) - 1);
    switch (king.phase) {
      case 'enter':
        this.king.stop().setTexture('king', FRAME.king.walkA).setAlpha(Math.min(1, .2 + 1 - king.timer / TIMING.enter));
        break;
      case 'stalk': case 'hunt': case 'recover':
        this.king.play('king-walk', true);
        break;
      case 'lever':
        this.king.stop().setTexture('king', FRAME.king.lever);
        break;
      case 'aim': {
        // Wind-up: sword raised, he shakes in place while a red lane shows where he will run.
        this.king.stop().setTexture('king-windup').setX(king.x + Math.sin(now / 25) * 4);
        const pulse = .25 + .2 * Math.sin(now / 80);
        g.lineStyle(70, 0xff3030, pulse).lineBetween(king.dashFrom.x, king.dashFrom.y, king.dashTo.x, king.dashTo.y);
        g.fillStyle(0xff3030, pulse + .15).fillCircle(king.dashTo.x, king.dashTo.y, 40);
        break;
      }
      case 'charge':
        this.king.stop().setTexture('king-lunge').setOrigin(king.facing < 0 ? 1 - LUNGE_FEET : LUNGE_FEET, .95);
        break;
      case 'stunned':
        this.king.stop().setTexture('king', FRAME.king.stun);
        this.dizzy.setPosition(king.x, king.y - 250);
        break;
      case 'defeated': {
        this.king.stop().setTexture('king', FRAME.king.stun).setAlpha(.85);
        if (!leaving) break;
        // When the celebration starts he vanishes in a puff, so he does not lie in the middle of it.
        if (this.kingLeftAt === null) {
          this.kingLeftAt = now;
          this.dizzy.explode(24, king.x, king.y - 120);
        }
        const fade = Math.max(0, 1 - (now - this.kingLeftAt) / KING_FADE_MS);
        this.king.setAlpha(.85 * fade).setScale(SCALE * (.6 + .4 * fade));
        this.kingShadow.setAlpha(fade);
        break;
      }
    }
  }
}
