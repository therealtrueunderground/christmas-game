// The trophy crown: a small pixel crown on the Nutcracker's shako. There is no picture for it in the
// art pack, so it is drawn here from a tiny pixel map in the pack's palette.
import type Phaser from 'phaser';

export const CROWN_KEY = 'crown';

const PIXELS = [
  '..o...o...o..',
  '.oYo.oYo.oYo.',
  '.oYYoYYYoYYo.',
  '.oYYYYYYYYYo.',
  '.oYrYYbYYrYo.',
  '.oYYYYYYYYYo.',
  '.ooooooooooo.',
];
const COLORS: Record<string, string> = { o: '#6b3f10', Y: '#ffd45a', r: '#d8343c', b: '#5ab4ff' };
/** Size of one crown pixel in hall units: about the size of a pixel of the characters' art. */
const DOT = 3;

const WIDTH = PIXELS[0]!.length * DOT, HEIGHT = PIXELS.length * DOT;

function drawCrown(context: CanvasRenderingContext2D, dot = DOT) {
  PIXELS.forEach((row, y) => [...row].forEach((cell, x) => {
    const color = COLORS[cell];
    if (!color) return;
    context.fillStyle = color;
    context.fillRect(x * dot, y * dot, dot, dot);
  }));
}

export function makeCrownTexture(scene: Phaser.Scene) {
  if (scene.textures.exists(CROWN_KEY)) return;
  const canvas = scene.textures.createCanvas(CROWN_KEY, WIDTH, HEIGHT);
  if (!canvas) return;
  drawCrown(canvas.context);
  canvas.refresh();
}

/** The same crown as a picture for the HTML interface, `dot` screen pixels per crown pixel. */
export function crownPicture(dot = 8) {
  const canvas = document.createElement('canvas');
  canvas.width = PIXELS[0]!.length * dot; canvas.height = PIXELS.length * dot;
  const context = canvas.getContext('2d');
  if (context) drawCrown(context, dot);
  return canvas.toDataURL();
}

/** Where the top of the head is in each frame of a sheet: the highest opaque pixel, in frame pixels. */
export type HeadTops = Map<string, { x: number; y: number }>;

export function measureHeadTops(scene: Phaser.Scene, sheets: readonly string[]): HeadTops {
  const tops: HeadTops = new Map();
  for (const key of sheets) {
    const texture = scene.textures.get(key);
    const source = texture.getSourceImage() as CanvasImageSource & { width: number; height: number };
    const canvas = document.createElement('canvas');
    canvas.width = source.width; canvas.height = source.height;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) continue;
    context.drawImage(source, 0, 0);
    for (const name of texture.getFrameNames(false).concat(texture.frameTotal === 1 ? ['__BASE'] : [])) {
      const frame = texture.get(name);
      const pixels = context.getImageData(frame.cutX, frame.cutY, frame.cutWidth, frame.cutHeight).data;
      top: for (let y = 0; y < frame.cutHeight; y++) {
        for (let x = 0; x < frame.cutWidth; x++) {
          if (pixels[(y * frame.cutWidth + x) * 4 + 3]! < 128) continue;
          tops.set(`${key}:${name}`, { x, y });
          break top;
        }
      }
    }
  }
  return tops;
}
