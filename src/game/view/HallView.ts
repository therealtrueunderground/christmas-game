// The workshop itself: the painted hall, what is seen through its windows, the drive and the toys on the line.
import Phaser from 'phaser';
import { CLIENT_SPOT, DRIVE, DRIVE_FOOT, LEVER, OPEN_WINDOW, STATIONS, WORLD } from '../../config/hall';
import type { Weather } from '../../config/modes';
import { beltPoint, mood } from '../../sim/factory';
import type { ClientId, Loot, Order, World } from '../../sim/types';
import { COOLED_TICKS } from '../../sim/world';
import { clientKey, FRAME, toyKey } from '../assets';
import { DEPTH, Pool, standing } from './layers';

/** Tall things painted on hall_bg. A cropped copy is drawn again at their base so characters can walk behind them. */
const OCCLUDERS = [
  { x: 180, y: 740, w: 285, h: 350, base: 1120 }, // tree
  { x: 1028, y: 925, w: 292, h: 238, base: 1150 }, // boiler
  { x: 1558, y: 672, w: 268, h: 140, base: 806 }, // upper shelf
  { x: 1562, y: 830, w: 266, h: 146, base: 969 }, // lower shelf
  { x: 1545, y: 1005, w: 180, h: 160, base: 1156 }, // throne
  { x: 305, y: 425, w: 280, h: 220, base: 638 }, // workbench
  { x: 1350, y: 455, w: 285, h: 195, base: 644 }, // packing table
  { x: 118, y: 515, w: 178, h: 135, base: 644 }, // parts crate
] as const;

/** Where a toy sits on the packing table and on the workbench (measured on the picture). */
const ON_TABLE = { x: 1440, y: 560 };
const ON_BENCH = { x: 445, y: 540 };

/** A toy lying on the floor is drawn larger and bobs a little so it reads as "pick me up". */
const ON_FLOOR_SCALE = .85;
const bob = (now: number) => Math.sin(now / 150) * 4;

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

  constructor(private readonly scene: Phaser.Scene, world: World) {
    const weather = world.stage.weather;
    this.outside = scene.add.image(WORLD.width / 2, 260, VIEW_FOR[weather]).setScale(1.25).setDepth(DEPTH.outside).setScrollFactor(1, .6);
    this.addSnowfall(weather);
    this.client = scene.add.sprite(CLIENT_SPOT.x, CLIENT_SPOT.y + 60, clientKey('girl'), FRAME.client.wait)
      .setOrigin(.5, 1).setDepth(DEPTH.behindGlass).setVisible(false);
    scene.add.image(0, 0, 'hall').setOrigin(0).setDepth(DEPTH.hall);
    for (const o of OCCLUDERS) scene.add.image(0, 0, 'hall').setOrigin(0).setCrop(o.x, o.y, o.w, o.h).setDepth(standing(o.base));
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
      (image, order) => this.placeToy(image, order),
    );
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

  /** Warm light on the floor under the lamps; at night the shanyrak's shadow shows in the middle of the hall. */
  private addLights(weather: Weather) {
    const pool = (x: number, y: number, scale: number, alpha: number) =>
      this.scene.add.image(x, y, 'light-pool').setScale(scale).setAlpha(alpha).setBlendMode(Phaser.BlendModes.ADD).setDepth(DEPTH.floorLight);
    pool(215, 520, .7, .35);
    pool(STATIONS.window.x, 520, .6, .3);
    pool(STATIONS.workbench.x, 700, .6, .2);
    pool(STATIONS.packTable.x, 700, .6, .2);
    if (weather !== 'dusk') {
      this.scene.add.image(960, 760, 'shanyrak').setScale(.9).setAlpha(.32)
        .setBlendMode(Phaser.BlendModes.ADD).setDepth(DEPTH.floorLight);
    }
  }

  private placeToy(image: Phaser.GameObjects.Image, order: Order) {
    const visible = order.stage === 'belt' || order.stage === 'bench' || order.stage === 'table' || order.stage === 'packing' || order.stage === 'floor';
    image.setVisible(visible);
    if (!visible) return;
    const spot = order.stage === 'belt' ? beltPoint(order.travel)
      : order.stage === 'bench' ? ON_BENCH
      : order.stage === 'floor' && order.at ? order.at
      : ON_TABLE;
    image.setTexture(order.stage === 'bench' ? 'parts' : toyKey(order.toy));
    image.setPosition(spot.x, spot.y + (order.stage === 'floor' ? bob(this.scene.time.now) : 0));
    image.setScale(order.stage === 'belt' ? .6 : order.stage === 'floor' ? ON_FLOOR_SCALE : .55);
    image.setDepth(order.stage === 'belt' ? DEPTH.floorDecal + 5 : standing(spot.y) + 40);
  }

  /** Shows the client who just got a gift, smiling, for a moment. */
  celebrate(client: ClientId) {
    this.happy = { client, until: this.scene.time.now + 1400 };
  }

  setOutside(key: string) {
    this.outside.setTexture(key);
  }

  sync(world: World) {
    const now = this.scene.time.now;
    this.toys.sync(world.orders);
    this.loot.sync(world.loot);

    // The client at the issue window: whoever has waited longest, or the one just served.
    if (this.happy && now > this.happy.until) this.happy = null;
    const waiting = [...world.orders].sort((a, b) => a.deadline - b.deadline)[0];
    if (this.happy) {
      this.client.setVisible(true).setTexture(clientKey(this.happy.client), FRAME.client.happy).clearTint().setX(CLIENT_SPOT.x);
    } else if (waiting) {
      const feeling = mood(waiting, world.tick);
      this.client.setVisible(true).setTexture(clientKey(waiting.client), FRAME.client.wait)
        .setX(CLIENT_SPOT.x + (feeling === 'angry' ? Math.sin(now / 40) * 3 : 0));
      if (feeling === 'angry') this.client.setTint(0xff9a8a); else this.client.clearTint();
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
