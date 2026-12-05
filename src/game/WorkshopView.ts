import type Phaser from 'phaser';
import { FIELD, PACK, SNOW, MAX_CHARGE, TICK_MS, shot, type Point, type World, type WorldEvent } from '../sim/world';
import { FactoryView } from './FactoryView';
import { BELT, BENCH, DEN, FLOOR, MOTOR, RAILS, TREE } from '../sim/layout';
import { SnowEffects } from './SnowEffects';
import { frameIndex, images, type ImageId } from './assets/manifest';
import { DEN_WARNING_TICKS, driveProtected, DRIVE_FROST_TICKS } from '../sim/raids';
import { mouseAppearance } from './mouseAppearance';
import { paintPose } from './assets/designerPoses';

function placed(scene: Phaser.Scene, id: ImageId, x: number, y: number, frame?: string) {
  return scene.add.image(x, y, id, frame === undefined ? undefined : frameIndex(id, frame)).setOrigin(...images[id].origin).setDepth(y);
}

export class WorkshopView {
  private readonly weather: Phaser.GameObjects.Graphics;
  private readonly belt: Phaser.GameObjects.Graphics;
  private readonly ground: Phaser.GameObjects.Graphics;
  private readonly snow: Phaser.GameObjects.Graphics;
  private readonly line: Phaser.GameObjects.Graphics;
  private readonly heat: Phaser.GameObjects.Graphics;
  private readonly denSignal: Phaser.GameObjects.Graphics;
  private readonly lights: Phaser.GameObjects.Graphics;
  private readonly motor: Phaser.GameObjects.Image;
  private readonly factory: FactoryView;
  private readonly mice: Phaser.GameObjects.Image[];
  private readonly effects: SnowEffects;
  private readonly driftBirth = new Map<number, number>();
  private last: Point;
  private walked = 0;
  private direction = 1;
  readonly actor: Phaser.GameObjects.Image;

  constructor(private readonly scene: Phaser.Scene, world: World, private readonly reduced = matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const background = placed(scene, 'workshop-floor', 0, 0).setDepth(-30);
    if (background.texture.getSourceImage() instanceof HTMLImageElement) {
      // The painted floor has props at different coordinates from the round's colliders.
      background.setCrop(0, 0, FIELD.width, FLOOR.top);
      const floorHeight = FIELD.height - FLOOR.top;
      scene.add.rectangle(0, FLOOR.top, FIELD.width, floorHeight, 0x57404a).setOrigin(0).setDepth(-30);
      if (scene.textures.exists('env_floor_wood')) {
        scene.add.tileSprite(0, FLOOR.top, FIELD.width, floorHeight, 'env_floor_wood').setOrigin(0).setDepth(-29).setTileScale(.72);
        scene.add.rectangle(0, FLOOR.top, FIELD.width, floorHeight, 0x362c48, .53).setOrigin(0).setDepth(-28);
      }
    } else scene.add.rectangle(0, 0, FIELD.width, FLOOR.top, 0x243a55).setOrigin(0).setDepth(-29);
    this.weather = scene.add.graphics().setDepth(-28);
    placed(scene, 'windows-frame', 0, 0).setDepth(-27);
    this.belt = scene.add.graphics().setDepth(-5);
    const floor = scene.add.graphics().setDepth(-10);
    floor.lineStyle(3, 0xcbe3e0, .57).strokeCircle(SNOW.x, SNOW.y, SNOW.radius);
    floor.fillStyle(0x9ebdc2, .62).fillCircle(SNOW.x, SNOW.y, SNOW.radius);
    floor.fillStyle(0xdcece4, .8).fillEllipse(SNOW.x - 8, SNOW.y - 12, SNOW.radius * 1.91, SNOW.radius * 1.7);
    for (let i = 0; i < 31; i++) {
      const a = i * 2.4, r = 36 + i % 8 * 14;
      floor.fillStyle(0xf4f7e9, .45).fillEllipse(SNOW.x + Math.cos(a) * r, SNOW.y + Math.sin(a) * r, 3 + i % 5, 3);
    }
    this.ground = scene.add.graphics().setDepth(-3);
    this.line = scene.add.graphics().setDepth(-2);
    const treeGlow = scene.add.graphics().setDepth(TREE.y - 2);
    for (let i = 0; i < 5; i++) treeGlow.fillStyle(0xf2c782, .035).fillCircle(TREE.x, TREE.y - 125, 128 - i * 15);
    placed(scene, 'christmas-tree', TREE.x, TREE.y);
    this.lights = scene.add.graphics().setDepth(TREE.y + .1);
    placed(scene, 'stations', SNOW.x + 50, SNOW.y - 65, 'snow-pile');
    placed(scene, 'stations', BENCH.x, BENCH.y, 'workbench').setScale(1.08);
    this.motor = placed(scene, 'stations', MOTOR.x, MOTOR.y, 'motor-overheated').setScale(1.05);
    this.heat = scene.add.graphics().setDepth(MOTOR.y + 1);
    placed(scene, 'stations', DEN.x, DEN.y, 'mouse-hole');
    this.denSignal = scene.add.graphics().setDepth(DEN.y + 1);
    placed(scene, 'stations', PACK.x, PACK.y, 'packing-table');
    this.factory = new FactoryView(scene, reduced);
    this.mice = world.mice.map((p, i) => placed(scene, 'mice', p.x, p.y, i ? 'saboteur' : 'thief'));
    this.actor = placed(scene, 'nutcracker', world.player.x, world.player.y, 'idle');
    this.snow = scene.add.graphics();
    this.effects = new SnowEffects(scene, reduced);
    this.last = world.player;
    this.paintWeather(0);
    this.draw(world, null, 0, 0);
  }

  draw(world: World, aim: Point | null, time: number, delta: number, weather: 'calm' | 'wind' | 'blizzard' = 'calm', fever = 1) {
    const p = world.player;
    const moved = Math.hypot(p.x - this.last.x, p.y - this.last.y);
    this.walked += moved;
    const look = world.charge && aim ? aim.x - p.x : p.x - this.last.x;
    if (Math.abs(look) > .5) this.direction = Math.sign(look);
    this.last = p;
    const phase = Math.floor(this.walked / 13);
    const frame = world.throwTicks ? (world.throwTicks > 7 ? 'throw-1' : 'throw-2') : world.charge ? `roll-${1 + phase % 2}` : moved ? `walk-${1 + phase % 3}` : 'idle';
    const clip = world.throwTicks ? 'nut_throw' : world.charge ? 'nut_push' : world.rhythm ? 'nut_work' : moved ? 'nut_walk' : 'nut_idle';
    const poseTime = world.throwTicks ? (14 - world.throwTicks) * TICK_MS : world.tick * TICK_MS;
    paintPose(this.scene.textures, this.actor, 'nutcracker', frame, clip, poseTime)
      .setPosition(p.x, p.y).setDepth(p.y).setFlipX(this.direction < 0);
    world.mice.forEach((mouse, i) => {
      const art = mouse.stun ? 'stun' : mouse.slip ? 'slip' : i ? 'saboteur' : 'thief';
      const sprite = this.mice[i] ?? (this.mice[i] = placed(this.scene, 'mice', mouse.x, mouse.y, art));
      const { alpha, scale } = mouseAppearance(mouse, world.tick);
      const clip = mouse.stun ? i ? 'saboteur_stun' : 'mouse_stun' : mouse.slip ? '' : i ? 'saboteur_run'
        : world.raid?.mode === 'escape' && world.orders.some(order => order.part.kind === 'stolen') ? 'mouse_carry' : 'mouse_run';
      paintPose(this.scene.textures, sprite, 'mice', art, clip, mouse.vx || mouse.vy ? world.tick * TICK_MS : 0, scale)
        .setVisible(alpha > 0).setAlpha(alpha).setPosition(mouse.x, mouse.y).setDepth(mouse.y).setFlipX(mouse.vx < 0)
        .setAngle(mouse.slip && !this.reduced ? (46 - mouse.slip) * 20 * (i ? -1 : 1) : 0);
    });
    this.factory.draw(world, this.direction, time, delta);
    this.paintBelt(world);
    this.paintMotor(world, time);
    this.paintDen(world);
    this.paintGround(world);
    this.line.clear();
    this.snow.clear();
    if (world.charge) {
      const r = world.charge;
      const atMax = r >= MAX_CHARGE;
      const plan = aim && shot(world, aim, r);
      const direction = plan?.heading ?? { x: this.direction, y: 0 };
      if (plan) {
        const { heading, visibleRange } = plan;
        const ink = atMax ? 0xffd47b : 0xdaf6ef;
        for (let d = r + 18; d < visibleRange; d += 18) {
          this.line.fillStyle(ink, .98 - .5 * d / visibleRange).fillCircle(p.x + d * heading.x, p.y + d * heading.y, atMax ? 4 : 3);
        }
        if (visibleRange > 8) this.line.lineStyle(2, ink, .62).strokeCircle(plan.end.x, plan.end.y, 7);
      }
      const wobble = atMax && !this.reduced ? Math.sin(time / 19) * 2 : 0;
      const squash = !this.reduced ? this.effects.squash * .29 : 0;
      const reach = Math.min(r + 12, plan?.visibleRange ?? Infinity);
      this.paintSnow(this.snow, { x: p.x + reach * direction.x + wobble, y: p.y + reach * direction.y }, r, 1 + squash, 1 - squash);
    } else if (world.ball) this.paintSnow(this.snow, world.ball.pos, world.ball.radius, 1, 1);
    this.paintWeather(this.reduced ? 0 : time, weather);
    this.lights.clear();
    if (fever > 1) for (let i = 0; i < 12; i++) {
      const row = Math.floor(i / 4), x = TREE.x + (i % 4 - 1.5) * (14 + row * 10), y = TREE.y - 132 + 29 * row + i % 4 * 4;
      const glow = this.reduced ? .8 : .73 + .25 * Math.sin(time / 180 + i * 1.7);
      this.lights.fillStyle(0xffc16c, .28 * glow).fillCircle(x, y, fever * 6);
      this.lights.fillStyle(0xfff0a5, glow).fillCircle(x, y, 3.6);
    }
    this.effects.draw(delta);
  }

  burst(event: WorldEvent) {
    this.effects.push(event);
    this.factory.event(event);
  }

  private paintBelt(world: World) {
    const g = this.belt.clear();
    for (const rail of RAILS) {
      const w = rail.right - rail.left, h = rail.bottom - rail.top;
      g.fillStyle(0x262434, .68).fillRoundedRect(rail.left + 4, rail.top + 9, w, h + 3, 8);
      g.fillStyle(0x3b4653).fillRoundedRect(rail.left, rail.top, w, h, 6);
      g.lineStyle(3, 0xbe976e).strokeRoundedRect(rail.left, rail.top, w, h, 6);
    }
    const [start, corner, end] = BELT;
    const horizontal = corner.x - start.x;
    const length = horizontal + end.y - corner.y;
    for (let i = world.motor.belt % 17; i < length; i += 17) {
      const x = i < horizontal ? start.x + i : corner.x;
      const y = i < horizontal ? start.y : corner.y + i - horizontal;
      g.fillStyle(0x9b9d92, .74);
      if (i < horizontal - 17) g.fillRoundedRect(x, y - 19, 5, 38, 2);
      else if (i > horizontal + 20) g.fillRoundedRect(x - 19, y, 38, 5, 2);
    }
    g.lineStyle(2, 0xd3baa0, .45).strokeCircle(corner.x, corner.y, 16);
  }

  private paintMotor(world: World, time: number) {
    const mode = world.motor.mode;
    const frame = mode === 'hot' ? 'motor-overheated' : mode === 'cooled' ? 'motor-cooled' : 'motor-normal';
    this.motor.setFrame(frameIndex('stations', frame));
    const g = this.heat.clear();
    if (driveProtected(world)) {
      const strength = .36 + .43 * (world.motor.frostUntil - world.tick) / DRIVE_FROST_TICKS;
      g.fillStyle(0x8de1ff, .38 * strength).fillEllipse(MOTOR.x, MOTOR.y, 118, 32);
      g.lineStyle(3, 0xd3f8ff, strength).strokeEllipse(MOTOR.x, MOTOR.y, 112, 30);
      for (let i = 0; i < 6; i++) {
        const x = MOTOR.x - 34 + i * 14, y = MOTOR.y - 20 - (i * 17 % 31);
        g.lineStyle(1.5, 0xe5fdff, strength).lineBetween(x - 4, y, x + 4, y).lineBetween(x, y - 4, x, y + 4);
      }
    }
    if (mode !== 'hot') return;
    const pulse = this.reduced ? .45 : .43 + .2 * Math.sin(time / 155);
    g.fillStyle(0xf56350, pulse * .37).fillEllipse(MOTOR.x, MOTOR.y + 1, 128, 35);
    g.lineStyle(3, 0xff826a, pulse).strokeEllipse(MOTOR.x, MOTOR.y + 1, 111, 30);
    for (let i = 0; i < 6; i++) {
      const u = this.reduced ? i / 7 : (time / 690 + i / 6) % 1;
      g.fillStyle(i % 2 ? 0x64525b : 0x453e48, (1 - u) * .61).fillCircle(MOTOR.x + 12 + Math.sin(i * 3 + u * 2) * u * 26, MOTOR.y - 49 - u * 82, 7 + u * 13);
    }
  }

  private paintDen(world: World) {
    const g = this.denSignal.clear();
    const signal = world.den.signal;
    if (!signal) return;
    const progress = (world.tick - signal.since) / DEN_WARNING_TICKS;
    const glow = this.reduced ? .8 : .5 + progress * .4;
    g.fillStyle(0xffbd71, .2 * glow).fillEllipse(DEN.x, DEN.y, 140, 42);
    g.lineStyle(3, 0xffc170, glow).strokeEllipse(DEN.x, DEN.y, 117, 34);
    g.fillStyle(0x261e28, .95).fillRoundedRect(DEN.x - 25, DEN.y - 100, 50, 28, 6);
    g.fillStyle(0xffd187, glow).fillRoundedRect(DEN.x - 17, DEN.y - 84, 34 * progress, 4, 2);
    g.fillCircle(DEN.x - 7, DEN.y - 92, 2.8).fillCircle(DEN.x + 7, DEN.y - 92, 2.8);
  }

  private paintGround(world: World) {
    const g = this.ground.clear();
    for (const ice of world.ice) {
      const alpha = Math.min(1, (ice.expires - world.tick) / 58);
      g.lineStyle(ice.width * 2, 0x81c5df, alpha * .52).lineBetween(ice.a.x, ice.a.y, ice.b.x, ice.b.y);
      g.fillStyle(0x81c5df, alpha * .52).fillCircle(ice.b.x, ice.b.y, ice.width);
      g.lineStyle(Math.max(2, ice.width * .28), 0xe1f8f9, alpha * .69).lineBetween(ice.a.x, ice.a.y - 2, ice.b.x, ice.b.y - 2);
    }
    for (const id of this.driftBirth.keys()) if (!world.drifts.some(d => d.id === id)) this.driftBirth.delete(id);
    for (const drift of world.drifts) {
      const birth = this.driftBirth.get(drift.id) ?? world.tick;
      this.driftBirth.set(drift.id, birth);
      const melt = Math.min(1, (drift.expires - world.tick) / 132);
      const impact = this.reduced ? 0 : Math.max(0, 1 - (world.tick - birth) / 11);
      const eased = Math.sin(impact * Math.PI * .76);
      this.paintSnow(g, drift, drift.radius, 1 + eased * .46, (.47 + .36 * melt) * (1 - eased * .6), .48 + .52 * melt);
      if (melt < .72) g.fillStyle(0x9fcee1, .29 * (1 - melt)).fillEllipse(drift.x, drift.y + 4, drift.radius * 2.7, drift.radius * .85);
    }
  }

  private paintWeather(time: number, weather: 'calm' | 'wind' | 'blizzard' = 'calm') {
    this.weather.clear();
    this.weather.fillStyle(0x6b7d9a, .72).fillEllipse(775, 263, 1740, 108);
    this.weather.fillStyle(0x96a9bc, .64).fillEllipse(1340, 284, 1710, 66);
    const wind = weather === 'blizzard' ? 5 : weather === 'wind' ? 2.8 : 1;
    for (let i = 0; i < (wind === 5 ? 146 : 96); i++) {
      const x = (i * 277 + time * wind * (.025 + i % 4 * .008)) % FIELD.width;
      const y = (i * 89 + time * (.033 + i % 6 * .006)) % 280;
      this.weather.fillStyle(0xe9f1ec, .26 + i % 6 * .094).fillCircle(x, y, 1 + i % 4 * .54);
    }
  }

  private paintSnow(g: Phaser.GameObjects.Graphics, p: Point, radius: number, sx: number, sy: number, alpha = 1) {
    if (g === this.snow) g.setDepth(p.y + .2);
    const w = radius * sx, h = radius * sy;
    g.fillStyle(0x302a37, .46 * alpha).fillEllipse(p.x, p.y + 1, w * 2.1, h * .63);
    g.fillStyle(0x91bec4, alpha).fillEllipse(p.x, p.y - h * .65, w * 2, h * 2);
    g.fillStyle(0xdeeee8, alpha).fillEllipse(p.x - w * .13, p.y - h * .8, w * 1.62, h * 1.62);
    g.fillStyle(0xfcfaf0, alpha).fillEllipse(p.x - w * .28, p.y - h * 1.14, w * .48, h * .48);
  }
}
