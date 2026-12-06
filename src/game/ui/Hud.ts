// The heads-up display over the game: order tickets, clock, score and combo, hearts, the King's health, hints.
// Plain HTML so text stays sharp at any screen size. Only changed values touch the DOM.
import { patienceLeft, mood } from '../../sim/factory';
import { kingActive } from '../../sim/king';
import { COMBO_CAP, COMBO_WINDOW } from '../../sim/scoring';
import { HEARTS } from '../../sim/world';
import { isGold, TICKS_PER_SECOND, type Order, type OrderStage, type World } from '../../sim/types';
import { t, type StringKey } from '../../i18n';
import { assetUrl } from '../assets';
import { element } from '../dom';
import type { Goal } from '../goals';
import { keyName, type KeyLayout } from '../input/keyboard';
import { PLAYER_CSS } from '../view/layers';
import { touchFirst } from '../device';

/** How far along the line an order is: parts, bench, belt, packing, window. */
const STEP: Record<OrderStage, number> = { crate: 0, parts: 1, bench: 1, belt: 2, stolen: 2, floor: 2, toy: 3, table: 3, packing: 3, gift: 4 };
const STEPS = 5;

type Ticket = { root: HTMLElement; bar: HTMLElement; pips: HTMLElement[] };
export type Tone = 'good' | 'warn' | 'bad';

export class Hud {
  private readonly root = element('hud');
  private readonly orders = element('hud-orders');
  private readonly clock = element('hud-clock');
  private readonly stage = element('hud-stage');
  private readonly score = element('hud-score');
  private readonly comboBadge = element('hud-combo');
  private readonly hearts = element('hud-hearts');
  private readonly gifts = element('hud-gifts');
  private readonly king = element('hud-king');
  private readonly kingPips = element('hud-king-pips');
  private readonly hints = element('hud-hints');
  private readonly banner = element('hud-banner');
  private readonly alertBox = element('hud-alert');
  private readonly tickets = new Map<number, Ticket>();
  private readonly shown = new Map<HTMLElement, string>();
  private alertTimer = 0;
  private bannerTimer = 0;

  show(label: string, layouts: readonly KeyLayout[], coop: boolean) {
    this.root.hidden = false;
    this.stage.textContent = label;
    this.orders.replaceChildren();
    this.tickets.clear();
    this.shown.clear();
    this.hearts.replaceChildren(...Array.from({ length: HEARTS }, () => Object.assign(document.createElement('img'), { src: assetUrl('ui/icon_heart.png'), alt: '' })));
    this.setLayouts(layouts, coop);
  }

  setLayouts(layouts: readonly KeyLayout[], coop: boolean) {
    this.hints.replaceChildren(...layouts.map((layout, i) => {
      const line = document.createElement('p');
      line.style.setProperty('--player', PLAYER_CSS[i]!);
      line.dataset.action = layout.action[0] ? keyName(layout.action[0]) : t('controls.unbound');
      line.dataset.snow = layout.snow[0] ? keyName(layout.snow[0]) : t('controls.unbound');
      line.classList.toggle('coop', coop);
      return line;
    }));
  }

  /** Freezes the shaking tickets, the pulsing clock and the rest while the game is paused. */
  setPaused(paused: boolean) {
    this.root.classList.toggle('paused', paused);
  }

  hide() {
    this.root.hidden = true;
    this.setPaused(false);
    this.banner.classList.remove('on');
    this.alertBox.classList.remove('on');
  }

  setStageLabel(label: string) {
    this.stage.textContent = label;
  }

  private set(node: HTMLElement, text: string) {
    if (this.shown.get(node) === text) return;
    this.shown.set(node, text);
    node.textContent = text;
  }

  update(world: World, goals: readonly (Goal | null)[], hintsOn: boolean) {
    // The finale is a cutscene: only its banners stay on screen.
    this.root.classList.toggle('cutscene', world.phase === 'finale' || world.phase === 'won');
    const seconds = Math.ceil(Math.max(0, world.phase === 'ready' ? world.stage.seconds * TICKS_PER_SECOND : world.clock) / TICKS_PER_SECOND);
    this.set(this.clock, `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`);
    this.clock.classList.toggle('urgent', world.phase === 'play' && seconds <= 15);
    this.set(this.score, world.score.toLocaleString(document.documentElement.lang));
    this.set(this.gifts, String(world.delivered));
    Array.from(this.hearts.children).forEach((heart, i) => heart.classList.toggle('lost', i >= world.integrity));

    const combo = Math.min(COMBO_CAP, world.combo.count);
    this.comboBadge.classList.toggle('on', combo >= 2);
    if (combo >= 2) this.set(this.comboBadge, t('hud.combo', { n: combo }));
    this.comboBadge.style.setProperty('--left', String(world.combo.timer / COMBO_WINDOW));

    const k = world.king;
    this.king.hidden = !kingActive(k);
    if (!this.king.hidden && this.kingPips.childElementCount !== k.maxHits) {
      this.kingPips.replaceChildren(...Array.from({ length: k.maxHits }, () => document.createElement('i')));
    }
    Array.from(this.kingPips.children).forEach((pip, i) => pip.classList.toggle('lost', i >= k.hits));
    this.king.classList.toggle('down', k.phase === 'stunned');

    this.syncTickets(world);
    Array.from(this.hints.children).forEach((line, i) => this.drawHint(line as HTMLElement, hintsOn ? goals[i] ?? null : null));
  }

  private drawHint(line: HTMLElement, goal: Goal | null) {
    line.hidden = !goal;
    if (!goal) return;
    // On a phone the button to press is shown as its icon (see .hints in style.css), not a key name.
    if (touchFirst) {
      line.dataset.key = goal.key ?? '';
      this.set(line, t(goal.text, goal.values));
      return;
    }
    const key = goal.key === 'action' ? line.dataset.action : goal.key === 'snow' ? line.dataset.snow : '';
    this.set(line, `${key ? `[${key}] ` : ''}${t(goal.text, goal.values)}`);
  }

  private syncTickets(world: World) {
    const live = new Set(world.orders.map(o => o.id));
    for (const [id, ticket] of this.tickets) {
      if (live.has(id)) continue;
      ticket.root.classList.add('leaving');
      setTimeout(() => ticket.root.remove(), 300);
      this.tickets.delete(id);
    }
    for (const order of world.orders) {
      const ticket = this.tickets.get(order.id) ?? this.createTicket(order);
      const left = patienceLeft(order, world.tick);
      ticket.bar.style.transform = `scaleX(${left})`;
      ticket.root.dataset.mood = mood(order, world.tick);
      ticket.root.classList.toggle('stolen', order.stage === 'stolen');
      ticket.pips.forEach((pip, i) => pip.classList.toggle('done', i < STEP[order.stage]));
      ticket.pips.forEach((pip, i) => pip.classList.toggle('now', i === STEP[order.stage]));
    }
  }

  private createTicket(order: Order): Ticket {
    const root = document.createElement('div');
    root.className = `ticket${isGold(order.toy) ? ' gold' : ''}`;
    root.innerHTML = `<span class="face" style="background-image:url(${assetUrl(`chars/client_${order.client}.png`)});--angry:url(${assetUrl(`chars/client_${order.client}_angry.png`)})"></span>`
      + `<img class="toy" alt="" src="${assetUrl(`toys/toy_${order.toy}.png`)}"><span class="patience"><i></i></span><span class="steps"></span>`;
    const steps = root.querySelector<HTMLElement>('.steps')!;
    const pips = Array.from({ length: STEPS }, () => steps.appendChild(document.createElement('i')));
    this.orders.appendChild(root);
    const ticket = { root, bar: root.querySelector<HTMLElement>('.patience i')!, pips };
    this.tickets.set(order.id, ticket);
    return ticket;
  }

  alert(text: StringKey, tone: Tone) {
    this.alertBox.textContent = t(text);
    this.alertBox.dataset.tone = tone;
    this.restart(this.alertBox);
    clearTimeout(this.alertTimer);
    this.alertTimer = window.setTimeout(() => this.alertBox.classList.remove('on'), 2600);
  }

  announce(text: string) {
    this.banner.textContent = text;
    this.restart(this.banner);
    clearTimeout(this.bannerTimer);
    this.bannerTimer = window.setTimeout(() => this.banner.classList.remove('on'), 1600);
  }

  /** Makes the combo badge jump when the multiplier grows. */
  bumpCombo() {
    this.restart(this.comboBadge, 'bump');
  }

  /** Re-triggers a CSS animation. */
  private restart(node: HTMLElement, name = 'on') {
    node.classList.remove(name);
    void node.offsetWidth;
    node.classList.add(name);
  }
}
