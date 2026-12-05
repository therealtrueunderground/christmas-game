import Phaser from 'phaser';
import { Boot } from './game/scenes/Boot';
import { Menu } from './game/scenes/Menu';
import { Game } from './game/scenes/Game';
import { UIOverlay } from './game/scenes/UIOverlay';
import './style.css';

new Phaser.Game({
  type: Phaser.CANVAS,
  parent: 'playfield',
  backgroundColor: '#242d3b',
  pixelArt: true,
  width: 1280,
  height: 720,
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  audio: { noAudio: true },
  input: { keyboard: false, mouse: false, touch: false, gamepad: false },
  scene: [Boot, Menu, Game, UIOverlay],
});
