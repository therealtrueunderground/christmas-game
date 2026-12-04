import Phaser from 'phaser';
import { BIG_CHARGE, MAX_CHARGE, onSnow, type World } from '../../sim/world';
import { mood, isGold, nextAction, patience, TOY_NAME, type Action, type Order } from '../../sim/factory';
import { MOTOR, WINDOWS } from '../../sim/layout';
import { type Point } from '../../sim/geometry';
import type { WorkshopAudio } from '../WorkshopAudio';
import type { Game } from './Game';
import { element } from '../dom';

function text(node: HTMLElement, value: string) {
  if (node.textContent !== value) node.textContent = value;
}

const actions: Record<Action['kind'], string> = {
  loot: 'Подобрать', deliver: 'Выдать', pack: 'Упаковать', assemble: 'Собрать', materials: 'Взять детали', collect: 'Взять с ленты', return: 'Вернуть деталь', spare: 'Взять запасную',
};

function nextHint(order: Order, world: World) {
  if (order.part.kind === 'stolen') return 'Воришка уносит деталь. Сбей его комом';
  if (order.part.kind === 'dropped') return 'Подбери уроненную деталь';
  if (order.part.kind === 'lost') return 'Возьми запасную деталь из ящика';
  if (order.part.kind === 'held') return 'Верни деталь на ленту';
  switch (order.stage) {
    case 'parts': return 'Возьми детали из ящика слева';
    case 'bench': return 'Неси детали к верстаку';
    case 'belt': return world.motor.mode === 'hot' ? 'Охлади привод снежным комом' : 'Лента везёт игрушку';
    case 'collect': return 'Забери игрушку у конца ленты';
    case 'pack': return 'Неси игрушку к упаковочному столу';
    case 'window': return `Неси подарок в окно ${order.slot + 1}`;
  }
}

function card(slot: number) {
  const node = document.createElement('div'); node.className = 'order-card'; node.hidden = true;
  const title = document.createElement('strong');
  const windowTag = document.createElement('span'); windowTag.className = 'order-window';
  const meter = document.createElement('div'); meter.className = 'order-meter'; meter.setAttribute('role', 'progressbar');
  meter.setAttribute('aria-label', `Терпение: окно ${slot + 1}`);
  const ghost = document.createElement('i'); ghost.className = 'order-ghost';
  const bar = document.createElement('i'); bar.className = 'order-bar';
  meter.append(ghost, bar); node.append(title, windowTag, meter);
  return { node, title, windowTag, meter, ghost, bar, slot, id: 0, trailing: 1 };
}

export class UIOverlay extends Phaser.Scene {
  private readonly hud = element('hud');
  private readonly result = element('result');
  private readonly progress = element('progress');
  private readonly motor = element('motor-status');
  private readonly integrity = element('integrity');
  private readonly hint = element('hint');
  private readonly restart = element<HTMLButtonElement>('restart');
  private readonly soundButton = element<HTMLButtonElement>('sound');
  private readonly reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  private readonly cards = [card(0), card(1)];
  private readonly alerts = ['motor', 'thief', 'client-1', 'client-2'].map(key => {
    const marker = document.createElement('span'); marker.className = 'edge-alert'; marker.dataset.alert = key; marker.hidden = true;
    return marker;
  });
  private activeGame!: Game;
  private audio!: WorkshopAudio;
  private closing = false;
  private shownScore = 0;

  constructor() { super('UIOverlay'); }

  create({ activeGame, audio }: { activeGame: Game; audio: WorkshopAudio }) {
    this.activeGame = activeGame;
    this.audio = audio;
    this.closing = false;
    this.shownScore = 0;
    this.result.hidden = true;
    this.hud.hidden = false;
    element('orders').replaceChildren(...this.cards.map(c => { c.id = 0; return c.node; }));
    element('edge-alerts').replaceChildren(...this.alerts);
    const lifetime = new AbortController();
    const options = { signal: lifetime.signal };
    const transition = (restart: boolean) => {
      if (this.closing) return;
      this.closing = true;
      this.scene.stop();
      if (restart) activeGame.scene.restart({ audio });
      else {
        element<HTMLInputElement>('menu-sound').checked = audio.enabled;
        activeGame.scene.start('Menu', { audio });
      }
    };
    element('exit').addEventListener('click', () => transition(false), options);
    element('result-menu').addEventListener('click', () => transition(false), options);
    this.restart.addEventListener('click', () => transition(true), options);
    this.soundButton.addEventListener('click', () => {
      audio.setEnabled(!audio.enabled);
      audio.loop('bgm-workshop');
    }, options);
    this.events.once('shutdown', () => { lifetime.abort(); this.hud.hidden = true; this.result.hidden = true; });
    this.update(0, 0);
  }

  update(_time: number, delta: number) {
    const { world, controls } = this.activeGame;
    const action = nextAction(world);
    controls.setActionReady(!!action, action ? actions[action.kind] : 'Действие');
    this.shownScore = this.reduced || world.score - this.shownScore < .7 ? world.score :
      this.shownScore + (world.score - this.shownScore) * (1 - Math.exp(-delta / 155));
    text(this.progress, `Подарков: ${world.delivered} · Очки: ${Math.round(this.shownScore)}`);
    text(this.integrity, `Прочность: ${world.integrity}/3`);
    const mode = world.motor.mode;
    text(this.motor, mode === 'hot' ? 'Привод горячий · лента стоит' : world.motor.sabotage ? 'Диверсант у привода!' : mode === 'cooled' ? 'Привод остыл · лента идёт' : 'Лента работает');
    if (this.motor.dataset.mode !== mode) this.motor.dataset.mode = mode;
    const pressed = String(this.audio.enabled);
    if (this.soundButton.getAttribute('aria-pressed') !== pressed) this.soundButton.setAttribute('aria-pressed', pressed);
    this.hint.dataset.charge = world.charge ? (world.charge >= BIG_CHARGE ? 'large' : 'small') : 'none';
    this.hint.dataset.beats = String(world.rhythm?.beats ?? 0);
    this.updateCards(world, delta);
    this.updateAlerts(world);
    if (world.shiftOver) {
      if (this.result.hidden) {
        element('touch-controls').hidden = true;
        text(element('result-detail'), `Подарков выдали: ${world.delivered}. Очки: ${world.score}.`);
        this.result.hidden = false;
        this.restart.focus({ preventScroll: true });
      }
      text(this.hint, 'Прочность кончилась.');
    } else if (world.rhythm) text(this.hint, `${world.rhythm.beats}/3 · Жми по ритму над коробкой`);
    else if (world.charge >= MAX_CHARGE) text(this.hint, 'Максимум! Отпусти, чтобы бросить');
    else if (world.charge >= BIG_CHARGE) text(this.hint, 'Большой ком: отпусти для броска');
    else if (world.charge) text(this.hint, 'Катай по снегу или отпусти для броска');
    else if (action) text(this.hint, controls.hasTouch ? actions[action.kind] : `E — ${actions[action.kind].toLowerCase()}`);
    else if (world.orders.length) {
      const order = world.orders.find(o => o.id === world.carry?.orderId) ?? world.orders[0];
      if (order) text(this.hint, onSnow(world.player) && order.stage === 'belt' && mode === 'hot' ? 'Зажми бросок на снегу, целься в привод' : nextHint(order, world));
    } else text(this.hint, 'Следующий клиент уже идёт');
  }

  private updateCards(world: World, delta: number) {
    for (const card of this.cards) {
      const order = world.orders.find(o => o.slot === card.slot);
      card.node.hidden = !order;
      if (!order) continue;
      const remaining = patience(order, world.tick);
      if (card.id !== order.id) { card.id = order.id; card.trailing = remaining; }
      card.trailing += (remaining - card.trailing) * (1 - Math.exp(-delta / 1600));
      card.node.dataset.mood = mood(order, world.tick);
      card.node.dataset.stage = order.stage;
      card.node.dataset.part = order.part.kind;
      card.node.classList.toggle('gold', isGold(order.toy));
      text(card.title, TOY_NAME[order.toy]);
      text(card.windowTag, `Окно ${order.slot + 1}${isGold(order.toy) ? ' · ×3' : ''}`);
      card.bar.style.transform = `scaleX(${remaining})`;
      card.ghost.style.transform = `scaleX(${this.reduced ? remaining : card.trailing})`;
      const now = String(Math.ceil(remaining * 100));
      if (card.meter.getAttribute('aria-valuenow') !== now) card.meter.setAttribute('aria-valuenow', now);
    }
  }

  private updateAlerts(world: World) {
    const view = this.activeGame.cameras.main.worldView;
    const thief = world.mice[0];
    const items: ({ p: Point; title: string } | undefined)[] = [
      world.motor.mode === 'hot' || world.motor.sabotage ? { p: MOTOR, title: world.motor.sabotage ? 'Диверсант' : 'Привод' } : undefined,
      thief && world.orders.some(o => o.part.kind === 'stolen') ? { p: thief, title: 'Воришка' } : undefined,
      ...WINDOWS.map((p, slot) => world.orders.some(o => o.slot === slot && mood(o, world.tick) === 'angry') ? { p, title: `Окно ${slot + 1}` } : undefined),
    ];
    const occupied: { x: number; y: number }[] = [];
    this.alerts.forEach((el, index) => {
      const item = items[index];
      if (!item || !view.width || view.contains(item.p.x, item.p.y)) { el.hidden = true; return; }
      const dx = (item.p.x - view.centerX) / view.width, dy = (item.p.y - view.centerY) / view.height;
      const factor = Math.min(.41 / Math.abs(dx), .30 / Math.abs(dy));
      let x = 50 + dx * factor * 100, y = 50 + dy * factor * 100;
      const sideways = Math.abs(dx * factor) >= .40;
      for (let i = 0; i < 4 && occupied.some(p => Math.abs(p.x - x) < 17 && Math.abs(p.y - y) < 8); i++) {
        if (sideways) y += y >= 67 ? -8 : 8;
        else x += x >= 64 ? -18 : 18;
      }
      occupied.push({ x, y });
      el.style.left = `${x}%`; el.style.top = `${y}%`;
      text(el, `${sideways ? dx < 0 ? '‹' : '›' : dy < 0 ? '↑' : '↓'} ${item.title}`);
      el.hidden = false;
    });
  }
}
