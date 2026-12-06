// The workshop itself: the painted hall, what is seen through its windows, the drive and the toys on the line.
import Phaser from 'phaser';
import { BELT_TILES, MUSIC_BOX, CLIENT_SPOT, CUTOUTS, DRIVE, DRIVE_FOOT, LEVER, OPEN_WINDOW, STATIONS, WINDOW_SASH, WINDOW_SNOW, WORLD, type CutoutId } from '../../config/hall';
import type { Weather } from '../../config/modes';
import { beltPoint, mood, PACK_BEATS, packLocked } from '../../sim/factory';
import type { ClientId, Loot, Order, World } from '../../sim/types';
import { COOLED_TICKS } from '../../sim/world';
import { angryClientKey, clientKey, cutoutKey, FRAME, toyKey } from '../assets';
import { DEPTH, Pool, standing } from './layers';
import { hitStretch, missWobble, packHop, packRing, RING_MIN, type RingTone } from './packHop';

/**
 * Where a toy sits on the packing table and on the workbench (measured on the picture). The table
 * spot is on the left of the top so the Nutcracker wrapping it does not stand in front of it.
 */
const ON_TABLE = { x: 1400, y: 560 };
const ON_BENCH = { x: 445, y: 540 };

/** A toy lying on a piece of furniture is drawn just over that piece's cut-out, which would hide it otherwise. */
function onTopOf(id: CutoutId) {
  const cut = CUTOUTS.find(c => c.id === id);
  if (!cut) throw new Error(`No cut-out called ${id}`);
  return standing(cut.base) + 1;
}
const ON_TABLE_DEPTH = onTopOf('pack_table');
const ON_BENCH_DEPTH = onTopOf('workbench');

/** A toy lying on the floor is drawn larger and bobs a little so it reads as "pick me up". */
const ON_FLOOR_SCALE = .85;
const ON_TABLE_SCALE = .55;
const bob = (now: number) => Math.sin(now / 150) * 4;

/** How the gift being wrapped looks this frame (see measurePacking). */
type PackFeel = { lift: number; squash: number; stretch: number; dx: number; beats: number; until: number; locked: boolean };

/** The gift's middle sits this far above the spot it stands on (toys are drawn from .85 of their height). */
const TOY_MIDDLE = 96 * ON_TABLE_SCALE * .35;
/** Where the hammer hits the toy on the workbench, and the gift being wrapped stands on the packing table. */
const HAMMER_HIT = { x: 452, y: 512 };
/** The wrapping steps of gift_build.png by the beats hit so far, and how long the last two steps show after the last beat. */
const WRAP_FRAME = (beats: number) => (beats >= 2 ? FRAME.giftBuild.lid : FRAME.giftBuild.toyIn);
const RIBBON_MS = 220;
const BOW_MS = 420;
const RING_COLOR: Record<RingTone, number> = { wait: 0xffffff, hit: 0xffffff, perfect: 0xffd45a, locked: 0xff7a6a };
const RING_WIDTH: Record<RingTone, number> = { wait: 3, hit: 5, perfect: 6, locked: 3 };

const VIEW_FOR: Record<Weather, string> = { dusk: 'view-dusk', night: 'view-night', blizzard: 'view-night' };

export class HallView {
  private readonly outside: Phaser.GameObjects.Image;
  private readonly client: Phaser.GameObjects.Sprite;
  private readonly drive: Phaser.GameObjects.Image;
  private readonly lever: Phaser.GameObjects.Image;
  private readonly heat: Phaser.GameObjects.Graphics;
  private readonly fog: Phaser.GameObjects.TileSprite | null;
  private readonly toys: Pool<Order, Phaser.GameObjects.Image>;
  private readonly loot: Pool<Loot, Phaser.GameObjects.Image>;
  private happy: { client: ClientId; until: number } | null = null;
  private readonly packing = new Map<number, PackFeel>();
  /** When each gift being wrapped last moved on a beat, to stretch it on the hit. */
  private readonly lastHits = new Map<number, { beats: number; tick: number }>();
  private readonly belts: { tile: Phaser.GameObjects.TileSprite; flow: { x: number; y: number } }[];
  private readonly hammer: Phaser.GameObjects.Sprite;
  private readonly musicBox: Phaser.GameObjects.Sprite;
  private readonly spark: Phaser.GameObjects.Sprite;
  private readonly rhythm: Phaser.GameObjects.Graphics;

  constructor(private readonly scene: Phaser.Scene, world: World) {
    const weather = world.stage.weather;
    this.outside = scene.add.image(WORLD.width / 2, 260, VIEW_FOR[weather]).setScale(1.25).setDepth(DEPTH.outside).setScrollFactor(1, .6);
    this.addSnowfall(weather);
    this.client = scene.add.sprite(CLIENT_SPOT.x, CLIENT_SPOT.y + 60, clientKey('girl'), FRAME.client.wait)
      .setOrigin(.5, 1).setDepth(DEPTH.behindGlass).setVisible(false);
    scene.add.image(0, 0, 'hall').setOrigin(0).setDepth(DEPTH.hall);
    // The open sash sways in the draught (harder in a blizzard); the snow on the sill stays in front of it.
    scene.add.sprite(WINDOW_SASH.x, WINDOW_SASH.y, 'window-sash').setOrigin(0).setDepth(DEPTH.hall + 1)
      .play(weather === 'blizzard' ? 'window-sash-gale' : 'window-sash');
    scene.add.image(WINDOW_SNOW.x, WINDOW_SNOW.y, 'window-snow').setOrigin(0).setDepth(DEPTH.hall + 2);
    // Furniture cut out of the hall, so characters walking behind it are hidden only by the furniture.
    for (const cut of CUTOUTS) scene.add.image(cut.left, cut.top, cutoutKey(cut.id)).setOrigin(0).setDepth(standing(cut.base));
    this.addLights(weather);

    this.drive = scene.add.image(DRIVE.x, DRIVE_FOOT.y + 18, 'drive-running').setOrigin(.5, 1).setDepth(standing(DRIVE_FOOT.y));
    this.lever = scene.add.image(LEVER.x, LEVER.y, 'lever').setOrigin(.5, 1).setDepth(standing(LEVER.y));
    this.heat = scene.add.graphics().setDepth(standing(DRIVE_FOOT.y) + 1);
    this.fog = weather === 'blizzard'
      ? scene.add.tileSprite(0, 0, scene.scale.width, scene.scale.height, 'fog').setOrigin(0).setScrollFactor(0)
        .setBlendMode(Phaser.BlendModes.ADD).setAlpha(.28).setDepth(DEPTH.overlay)
      : null;
    // The blizzard covers the whole screen, whatever its shape (see viewFor).
    if (this.fog) {
      const fog = this.fog;
      const fit = (size: Phaser.Structs.Size) => fog.setSize(size.width, size.height);
      scene.scale.on(Phaser.Scale.Events.RESIZE, fit);
      scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => scene.scale.off(Phaser.Scale.Events.RESIZE, fit));
    }

    this.toys = new Pool(
      order => scene.add.image(0, 0, toyKey(order.toy)).setOrigin(.5, .85),
      (image, order) => this.placeToy(image, order, this.packing.get(order.id)),
    );
    this.musicBox = scene.add.sprite(MUSIC_BOX.x, MUSIC_BOX.y, 'music-box').setOrigin(.5, 1).setDepth(standing(MUSIC_BOX.y));
    // The belt surface runs with the toys and stops with them when the drive overheats.
    this.belts = BELT_TILES.map(belt => ({
      tile: scene.add.tileSprite(belt.x, belt.y, belt.width, belt.height, belt.key).setOrigin(0).setDepth(DEPTH.floorDecal),
      flow: belt.flow,
    }));
    // A hammer knocks the toy together on the workbench; sparks fly when it lands. The player stands in front
    // of the bench while hammering, so these are drawn over the characters to stay in sight.
    this.hammer = scene.add.sprite(HAMMER_HIT.x, HAMMER_HIT.y, 'hammer').setOrigin(56 / 72, 52 / 72).setDepth(DEPTH.lamplight - 2).setVisible(false);
    this.spark = scene.add.sprite(HAMMER_HIT.x, HAMMER_HIT.y, 'hammer-spark').setDepth(DEPTH.lamplight - 1).setVisible(false);
    this.hammer.on(Phaser.Animations.Events.ANIMATION_UPDATE, (_: unknown, frame: Phaser.Animations.AnimationFrame) => {
      if (frame.index - 1 === FRAME.hammerImpact) this.spark.setVisible(true).play('hammer-spark');
    });
    // The ring and dots that show the packing rhythm.
    this.rhythm = scene.add.graphics().setDepth(DEPTH.lamplight + 1);
    // Toys the mice drop when the King falls, waiting on the floor to be picked up.
    this.loot = new Pool(
      item => scene.add.image(item.x, item.y, toyKey(item.toy)).setOrigin(.5, .85).setScale(ON_FLOOR_SCALE).setDepth(standing(item.y) + 40),
      (image, item) => image.setY(item.y + bob(scene.time.now + item.id * 90)),
    );
  }

  /** The night sky behind the glass, with snow falling past the windows (a lot more in a blizzard). */
  private addSnowfall(weather: Weather) {
    const blizzard = weather === 'blizzard';
    this.scene.add.particles(0, 0, 'snowflake', {
      x: { min: 300, max: 1880 }, y: { min: 40, max: 80 },
      lifespan: blizzard ? 2200 : 6000,
      speedY: blizzard ? { min: 120, max: 200 } : { min: 30, max: 70 },
      speedX: blizzard ? { min: 160, max: 320 } : { min: -15, max: 15 },
      scale: { min: .25, max: .6 }, alpha: { min: .5, max: 1 },
      frequency: blizzard ? 12 : 70,
    }).setDepth(DEPTH.outside + 1);
    // A few flakes blow in through the open window onto the heap.
    this.scene.add.particles(OPEN_WINDOW.x, OPEN_WINDOW.y + 60, 'snowflake', {
      x: { min: -60, max: 60 }, lifespan: 2600, speedY: { min: 40, max: 80 }, speedX: { min: -20, max: 20 },
      scale: { min: .2, max: .45 }, alpha: { start: 1, end: 0 }, frequency: blizzard ? 60 : 220,
    }).setDepth(standing(560));
  }

  /**
   * Warm light under the lamps falls on everything there, furniture cut-outs and characters too, so
   * it is drawn over them. At night the shanyrak's shadow shows on the floor in the middle of the hall.
   */
  private addLights(weather: Weather) {
    const pool = (x: number, y: number, scale: number, alpha: number) =>
      this.scene.add.image(x, y, 'light-pool').setScale(scale).setAlpha(alpha).setBlendMode(Phaser.BlendModes.ADD).setDepth(DEPTH.lamplight);
    pool(215, 520, .7, .35);
    pool(STATIONS.window.x, 520, .6, .3);
    pool(STATIONS.workbench.x, 700, .6, .2);
    pool(STATIONS.packTable.x, 700, .6, .2);
    if (weather !== 'dusk') {
      this.scene.add.image(960, 760, 'shanyrak').setScale(.9).setAlpha(.32)
        .setBlendMode(Phaser.BlendModes.ADD).setDepth(DEPTH.floorLight);
    }
  }

  private placeToy(image: Phaser.GameObjects.Image, order: Order, feel?: PackFeel) {
    const visible = order.stage === 'belt' || order.stage === 'bench' || order.stage === 'table' || order.stage === 'packing' || order.stage === 'floor';
    image.setVisible(visible);
    if (!visible) return;
    const spot = order.stage === 'belt' ? beltPoint(order.travel)
      : order.stage === 'bench' ? ON_BENCH
      : order.stage === 'floor' && order.at ? order.at
      : ON_TABLE;
    // While it is being wrapped the toy becomes the artist's gift in the making: in its box, then under the lid.
    if (order.stage === 'packing') image.setTexture('gift-build', WRAP_FRAME(feel?.beats ?? 1)).setOrigin(.5, .95);
    else image.setTexture(order.stage === 'bench' ? 'parts' : toyKey(order.toy)).setOrigin(.5, .85);
    const offsetY = order.stage === 'floor' ? bob(this.scene.time.now) : -(feel?.lift ?? 0);
    image.setPosition(spot.x + (feel?.dx ?? 0), spot.y + offsetY);
    const scale = order.stage === 'belt' ? .6 : order.stage === 'floor' ? ON_FLOOR_SCALE : order.stage === 'packing' ? 1 : ON_TABLE_SCALE;
    this.squashed(image, scale, feel);
    image.setDepth(order.stage === 'belt' ? DEPTH.floorDecal + 5
      : order.stage === 'floor' ? standing(spot.y) + 40
      : order.stage === 'bench' ? ON_BENCH_DEPTH
      : ON_TABLE_DEPTH);
  }

  private squashed(image: Phaser.GameObjects.Image, scale: number, feel?: PackFeel) {
    const squash = feel?.squash ?? 0;
    const stretch = feel?.stretch ?? 0;
    image.setScale(scale * (1 + squash - stretch * .5), scale * (1 - squash + stretch));
  }

  /** The last beat: the gift gets its ribbon, then its bow, before the player picks it up. */
  wrapped() {
    const gift = this.scene.add.image(ON_TABLE.x, ON_TABLE.y, 'gift-build', FRAME.giftBuild.ribbon).setOrigin(.5, .95).setDepth(ON_TABLE_DEPTH);
    this.scene.time.delayedCall(RIBBON_MS, () => gift.setFrame(FRAME.giftBuild.bow));
    this.scene.time.delayedCall(RIBBON_MS + BOW_MS, () => gift.destroy());
  }

  /** Shows the client who just got a gift, smiling, for a moment. */
  celebrate(client: ClientId) {
    this.happy = { client, until: this.scene.time.now + 1400 };
  }

  setOutside(key: string) {
    this.outside.setTexture(key);
  }

  /**
   * How the gift being wrapped moves: it hops on each beat the player has to hit (packHop), stretches
   * on a hit and shakes after an off-beat press. All of it is timed by simulation ticks, so it stays
   * in step through pause and hit-stop.
   */
  private measurePacking(world: World) {
    this.packing.clear();
    for (const player of world.players) {
      const work = player.work;
      if (work?.kind !== 'pack') continue;
      const beat = PACK_BEATS[work.beats];
      if (beat === undefined) continue;
      const elapsed = world.tick - work.start;
      let hop = packHop(beat - elapsed);
      // A press on the beat moves on to the next beat at once; let the hop that was just hit land.
      const previous = PACK_BEATS[work.beats - 1];
      if (work.beats > 1 && previous !== undefined && !hop.lift && !hop.squash) hop = packHop(previous - elapsed);
      const last = this.lastHits.get(work.orderId);
      if (!last || last.beats !== work.beats) this.lastHits.set(work.orderId, { beats: work.beats, tick: world.tick });
      const hitAt = this.lastHits.get(work.orderId)?.tick ?? world.tick;
      this.packing.set(work.orderId, {
        ...hop,
        stretch: work.beats > 1 ? hitStretch(world.tick - hitAt) : 0,
        dx: work.missAt === null ? 0 : missWobble(world.tick - work.missAt),
        beats: work.beats,
        until: beat - elapsed,
        locked: packLocked(work, world.tick),
      });
    }
    for (const id of this.lastHits.keys()) if (!this.packing.has(id)) this.lastHits.delete(id);
  }

  /** The ring closing on the gift toward the next beat, and a dot for each beat already hit. */
  private drawRhythm() {
    const g = this.rhythm.clear();
    for (const feel of this.packing.values()) {
      const x = ON_TABLE.x + feel.dx;
      const y = ON_TABLE.y - TOY_MIDDLE;
      const ring = packRing(feel.until, feel.locked);
      if (ring) {
        for (let i = 0; i < 12; i++) {
          const angle = i / 12 * Math.PI * 2;
          g.fillStyle(0xffffff, .8 * ring.alpha).fillCircle(x + Math.cos(angle) * RING_MIN, y + Math.sin(angle) * RING_MIN, 2.5);
        }
        g.lineStyle(RING_WIDTH[ring.tone] + 4, 0x2a1622, .5 * ring.alpha).strokeCircle(x, y, ring.radius);
        g.lineStyle(RING_WIDTH[ring.tone], RING_COLOR[ring.tone], ring.alpha).strokeCircle(x, y, ring.radius);
      }
      for (let i = 0; i < PACK_BEATS.length; i++) {
        const dotX = ON_TABLE.x + (i - 1) * 18;
        const dotY = ON_TABLE.y + 16;
        g.fillStyle(0x2a1622, .7).fillCircle(dotX, dotY, 7);
        if (i < feel.beats) g.fillStyle(0xffd45a, 1).fillCircle(dotX, dotY, 5);
        else g.lineStyle(2, 0xffffff, .8).strokeCircle(dotX, dotY, 4);
      }
    }
  }

  sync(world: World) {
    const now = this.scene.time.now;
    this.measurePacking(world);
    this.toys.sync(world.orders);
    this.syncStations(world);
    this.drawRhythm();
    this.loot.sync(world.loot);

    // The client at the issue window: whoever has waited longest, or the one just served.
    if (this.happy && now > this.happy.until) this.happy = null;
    const waiting = [...world.orders].sort((a, b) => a.deadline - b.deadline)[0];
    if (this.happy) {
      this.client.setVisible(true).setTexture(clientKey(this.happy.client), FRAME.client.happy).clearTint().setX(CLIENT_SPOT.x);
    } else if (waiting) {
      // An angry customer frowns (the artist's angry picture) and fidgets.
      const angry = mood(waiting, world.tick) === 'angry';
      if (angry) this.client.setTexture(angryClientKey(waiting.client)); else this.client.setTexture(clientKey(waiting.client), FRAME.client.wait);
      this.client.setVisible(true).clearTint().setX(CLIENT_SPOT.x + (angry ? Math.sin(now / 40) * 3 : 0));
    } else {
      this.client.setVisible(false);
    }

    const drive = world.drive;
    this.drive.setTexture(`drive-${drive.mode}`);
    this.drive.setX(DRIVE.x + (drive.mode === 'hot' ? Math.sin(now / 30) * 2 : 0));
    this.drawHeat(world);
    const pulling = world.king.phase === 'lever';
    this.lever.setFlipX(pulling || drive.mode === 'hot');
    this.fog?.setTilePosition(now * .03, now * .005);
  }

  /** The figures on the music box turn while one of its tunes plays. */
  spinMusicBox(on: boolean) {
    if (on && !this.musicBox.anims.isPlaying) this.musicBox.play('music-box');
    if (!on && this.musicBox.anims.isPlaying) this.musicBox.stop();
  }

  private syncStations(world: World) {
    for (const { tile, flow } of this.belts) tile.setTilePosition(-world.drive.belt * flow.x, -world.drive.belt * flow.y);
    const hammering = world.players.some(player => player.work?.kind === 'assemble');
    if (hammering && !this.hammer.visible) this.hammer.setVisible(true).play('hammer');
    if (!hammering && this.hammer.visible) this.hammer.stop().setVisible(false);
  }

  /** A small thermometer over the drive: green while cool, red and blinking when it overheats, blue after a snowball. */
  private drawHeat(world: World) {
    const g = this.heat.clear();
    const { mode, heat, cooledFor } = world.drive;
    const x = DRIVE.x - 60, y = DRIVE.y - 118, w = 120, h = 12;
    g.fillStyle(0x1b1424, .85).fillRoundedRect(x - 3, y - 3, w + 6, h + 6, 5);
    if (mode === 'cooled') {
      g.fillStyle(0x7fd6ff).fillRoundedRect(x, y, Math.max(h, w * cooledFor / COOLED_TICKS), h, 4);
      return;
    }
    const blink = mode === 'hot' && Math.floor(this.scene.time.now / 200) % 2 === 0;
    const color = mode === 'hot' ? (blink ? 0xffffff : 0xff3b2f) : heat > .7 ? 0xff8a2a : heat > .4 ? 0xf2c14e : 0x7bd36a;
    g.fillStyle(color).fillRoundedRect(x, y, Math.max(h, w * heat), h, 4);
  }
}
