import type Phaser from 'phaser';
import { BOSS_STUN_MS, BOSS_TELEGRAPH_MS, type BossEvent, type BossPhase, type BossState, type BossTelegraph } from '../../sim/boss';
import { along, clamp, sub, unit } from '../../sim/geometry';
import { FIELD } from '../../sim/layout';
import { placeholder } from '../assets/art';
import { frameIndex, images } from '../assets/manifest';
import { designerFrame, paintPose } from '../assets/designerPoses';

const KING = 'mouse-king';
const FALLBACK = 'mouse-king-view-fallback';
const CROWNLESS = 'mouse-king-crownless';
const BRASS = 0xd8ac71;
const CREAM = 0xffeed4;
const RED = 0xee5766;
const INK = 0x252632;
const CHUNK_MS = 620;
const FLASH_MS = 145;

const frames: Record<BossPhase, string> = {
  dormant: 'walk', intro: 'walk', patrol: 'walk', telegraph_scepter: 'scepter-windup',
  scepter_strike: 'scepter-windup', telegraph_charge: 'dash', charging: 'dash', stunned: 'stun', defeated: 'stun',
};

type ViewOptions = Readonly<{ name: string; reducedMotion?: boolean; hudTop?: number | (() => number) }>;
type Chunk = { from: number; to: number; age: number };

function bossTexture(textures: Phaser.Textures.TextureManager) {
  const { frames: names, width, height } = images[KING];
  const registered = textures.get(KING);
  if (registered.key === KING && names?.every((_, i) => registered.has(String(i)))) return KING;
  if (!textures.exists(FALLBACK)) {
    const texture = textures.addCanvas(FALLBACK, placeholder(KING));
    if (!texture) throw new Error(`Cannot register texture: ${FALLBACK}`);
    names?.forEach((_, i) => texture.add(i, 0, i * width, 0, width, height));
  }
  return FALLBACK;
}

function crownlessTexture(textures: Phaser.Textures.TextureManager, key: string) {
  // The stock sheet bakes in its crown. Supplied stun frames can leave that space clear for the moving crown.
  if (!(textures.get(key).getSourceImage() instanceof HTMLCanvasElement)) return null;
  if (!textures.exists(CROWNLESS)) {
    const { width, height } = images[KING];
    const mouse = images.mice;
    const texture = textures.createCanvas(CROWNLESS, width, height);
    if (!texture) throw new Error('Cannot register crownless sprite');
    texture.context.drawImage(placeholder('mice'), frameIndex('mice', 'stun') * mouse.width, 0,
      mouse.width, mouse.height, 0, 0, width, height);
    texture.context.clearRect(0, 0, width, 42); // The stock mouse's daze glyph sits above its ears.
    texture.refresh();
  }
  return CROWNLESS;
}

const settle = (from: number, to: number, dt: number, time: number) => Math.abs(from - to) < .0005
  ? to : to + (from - to) * Math.exp(-dt / time);

export class BossView {
  private readonly floor: Phaser.GameObjects.Graphics;
  private readonly actor: Phaser.GameObjects.Image;
  private readonly effects: Phaser.GameObjects.Graphics;
  private readonly bar: Phaser.GameObjects.Graphics;
  private readonly label: Phaser.GameObjects.Text;
  private readonly texture: string;
  private readonly crownless: string | null;
  private readonly reduced: boolean;
  private readonly hudTop: number | (() => number);
  private destroyed = false;
  private active = false;
  private age = 0;
  private deathAge = 0;
  private flashAge = FLASH_MS;
  private displayedHp = 1;
  private ghostHp = 1;
  private ghostPause = 0;
  private chunks: Chunk[] = [];

  constructor(private readonly scene: Phaser.Scene, options: ViewOptions) {
    this.reduced = options.reducedMotion ?? (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);
    this.hudTop = options.hudTop ?? 17;
    this.floor = scene.add.graphics().setDepth(-1).setVisible(false);
    this.texture = bossTexture(scene.textures);
    this.crownless = crownlessTexture(scene.textures, this.texture);
    this.actor = scene.add.image(0, 0, this.texture, 0).setOrigin(...images[KING].origin).setVisible(false);
    this.effects = scene.add.graphics().setVisible(false);
    this.bar = scene.add.graphics().setDepth(FIELD.height + 20).setScrollFactor(0).setVisible(false);
    this.label = scene.add.text(0, 0, options.name, {
      fontFamily: 'Georgia, serif', fontSize: 22, fontStyle: 'bold', color: '#ffeed4', align: 'center',
    }).setOrigin(.5, 0).setDepth(FIELD.height + 21).setScrollFactor(0).setVisible(false);
  }

  // Pass the events collected since the previous draw once; the clock delta is presentation time in ms.
  draw(state: BossState, events: readonly BossEvent[], delta: number) {
    if (this.destroyed) return;
    this.floor.clear().setVisible(false);
    this.effects.clear();
    if (state.phase === 'dormant') {
      this.actor.setVisible(false);
      this.effects.setVisible(false);
      this.bar.clear().setVisible(false);
      this.label.setVisible(false);
      this.active = false;
      return;
    }
    const dt = Number.isFinite(delta) ? Math.max(0, delta) : 0;
    const hp = clamp(state.hp / state.maxHp, 0, 1);
    if (!this.active) {
      const firstHit = events.find(event => event.kind === 'boss_damaged');
      this.displayedHp = this.ghostHp = firstHit ? clamp((firstHit.hp + firstHit.damage) / state.maxHp, 0, 1) : hp;
      this.active = true;
      this.age = this.deathAge = this.ghostPause = 0;
      this.flashAge = FLASH_MS;
      this.chunks = [];
    }
    this.age += dt;
    if (state.phase === 'defeated') this.deathAge += dt;
    this.flashAge += dt;
    for (const chunk of this.chunks) chunk.age += dt;
    this.chunks = this.chunks.filter(chunk => chunk.age < CHUNK_MS);
    for (const event of events) if (event.kind === 'boss_damaged') {
      this.flashAge = 0;
      this.ghostPause = 185;
      if (event.strong && !this.reduced) this.chunks.push({
        from: event.hp / state.maxHp, to: (event.hp + event.damage) / state.maxHp, age: 0,
      });
    }
    if (this.reduced) this.displayedHp = this.ghostHp = hp;
    else {
      this.displayedHp = settle(this.displayedHp, hp, dt, 110);
      const trailingTime = Math.max(0, dt - this.ghostPause);
      this.ghostPause = Math.max(0, this.ghostPause - dt);
      this.ghostHp = Math.max(this.displayedHp, settle(this.ghostHp, hp, trailingTime, 310));
    }
    this.drawFloor(state);
    this.drawActor(state);
    this.drawHp(hp);
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    for (const item of [this.floor, this.actor, this.effects, this.bar, this.label]) item.destroy();
  }

  private drawFloor(state: BossState) {
    const zone = state.telegraph;
    if (!zone) return;
    if (state.phase === 'telegraph_scepter' || state.phase === 'telegraph_charge') {
      const progress = clamp(state.phaseMs / BOSS_TELEGRAPH_MS, 0, 1);
      const pulse = this.reduced ? .65 : .5 + .5 * Math.sin(state.phaseMs * (1 + progress) / 105);
      this.floor.setVisible(true);
      this.drawWarning(zone, progress, pulse);
    } else if (state.phase === 'scepter_strike' && zone.attack === 'scepter') {
      const life = clamp(1 - state.phaseMs / 220, 0, 1);
      const { x, y } = zone.at;
      this.floor.setVisible(life > 0).fillStyle(RED, life * .30).fillCircle(x, y, zone.radius)
        .lineStyle(4, 0xffbaac, life).strokeCircle(x, y, zone.radius * (.8 + .2 * (1 - life)));
    }
  }

  private drawWarning(zone: BossTelegraph, progress: number, pulse: number) {
    const g = this.floor;
    const opacity = .19 + .13 * pulse + .14 * progress;
    if (zone.attack === 'scepter') {
      const { x, y } = zone.at;
      g.fillStyle(RED, opacity).fillCircle(x, y, zone.radius)
        .lineStyle(4, RED).strokeCircle(x, y, zone.radius)
        .lineStyle(2, 0xffa69c, .7).strokeCircle(x, y, zone.radius - 8);
      if (progress > 0) g.lineStyle(4, 0xffd5ba).beginPath()
        .arc(x, y, zone.radius - 8, -Math.PI / 2, (2 * progress - .5) * Math.PI).strokePath();
      return;
    }
    const heading = unit(sub(zone.to, zone.from));
    const normal = { x: -heading.y, y: heading.x };
    const r = zone.width / 2;
    const nearL = along(zone.from, normal, r), farL = along(zone.to, normal, r);
    const nearR = along(zone.from, normal, -r), farR = along(zone.to, normal, -r);
    g.fillStyle(RED, opacity).fillPoints([nearL, farL, farR, nearR], true)
      .fillCircle(zone.from.x, zone.from.y, r).fillCircle(zone.to.x, zone.to.y, r)
      .lineStyle(3, RED).lineBetween(nearL.x, nearL.y, farL.x, farL.y)
      .lineBetween(nearR.x, nearR.y, farR.x, farR.y).strokeCircle(zone.to.x, zone.to.y, r);
    const length = Math.hypot(zone.to.x - zone.from.x, zone.to.y - zone.from.y);
    for (let i = 48; i < length; i += 62) {
      const tip = along(zone.from, heading, i);
      const base = along(tip, heading, -19);
      g.lineStyle(4, 0xffa69c, .53 + .38 * pulse)
        .strokePoints([along(base, normal, -17), tip, along(base, normal, 17)]);
    }
  }

  private drawActor(state: BossState) {
    const stunned = state.phase === 'stunned';
    const defeated = state.phase === 'defeated';
    const { x, y } = state.pos;
    const fade = defeated ? clamp(1 - this.deathAge / (this.reduced ? 180 : 680), 0, 1) : 1;
    const stride = !this.reduced && state.phase === 'patrol' ? Math.sin(state.phaseMs / 95) : 0;
    const sway = this.reduced ? 0 : stunned ? Math.sin(state.phaseMs / 115) * 6 : defeated ? this.deathAge / 12 : stride * 2;
    const frame = frames[state.phase];
    const clip = frame === 'walk' ? 'king_walk' : frame === 'scepter-windup' ? 'king_lever' : frame === 'stun' ? 'king_stun' : '';
    const age = this.reduced ? 0 : state.phaseMs;
    const stockStun = (stunned || defeated) && !designerFrame(this.scene.textures, clip, age) ? this.crownless : null;
    if (stockStun) {
      if (this.actor.texture.key !== stockStun) this.actor.setTexture(stockStun).setOrigin(...images[KING].origin).setScale(1);
    }
    else paintPose(this.scene.textures, this.actor, KING, frame, clip, age, 1, this.texture);
    this.actor.setVisible(fade > 0).setPosition(x, y - Math.abs(stride) * 4).setDepth(y).setFlipX(state.facing < 0)
      .setAngle(sway * state.facing).setAlpha(fade);
    this.effects.setVisible(fade > 0).setDepth(y + 1).setAlpha(fade);
    if (stunned) this.drawStun(state, !!stockStun);
    if (this.flashAge < FLASH_MS) {
      const fade = (1 - this.flashAge / FLASH_MS) * (this.reduced ? .62 : .91);
      this.effects.fillStyle(0xffffff, fade).fillEllipse(x, y - 65, 96, 82)
        .lineStyle(3, 0xfffff4, fade).strokeEllipse(x, y - 65, 116, 94);
    }
  }

  private drawStun(state: BossState, flyingCrown: boolean) {
    const g = this.effects;
    const { x, y } = state.pos;
    if (flyingCrown) {
      const time = this.reduced ? 1 : Math.min(1, state.phaseMs / 370);
      const angle = state.facing * (.16 + .62 * time);
      const crown = { x: x + state.facing * (27 + 48 * time), y: y - 90 - Math.sin(Math.PI * time) * 57 + 21 * time };
      const crownShape = [[-17, 7], [-21, -10], [-9, -4], [0, -17], [9, -4], [21, -10], [17, 7]].map(([a = 0, b = 0]) => ({
        x: crown.x + a * Math.cos(angle) - b * Math.sin(angle), y: crown.y + a * Math.sin(angle) + b * Math.cos(angle),
      }));
      g.fillStyle(BRASS).fillPoints(crownShape, true).lineStyle(2, 0xffe3a3).strokePoints(crownShape, true);
      g.fillStyle(RED).fillCircle(crown.x, crown.y + 1, 3);
    }
    const orbit = this.reduced ? 0 : state.phaseMs / 235;
    const strength = clamp((BOSS_STUN_MS - state.phaseMs) / 250, .3, 1);
    for (let i = 0; i < 3; i++) {
      const theta = orbit + i * Math.PI * 2 / 3;
      const cx = x + Math.cos(theta) * 48, cy = y - 127 + Math.sin(theta) * 13;
      const shape = Array.from({ length: 8 }, (_, k) => {
        const a = theta + k * Math.PI / 4, r = k % 2 ? 3 : 9;
        return { x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r };
      });
      g.fillStyle(0xffd777, strength).fillPoints(shape, true);
    }
  }

  private drawHp(hp: number) {
    const g = this.bar.clear();
    const show = this.deathAge < 1000;
    g.setVisible(show);
    this.label.setVisible(show);
    if (!show) return;
    const viewport = this.scene.cameras.main.width;
    const width = Math.min(416, viewport * .62);
    const font = Math.max(22, Math.ceil(12 * viewport / (this.scene.scale.displaySize.width || viewport)));
    if (this.label.style.fontSize !== `${font}px`) this.label.setFontSize(font);
    const labelScale = Math.min(1, (width - 18) / (this.label.width || 1));
    const top = typeof this.hudTop === 'function' ? this.hudTop() : this.hudTop;
    const x = (viewport - width) / 2, y = top + Math.ceil(font * labelScale) + 12;
    const fade = clamp(1 - (this.deathAge - 720) / 280, 0, 1);
    const plateHeight = y - top + 24;
    this.label.setPosition(viewport / 2, top + 3).setScale(labelScale).setAlpha(fade);
    g.setAlpha(fade).fillStyle(INK, .95).fillRoundedRect(x - 15, top - 4, width + 30, plateHeight, 6)
      .lineStyle(1.4, BRASS, .8).strokeRoundedRect(x - 15, top - 4, width + 30, plateHeight, 6)
      .fillStyle(0x141923).fillRect(x - 2, y - 2, width + 4, 16)
      .fillStyle(0x422c39).fillRect(x, y, width, 12);
    const low = hp > 0 && hp <= 1 / 3;
    const pulse = low ? this.reduced ? 1 : .5 + .5 * Math.sin(this.age / 125) : 0;
    const fill = low ? (0xff << 16) | (Math.round(57 + 105 * pulse) << 8) | Math.round(77 + 64 * pulse) : 0xbf4857;
    if (low) g.lineStyle(2, RED, .33 + .56 * pulse).strokeRect(x - 3, y - 3, width + 6, 18);
    if (this.ghostHp > 0) g.fillStyle(0xfff9f2).fillRect(x, y, width * this.ghostHp, 12);
    if (this.displayedHp > 0) {
      g.fillStyle(fill).fillRect(x, y, width * this.displayedHp, 12)
        .fillStyle(CREAM, .29).fillRect(x, y, width * this.displayedHp, 2);
    }
    for (const t of [1 / 3, 2 / 3]) g.fillStyle(INK, .68).fillRect(x + width * t - 1, y, 2, 12);
    for (const chunk of this.chunks) {
      const t = chunk.age / CHUNK_MS;
      const left = x + width * chunk.from + 35 * t, top = y + 55 * t * t;
      const w = width * (chunk.to - chunk.from);
      g.fillStyle(0xffa083, (1 - t) ** 1.5).fillPoints([
        { x: left, y: top }, { x: left + w, y: top + 9 * t },
        { x: left + w - 8, y: top + 12 + 9 * t }, { x: left + 4, y: top + 12 },
      ], true);
    }
  }
}
