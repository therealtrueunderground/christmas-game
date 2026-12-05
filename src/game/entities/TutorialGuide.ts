import type Phaser from 'phaser';
import { INTRO_MS, INTRO_PULL_MS, type TutorialFrame, type TutorialPhase, type TutorialSkipEvent, type TutorialTargetId } from '../../sim/tutorial';
import { clamp, type Point } from '../../sim/geometry';
import { DEN, FIELD, MOTOR, PACK, SNOW, WINDOWS } from '../../sim/layout';
import { placeholder } from '../assets/art';
import { images } from '../assets/manifest';
import { paintPose } from '../assets/designerPoses';

type Anchor = Readonly<Point & { height?: number; radius?: number }>;
export type TutorialAnchors = Readonly<Partial<Record<TutorialTargetId, Anchor | null>> & { den?: Readonly<Point> }>;
type Options = Readonly<{
  onSkip: (event: TutorialSkipEvent) => void;
  isPaused?: () => boolean;
  hudAnchor?: HTMLElement;
  localize?: (key: string) => string;
  mount?: HTMLElement;
  touch?: boolean;
  reducedMotion?: boolean;
}>;

const KING = 'mouse-king';
const FALLBACK = 'tutorial-king-fallback';
const GOLD = 0xfbd089;
const INK = 0x242733;
const ICE = 0xe4f8ed;
const EXIT_MS = 2820;
const defaults: Partial<Record<TutorialTargetId, Anchor>> = {
  snow_pile: { x: SNOW.x + 50, y: SNOW.y - 65, height: 83, radius: 44 },
  drive: { ...MOTOR, height: 108 },
  packing_table: { ...PACK, height: 104 },
  window: { ...WINDOWS[0], height: 124 },
};
const fallback: Readonly<Record<string, string>> = {
  'tutorial.intro': 'Король у привода',
  'tutorial.roll': 'Накатай ком на снегу',
  'tutorial.throw_drive': 'Охлади привод снежным комом',
  'tutorial.throw_mouse': 'Сбей мышь снежным комом',
  'tutorial.pack': 'Упакуй первый подарок',
  'tutorial.deliver': 'Выдай подарок в окно',
  'tutorial.skip': 'Пропустить',
  'tutorial.tap': 'Тап',
  'tutorial.stick': 'Стик',
  'tutorial.aim': 'Бросок',
  'tutorial.action': 'Действие',
  'tutorial.left_click': 'ЛКМ',
};

function introTexture(textures: Phaser.Textures.TextureManager) {
  const spec = images[KING];
  const texture = textures.get(KING);
  if (texture.key === KING && spec.frames?.every((_, i) => texture.has(String(i)))) return KING;
  if (!textures.exists(FALLBACK)) {
    const sheet = textures.addCanvas(FALLBACK, placeholder(KING));
    if (!sheet) throw new Error(`Cannot register texture: ${FALLBACK}`);
    spec.frames?.forEach((_, i) => sheet.add(i, 0, i * spec.width, 0, spec.width, spec.height));
  }
  return FALLBACK;
}

export class TutorialGuide {
  private readonly panel = document.createElement('div');
  private readonly caption = document.createElement('span');
  private readonly badges = document.createElement('span');
  private readonly skipButton = document.createElement('button');
  private readonly marker: Phaser.GameObjects.Graphics;
  private readonly lever: Phaser.GameObjects.Graphics;
  private readonly king: Phaser.GameObjects.Image;
  private readonly kingFallback: string;
  private readonly lifetime = new AbortController();
  private readonly reduced: boolean;
  private readonly touch: boolean;
  private frame?: TutorialFrame;
  private queuedPhase?: TutorialPhase;
  private badgeKey = '';
  private boundsKey = '';

  constructor(private readonly scene: Phaser.Scene, private readonly options: Options) {
    const canvas = scene.game.canvas;
    this.reduced = options.reducedMotion ?? matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.touch = options.touch ?? (navigator.maxTouchPoints > 0 || matchMedia('(pointer: coarse)').matches);
    this.marker = scene.add.graphics().setDepth(FIELD.height + 6).setVisible(false);
    this.lever = scene.add.graphics().setVisible(false);
    this.kingFallback = introTexture(scene.textures);
    this.king = scene.add.image(0, 0, this.kingFallback, 0).setOrigin(...images[KING].origin).setVisible(false);
    this.makePanel(options.mount ?? canvas.parentElement ?? document.body);
    this.scene.events.once('shutdown', this.destroy);
    this.scene.events.once('destroy', this.destroy);
    const input = { signal: this.lifetime.signal };
    this.skipButton.addEventListener('click', () => this.requestSkip(), input);
    canvas.addEventListener('pointerdown', this.pointerSkip, { ...input, capture: true });
    window.addEventListener('keydown', this.keySkip, { ...input, capture: true });
  }

  // Pass current anchors for moving mice and the order's window. Explicit null hides an unavailable target.
  draw(frame: TutorialFrame, anchors: TutorialAnchors = {}, touch = this.touch) {
    if (this.lifetime.signal.aborted) return;
    if (frame.state.phase !== this.frame?.state.phase) this.queuedPhase = undefined;
    this.frame = frame;
    this.marker.clear().setVisible(false);
    this.lever.clear().setVisible(false);
    this.king.setVisible(false);
    const hidden = frame.i18nKey === null;
    if (this.panel.hidden !== hidden) {
      this.panel.hidden = hidden;
      this.panel.style.display = hidden ? 'none' : 'flex';
    }
    if (!frame.i18nKey) return;
    this.drawPanel(frame, touch);
    if (frame.state.phase === 'intro_king') this.drawIntro(frame.state.introMs, anchors.drive ?? MOTOR, anchors.den ?? DEN);
    if (!frame.targetId) return;
    const anchor = anchors[frame.targetId] === undefined ? defaults[frame.targetId] : anchors[frame.targetId];
    if (anchor) this.drawTarget(anchor, frame.state.hintMs, frame.targetId === 'drive' ? GOLD : ICE);
  }

  destroy = () => {
    if (this.lifetime.signal.aborted) return;
    this.lifetime.abort();
    this.scene.events.off('shutdown', this.destroy);
    this.scene.events.off('destroy', this.destroy);
    this.panel.remove();
    for (const item of [this.marker, this.lever, this.king]) item.destroy();
  };

  private requestSkip() {
    const frame = this.frame;
    if (!frame?.canSkip || this.options.isPaused?.() || this.queuedPhase === frame.state.phase) return false;
    this.queuedPhase = frame.state.phase;
    this.options.onSkip({ kind: frame.state.phase === 'intro_king' ? 'skip_intro' : 'skip_tutorial' });
    return true;
  }

  private pointerSkip = (event: PointerEvent) => {
    if (this.frame?.state.phase !== 'intro_king' || !event.isPrimary || event.button !== 0 || !this.requestSkip()) return;
    // An eligible skip press belongs to the intro, not to the snowball input on the same canvas.
    event.preventDefault();
    event.stopImmediatePropagation();
  };

  private keySkip = (event: KeyboardEvent) => {
    if (this.frame?.state.phase !== 'intro_king' || event.code !== 'Space' || event.repeat ||
        event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
        (event.target instanceof Element && event.target.closest('button,input,textarea,select,a,[contenteditable=true]')) ||
        !this.requestSkip()) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  };

  private text(key: string) {
    const translation = this.options.localize?.(key)?.trim();
    return translation && translation !== key ? translation : fallback[key] ?? key;
  }

  private makePanel(mount: HTMLElement) {
    const row = document.createElement('div');
    this.panel.hidden = true;
    this.panel.dataset.tutorialGuide = '';
    Object.assign(this.panel.style, {
      position: 'fixed', display: 'none', justifyContent: 'center', zIndex: '3', pointerEvents: 'none', color: '#fff1db',
    });
    Object.assign(row.style, {
      display: 'flex', alignItems: 'center', gap: 'clamp(4px, 0.8vw, 10px)', boxSizing: 'border-box',
      maxWidth: '100%', minWidth: '0', padding: '3px clamp(5px, 0.7vw, 9px)', border: '1px solid #ddad738c',
      borderRadius: '5px', background: '#1c2a36eb', boxShadow: '0 3px 12px #0f17286e',
      font: '600 clamp(12px, 1.18vw, 17px)/1.25 system-ui, sans-serif',
    });
    this.caption.setAttribute('role', 'status');
    this.caption.setAttribute('aria-live', 'polite');
    Object.assign(this.caption.style, { minWidth: '0', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' });
    Object.assign(this.badges.style, { display: 'flex', gap: '3px', flexShrink: '0' });
    this.skipButton.type = 'button';
    this.skipButton.disabled = true;
    Object.assign(this.skipButton.style, {
      flexShrink: '0', pointerEvents: 'auto', minHeight: '30px', padding: '4px 7px', border: '1px solid #d5ab7475', borderRadius: '3px',
      background: '#344352', color: '#fff2dd', font: '600 11px/1.1 system-ui, sans-serif', whiteSpace: 'nowrap', cursor: 'pointer',
    });
    row.append(this.badges, this.caption, this.skipButton);
    this.panel.append(row);
    mount.append(this.panel);
  }

  private drawPanel(frame: TutorialFrame, touch: boolean) {
    const box = this.scene.game.canvas.getBoundingClientRect();
    const top = Math.max(box.top + 7, (this.options.hudAnchor?.getBoundingClientRect().bottom ?? 0) + 6);
    const bounds = `${box.left},${top},${box.width}`;
    if (bounds !== this.boundsKey) {
      Object.assign(this.panel.style, { left: `${box.left + 4}px`, top: `${top}px`, width: `${Math.max(0, box.width - 8)}px` });
      this.boundsKey = bounds;
    }
    const label = this.text(frame.i18nKey ?? 'tutorial.intro');
    if (this.caption.textContent !== label) { this.caption.textContent = label; this.caption.title = label; }
    const skip = this.text('tutorial.skip');
    if (this.skipButton.textContent !== skip) this.skipButton.textContent = skip;
    this.skipButton.disabled = !frame.canSkip;
    this.skipButton.style.opacity = frame.canSkip ? '1' : '.6';
    this.skipButton.style.minHeight = touch ? '44px' : '29px';
    const mode = `${frame.state.phase}:${touch}`;
    if (mode === this.badgeKey) return;
    this.badgeKey = mode;
    const labels = frame.state.phase === 'intro_king' ? [touch ? this.text('tutorial.tap') : 'Space']
      : frame.state.phase === 'roll_snow' ? [touch ? this.text('tutorial.stick') : 'WASD', touch ? this.text('tutorial.aim') : this.text('tutorial.left_click')]
      : frame.state.phase === 'throw_snow' ? [touch ? this.text('tutorial.aim') : this.text('tutorial.left_click')]
      : [touch ? this.text('tutorial.action') : 'E'];
    this.badges.replaceChildren(...labels.map(label => {
      const key = document.createElement('kbd');
      key.textContent = label;
      Object.assign(key.style, {
        display: 'inline-block', padding: '2px 4px', border: '1px solid #a3cabf77', borderRadius: '3px',
        background: '#213849', color: '#edfff4', font: '700 11px/1.2 system-ui, sans-serif', whiteSpace: 'nowrap',
      });
      return key;
    }));
  }

  private drawIntro(ms: number, drive: Readonly<Point>, den: Readonly<Point>) {
    const near = { x: drive.x + 75, y: drive.y + 16 };
    const pull = clamp((ms - INTRO_PULL_MS) / 210, 0, 1);
    const walkingIn = ms < 2050, walkingOut = ms >= EXIT_MS;
    const t = walkingIn ? ms / 2050 : walkingOut ? (ms - EXIT_MS) / (INTRO_MS - EXIT_MS) : 1;
    const travel = walkingOut ? Math.max(0, 1 - t) : Math.min(1, t);
    const x = den.x + (near.x - den.x) * travel;
    const y = den.y + (near.y - den.y) * travel + (this.reduced ? 0 : Math.sin(Math.PI * travel) * 18);
    const bounce = this.reduced || (!walkingIn && !walkingOut) ? 0 : Math.abs(Math.sin(ms / 92)) * 5;
    const alpha = walkingOut ? clamp(1 - (t - .65) / .35, 0, 1) : clamp(.25 + ms / 280, .25, 1);
    const art = walkingIn || walkingOut ? 'walk' : 'scepter-windup';
    paintPose(this.scene.textures, this.king, KING, art, art === 'walk' ? 'king_walk' : 'king_lever', this.reduced ? 0 : ms, 1, this.kingFallback)
      .setVisible(alpha > 0).setDepth(y).setPosition(x, y - bounce).setAlpha(alpha)
      .setFlipX(walkingOut ? den.x < near.x : den.x > near.x);

    const pivot = { x: drive.x + 29, y: drive.y - 63 };
    const tip = { x: pivot.x - 13 + 35 * pull, y: pivot.y - 30 + 16 * pull };
    const g = this.lever.setVisible(true).setDepth(drive.y + 2);
    g.fillStyle(INK, .9).fillCircle(pivot.x, pivot.y, 9)
      .lineStyle(6, 0xf0bc7b).lineBetween(pivot.x, pivot.y, tip.x, tip.y)
      .fillStyle(pull > .2 ? 0xea685c : GOLD).fillCircle(tip.x, tip.y, 7);
    const steam = clamp((ms - INTRO_PULL_MS) / 1000, 0, 1);
    if (steam > 0 && steam < 1) {
      g.lineStyle(3, 0xffa57a, (1 - steam) * .9).strokeEllipse(drive.x, drive.y + 6, 86 + 70 * steam, 24 + 32 * steam);
      for (let i = 0; i < 5; i++) {
        const spread = this.reduced ? .35 : steam;
        g.fillStyle(0xf9dcc5, (1 - steam) * .56)
          .fillCircle(drive.x + (i - 2) * (7 + 11 * spread), drive.y - 53 - 44 * spread - 5 * (i % 3), 4 + 8 * spread);
      }
    }
    if (walkingOut) g.fillStyle(0x151d2c, .32 + .38 * t).fillEllipse(den.x, den.y - 2, 118, 54);
  }

  private drawTarget(anchor: Anchor, ms: number, color: number) {
    const bob = this.reduced ? 0 : Math.sin(ms / 190) * 5;
    const radius = anchor.radius ?? 34;
    const tip = { x: anchor.x, y: anchor.y - (anchor.height ?? 65) + bob - 10 };
    const g = this.marker.setVisible(true);
    const view = this.scene.cameras.main.worldView;
    if (view.width > 0 && view.height > 0 && !view.contains(tip.x, tip.y)) {
      const dx = tip.x - view.centerX, dy = tip.y - view.centerY;
      const scale = Math.min((view.width / 2 - 30) / Math.max(1, Math.abs(dx)), (view.height / 2 - 44) / Math.max(1, Math.abs(dy)));
      if (scale > 0) this.arrow(view.centerX + dx * scale, view.centerY + dy * scale, Math.atan2(dy, dx), color);
      return;
    }
    const pulse = this.reduced ? .8 : .64 + .14 * Math.sin(ms / 190);
    g.fillStyle(color, .14).fillEllipse(anchor.x, anchor.y - 2, radius * 2.2, radius * .78)
      .lineStyle(5, INK, .65).strokeEllipse(anchor.x, anchor.y - 2, radius * 2.2, radius * .78)
      .lineStyle(2, color, pulse).strokeEllipse(anchor.x, anchor.y - 2, radius * 2.2, radius * .78);
    this.arrow(tip.x, tip.y, Math.PI / 2, color);
  }

  private arrow(x: number, y: number, angle: number, color: number) {
    const dx = Math.cos(angle), dy = Math.sin(angle);
    const p = (back: number, side: number) => ({ x: x - back * dx - side * dy, y: y - back * dy + side * dx });
    const outline = [p(0, 0), p(18, 14), p(18, 6), p(29, 6), p(29, -6), p(18, -6), p(18, -14)];
    this.marker.fillStyle(color, .96).fillPoints(outline, true).lineStyle(2, INK, .86).strokePoints(outline, true);
  }
}
