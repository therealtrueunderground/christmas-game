import Phaser from 'phaser';
import { viewFor } from './config/hall';
import { Boot } from './game/scenes/Boot';
import { Play } from './game/scenes/Play';
import { App } from './game/ui/App';
import { android, bindAndroid } from './game/android';
import { element } from './game/dom';
import { touchFirst } from './game/device';
import './style.css';

let app: App | null = null;
const lifetime = new AbortController();
document.documentElement.classList.toggle('native-android', android);
document.documentElement.classList.toggle('touch', touchFirst);

const stage = element('stage');
const view = () => viewFor(stage.clientWidth, stage.clientHeight);
const start = view();

const game = new Phaser.Game({
  // WebGL where the device has it (much faster on phones), canvas otherwise.
  type: Phaser.AUTO,
  parent: 'playfield',
  backgroundColor: '#1d1426',
  width: start.width,
  height: start.height,
  pixelArt: true,
  roundPixels: true,
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  // Sound and keyboard are handled outside Phaser (see game/audio.ts and game/input/).
  audio: { noAudio: true },
  input: { keyboard: false, mouse: true, touch: false, gamepad: false },
  scene: [
    new Boot({
      progress: share => app?.loadProgress(share),
      ready: () => app?.ready(),
      failed: () => app?.loadFailed(),
    }),
    Play,
  ],
});

app = new App(game);

// The game picture always has the shape of the screen, so there are no empty bars around it.
const fitView = () => {
  const { width, height } = view();
  if (width !== game.scale.gameSize.width || height !== game.scale.gameSize.height) game.scale.setGameSize(width, height);
};
new ResizeObserver(fitView).observe(stage);

bindAndroid(lifetime.signal);
game.events.once('destroy', () => lifetime.abort());

// In development the running game and menus are reachable from the browser console as `game` and `app`.
if (import.meta.env.DEV) Object.assign(window, { game, app });
