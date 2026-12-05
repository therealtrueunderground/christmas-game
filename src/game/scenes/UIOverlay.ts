import Phaser from 'phaser';
import { BIG_CHARGE, MAX_CHARGE, onSnow, type World } from '../../sim/world';
import { mood, isGold, nextAction, patience, TOY_NAME, type Action, type Order } from '../../sim/factory';
import { MOTOR, WINDOWS } from '../../sim/layout';
import { type Point } from '../../sim/geometry';
import type { WorkshopAudio } from '../WorkshopAudio';
import type { Game } from './Game';
import { element } from '../dom';
import { running, runSummary } from '../../sim/run';
import { fever, type RunSummary } from '../../sim/scoring';
import type { UpgradeId } from '../../sim/upgrades';
import { BOSS_ARRIVAL_MS, BOSS_DEADLINE_MS, WAVES } from '../../sim/waves';
import { frameIndex } from '../assets/manifest';
import { saveRecord } from '../records';
import { recordsPanel, timeLabel } from '../RecordsPanel';
import { bindMenuKeys } from '../input/menuKeys';
import { driveProtected } from '../../sim/raids';

function text(node: HTMLElement, value: string) {
  if (node.textContent !== value) node.textContent = value;
}

const actions: Record<Action['kind'], string> = {
  loot: 'Подобрать', deliver: 'Выдать', pack: 'Упаковать', assemble: 'Собрать', materials: 'Взять детали', collect: 'Взять с ленты', return: 'Вернуть деталь', spare: 'Взять запасную',
};

const upgrades: Record<UpgradeId, [string, string, string]> = {
  'fast-snow': ['❄', 'Быстрая лепка', 'Ком растёт на 35% быстрее'],
  'long-ice': ['↔', 'Длинный след', 'Ледяная полоса вдвое длиннее'],
  'dense-drift': ['◈', 'Плотный сугроб', 'Сугробы живут на 50% дольше'],
  'thermal-drive': ['⚙', 'Термозащита', 'Привод нагревается на 30% медленнее'],
  'parts-magnet': ['⤢', 'Магнит деталей', 'Достаёт детали на 50% дальше'],
  'fast-boots': ['»', 'Быстрые сапоги', 'Скорость ходьбы +18%'],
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

function card() {
  const node = document.createElement('div'); node.className = 'order-card'; node.hidden = true;
  const title = document.createElement('strong');
  const windowTag = document.createElement('span'); windowTag.className = 'order-window';
  const meter = document.createElement('div'); meter.className = 'order-meter'; meter.setAttribute('role', 'progressbar');

  const ghost = document.createElement('i'); ghost.className = 'order-ghost';
  const bar = document.createElement('i'); bar.className = 'order-bar';
  meter.append(ghost, bar); node.append(title, windowTag, meter);
  return { node, title, windowTag, meter, ghost, bar, id: 0, trailing: 1 };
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
  private readonly cards = Array.from({ length: 4 }, card);
  private readonly upgradeScreen = element('upgrades');
  private readonly upgradeOptions = element('upgrade-options');
  private readonly save = element<HTMLButtonElement>('save-record');
  private readonly marker = element('shift-fill');
  private readonly waveMarkers = Array.from(element('wave-markers').children);
  private readonly pausedBanner = element('paused');
  private readonly pauseMenu = element('pause-menu');
  private readonly resume = element('resume');
  private readonly touchPause = element('touch-pause');
  private focusBeforePause: HTMLElement | null = null;
  private readonly alerts = ['boss', 'motor', 'thief', 'client-1', 'client-2'].map(key => {
    const marker = document.createElement('span'); marker.className = 'edge-alert'; marker.dataset.alert = key; marker.hidden = true;
    return marker;
  });
  private activeGame!: Game;
  private audio!: WorkshopAudio;
  private closing = false;
  private shownScore = 0;
  private summary: RunSummary | null = null;
  private recordId = '';

  constructor() { super('UIOverlay'); }

  create({ activeGame, audio }: { activeGame: Game; audio: WorkshopAudio }) {
    this.activeGame = activeGame;
    this.audio = audio;
    this.closing = false;
    this.shownScore = 0;
    this.summary = null;
    this.focusBeforePause = null;
    this.recordId = Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2, '0')).join('');
    this.save.disabled = false;
    text(element('record-status'), '');
    this.upgradeScreen.hidden = true;
    this.pauseMenu.hidden = true;
    this.result.hidden = true;
    this.hud.hidden = false;
    this.waveMarkers.forEach((marker, i) => {
      if (marker instanceof HTMLElement) marker.style.left = `${100 * ([0, WAVES[1].durationMs, BOSS_ARRIVAL_MS][i] ?? 0) / BOSS_DEADLINE_MS}%`;
    });
    element('orders').replaceChildren(...this.cards.map(c => { c.id = 0; return c.node; }));
    this.clearAlerts();
    element('edge-alerts').replaceChildren(...this.alerts);
    const lifetime = new AbortController();
    const options = { signal: lifetime.signal };
    const records = recordsPanel(lifetime.signal);
    const recordButtons = [[this.pauseMenu, element('pause-records')], [this.result, element('result-records')]] as const;
    for (const [screen, trigger] of recordButtons) trigger.addEventListener('click', () => records.open(screen, trigger), options);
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
    element('pause-exit').addEventListener('click', () => transition(false), options);
    this.resume.addEventListener('click', () => activeGame.setManualPause(false), options);
    const togglePause = () => activeGame.setManualPause(!activeGame.manualPause);
    this.touchPause.addEventListener('click', togglePause, options);
    element('result-menu').addEventListener('click', () => transition(false), options);
    this.restart.addEventListener('click', () => transition(true), options);
    const toggleSound = () => {
      audio.setEnabled(!audio.enabled);
      activeGame.syncMusic();
    };
    this.soundButton.addEventListener('click', toggleSound, options);
    bindMenuKeys({
      screen: () => !records.root.hidden ? records.root : !this.pauseMenu.hidden ? this.pauseMenu :
        !this.upgradeScreen.hidden ? this.upgradeScreen : !this.result.hidden ? this.result : null,
      escape: () => {
        if (activeGame.attentionPaused || this.closing) return;
        if (!records.root.hidden) records.close();
        else if (!this.result.hidden) transition(false);
        else togglePause();
      },
      shortcut: code => {
        if (activeGame.attentionPaused || this.closing) return false;
        if (code === 'KeyM') { toggleSound(); return true; }
        if (code === 'KeyR' && !this.result.hidden && records.root.hidden) { transition(true); return true; }
        return false;
      },
    }, lifetime.signal);
    this.upgradeOptions.addEventListener('click', event => {
      const button = event.target instanceof Element ? event.target.closest('button') : null;
      if (!button || !activeGame.selectUpgrade(button.dataset.id as UpgradeId)) return;
      this.upgradeScreen.hidden = true;
      this.hud.inert = false;
      this.soundButton.focus({ preventScroll: true });
    }, options);
    this.save.addEventListener('click', () => {
      if (!this.summary || this.save.disabled) return;
      const result = saveRecord(this.recordId, this.summary);
      if (!result) { text(element('record-status'), 'Не удалось сохранить. Проверь, доступно ли хранилище браузера.'); return; }
      this.restart.focus({ preventScroll: true });
      this.save.disabled = true;
      text(element('record-status'), result.placed ? 'Записано на этом устройстве' : 'В пятёрку рекордов не вошло');
    }, options);
    this.events.once('shutdown', () => {
      lifetime.abort();
      this.touchPause.hidden = true;
      this.clearAlerts();
      this.hud.hidden = this.result.hidden = this.upgradeScreen.hidden = this.pausedBanner.hidden = this.pauseMenu.hidden = true;
      this.hud.inert = this.upgradeScreen.inert = this.pauseMenu.inert = this.result.inert = false;
      element('stage').classList.remove('paused-world');
      this.upgradeOptions.replaceChildren();
    });
    this.update(0, 0);
  }

  update(_time: number, delta: number) {
    const { world, controls, run, paused, intro, manualPause, attentionPaused } = this.activeGame;
    if (intro || world.shiftOver) this.clearAlerts();
    this.touchPause.hidden = !controls.hasTouch || world.shiftOver;
    this.pausedBanner.hidden = !attentionPaused || !!this.summary;
    element('stage').classList.toggle('paused-world', paused);
    if (manualPause === this.pauseMenu.hidden) {
      this.pauseMenu.hidden = !manualPause;
      if (manualPause) {
        this.focusBeforePause = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        this.hud.inert = this.upgradeScreen.inert = true;
        this.resume.focus({ preventScroll: true });
      } else {
        this.upgradeScreen.inert = false;
        this.hud.inert = !this.upgradeScreen.hidden;
        this.focusBeforePause?.focus({ preventScroll: true });
        this.focusBeforePause = null;
      }
    }
    if (paused) { controls.showTouch(false); return; }
    const { progression } = run;
    if (progression.phase === 'choosing_upgrade' && this.upgradeScreen.hidden) this.offerUpgrade(progression.wave, progression.choices);
    const playable = running(run) && !intro;
    controls.showTouch(playable);
    this.hud.inert = !this.upgradeScreen.hidden || !!this.summary;
    const action = nextAction(world);
    controls.setActionReady(playable && !!action, action ? actions[action.kind] : 'Действие');
    this.shownScore = world.shiftOver || this.reduced || world.score - this.shownScore < .7 ? world.score :
      this.shownScore + (world.score - this.shownScore) * (1 - Math.exp(-delta / 155));
    text(this.progress, `Подарков: ${world.delivered} · Очки: ${Math.round(this.shownScore)}`);
    const multiplier = fever(run.score);
    const feverLabel = element('fever');
    feverLabel.hidden = multiplier === 1;
    text(feverLabel, `Кураж ×${String(multiplier).replace('.', ',')}`);
    const fraction = Math.min(1, progression.activeMs / BOSS_DEADLINE_MS);
    this.marker.style.transform = `scaleX(${fraction})`;
    const percent = String(Math.floor(fraction * 100));
    const meter = this.marker.parentElement;
    if (meter?.getAttribute('aria-valuenow') !== percent) meter?.setAttribute('aria-valuenow', percent);
    this.waveMarkers.forEach((marker, i) => marker.classList.toggle('current', i === 2 ? run.boss.phase !== 'dormant' : i + 1 === progression.wave));
    const awaitingBoss = progression.wave === 3 && run.boss.phase === 'dormant' && running(run);
    text(element('shift-time'), awaitingBoss ? `♛ через ${timeLabel(Math.max(0, BOSS_ARRIVAL_MS - progression.activeMs + 999))}` :
      `${progression.phase === 'overtime' ? 'Овертайм' : intro ? 'Интро' : `Волна ${progression.wave}`} · ${timeLabel(progression.activeMs)}`);
    text(this.integrity, `Прочность: ${world.integrity}/3`);
    const mode = world.motor.mode;
    text(this.motor, mode === 'hot' ? 'Привод перегрет' : world.motor.sabotage ? 'Диверсант у привода!' : driveProtected(world) ? 'Привод под инеем' : 'Лента работает');
    if (this.motor.dataset.mode !== mode) this.motor.dataset.mode = mode;
    const pressed = String(this.audio.enabled);
    if (this.soundButton.getAttribute('aria-pressed') !== pressed) this.soundButton.setAttribute('aria-pressed', pressed);
    this.hint.dataset.charge = world.charge ? (world.charge >= BIG_CHARGE ? 'large' : 'small') : 'none';
    this.hint.dataset.beats = String(world.rhythm?.beats ?? 0);
    this.updateCards(world, delta);
    if (!intro && !world.shiftOver) this.updateAlerts(world);
    if (world.shiftOver) {
      const summary = runSummary(run);
      if (summary && !this.summary) this.showResult(summary);
      text(this.hint, '');
    } else if (intro) text(this.hint, '');
    else if (world.rhythm) text(this.hint, `${world.rhythm.beats}/3 · Жми по ритму над коробкой`);
    else if (world.charge >= MAX_CHARGE) text(this.hint, 'Максимум! Отпусти, чтобы бросить');
    else if (world.charge >= BIG_CHARGE) text(this.hint, 'Большой ком: отпусти для броска');
    else if (world.charge) text(this.hint, 'Катай по снегу или отпусти для броска');
    else if (action) text(this.hint, controls.hasTouch ? actions[action.kind] : `E — ${actions[action.kind].toLowerCase()}`);
    else if (run.boss.phase === 'stunned') text(this.hint, 'Король оглушён! Бей большим комом');
    else if (run.boss.phase === 'telegraph_charge' || run.boss.phase === 'charging') text(this.hint, 'Вымани Короля на лёд или сугроб');
    else if (world.orders.length) {
      const order = world.orders.find(o => o.id === world.carry?.orderId) ?? world.orders[0];
      if (order) text(this.hint, onSnow(world.player) && order.stage === 'belt' && mode === 'hot' ? 'Зажми бросок на снегу, целься в привод' : nextHint(order, world));
    } else text(this.hint, 'Следующий клиент уже идёт');
  }

  private offerUpgrade(wave: number, choices: readonly UpgradeId[]) {
    text(element('upgrade-kicker'), `Волна ${wave} позади · один подарок мастеру`);
    this.upgradeOptions.replaceChildren(...choices.map(id => {
      const [symbol, title, description] = upgrades[id];
      const button = document.createElement('button');
      button.type = 'button'; button.dataset.id = id;
      const icon = document.createElement('i'); icon.textContent = symbol; icon.setAttribute('aria-hidden', 'true');
      const name = document.createElement('strong'); name.textContent = title;
      const detail = document.createElement('span'); detail.textContent = description;
      button.append(icon, name, detail);
      return button;
    }));
    this.upgradeScreen.hidden = false;
    this.upgradeOptions.querySelector('button')?.focus({ preventScroll: true });
  }

  private showResult(summary: RunSummary) {
    this.summary = summary;
    this.hud.inert = true;
    text(element('result-kicker'), summary.outcome === 'victory' ? 'Новогодняя грамота' : 'Итог ночной смены');
    text(element('result-rank'), summary.rank);
    element('result-rank').setAttribute('aria-label', `Ранг ${summary.rank}`);
    text(element('result-detail'), summary.outcome === 'victory' ? 'Король повержен. Праздник спасён!' : summary.outcome === 'timeout' ?
      'Пять минут истекли. Мышиный Король устоял.' : 'Фабрика потеряла всю прочность.');
    element('result-stats').replaceChildren(...[
      ['Очки', summary.score], ['Подарки', summary.delivered], ['Страйк', summary.maxStrike], ['Серия', summary.maxStreak], ['Время', timeLabel(summary.activeMs)],
    ].map(([label, value]) => {
      const tile = document.createElement('div');
      const caption = document.createElement('dt'); caption.textContent = String(label);
      const number = document.createElement('dd'); number.textContent = String(value);
      tile.append(caption, number); return tile;
    }));
    element('result-toys').replaceChildren(...summary.rareToys.map(toy => {
      const li = document.createElement('li');
      const frame = this.textures.getFrame('toys', frameIndex('toys', toy));
      const icon = document.createElement('canvas');
      icon.width = icon.height = 30; icon.setAttribute('aria-hidden', 'true');
      icon.getContext('2d')?.drawImage(frame.source.image as CanvasImageSource, frame.cutX, frame.cutY, frame.cutWidth, frame.cutHeight, 0, 0, 30, 30);
      li.append(icon, TOY_NAME[toy]);
      return li;
    }));
    if (!summary.rareToys.length) {
      const empty = document.createElement('li'); empty.textContent = 'Редких игрушек нет'; element('result-toys').append(empty);
    }
    this.result.hidden = false;
    this.result.querySelector<HTMLElement>('.certificate')?.focus({ preventScroll: true });
  }

  private updateCards(world: World, delta: number) {
    for (const [index, card] of this.cards.entries()) {
      const order = world.orders[index];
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
      card.meter.setAttribute('aria-label', `Терпение: ${TOY_NAME[order.toy]}, окно ${order.slot + 1}`);
      text(card.windowTag, `Окно ${order.slot + 1}${isGold(order.toy) ? ' · ×3' : ''}`);
      card.bar.style.transform = `scaleX(${remaining})`;
      card.ghost.style.transform = `scaleX(${this.reduced ? remaining : card.trailing})`;
      const now = String(Math.ceil(remaining * 100));
      if (card.meter.getAttribute('aria-valuenow') !== now) card.meter.setAttribute('aria-valuenow', now);
    }
  }

  private clearAlerts() {
    for (const alert of this.alerts) {
      alert.hidden = true;
      text(alert, '');
    }
  }

  private updateAlerts(world: World) {
    const view = this.activeGame.cameras.main.worldView;
    const thief = world.mice[0];
    const { boss } = this.activeGame.run;
    const items: ({ p: Point; title: string } | undefined)[] = [
      boss.phase !== 'dormant' && boss.phase !== 'defeated' ? { p: boss.pos, title: '♛ Король' } : undefined,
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
