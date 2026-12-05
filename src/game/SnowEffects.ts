import type Phaser from 'phaser';
import { FIELD, type WorldEvent } from '../sim/world';
import { clamp, type Point } from '../sim/geometry';

type Burst = { event: WorldEvent; age: number };
type Floating = { text: Phaser.GameObjects.Text; origin: Point; spread: Point; age: number };

export class SnowEffects {
  private readonly graphics: Phaser.GameObjects.Graphics;
  private readonly bursts: Burst[] = [];
  private readonly labels: Floating[] = [];
  squash = 0;

  constructor(private readonly scene: Phaser.Scene, private readonly reduced: boolean) {
    this.graphics = scene.add.graphics().setDepth(FIELD.height + 3);
  }

  push(event: WorldEvent) {
    if (event.kind === 'grow') { this.squash = 1; return; }
    if (event.kind === 'deliver') this.points(event.at, event.points, { x: 0, y: 86 });
    if (event.kind !== 'hit' && event.kind !== 'cool' && event.kind !== 'drift' && event.kind !== 'thaw' && event.kind !== 'miss' && event.kind !== 'pack-done' && event.kind !== 'slip') return;
    this.bursts.push({ event, age: 0 });
    if (event.kind === 'hit' || event.kind === 'cool') {
      const side = event.combo % 2 ? -1 : 1;
      const fan = 34 + 22 * Math.floor(event.combo / 2);
      this.points(event.at, event.points, { x: side * fan, y: 20 + Math.abs(event.heading.x) * 18 });
    }
  }

  private points(at: Point, value: number, spread: Point) {
    const label = this.scene.add.text(at.x, at.y, `+${value}`, {
      fontFamily: 'system-ui, sans-serif', fontSize: 26, fontStyle: 'bold', color: '#fff0bc', stroke: '#202735', strokeThickness: 6,
    }).setOrigin(.5).setDepth(FIELD.height + 5);
    this.labels.push({ text: label, age: 0, origin: at, spread });
  }

  draw(delta: number) {
    this.graphics.clear();
    this.squash = Math.max(0, this.squash - delta / 140);
    for (let i = this.bursts.length - 1; i >= 0; i--) {
      const burst = this.bursts[i];
      if (!burst) continue;
      const { kind, at } = burst.event;
      const duration = kind === 'cool' ? 720 : kind === 'pack-done' ? 530 : 330;
      const u = burst.age / duration;
      burst.age += delta;
      if (u >= 1) { this.bursts.splice(i, 1); continue; }
      const fade = 1 - u;
      const g = this.graphics;
      if (burst.event.kind === 'thaw') {
        const r = burst.event.radius;
        g.fillStyle(0x9ed2df, fade * .5).fillEllipse(at.x, at.y, r * (2.1 + u), r * (.78 - u * .37));
      } else if (kind === 'cool') {
        const wave = this.reduced ? 80 : 22 + u * 162;
        g.lineStyle(5 - 3 * u, 0x90ecff, fade * .78).strokeEllipse(at.x, at.y + 3, wave * 2, wave * .68);
        for (let i = 0; i < (this.reduced ? 3 : 9); i++) {
          const width = 8 + 13 * u + i % 3 * 5;
          g.fillStyle(0xf4fffc, fade * .42).fillEllipse(at.x + (i - 4) * (5 + u * 7), at.y - 25 - u * (39 + i % 4 * 19), width * 2, width * 1.25);
        }
      } else {
        const color = kind === 'pack-done' ? 0xffd48b : 0xeefdf8;
        if (kind === 'hit' && burst.age < 110) g.fillStyle(0xffffff, fade * .74).fillCircle(at.x, at.y - 16, 21 + u * 17);
        const size = this.reduced ? 38 : 24 + u * 70;
        g.lineStyle(2, color, fade).strokeEllipse(at.x, at.y, size, size * .45);
        if (!this.reduced) for (let j = 0; j < 7; j++) {
          const a = j * Math.PI * 2 / 7;
          g.fillStyle(color, fade * .72).fillCircle(at.x + Math.cos(a) * u * 54, at.y + Math.sin(a) * u * 20 - u * 34, 2.8);
        }
      }
    }
    const placed: { x: number; y: number; half: number }[] = [];
    for (let i = this.labels.length - 1; i >= 0; i--) {
      const item = this.labels[i];
      if (!item) continue;
      const u = item.age / 780;
      item.age += delta;
      if (u >= 1) { item.text.destroy(); this.labels.splice(i, 1); continue; }
      const half = item.text.width / 2;
      const x = clamp(item.origin.x + item.spread.x * (this.reduced ? .4 : .4 + u), half, FIELD.width - half);
      let y = item.origin.y - 40 - (this.reduced ? 16 : item.spread.y * u);
      for (const other of placed) if (Math.abs(x - other.x) < half + other.half + 5 && Math.abs(y - other.y) < 34) y = other.y - 34;
      item.text.setPosition(x, y).setAlpha(Math.min(1, (1 - u) * 3));
      placed.push({ x, y, half });
      placed.sort((a, b) => b.y - a.y);
    }
  }
}
