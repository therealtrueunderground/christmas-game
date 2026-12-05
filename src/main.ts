import Phaser from 'phaser';
import { VIEW } from './config/hall';
import { Boot } from './game/scenes/Boot';
import { Play } from './game/scenes/Play';
import { App } from './game/ui/App';
import './style.css';

let app: App | null = null;

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'playfield',
  backgroundColor: '#1d1426',
  width: VIEW.width,
  height: VIEW.height,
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

// In development the running game and menus are reachable from the browser console as `game` and `app`.
if (import.meta.env.DEV) Object.assign(window, { game, app });
