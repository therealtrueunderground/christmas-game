import type Phaser from 'phaser';
import { FIELD, PACK, SNOW, BIG_CHARGE, canPack, shot, type Point, type World, type WorldEvent } from '../sim/world';
import { frameIndex, images, type ImageId } from './assets/manifest';

function placed(scene: Phaser.Scene, id: ImageId, x: number, y: number, frame?: string) {
  return scene.add.image(x, y, id, frame === undefined ? undefined : frameIndex(id, frame)).setOrigin(...images[id].origin).setDepth(y);
}

export class WorkshopView {
  private readonly weather: Phaser.GameObjects.Graphics;
  private readonly snow: Phaser.GameObjects.Graphics;
  private readonly line: Phaser.GameObjects.Graphics;
  private readonly effects: Phaser.GameObjects.Graphics;
  private readonly gift: Phaser.GameObjects.Image;
  private readonly mice: Phaser.GameObjects.Image[];
  private readonly bursts: { event: WorldEvent; age: number }[] = [];
  private last: Point;
  private walked = 0;
  private direction = 1;
  readonly actor: Phaser.GameObjects.Image;

  constructor(scene: Phaser.Scene, world: World, private readonly reduced = matchMedia('(prefers-reduced-motion: reduce)').matches) {
    placed(scene, 'workshop-floor', 0, 0).setDepth(-30);
    scene.add.rectangle(0, 0, FIELD.width, 320, 0x243a55).setOrigin(0).setDepth(-29);
    this.weather = scene.add.graphics().setDepth(-28);
    placed(scene, 'windows-frame', 0, 0).setDepth(-27);
    scene.add.ellipse(SNOW.x, SNOW.y, SNOW.radius * 2, SNOW.radius * 1.72, 0x97b4bd, .72).setDepth(-10);
    scene.add.ellipse(SNOW.x - 9, SNOW.y - 12, SNOW.radius * 1.9, SNOW.radius * 1.49, 0xd6e9e1, .88).setDepth(-9);
    this.line = scene.add.graphics().setDepth(-4);
    const treeGlow = scene.add.graphics().setDepth(443);
    for (let i = 0; i < 6; i++) treeGlow.fillStyle(0xf2c782, .035).fillCircle(1151, 310, 128 - i * 15);
    placed(scene, 'christmas-tree', 1150, 445);
    placed(scene, 'stations', 565, 595, 'snow-pile');
    placed(scene, 'stations', 715, 513, 'workbench');
    placed(scene, 'stations', 1405, 433, 'motor-normal');
    placed(scene, 'stations', 1654, 389, 'mouse-hole');
    placed(scene, 'stations', PACK.x, PACK.y, 'packing-table');
    placed(scene, 'clients', 1610, 663, 'calm');
    placed(scene, 'toys', 726, 487, 'rabbit');
    placed(scene, 'toys', 693, 493, 'locomotive');
    this.gift = placed(scene, 'toys', PACK.x, PACK.y - 39, 'wrapped-gift').setDepth(PACK.y + 1).setVisible(false);
    this.mice = world.mice.map((p, i) => placed(scene, 'mice', p.x, p.y, i ? 'saboteur' : 'thief'));
    this.actor = placed(scene, 'nutcracker', world.player.x, world.player.y, 'idle');
    this.snow = scene.add.graphics();
    this.effects = scene.add.graphics().setDepth(FIELD.height + 2);
    this.last = world.player;
    this.paintWeather(0);
  }

  draw(world: World, aim: Point | null, time: number, delta: number) {
    const p = world.player;
    const moved = Math.hypot(p.x - this.last.x, p.y - this.last.y);
    this.walked += moved;
    const look = world.charge && aim ? aim.x - p.x : p.x - this.last.x;
    if (Math.abs(look) > .5) this.direction = Math.sign(look);
    this.last = p;
    const phase = Math.floor(this.walked / 13);
    const frame = world.throwTicks ? (world.throwTicks > 7 ? 'throw-1' : 'throw-2') : world.charge ? `roll-${1 + phase % 2}` : moved ? `walk-${1 + phase % 3}` : 'idle';
    this.actor.setPosition(p.x, p.y).setDepth(p.y).setFlipX(this.direction < 0).setFrame(frameIndex('nutcracker', frame));
    world.mice.forEach((mouse, i) => {
      this.mice[i]?.setFrame(frameIndex('mice', mouse.stun ? 'stun' : i ? 'saboteur' : 'thief'));
    });
    this.gift.setVisible(world.packed);
    this.line.clear();
    if (canPack(world)) this.line.lineStyle(3, 0xffd896, .84).strokeEllipse(PACK.x, PACK.y + 5, 155, 48);
    this.snow.clear();
    if (world.charge && aim) {
      const plan = shot(p, aim, world.charge);
      if (plan) {
        const { heading, range } = plan;
        const r = world.charge;
        for (let d = r + 21; d < range; d += 20) {
          this.line.fillStyle(r >= BIG_CHARGE ? 0xffdf9b : 0xdaf6ef, .86 - .65 * d / range).fillCircle(p.x + d * heading.x, p.y + d * heading.y, 3);
        }
        this.paintSnow({ x: p.x + (r + 12) * heading.x, y: p.y + (r + 12) * heading.y }, r);
      } else this.paintSnow(p, world.charge);
    } else if (world.charge) this.paintSnow({ x: p.x + (world.charge + 12) * this.direction, y: p.y }, world.charge);
    else if (world.ball) this.paintSnow(world.ball.pos, world.ball.radius);
    if (!this.reduced) this.paintWeather(time);
    this.paintEffects(delta);
  }

  burst(event: WorldEvent) {
    if (event.kind === 'hit' || event.kind === 'miss' || event.kind === 'pack') this.bursts.push({ event, age: 0 });
  }

  private paintWeather(time: number) {
    this.weather.clear();
    this.weather.fillStyle(0x6b7d9a, .72).fillEllipse(775, 263, 1740, 108);
    this.weather.fillStyle(0x96a9bc, .64).fillEllipse(1340, 284, 1710, 66);
    for (let i = 0; i < 96; i++) {
      const x = (i * 277 + time * (.025 + i % 4 * .008)) % FIELD.width;
      const y = (i * 89 + time * (.033 + i % 6 * .006)) % 280;
      this.weather.fillStyle(0xe9f1ec, .26 + i % 6 * .094).fillCircle(x, y, 1 + i % 4 * .54);
    }
  }

  private paintSnow(p: Point, radius: number) {
    this.snow.setDepth(p.y + .2).fillStyle(0x302a37, .46).fillEllipse(p.x, p.y + 1, radius * 2.1, radius * .63);
    this.snow.fillStyle(0x91bec4).fillCircle(p.x, p.y - radius * .65, radius);
    this.snow.fillStyle(0xdeeee8).fillCircle(p.x - radius * .13, p.y - radius * .8, radius * .81);
    this.snow.fillStyle(0xfcfaf0).fillCircle(p.x - radius * .28, p.y - radius * 1.14, radius * .24);
  }

  private paintEffects(delta: number) {
    this.effects.clear();
    for (let i = this.bursts.length - 1; i >= 0; i--) {
      const burst = this.bursts[i];
      if (!burst) continue;
      burst.age += delta;
      const duration = this.reduced ? 230 : 530;
      if (burst.age >= duration) { this.bursts.splice(i, 1); continue; }
      const u = burst.age / duration;
      const { kind, at } = burst.event;
      const color = kind === 'pack' ? 0xffd48b : 0xe8faf0;
      this.effects.lineStyle(2, color, 1 - u).strokeEllipse(at.x, at.y, 24 + (this.reduced ? 0 : u * 82), 12 + (this.reduced ? 0 : u * 41));
      if (!this.reduced) for (let dot = 0; dot < 8; dot++) {
        const a = dot * Math.PI / 4;
        this.effects.fillStyle(color, 1 - u).fillCircle(at.x + Math.cos(a) * u * 52, at.y + Math.sin(a) * u * 36 - u * 35, 2.5);
      }
    }
  }
}
