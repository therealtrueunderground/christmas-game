import type Phaser from 'phaser';
import { paintPose } from './assets/designerPoses';
import { BEATS, RHYTHM_TICKS, beltPoint, isGold, mood, nextAction, partFrame, patience, type ItemFrame } from '../sim/factory';
import { BENCH, CRATES, MOTOR, PACK, UNLOAD, WINDOWS } from '../sim/layout';
import { FIELD, type World, type WorldEvent } from '../sim/world';
import { type Point } from '../sim/geometry';
import { frameIndex, images } from './assets/manifest';

type Art = Phaser.GameObjects.Image;
type Recipient = { slot: 0 | 1; orderId: number };
type Flight = { art: Art; from: Point; to: Point; age: number; duration: number; height: number; gold: boolean; recipient?: Recipient };
type Reaction = { orderId: number; kind: 'angry' | 'happy'; left: number };
const customerKinds = [
  ['chars_client_girl', 'client_girl'], ['chars_client_miner', 'client_miner'], ['chars_client_ayaz_ata', 'client_ayaz_ata'],
] as const;
const exitTime = 750, cheerTime = 510;
const inks = { calm: 0x95d79c, impatient: 0xffc474, angry: 0xff776b };

export class FactoryView {
  private readonly props: Phaser.GameObjects.Graphics;
  private readonly signals: Phaser.GameObjects.Graphics;
  private readonly carry: Art;
  private readonly clients: Art[];
  private readonly items = new Map<string, Art>();
  private readonly flights: Flight[] = [];
  private readonly reactions: (Reaction | undefined)[] = [];
  private readonly customerKinds: readonly (typeof customerKinds)[number][];
  private pop = 0;
  private bow = 0;
  private miss = 0;

  constructor(private readonly scene: Phaser.Scene, private readonly reduced: boolean) {
    this.props = scene.add.graphics().setDepth(-1);
    this.signals = scene.add.graphics().setDepth(FIELD.height + 1);
    this.carry = this.toy('wrapped-gift');
    this.clients = WINDOWS.map(w => scene.add.image(w.x, w.y - 18, 'clients', frameIndex('clients', 'calm'))
      .setOrigin(...images.clients.origin).setDepth(w.y));
    this.customerKinds = customerKinds.filter(([texture]) => scene.textures.exists(texture));
    this.drawStations();
  }

  event(event: WorldEvent) {
    if (event.kind === 'pickup') this.send(event.frame === 'materials' ? 'red-wagon' : event.frame, event.at, event.to, 120, 32, event.gold);
    if (event.kind === 'deliver') this.send('wrapped-gift', event.from, event.at, 480, 105, event.gold, event);
    if (event.kind === 'expire') this.reactions[event.slot] = { orderId: event.orderId, kind: 'angry', left: exitTime };
    if (event.kind === 'pack-pop') this.pop = 150;
    if (event.kind === 'pack-done') this.bow = 620;
    if (event.kind === 'pack-miss') this.miss = 240;
  }

  draw(world: World, facing: number, time: number, delta: number) {
    this.signals.clear();
    this.pop = Math.max(0, this.pop - delta);
    this.bow = Math.max(0, this.bow - delta);
    this.miss = Math.max(0, this.miss - delta);
    this.drawItems(world, facing);
    this.drawClients(world, time, delta);
    this.drawPacking(world);
    this.drawFlights(delta);
    const action = nextAction(world);
    if (action) this.signals.lineStyle(3, 0xffd999, .85).strokeEllipse(action.at.x, action.at.y + 6, 73, 26);
    if (world.motor.sabotage > 0) {
      const perch = { x: MOTOR.x + 38, y: MOTOR.y - 72 };
      this.signals.fillStyle(0x5a282b, .94).fillCircle(perch.x, perch.y, 16);
      this.signals.lineStyle(3, 0xffbf61).lineBetween(perch.x, perch.y - 8, perch.x, perch.y + 2);
      this.signals.fillStyle(0xffbf61).fillCircle(perch.x, perch.y + 7, 2);
      for (let i = 0; i < 5; i++) {
        const u = this.reduced ? .5 : (time / 210 + i / 5) % 1;
        const x = MOTOR.x + i * 8 - 18 + u * (i - 2) * 8, y = MOTOR.y - 33 - 24 * u;
        this.signals.lineStyle(2, 0xffcd76, 1 - u * .8).lineBetween(x, y, x + i - 2, y - 7);
      }
    }
  }

  private drawStations() {
    const g = this.props;
    for (const [x, y] of [[CRATES.x - 16, CRATES.y], [CRATES.x + 22, CRATES.y - 7]]) {
      if (x === undefined || y === undefined) continue;
      g.fillStyle(0x252431, .42).fillEllipse(x, y + 3, 52, 20);
      g.fillStyle(0x794a3e).fillRoundedRect(x - 24, y - 37, 48, 41, 4);
      g.fillStyle(0xd39759).fillRoundedRect(x - 24, y - 37, 48, 14, 4);
      g.lineStyle(2, 0x4d3637).lineBetween(x - 21, y - 16, x + 21, y - 16).lineBetween(x - 21, y - 6, x + 21, y - 6);
      g.lineStyle(2, 0xe8b16b, .71).lineBetween(x - 14, y - 34, x - 14, y).lineBetween(x + 14, y - 34, x + 14, y);
    }
    WINDOWS.forEach((w, i) => {
      const frame = this.scene.add.graphics().setDepth(w.y - 2);
      frame.fillStyle(0x553e43).fillRoundedRect(w.x - 65, w.y - 114, 130, 114, { tl: 22, tr: 22, bl: 6, br: 6 });
      frame.fillStyle(0x1f3547).fillRoundedRect(w.x - 52, w.y - 100, 104, 94, { tl: 14, tr: 14, bl: 0, br: 0 });
      frame.lineStyle(3, 0xd7a978).strokeRoundedRect(w.x - 65, w.y - 114, 130, 114, 10);
      this.scene.add.graphics().setDepth(w.y + 1).fillStyle(0x87604f).fillRoundedRect(w.x - 67, w.y - 17, 134, 20, 4)
        .lineStyle(3, 0xf1c486).lineBetween(w.x - 63, w.y - 14, w.x + 63, w.y - 14);
      this.label(w.x, w.y + 20, `Окно ${i + 1}`);
    });
    this.label(CRATES.x, CRATES.y + 17, 'Детали');
    this.label(BENCH.x, BENCH.y + 18, 'Верстак');
    this.label(UNLOAD.x, UNLOAD.y + 18, 'С ленты');
    this.label(PACK.x, PACK.y + 17, 'Упаковка');
  }

  private label(x: number, y: number, text: string) {
    this.scene.add.text(x, y, text, { fontFamily: 'system-ui, sans-serif', fontSize: 18, fontStyle: 'bold', color: '#ffedd2', stroke: '#2b2935', strokeThickness: 5 })
      .setOrigin(.5).setDepth(y + 1);
  }

  private toy(frame: ItemFrame) {
    return this.scene.add.image(0, 0, 'toys', frameIndex('toys', frame)).setOrigin(...images.toys.origin).setVisible(false);
  }

  private drawItems(world: World, facing: number) {
    const seen = new Set<string>();
    const show = (key: string, frame: ItemFrame, at: Point, gold: boolean, depth = at.y) => {
      seen.add(key);
      let art = this.items.get(key);
      if (!art) { art = this.toy(frame); this.items.set(key, art); }
      art.setVisible(true).setFrame(frameIndex('toys', frame)).setPosition(at.x, at.y).setDepth(depth);
      if (gold) this.shine(at.x, at.y - 13, 26);
    };
    for (const order of world.orders) {
      if (order.stage === 'belt' || order.stage === 'collect') {
        const p = beltPoint(order.travel);
        if (order.part.kind === 'attached' || order.toy === 'locomotive') show(`car${order.id}`, order.toy, p, isGold(order.toy), p.y + 1);
        if (order.toy === 'locomotive' && order.part.kind === 'attached') {
          const rear = beltPoint(Math.max(0, order.travel - 30));
          show(`wagon${order.id}`, 'red-wagon', { x: rear.x - (order.travel < 30 ? 26 : 0), y: rear.y }, false, rear.y + 2);
        }
      }
      if (order.part.kind === 'dropped') show(`lost${order.id}`, partFrame(order), order.part.at, isGold(order.toy));
      const thief = world.mice[0];
      if (order.part.kind === 'stolen' && thief && !thief.rest) show(`stolen${order.id}`, partFrame(order), { x: thief.x + 14, y: thief.y - 15 }, isGold(order.toy), thief.y + 1);
    }
    for (const [key, art] of this.items) if (!seen.has(key)) { art.destroy(); this.items.delete(key); }
    const held = world.carry;
    this.carry.setVisible(!!held && !world.rhythm && !this.flights.some(f => f.duration === 120));
    if (held) this.carry.setFrame(frameIndex('toys', held.frame)).setScale(.82).setPosition(world.player.x + facing * 24, world.player.y - 44).setDepth(world.player.y + 1);
  }

  private drawClients(world: World, time: number, delta: number) {
    WINDOWS.forEach((w, i) => {
      const art = this.clients[i]; if (!art) return;
      let reaction = this.reactions[i];
      if (reaction && (reaction.left -= delta) <= 0) reaction = this.reactions[i] = undefined;
      const incoming = this.flights.find(f => f.recipient?.slot === i)?.recipient;
      const order = reaction || incoming ? undefined : world.orders.find(o => o.slot === i);
      const orderId = reaction?.orderId ?? incoming?.orderId ?? order?.id;
      if (orderId === undefined) { art.setVisible(false); return; }
      const exit = reaction?.kind === 'angry' ? reaction.left : 0;
      const cheer = reaction?.kind === 'happy' ? reaction.left : 0;
      const state = reaction?.kind ?? (order ? mood(order, world.tick) : 'calm');
      const customer = this.customerKinds.length ? this.customerKinds[(orderId - 1) % this.customerKinds.length] : undefined;
      const agitated = state === 'angry';
      const shift = agitated && !this.reduced ? Math.sin(time / 24) * 2.8 : 0;
      const jump = cheer && !this.reduced ? Math.sin(Math.PI * (1 - cheer / cheerTime)) * 28 : 0;
      const retreat = exit ? 1 - exit / exitTime : 0;
      const clip = customer ? `${customer[1]}_${state === 'happy' ? 'happy' : 'wait'}` : '';
      paintPose(this.scene.textures, art, 'clients', state, clip, 0)
        .setVisible(true).setPosition(w.x + shift + (this.reduced ? 0 : retreat * 64), w.y - 18 - jump)
        .setAlpha(exit ? Math.min(1, exit / 410) : 1);
      if (exit) {
        const flash = Math.min(1, exit / 300);
        this.signals.fillStyle(0xcd4c48, flash * .42).fillCircle(w.x, w.y - 62, 41)
          .lineStyle(3, 0xffa99a, flash).strokeEllipse(w.x, w.y - 17, 144, 37);
      }
      if (order) {
        const fraction = patience(order, world.tick);
        this.signals.fillStyle(0x202839, .95).fillRoundedRect(w.x - 36, w.y - 112, 72, 8, 4);
        if (fraction > .01) this.signals.fillStyle(inks[state as keyof typeof inks]).fillRoundedRect(w.x - 35, w.y - 111, 70 * fraction, 6, Math.min(3, 35 * fraction));
      }
      if (agitated) for (let p = 0; p < 3; p++) {
        const u = this.reduced ? p / 4 : (time / 630 + p / 3) % 1;
        this.signals.fillStyle(0xffe3db, (.75 - u * .65) * (exit ? exit / 750 : 1))
          .fillCircle(art.x + 23 + u * 15, w.y - 86 - u * 27, 3 + u * 6);
      }
    });
  }

  private drawPacking(world: World) {
    const rhythm = world.rhythm;
    if (!rhythm && !this.bow && !this.pop) return;
    const g = this.signals;
    const swell = this.reduced ? 0 : Math.sin(Math.PI * this.pop / 150) * 8;
    g.fillStyle(0xb3565d).fillRoundedRect(PACK.x - 18 - swell, PACK.y - 55 - swell, 36 + swell * 2, 24 + swell, 4);
    g.fillStyle(0xffd187).fillRect(PACK.x - 3, PACK.y - 56 - swell, 6, 26 + swell);
    if (rhythm) {
      const elapsed = world.tick - rhythm.start;
      const x = PACK.x - 62, y = PACK.y - 103, w = 124;
      g.fillStyle(0x202839, .95).fillRoundedRect(x - 6, y - 12, w + 12, 28, 11);
      g.lineStyle(3, this.miss ? 0xff8b81 : 0xa4bec3).lineBetween(x, y + 2, x + w, y + 2);
      for (const [i, beat] of BEATS.entries()) {
        const pos = x + w * beat / RHYTHM_TICKS;
        const current = i === rhythm.beats && Math.abs(elapsed - beat) <= 9;
        g.fillStyle(i < rhythm.beats ? 0xa6ebbd : current ? 0xffe19c : 0x719099).fillCircle(pos, y + 2, current ? 8 : 5);
      }
      g.fillStyle(0xfff1cd).fillCircle(x + w * elapsed / RHYTHM_TICKS, y + 2, 3.5);
    }
    if (this.bow) {
      const u = 1 - this.bow / 620;
      const y = PACK.y - 58 - (this.reduced ? 6 : 47 * u);
      g.fillStyle(0xffcd8e, 1 - u).fillEllipse(PACK.x - 8, y, 17, 10).fillEllipse(PACK.x + 8, y, 17, 10);
      for (let k = 0; k < 10; k++) {
        const a = k * Math.PI / 5;
        const r = this.reduced ? 30 : 13 + u * 82;
        g.fillStyle(k % 2 ? 0xffd287 : 0xfff0df, 1 - u).fillCircle(PACK.x + Math.cos(a) * r, y + Math.sin(a) * r * .7, 3);
      }
    }
  }

  private shine(x: number, y: number, r: number) {
    this.signals.fillStyle(0xffca64, .12).fillCircle(x, y, r + 8);
    this.signals.lineStyle(2, 0xffd879, .8).strokeCircle(x, y, r);
  }

  private send(frame: ItemFrame, from: Point, to: Point, duration: number, height: number, gold: boolean, recipient?: Recipient) {
    const art = this.toy(frame).setDepth(FIELD.height + 2).setVisible(true).setScale(.85);
    this.flights.push({ art, from, to, age: 0, duration, height, gold, recipient });
  }

  private drawFlights(delta: number) {
    for (let i = this.flights.length - 1; i >= 0; i--) {
      const f = this.flights[i]; if (!f) continue;
      f.age += delta;
      if (f.age >= f.duration) {
        if (f.recipient && this.reactions[f.recipient.slot]?.kind !== 'angry') {
          this.reactions[f.recipient.slot] = { orderId: f.recipient.orderId, kind: 'happy', left: cheerTime };
        }
        f.art.destroy(); this.flights.splice(i, 1); continue;
      }
      const u = f.age / f.duration;
      const x = f.from.x + (f.to.x - f.from.x) * u;
      const y = f.from.y - 26 + (f.to.y - f.from.y - 18) * u - (this.reduced ? 0 : Math.sin(Math.PI * u) * f.height);
      f.art.setPosition(x, y).setAngle(this.reduced ? 0 : Math.sin(u * Math.PI) * 19);
      if (f.gold) this.shine(x, y - 13, 20);
    }
  }
}
