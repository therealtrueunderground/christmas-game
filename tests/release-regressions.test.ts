import { afterEach, expect, test, vi } from 'vitest';
import { FactoryView } from '../src/game/FactoryView';
import { WorkshopAudio } from '../src/game/WorkshopAudio';
import { Game } from '../src/game/scenes/Game';
import { UIOverlay } from '../src/game/scenes/UIOverlay';
import { queueOrder, tickFactory, type FactoryEvent } from '../src/sim/factory';
import { createFrameClock } from '../src/sim/frameClock';
import { createRun, tickRun } from '../src/sim/run';
import { BOSS_ARRIVAL_MS } from '../src/sim/waves';
import { createWorld, TICK_MS } from '../src/sim/world';

vi.mock('phaser', () => ({ default: { Scene: class {} } }));
afterEach(() => vi.unstubAllGlobals());

function element() {
  const attributes = new Map<string, string>();
  return { hidden: false, textContent: '', dataset: {}, style: {}, inert: false,
    classList: { toggle() {} }, setAttribute: (name: string, value: string) => attributes.set(name, value),
    getAttribute: (name: string) => attributes.get(name) };
}

test('the first intro frame hides every marker left visible by the preceding shift', () => {
  const run = createRun(42);
  const root = element();
  vi.stubGlobal('document', { getElementById: () => root });
  const alerts = Array.from({ length: 5 }, () => ({ ...element(), textContent: 'Старое предупреждение' }));
  const ui = Object.assign(Object.create(UIOverlay.prototype), {
    activeGame: { world: run.world, run, intro: true, paused: false, manualPause: false, attentionPaused: false,
      controls: { showTouch() {}, setActionReady() {}, hasTouch: false } },
    alerts, audio: { enabled: false }, pausedBanner: element(), pauseMenu: { ...element(), hidden: true },
    upgradeScreen: { ...element(), hidden: true }, touchPause: element(), hud: element(), progress: element(), integrity: element(),
    motor: element(), soundButton: element(), marker: element(), waveMarkers: [], hint: element(), cards: [], shownScore: 0,
  }) as UIOverlay;
  ui.update(0, TICK_MS);
  expect(alerts.every(a => a.hidden && a.textContent === '')).toBe(true);
});

function art(x: number, y: number, key: string, frame: number) {
  return {
    x, y, texture: { key }, frame: { name: frame }, visible: true, alpha: 1,
    setOrigin() { return this; }, setDepth() { return this; }, setScale() { return this; },
    setTint() { return this; }, clearTint() { return this; }, setAngle() { return this; }, destroy() {},
    setVisible(visible: boolean) { this.visible = visible; return this; },
    setTexture(key: string, frame: number) { this.texture.key = key; return this.setFrame(frame); },
    setFrame(frame: number) { this.frame.name = frame; return this; },
    setPosition(x: number, y: number) { this.x = x; this.y = y; return this; },
    setAlpha(alpha: number) { this.alpha = alpha; return this; },
  };
}

test('expiry shows the departing customer before revealing the next order at the same window', () => {
  const fluent = () => chain;
  const chain = { clear: fluent, setDepth: fluent, setOrigin: fluent, fillStyle: fluent, fillRoundedRect: fluent,
    lineStyle: fluent, lineBetween: fluent, strokeRoundedRect: fluent, fillCircle: fluent, fillEllipse: fluent,
    strokeEllipse: fluent };
  const clients: ReturnType<typeof art>[] = [];
  const scene = { textures: { exists: () => false }, add: {
    graphics: () => chain, text: () => chain,
    image(x: number, y: number, key: string, frame: number) {
      const sprite = art(x, y, key, frame);
      if (key === 'clients') clients.push(sprite);
      return sprite;
    },
  } } as unknown as ConstructorParameters<typeof FactoryView>[0];
  const view = new FactoryView(scene, false);
  const world = createWorld(7, 1);
  const former = world.orders[0]!;
  queueOrder(world, 0, former.slot);
  const next = world.orders[1]!;
  view.draw(world, 1, 0, 0);
  former.until = ++world.tick;
  const events: FactoryEvent[] = [];
  tickFactory(world, true, events);
  events.forEach(event => view.event(event));
  view.draw(world, 1, 400, 400);
  const client = clients[former.slot]!;
  expect(world.orders.map(order => order.id)).toEqual([next.id]);
  expect(world.integrity).toBe(2);
  expect(client.frame.name).toBe(2);
  expect(client.alpha).toBeLessThan(1);
  view.draw(world, 1, 800, 400);
  expect(client.frame.name).toBe(0);
  expect(client.alpha).toBe(1);
});

class Param {
  value = 1;
  ramps: [number, number][] = [];
  setValueAtTime(value: number) { this.value = value; }
  cancelScheduledValues() {}
  linearRampToValueAtTime(value: number, time: number) { this.ramps.push([value, time]); }
}
class Gain {
  gain = new Param();
  connect(node: Gain) { return node; }
  disconnect() {}
}
class Source {
  buffer: { marker: number } | null = null;
  loop = false;
  playbackRate = new Param();
  started = false;
  ends: number[] = [];
  volume?: Gain;
  connect(node: Gain) { return this.volume = node; }
  disconnect() {}
  addEventListener() {}
  start() { this.started = true; }
  stop(when = 0) { this.ends.push(when); }
}
class WebAudio {
  static current: WebAudio;
  currentTime = 2;
  destination = new Gain();
  sources: Source[] = [];
  constructor() { WebAudio.current = this; }
  resume() { return Promise.resolve(); }
  suspend() { return Promise.resolve(); }
  createGain() { return new Gain(); }
  createBufferSource() { const source = new Source(); this.sources.push(source); return source; }
  async decodeAudioData(data: ArrayBuffer) { return { marker: new Uint8Array(data)[0] }; }
}

test('the live boss arrival starts its recorded theme while the workshop fades out over 1.2–1.5 seconds', async () => {
  vi.stubGlobal('AudioContext', WebAudio);
  const audio = new WorkshopAudio(new Map([
    ['bgm-workshop', Uint8Array.of(1).buffer], ['bgm-boss', Uint8Array.of(2).buffer],
    ['sfx-boss-laugh', Uint8Array.of(3).buffer],
  ]));
  audio.setEnabled(true);
  audio.loop('bgm-workshop');
  const run = createRun(11);
  const input = { move: { x: 0, y: 0 }, commands: [] };
  for (let i = 0; i < 300; i++) tickRun(run, input);
  if (run.progression.phase !== 'wave_active') throw Error('expected a running shift');
  run.progression = { ...run.progression, wave: 3, activeMs: BOSS_ARRIVAL_MS - TICK_MS, waveMs: BOSS_ARRIVAL_MS - 140_000 - TICK_MS };
  const game = Object.assign(Object.create(Game.prototype), {
    run, audio, skip: [], clock: createFrameClock(), viewTime: 0, freshFrame: false,
    controls: { read: () => input, aim: () => null },
    tutorial: { draw() {} }, view: { draw() {}, burst() {} }, bossView: { draw() {} },
  }) as Game;
  await vi.waitFor(() => expect(WebAudio.current.sources.filter(s => s.loop && s.started).map(s => s.buffer?.marker)).toEqual([1]));
  game.update(0, TICK_MS);
  expect(run.boss.phase).toBe('intro');
  await vi.waitFor(() => expect(WebAudio.current.sources.filter(s => s.loop && s.started).map(s => s.buffer?.marker)).toEqual([1, 2]));
  const [workshop, boss] = WebAudio.current.sources.filter(s => s.loop);
  const fadeOut = workshop?.volume?.gain.ramps.at(-1);
  const fadeIn = boss?.volume?.gain.ramps.at(-1);
  expect(fadeOut?.[0]).toBe(0);
  expect(fadeIn?.[0]).toBeGreaterThan(0);
  expect(fadeOut?.[1]).toBe(fadeIn?.[1]);
  expect(workshop?.ends).toEqual([fadeOut?.[1]]);
  expect(fadeOut![1] - WebAudio.current.currentTime).toBeGreaterThanOrEqual(1.2);
  expect(fadeOut![1] - WebAudio.current.currentTime).toBeLessThanOrEqual(1.5);
  audio.stopRound();
  expect(boss?.ends.at(-1)).toBe(0);
  expect(workshop?.ends.at(-1)).toBe(0);
});
