// The New Year card with a shift's result: drawn on a canvas, saved as a PNG or handed to the
// phone's share sheet, so players can post it to Telegram or stories.
import { t } from '../../i18n';
import { GOLD_TOYS, type Toy } from '../../sim/types';
import { assetUrl } from '../assets';
import { SECRET, TROPHIES, TROPHY_ICONS, type TrophyId } from '../trophies';
import { FONT } from '../view/layers';

export type Rank = 'S' | 'A' | 'B' | 'C';

/**
 * A campaign shift: S for three stars without losing a heart, then A, B, C by stars; a lost shift is C.
 * An endless shift by the wave it reached.
 */
export function rankFor(result: { campaign: boolean; won: boolean; stars: number; heartsLost: number; wave: number }): Rank {
  if (!result.campaign) return result.wave >= 6 ? 'S' : result.wave >= 4 ? 'A' : result.wave >= 2 ? 'B' : 'C';
  if (!result.won) return 'C';
  if (result.stars >= 3) return result.heartsLost ? 'A' : 'S';
  return result.stars === 2 ? 'B' : 'C';
}

export type CardData = {
  rank: Rank;
  won: boolean;
  title: string;
  subtitle: string;
  stars: number | null;
  stats: readonly [string, string][];
  toysSaved: ReadonlySet<Toy>;
  trophies: Partial<Record<TrophyId, number>>;
  newTrophies: readonly TrophyId[];
};

const W = 1080, H = 1350;
const PLUM = '#2a1622', PLUM_LIGHT = '#3d2130', CREAM = '#fff4dc', GOLD = '#ffd45a', MUTED = '#b89a8e';
const RANK_COLORS: Record<Rank, string> = { S: '#ffd45a', A: '#ff8a5a', B: '#7fd6ff', C: '#c9b2c4' };

function load(path: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`Could not load ${path}`));
    image.src = assetUrl(path);
  });
}

/** Text with the dark outline the game uses everywhere. */
function label(g: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, color: string, align: CanvasTextAlign = 'center') {
  g.font = `bold ${size}px ${FONT}`;
  g.textAlign = align;
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  g.lineWidth = Math.max(4, size / 6);
  g.strokeStyle = PLUM;
  g.strokeText(text, x, y);
  g.fillStyle = color;
  g.fillText(text, x, y);
}

/** Draws a picture into a box, keeping its shape, dimmed when not earned. */
function icon(g: CanvasRenderingContext2D, image: HTMLImageElement, x: number, y: number, size: number, lit: boolean) {
  const scale = Math.min(size / image.width, size / image.height);
  const w = image.width * scale, h = image.height * scale;
  g.save();
  g.globalAlpha = lit ? 1 : .28;
  g.filter = lit ? 'none' : 'grayscale(1)';
  g.drawImage(image, x + (size - w) / 2, y + (size - h) / 2, w, h);
  g.restore();
}

function frame(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  g.fillStyle = '#1b0f17';
  g.fillRect(x - 10, y - 10, w + 20, h + 20);
  g.fillStyle = '#8a4b22';
  g.fillRect(x - 6, y - 6, w + 12, h + 12);
  g.fillStyle = '#c7793a';
  g.fillRect(x - 2, y - 2, w + 4, h + 4);
}

export async function drawCard(data: CardData): Promise<HTMLCanvasElement> {
  const toyPaths = GOLD_TOYS.map(toy => `toys/toy_${toy}.png`);
  const [garland, art, starOn, starOff, flake, ...rest] = await Promise.all([
    load('env/garland_front.png'), load(data.won ? 'ui/result_win.png' : 'ui/result_lose.png'),
    load('ui/icon_star.png'), load('ui/icon_star_empty.png'), load('fx/snowflake.png'),
    ...toyPaths.map(load), ...TROPHIES.map(id => load(TROPHY_ICONS[id])),
  ]);
  const toys = rest.slice(0, GOLD_TOYS.length);
  const trophyIcons = rest.slice(GOLD_TOYS.length);
  await document.fonts.load(`bold 40px ${FONT}`).catch(() => undefined);

  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const g = canvas.getContext('2d');
  if (!g) throw new Error('No 2D canvas');
  g.imageSmoothingEnabled = false;

  const sky = g.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, PLUM); sky.addColorStop(1, PLUM_LIGHT);
  g.fillStyle = sky;
  g.fillRect(0, 0, W, H);
  // Snow falls in the same places on every card, along the edges so it stays off the words.
  for (let i = 0; i < 36; i++) {
    const size = i % 3 ? 16 : 26;
    const x = i % 2 ? 10 + (i * 53) % 90 : W - 110 + (i * 37) % 90;
    g.globalAlpha = .15 + (i * 37 % 30) / 100;
    g.drawImage(flake!, x, 160 + (i * 311) % (H - 260), size, size);
  }
  g.globalAlpha = 1;
  g.drawImage(garland!, 0, -10, W, garland!.height * W / garland!.width);

  label(g, t('game.title'), W / 2, 180, 40, GOLD);

  // The result picture on the left, the rank on the right.
  const artW = 540, artH = Math.round(artW * art!.height / art!.width), artY = 236;
  frame(g, 90, artY, artW, artH);
  g.imageSmoothingEnabled = true;
  g.drawImage(art!, 90, artY, artW, artH);
  g.imageSmoothingEnabled = false;
  const rankX = 90 + artW + (W - 90 - artW) / 2, rankY = artY + artH / 2 + 16;
  label(g, t('card.rank'), rankX, rankY - 128, 34, CREAM);
  g.fillStyle = '#1b0f17';
  g.beginPath(); g.arc(rankX, rankY, 100, 0, Math.PI * 2); g.fill();
  g.strokeStyle = RANK_COLORS[data.rank]; g.lineWidth = 10;
  g.beginPath(); g.arc(rankX, rankY, 90, 0, Math.PI * 2); g.stroke();
  label(g, data.rank, rankX, rankY + 6, 140, RANK_COLORS[data.rank]);

  let y = artY + artH + 70;
  label(g, data.title, W / 2, y, 56, GOLD);
  y += 56;
  label(g, data.subtitle, W / 2, y, 32, CREAM);
  y += 34;
  if (data.stars !== null) {
    const size = 76, gap = 18;
    for (let i = 0; i < 3; i++) g.drawImage(i < data.stars ? starOn! : starOff!, W / 2 - (size * 3 + gap * 2) / 2 + i * (size + gap), y, size, size);
    y += size + 30;
  } else y += 20;

  // The numbers side by side: the name above, the value under it.
  const column = (W - 160) / data.stats.length;
  data.stats.forEach(([name, value], i) => {
    const x = 80 + column * (i + .5);
    label(g, name, x, y + 14, 28, MUTED);
    label(g, value, x, y + 58, 46, CREAM);
  });

  y = H - 410;
  label(g, t('card.toys'), W / 2, y, 32, GOLD);
  GOLD_TOYS.forEach((toy, i) => icon(g, toys[i]!, W / 2 - 190 + i * 140, y + 24, 100, data.toysSaved.has(toy)));

  y = H - 252;
  label(g, t('card.trophies'), W / 2, y, 32, GOLD);
  y += 26;
  const cell = 100, gap = 16, left = (W - TROPHIES.length * cell - (TROPHIES.length - 1) * gap) / 2;
  TROPHIES.forEach((id, i) => {
    const x = left + i * (cell + gap);
    const open = Boolean(data.trophies[id]);
    g.fillStyle = open ? '#4a2a1c' : '#1f1219';
    g.fillRect(x, y, cell, cell);
    if (data.newTrophies.includes(id)) {
      g.strokeStyle = GOLD; g.lineWidth = 6;
      g.strokeRect(x + 3, y + 3, cell - 6, cell - 6);
    }
    if (!open && SECRET.has(id)) label(g, '?', x + cell / 2, y + cell / 2 + 4, 56, MUTED);
    else icon(g, trophyIcons[i]!, x + 14, y + 14, cell - 28, open);
  });

  label(g, `talvnn.me/christmas-game · ${new Date().toLocaleDateString(document.documentElement.lang)}`, W / 2, H - 56, 26, MUTED);
  return canvas;
}

/** The phone's share sheet where there is one with files, otherwise a download. Returns what happened. */
export async function shareCard(canvas: HTMLCanvasElement, fileName: string): Promise<'shared' | 'saved' | 'cancelled'> {
  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('Could not make the picture');
  const file = new File([blob], fileName, { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: t('game.title') });
      return 'shared';
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return 'cancelled';
    }
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return 'saved';
}
