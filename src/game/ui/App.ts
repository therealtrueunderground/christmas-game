// Menus and screens around the game: main menu, level and difficulty choice, settings, pause, results, records.
import type Phaser from 'phaser';
import { DIFFICULTIES, LEVELS, levelById, type Difficulty, type LevelId } from '../../config/modes';
import { COMBO_CAP, starsFor } from '../../sim/scoring';
import { GOLD_TOYS, type World, type WorldEvent } from '../../sim/types';
import type { UpgradeId } from '../../sim/upgrades';
import { HEARTS, type SessionOptions } from '../../sim/world';
import { LANGUAGES, languageName, setLanguage, t, type StringKey } from '../../i18n';
import { assetUrl } from '../assets';
import { GameAudio } from '../audio';
import { element } from '../dom';
import { ACTIONS, DEFAULT_BINDINGS, rebind, type BindingAction, type BindingPlayer, type Bindings } from '../input/bindings';
import { keyName, mouseCode } from '../input/keyboard';
import { bindMenuKeys } from '../input/menuKeys';
import { levelUnlocked, readRecords, saveEndless, saveLevel } from '../records';
import type { Play, PlayHost } from '../scenes/Play';
import { readSettings, saveSettings, type Settings } from '../settings';
import { Hud } from './Hud';
import { drawCard, rankFor, shareCard, type CardData } from './shareCard';
import { Toasts } from './Toasts';
import { readTrophies, saveTrophies, SECRET, STYLES, TROPHIES, TROPHY_ICONS, TrophyTracker, earned, unlockedCount, wearing, type Style, type TrophyData } from '../trophies';
import { crownPicture } from '../view/crown';
import { android, keepScreenOn, minimizeApp, nativeApp } from '../native';
import { menuBack } from '../input/menuBack';
import { touchFirst } from '../device';

type ScreenId = 'loading' | 'menu' | 'setup' | 'settings' | 'controls' | 'help' | 'credits' | 'records' | 'trophies' | 'pause' | 'upgrade' | 'result';

/** The picture standing for each earned look. */
const STYLE_ICONS: Record<Style, () => string> = {
  goldenSnow: () => assetUrl('fx/snowball.png'),
  crown: () => crownPicture(),
};

const playerLabel = (player: BindingPlayer) => t(player === 0 ? 'help.player1' : 'help.player2');

const keycap = (code: string) => {
  const key = document.createElement('kbd');
  key.textContent = keyName(code);
  return key;
};

const UPGRADE_ICONS: Record<UpgradeId, string> = {
  'fast-snow': 'fx/snowball.png',
  'long-ice': 'fx/snowflake.png',
  'dense-drift': 'fx/snow_drift.png',
  'thermal-drive': 'props/drive_frozen.png',
  'quick-hands': 'toys/gift_box.png',
  'fast-boots': 'chars/nutcracker_idle.png',
};

const LEVEL_ART: Record<LevelId, string> = {
  'first-shift': 'env/view_dusk.png',
  blizzard: 'env/view_night.png',
  'mouse-king': 'env/view_night.png',
};

export class App {
  readonly hud = new Hud();
  readonly audio = new GameAudio();
  private settings: Settings = readSettings();
  private waiting: { player: BindingPlayer; action: BindingAction } | null = null;
  private stack: ScreenId[] = [];
  private choice: { mode: 'campaign' | 'endless'; level: LevelId; difficulty: Difficulty; players: 1 | 2 } =
    { mode: 'campaign', level: 'first-shift', difficulty: 'normal', players: 1 };
  private current: SessionOptions | null = null;
  private readonly host: PlayHost;
  private readonly nativeBack = menuBack(() => { this.clearBackHint(); minimizeApp(); });
  private backTimer = 0;
  private readonly toasts = new Toasts();
  private readonly trophies: TrophyData = readTrophies();
  private tracker: TrophyTracker | null = null;
  /** What the result card shows; kept until the next shift starts. */
  private card: CardData | null = null;

  constructor(private readonly game: Phaser.Game) {
    setLanguage(this.settings.language);
    this.audio.setVolumes(this.settings.music, this.settings.effects);
    this.host = {
      hud: this.hud,
      audio: this.audio,
      hints: () => this.settings.hints,
      stageLabel: world => (world.phase === 'loot' ? t('hud.loot')
        : world.mode.kind === 'campaign' ? t(`level.${world.mode.level}`)
        : t('hud.wave', { wave: world.wave })),
      pause: () => this.pause(),
      upgrade: (choices, wave, choose) => this.offerUpgrade(choices, wave, choose),
      finish: world => this.showResult(world),
      observe: (events, world) => this.observe(events, world),
      looks: () => ({ goldenSnow: wearing(this.trophies, 'goldenSnow'), crown: wearing(this.trophies, 'crown') }),
    };
    this.bindButtons();
    window.addEventListener('keydown', event => this.captureBinding(event), { capture: true });
    window.addEventListener('pointerdown', event => this.captureMouseBinding(event), { capture: true });
    bindMenuKeys({
      screen: () => this.top(),
      escape: () => this.escape(),
      shortcut: code => {
        if (code !== 'KeyP' || this.stack.length) return false;
        this.playScene()?.escape();
        return true;
      },
    }, new AbortController().signal);
    window.addEventListener('blur', () => { if (this.playing()) this.pause(); });
    // The game is played sideways; turning a phone upright covers it with a hint, so stop the clock.
    window.matchMedia('(orientation: portrait)').addEventListener('change', event => {
      if (touchFirst && event.matches && this.playing()) this.pause();
    });
    // Phones: one Nutcracker, and the help shows the on-screen controls instead of keys.
    if (touchFirst) {
      element('players').closest('.field')?.setAttribute('hidden', '');
      element('set-controls').hidden = true;
    }
    if (android) window.addEventListener('workshop-back', () => this.handleAndroidBack());
    window.addEventListener('workshop-app-state', event => {
      this.clearBackHint();
      if (!(event as CustomEvent<boolean>).detail && this.playing()) this.pause();
    });
    // The apps are always full screen, and iPhone browsers cannot go full screen at all.
    if (nativeApp || !document.fullscreenEnabled) element('set-fullscreen').closest('.field')?.setAttribute('hidden', '');
    this.open('loading');
  }

  // ---- Loading -----------------------------------------------------------------

  loadProgress(share: number) {
    element('loading-bar').style.transform = `scaleX(${share})`;
  }

  loadFailed() {
    const retry = element('loading-retry');
    retry.hidden = false;
    retry.onclick = () => location.reload();
  }

  ready() {
    this.closeAll();
    this.open('menu');
  }

  // ---- Screens -----------------------------------------------------------------

  private top() {
    const id = this.stack[this.stack.length - 1];
    return id ? element(id) : null;
  }

  private open(id: ScreenId) {
    this.clearBackHint();
    const previous = this.top();
    if (previous) previous.hidden = true;
    this.stack.push(id);
    this.show(id);
  }

  private show(id: ScreenId) {
    if (id === 'setup') this.drawSetup();
    if (id === 'settings') this.drawSettings();
    if (id === 'controls') this.drawBindings();
    if (id === 'help') this.drawHelpBindings();
    if (id === 'records') this.drawRecords();
    if (id === 'trophies') this.drawTrophies();
    const screen = element(id);
    screen.hidden = false;
    // preventScroll: a long panel (help, records) opens at its top, not scrolled to the focused button.
    screen.querySelector<HTMLElement>('.button.big, .button, button')?.focus({ preventScroll: true });
  }

  private back() {
    this.waiting = null;
    const closing = this.stack.pop();
    if (closing) element(closing).hidden = true;
    const id = this.stack[this.stack.length - 1];
    if (id) this.show(id);
  }

  private closeAll() {
    this.waiting = null;
    this.clearBackHint();
    for (const id of this.stack) element(id).hidden = true;
    this.stack = [];
  }

  private escape() {
    const id = this.stack[this.stack.length - 1];
    if (!id) return this.playScene()?.escape();
    if (id === 'pause') return this.resume();
    if (id === 'menu' || id === 'loading' || id === 'upgrade' || id === 'result') return;
    this.back();
  }

  private clearBackHint() {
    clearTimeout(this.backTimer);
    this.nativeBack.reset();
    element('android-back-hint').hidden = true;
  }

  private handleAndroidBack() {
    const screen = this.stack.at(-1);
    if (screen === 'result') { this.toMenu(); return; }
    if (screen !== 'menu') { this.escape(); return; }
    const hint = element('android-back-hint');
    hint.hidden = false;
    this.nativeBack.press(performance.now());
    clearTimeout(this.backTimer);
    if (!hint.hidden) this.backTimer = window.setTimeout(() => this.clearBackHint(), 2000);
  }

  private bindButtons() {
    for (const button of document.querySelectorAll<HTMLElement>('[data-go]')) {
      button.addEventListener('click', () => {
        const target = button.dataset.go!;
        if (target === 'campaign' || target === 'endless') {
          this.choice.mode = target;
          this.open('setup');
        } else {
          this.open(target as ScreenId);
        }
      });
    }
    for (const button of document.querySelectorAll<HTMLElement>('[data-back]')) button.addEventListener('click', () => this.back());

    element('setup-start').addEventListener('click', () => {
      const { mode, level, difficulty, players } = this.choice;
      this.start({ mode: mode === 'campaign' ? { kind: 'campaign', level } : { kind: 'endless' }, difficulty, players, seed: 0 });
    });
    element('pause-resume').addEventListener('click', () => this.resume());
    element('pause-restart').addEventListener('click', () => this.restart());
    element('pause-menu').addEventListener('click', () => this.toMenu());
    element('hud-pause').addEventListener('click', () => this.pause());
    element('result-again').addEventListener('click', () => this.restart());
    element('result-share').addEventListener('click', () => void this.share());
    element('result-menu').addEventListener('click', () => this.toMenu());
    element('result-next').addEventListener('click', () => {
      const next = this.nextLevel();
      if (next && this.current) this.start({ ...this.current, mode: { kind: 'campaign', level: next } });
    });

    element<HTMLInputElement>('set-music').addEventListener('input', event => this.changeSettings({ music: Number((event.target as HTMLInputElement).value) / 100 }));
    element<HTMLInputElement>('set-effects').addEventListener('input', event => this.changeSettings({ effects: Number((event.target as HTMLInputElement).value) / 100 }));
    element('set-hints').addEventListener('click', () => this.changeSettings({ hints: !this.settings.hints }));
    element('bindings-reset').addEventListener('click', () => {
      this.waiting = null;
      this.applyBindings(DEFAULT_BINDINGS);
      this.drawBindings();
    });
    element('set-fullscreen').addEventListener('click', () => {
      const request = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
      void request.catch(() => {}).finally(() => this.drawSettings());
    });
  }

  // ---- Choosing a round --------------------------------------------------------------

  private drawSetup() {
    const campaign = this.choice.mode === 'campaign';
    element('setup-title').textContent = t(campaign ? 'setup.campaign' : 'setup.endless');
    element('levels').hidden = !campaign;
    element('endless-text').hidden = campaign;
    const records = readRecords();
    if (!levelUnlocked(records, this.choice.level)) this.choice.level = 'first-shift';

    element('levels').replaceChildren(...LEVELS.map(level => {
      const open = levelUnlocked(records, level.id);
      const stars = records.levels[level.id]?.[this.choice.difficulty]?.stars ?? 0;
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'level';
      card.disabled = !open;
      card.setAttribute('aria-pressed', String(level.id === this.choice.level));
      card.style.backgroundImage = `url(${assetUrl(LEVEL_ART[level.id])})`;
      card.innerHTML = `<b>${LEVELS.indexOf(level) + 1}. ${t(`level.${level.id}`)}</b><span class="stars">${starString(stars)}</span>`
        + `<small>${t(open ? `level.${level.id}.text` : 'level.locked')}</small>`;
      card.addEventListener('click', () => { this.choice.level = level.id; this.drawSetup(); });
      return card;
    }));

    this.segmented('difficulty', DIFFICULTIES.map(d => ({ value: d, label: t(`difficulty.${d}`) })), this.choice.difficulty, d => {
      this.choice.difficulty = d;
      this.drawSetup();
    });
    element('difficulty-text').textContent = t(`difficulty.${this.choice.difficulty}.text`);
    if (touchFirst) this.choice.players = 1;
    this.segmented('players', [{ value: 1 as const, label: t('players.one') }, { value: 2 as const, label: t('players.two') }], this.choice.players, p => {
      this.choice.players = p;
      this.drawSetup();
    });
  }

  private segmented<T extends string | number>(id: string, options: { value: T; label: string }[], selected: T, pick: (value: T) => void) {
    const focused = document.activeElement instanceof HTMLElement && element(id).contains(document.activeElement)
      ? document.activeElement.dataset.value : undefined;
    element(id).replaceChildren(...options.map(option => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = option.label;
      button.dataset.value = String(option.value);
      button.setAttribute('role', 'radio');
      button.setAttribute('aria-checked', String(option.value === selected));
      button.addEventListener('click', () => pick(option.value));
      return button;
    }));
    if (focused) element(id).querySelector<HTMLElement>(`[data-value="${focused}"]`)?.focus();
  }

  // ---- Settings -------------------------------------------------------------------

  private drawSettings() {
    // The slider's fill and the speaker icon follow the volume; at zero the icon is crossed out.
    const volume = (id: 'music' | 'effects', level: number, on: string, off: string) => {
      const input = element<HTMLInputElement>(`set-${id}`);
      input.value = String(Math.round(level * 100));
      input.style.setProperty('--value', `${input.value}%`);
      element<HTMLImageElement>(`set-${id}-icon`).src = assetUrl(level > 0 ? on : off);
    };
    volume('music', this.settings.music, 'ui/icon_music.png', 'ui/icon_music_off.png');
    volume('effects', this.settings.effects, 'ui/icon_sound.png', 'ui/icon_sound_off.png');
    element('set-hints').textContent = t(this.settings.hints ? 'settings.on' : 'settings.off');
    element('set-hints').setAttribute('aria-pressed', String(this.settings.hints));
    element('set-fullscreen').textContent = t(document.fullscreenElement ? 'settings.on' : 'settings.off');
    element('set-fullscreen').setAttribute('aria-pressed', String(Boolean(document.fullscreenElement)));
    this.segmented('set-language', LANGUAGES.map(l => ({ value: l, label: languageName(l) })), this.settings.language, language => {
      this.changeSettings({ language });
      setLanguage(language);
    });
  }

  private changeSettings(change: Partial<Settings>) {
    this.settings = { ...this.settings, ...change };
    saveSettings(this.settings);
    this.audio.setVolumes(this.settings.music, this.settings.effects);
    this.drawSettings();
  }

  private get bindings() {
    return this.settings.bindings ?? DEFAULT_BINDINGS;
  }

  private drawBindings(note = '') {
    const focused = document.activeElement?.id;
    element('binding-columns').replaceChildren(...([0, 1] as const).map(player => {
      const column = document.createElement('div');
      const title = document.createElement('h3');
      title.textContent = playerLabel(player);
      column.append(title);
      for (const action of ACTIONS) {
        const row = document.createElement('div');
        row.className = 'field';
        const label = document.createElement('span');
        label.id = `binding-label-${player}-${action}`;
        label.textContent = t(`controls.${action}`);
        const button = document.createElement('button');
        button.className = 'button binding-key';
        button.type = 'button';
        button.id = `binding-${player}-${action}`;
        button.setAttribute('aria-labelledby', `${label.id} ${button.id}`);
        const primary = this.bindings[player][action][0];
        button.append(primary ? keycap(primary) : t('controls.unbound'));
        button.onclick = () => {
          this.drawBindings();
          const active = element<HTMLButtonElement>(button.id);
          this.waiting = { player, action };
          active.textContent = t('controls.press');
          active.focus({ preventScroll: true });
        };
        row.append(label, button);
        column.append(row);
      }
      return column;
    }));
    element('binding-note').textContent = note;
    if (focused) document.getElementById(focused)?.focus({ preventScroll: true });
  }

  private captureBinding(event: KeyboardEvent) {
    const waiting = this.waiting;
    if (!waiting) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (event.repeat || event.isComposing) return;
    this.waiting = null;
    if (event.code === 'Escape') {
      this.drawBindings();
      return;
    }

    this.assignBinding(waiting, event.code, event.altKey || event.ctrlKey || event.metaKey);
  }

  /** A mouse button pressed while a binding waits is bound like a key, and its click does nothing else. */
  private captureMouseBinding(event: PointerEvent) {
    const waiting = this.waiting;
    if (!waiting || event.pointerType !== 'mouse' || event.button < 0 || event.button > 2) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    // The left button's click would press whatever is under the cursor, the right one opens the browser menu.
    const follows = event.button === 0 ? 'click' : event.button === 2 ? 'contextmenu' : null;
    if (follows) window.addEventListener(follows, swallow => { swallow.preventDefault(); swallow.stopImmediatePropagation(); }, { capture: true, once: true });
    this.waiting = null;
    this.assignBinding(waiting, mouseCode(event.button), false);
  }

  private assignBinding(waiting: { player: BindingPlayer; action: BindingAction }, code: string, modified: boolean) {
    const result = rebind(this.bindings, waiting.player, waiting.action, code);
    if (result.reason || modified) {
      this.drawBindings(t('controls.reserved'));
      return;
    }
    this.applyBindings(result.bindings);
    const taken = result.taken;
    this.drawBindings(taken ? t('controls.taken', {
      key: keyName(code), player: playerLabel(taken.player), action: t(`controls.${taken.action}`),
    }) : '');
  }

  private applyBindings(bindings: Bindings) {
    this.changeSettings({ bindings });
    this.playScene()?.setBindings(bindings);
  }

  private drawHelpBindings() {
    element('help-bindings').replaceChildren(...ACTIONS.map(action => {
      const row = document.createElement('tr');
      row.insertCell().textContent = t(action === 'action' ? 'help.action' : action === 'snow' ? 'help.throw' : `controls.${action}`);
      for (const layout of this.bindings) {
        const codes = layout[action];
        row.insertCell().append(...(codes.length ? codes.map(keycap) : [t('controls.unbound')]));
      }
      return row;
    }));
  }

  // ---- Records --------------------------------------------------------------------

  private drawRecords() {
    const records = readRecords();
    const header = `<tr><th></th>${DIFFICULTIES.map(d => `<th>${t(`difficulty.${d}`)}</th>`).join('')}</tr>`;
    const rows = LEVELS.map(level => `<tr><th>${t(`level.${level.id}`)}</th>${DIFFICULTIES.map(d => {
      const best = records.levels[level.id]?.[d];
      return `<td>${best ? `<span class="stars">${starString(best.stars)}</span> ${best.score.toLocaleString()}` : '—'}</td>`;
    }).join('')}</tr>`);
    element('records-levels').innerHTML = header + rows.join('');
    const endless = element('records-endless');
    endless.innerHTML = records.endless.length
      ? records.endless.map(e => `<li><b>${e.score.toLocaleString()}</b> · ${t('records.wave', { wave: e.wave })} · ${t(`difficulty.${e.difficulty}`)}${e.players === 2 ? ` · ${t('records.coop')}` : ''}</li>`).join('')
      : `<li class="empty">${t('records.empty')}</li>`;
  }

  // ---- Trophies -------------------------------------------------------------------

  private drawTrophies() {
    const data = this.trophies;
    element('trophies-count').textContent = t('trophies.count', { n: unlockedCount(data), total: TROPHIES.length });
    element('trophies-list').replaceChildren(...TROPHIES.map(id => {
      const open = Boolean(data.unlocked[id]);
      const hidden = !open && SECRET.has(id);
      const item = document.createElement('li');
      item.className = `trophy${open ? ' open' : ''}`;
      const picture = document.createElement(hidden ? 'span' : 'img');
      if (picture instanceof HTMLImageElement) { picture.src = assetUrl(TROPHY_ICONS[id]); picture.alt = ''; } else picture.textContent = '?';
      picture.classList.add('trophy-icon');
      const words = document.createElement('div');
      const name = document.createElement('b');
      name.textContent = hidden ? t('trophies.secret') : t(`trophy.${id}`);
      const text = document.createElement('small');
      text.textContent = hidden ? t('trophies.secret.text') : t(`trophy.${id}.text`);
      words.append(name, text);
      if (id === 'keeper' && !open) {
        const progress = document.createElement('small');
        progress.className = 'trophy-progress';
        progress.textContent = t('trophies.keeper.progress', { n: data.gold.length });
        words.append(progress);
      }
      item.append(picture, words);
      return item;
    }));
    element('trophies-styles').replaceChildren(...STYLES.map(style => {
      const row = document.createElement('div');
      row.className = 'field style';
      const picture = document.createElement('img');
      picture.src = STYLE_ICONS[style]();
      picture.alt = '';
      const words = document.createElement('div');
      const name = document.createElement('b');
      name.textContent = t(`style.${style}`);
      const text = document.createElement('small');
      text.textContent = earned(data, style) ? t(`style.${style}.text`) : t(`style.${style}.lock`);
      words.append(name, text);
      row.classList.toggle('locked', !earned(data, style));
      if (!earned(data, style)) {
        const tag = document.createElement('span');
        tag.className = 'tag';
        tag.textContent = t('trophies.locked');
        row.append(picture, words, tag);
        return row;
      }
      const toggle = document.createElement('button');
      toggle.type = 'button';
      toggle.id = `style-${style}`;
      toggle.className = 'toggle';
      const on = data.wearing[style];
      toggle.setAttribute('aria-pressed', String(on));
      toggle.setAttribute('aria-label', `${t(`style.${style}`)}: ${t(on ? 'settings.on' : 'settings.off')}`);
      toggle.textContent = t(on ? 'settings.on' : 'settings.off');
      toggle.onclick = () => {
        data.wearing[style] = !data.wearing[style];
        saveTrophies(data);
        this.drawTrophies();
        element(toggle.id).focus({ preventScroll: true });
      };
      row.append(picture, words, toggle);
      return row;
    }));
  }

  /** Each step's events: unlocked trophies and earned looks pop up in the corner with a chime. */
  private observe(events: readonly WorldEvent[], world: World) {
    const found = this.tracker?.observe(events, world);
    if (!found) return;
    for (const id of found.trophies) {
      this.audio.cue('trophy');
      this.toasts.show(assetUrl(TROPHY_ICONS[id]), t('trophies.toast'), t(`trophy.${id}`));
    }
    for (const style of found.rewards) this.toasts.show(STYLE_ICONS[style](), t('trophies.reward'), t(`style.${style}`));
  }

  private async share() {
    const button = element<HTMLButtonElement>('result-share');
    const note = element('result-share-note');
    if (!this.card || button.disabled) return;
    button.disabled = true;
    note.textContent = '';
    try {
      const canvas = await drawCard(this.card);
      const outcome = await shareCard(canvas, `nutcracker-${this.card.rank}-${Date.now()}.png`);
      if (outcome === 'saved') note.textContent = t('card.saved');
    } catch {
      note.textContent = t('card.failed');
    } finally {
      button.disabled = false;
    }
  }

  // ---- A round ----------------------------------------------------------------------

  private playScene() {
    return this.game.scene.isActive('play') || this.game.scene.isPaused('play') ? this.game.scene.getScene('play') as Play : null;
  }

  private playing() {
    return this.game.scene.isActive('play') && this.stack.length === 0;
  }

  private start(options: SessionOptions) {
    this.current = { ...options, seed: Math.floor(Math.random() * 2 ** 31) };
    this.tracker = new TrophyTracker(this.trophies);
    this.card = null;
    this.closeAll();
    this.hud.setPaused(false);
    this.audio.setPaused(false);
    this.game.scene.stop('play');
    this.game.scene.start('play', { options: this.current, host: this.host, bindings: this.bindings });
    keepScreenOn(true);
  }

  private restart() {
    if (this.current) this.start(this.current);
  }

  private pause() {
    if (!this.playing()) return;
    this.game.scene.pause('play');
    this.hud.setPaused(true);
    this.audio.setPaused(true);
    keepScreenOn(false);
    this.open('pause');
  }

  private resume() {
    this.closeAll();
    this.hud.setPaused(false);
    this.audio.setPaused(false);
    this.game.scene.resume('play');
    keepScreenOn(true);
  }

  private toMenu() {
    keepScreenOn(false);
    this.game.scene.stop('play');
    this.audio.stopMusic();
    this.audio.setPaused(false);
    this.hud.hide();
    this.closeAll();
    this.open('menu');
  }

  private offerUpgrade(choices: readonly UpgradeId[], wave: number, choose: (id: UpgradeId) => void) {
    element('upgrade-title').textContent = t('upgrade.title', { wave });
    element('upgrade-cards').replaceChildren(...choices.map(id => {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'card';
      card.innerHTML = `<img alt="" src="${assetUrl(UPGRADE_ICONS[id])}"><b>${t(`upgrade.${id}`)}</b><small>${t(`upgrade.${id}.text`)}</small>`;
      card.addEventListener('click', () => { choose(id); this.closeAll(); keepScreenOn(true); });
      return card;
    }));
    keepScreenOn(false);
    this.open('upgrade');
  }

  private nextLevel(): LevelId | null {
    if (this.current?.mode.kind !== 'campaign') return null;
    const index = LEVELS.findIndex(l => l.id === (this.current!.mode as { level: LevelId }).level);
    return LEVELS[index + 1]?.id ?? null;
  }

  private showResult(world: World) {
    keepScreenOn(false);
    const won = world.phase === 'won';
    const bestCombo = Math.min(COMBO_CAP, world.combo.best);
    const stats: [StringKey, string][] = [
      ['result.score', world.score.toLocaleString(document.documentElement.lang)],
      ['result.delivered', String(world.delivered)],
      ['result.combo', bestCombo >= 2 ? `×${bestCombo}` : '—'],
    ];
    let title: StringKey, detail: StringKey, record = '';
    let stars = 0;
    if (world.mode.kind === 'campaign') {
      const level = levelById(world.mode.level);
      stars = starsFor(level, world.tuning.scoreBar, world.score, won);
      title = won ? 'result.won' : 'result.lost';
      detail = won ? (level.king ? 'result.won.king' : 'result.won.level') : world.lossReason === 'time' ? 'result.lost.time' : 'result.lost.integrity';
      if (won && saveLevel(level.id, world.difficulty, { score: world.score, stars })) record = t('result.record');
    } else {
      title = 'result.endless';
      detail = 'result.lost.integrity';
      stats.push(['result.wave', String(world.wave)]);
      const place = saveEndless({ score: world.score, wave: world.wave, delivered: world.delivered, players: world.players.length as 1 | 2,
        difficulty: world.difficulty, date: new Date().toISOString() });
      if (place === 1) record = t('result.record');
      else if (place) record = t('result.place', { place });
    }

    this.hud.hide();
    this.audio.stopMusic();
    this.audio.cue(won ? 'win' : 'fail');
    element<HTMLImageElement>('result-art').src = assetUrl(won ? 'ui/result_win.png' : 'ui/result_lose.png');
    element('result-title').textContent = t(title);
    element('result-detail').textContent = t(detail);
    element('result-stars').innerHTML = world.mode.kind === 'campaign' ? starString(stars) : '';
    element('result-stats').innerHTML = stats.map(([key, value]) => `<div><dt>${t(key)}</dt><dd>${value}</dd></div>`).join('');
    element('result-record').textContent = record;
    element('result-next').hidden = !(won && this.nextLevel());
    const campaign = world.mode.kind === 'campaign';
    this.card = {
      rank: rankFor({ campaign, won, stars, heartsLost: HEARTS - world.integrity, wave: world.wave }),
      won,
      title: t(title),
      subtitle: world.mode.kind === 'campaign' ? t(`level.${world.mode.level}`) : t('hud.wave', { wave: world.wave }),
      stars: campaign ? stars : null,
      stats: stats.map(([key, value]) => [t(key), value] as [string, string]),
      toysSaved: new Set(GOLD_TOYS.filter(toy => this.tracker?.goldThisShift.has(toy))),
      trophies: { ...this.trophies.unlocked },
      newTrophies: [...this.tracker?.unlockedThisShift ?? []],
    };
    element('result-share-note').textContent = '';
    this.open('result');
  }
}

/** Three stars, earned ones filled. Returns HTML. */
/** Three of the artist's stars, filled or empty, with the count for screen readers. */
const starString = (stars: number) => `<span class="sr-only">${stars}/3</span>`
  + [0, 1, 2].map(i => `<img src="${assetUrl(i < stars ? 'ui/icon_star.png' : 'ui/icon_star_empty.png')}" alt="">`).join('');
