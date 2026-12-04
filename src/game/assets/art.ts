import { images, type ImageId } from './manifest';

type Ink = CanvasRenderingContext2D;
const ink = '#362a34', brass = '#e7b778', paper = '#ffead1';

function box(g: Ink, x: number, y: number, w: number, h: number, r: number | number[], fill: string | CanvasGradient, outline?: string) {
  g.beginPath(); g.roundRect(x, y, w, h, r); g.fillStyle = fill; g.fill();
  if (outline) { g.strokeStyle = outline; g.stroke(); }
}
function oval(g: Ink, x: number, y: number, rx: number, ry: number, fill: string | CanvasGradient) {
  g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); g.fillStyle = fill; g.fill();
}
function line(g: Ink, color: string, w: number, ...points: number[]) {
  g.beginPath(); g.strokeStyle = color; g.lineWidth = w; g.lineCap = 'round'; g.lineJoin = 'round';
  g.moveTo(points[0] ?? 0, points[1] ?? 0);
  for (let i = 2; i < points.length; i += 2) g.lineTo(points[i] ?? 0, points[i + 1] ?? 0);
  g.stroke();
}
function wash(g: Ink, y: number, h: number, a: string, b: string) {
  const blend = g.createLinearGradient(0, y, 0, y + h);
  blend.addColorStop(0, a); blend.addColorStop(1, b);
  return blend;
}
function shadow(g: Ink, x: number, y: number, size: number) { oval(g, x, y, size, size * .23, '#201c28a6'); }

function floor(g: Ink, w: number, h: number) {
  g.fillStyle = wash(g, 0, h, '#423740', '#52382f'); g.fillRect(0, 0, w, h);
  for (let y = 316; y < h; y += 54) {
    const shift = Math.floor(y / 54) % 2 * 250;
    for (let x = -250 + shift; x < w; x += 500) {
      const hue = ((x + y) % 13 + 13) % 13;
      box(g, x, y, 498, 52, 3, wash(g, y, 52, `hsl(${19 + hue} 30% ${35 + hue / 2}%)`, `hsl(${17 + hue} 30% ${32 + hue / 2}%)`));
      line(g, '#edc89822', 2, x + 6, y + 4, x + 465, y + 5);
      for (let n = 1; n < 9; n++) {
        const bx = x + (n * 83 + y * 11) % 450;
        const by = y + (n * 13) % 46 + 4;
        line(g, n % 2 ? '#48263243' : '#f2c38835', 1 + n % 2, bx, by, bx + 24 + n * 4, by + n % 3);
      }
    }
  }
  const glow = g.createRadialGradient(1040, 545, 45, 1040, 545, 600);
  glow.addColorStop(0, '#f6bd7155'); glow.addColorStop(1, '#f6bd7100');
  oval(g, 1040, 545, 870, 535, glow);
  box(g, 820, 378, 425, 166, 34, '#55404bd1', '#c19470');
  box(g, 832, 390, 401, 142, 29, '#754a52d0', '#bd8e6f');
  for (let x = 859; x < 1220; x += 35) {
    line(g, '#d5a87466', 2, x, 405, x + 8, 413, x + 16, 405);
    line(g, '#d5a87466', 2, x, 515, x + 8, 507, x + 16, 515);
  }
  for (const x of [80, 688, 1232, 1740]) {
    shadow(g, x + 56, 355, 73); box(g, x, 289, 112, 66, 5, '#624546', ink);
    box(g, x + 5, 288, 102, 10, 3, brass);
    line(g, '#b38962', 2, x + 17, 312, x + 90, 312);
    line(g, '#b38962', 2, x + 17, 333, x + 90, 333);
  }
}

function windows(g: Ink, width: number, height: number) {
  g.fillStyle = wash(g, 0, height, '#445467', '#252b3b'); g.fillRect(0, 0, width, height);
  for (let y = 30; y < height; y += 34) line(g, '#bad1d422', 2, 0, y, width, y);
  for (let x = 72; x + 256 < width; x += 377) {
    box(g, x - 13, 20, 273, 255, 36, '#182335', '#b78d68');
    g.save(); g.beginPath(); g.roundRect(x, 34, 247, 224, [28, 28, 4, 4]); g.clip();
    g.clearRect(x, 34, 247, 224);
    line(g, '#6d5152', 12, x + 123, 34, x + 123, 259);
    line(g, '#6d5152', 10, x, 143, x + 247, 143);
    line(g, '#e2bc8255', 2, x + 119, 38, x + 119, 259);
    line(g, '#e2bc8255', 2, x, 139, x + 247, 139);
    g.restore(); box(g, x - 18, 252, 282, 15, 3, '#a68065', ink);
  }
  line(g, '#ca9b73', 6, 0, 284, width, 284);
  line(g, '#141e2c', 6, 0, 318, width, 318);
}

function tree(g: Ink) {
  shadow(g, 96, 243, 69);
  box(g, 81, 176, 31, 70, 6, '#865342', ink);
  for (let i = 2; i >= 0; i--) {
    const y = 32 + i * 48, r = 44 + i * 16;
    g.beginPath(); g.moveTo(96, y); g.bezierCurveTo(100 + r / 2, y + 22, 96 + r / 2, y + 48, 96 + r, y + 92);
    g.quadraticCurveTo(96, y + 124, 96 - r, y + 92); g.quadraticCurveTo(86 - r / 3, y + 50, 96, y);
    g.fillStyle = wash(g, y, 108, '#648778', '#21483f'); g.fill(); g.strokeStyle = '#446453'; g.stroke();
    for (let j = 0; j < 5; j++) {
      const x = 96 + (j - 2) * r * .36;
      line(g, '#aec3a65a', 2, x + 5, y + 75, x - 2, y + 86);
      oval(g, x - 2, y + 89, 3, 3, j % 2 ? '#c8665d' : '#f4cf87');
    }
  }
  line(g, '#f6d697', 4, 96, 12, 96, 34);
  line(g, '#f6d697', 4, 86, 23, 106, 23);
  oval(g, 96, 23, 4, 4, paper);
}

function station(g: Ink, frame: number) {
  shadow(g, 64, 113, 53);
  if (frame === 2) {
    for (let i = 0; i < 5; i++) oval(g, 28 + i * 18, 96 - Math.sin(i) * 13, 22, 16 + i % 2 * 6, i % 2 ? '#9eb9c1' : '#d7e8e6');
    oval(g, 60, 87, 21, 10, '#f0f5e8'); return;
  }
  if (frame === 6) {
    box(g, 26, 49, 76, 65, [35, 35, 3, 3], '#785655', '#a67b63');
    box(g, 39, 69, 50, 45, [25, 25, 2, 2], '#241f30'); return;
  }
  if (frame >= 3) {
    const color = frame === 4 ? '#d37158' : frame === 5 ? '#a4d4d8' : '#dfb76e';
    box(g, 18, 67, 91, 42, 10, '#37404e', ink);
    box(g, 23, 60, 77, 31, 5, wash(g, 60, 36, color, '#66525b'), ink);
    oval(g, 83, 78, 19, 19, ink); oval(g, 83, 78, 12, 12, color);
    for (let i = 0; i < 3; i++) line(g, '#f1e2ba', 2, 33 + i * 7, 71, 33 + i * 7, 80);
    return;
  }
  box(g, 22, 63, 13, 48, 2, '#6c4a40', ink); box(g, 93, 63, 13, 48, 2, '#6c4a40', ink);
  box(g, 10, 57, 108, 25, 6, wash(g, 58, 26, frame ? '#bb7167' : '#c49569', '#785243'), ink);
  line(g, brass, 2, 19, 64, 109, 64);
  box(g, 48, 48, 30, 14, 2, frame ? '#c45754' : '#466b72', ink);
  line(g, '#f5d9a0', 3, 61, 49, 61, 61);
}

function nutcracker(g: Ink, frame: number) {
  const offset = frame >= 1 && frame <= 3 ? [0, -2, 0, 2][frame] ?? 0 : frame === 5 ? 1 : 0;
  shadow(g, 32, 88, 27);
  box(g, 19 - offset, 70, 11, 19, 3, '#273849', ink); box(g, 34 + offset, 70, 11, 19, 3, '#273849', ink);
  box(g, 13, 42, 37, 33, 8, wash(g, 42, 32, '#c6635b', '#7f3549'), ink);
  const arm = frame >= 6 ? 12 : frame >= 4 ? 6 : 0;
  line(g, '#c96962', 7, 47, 48, 53 + arm * .6, 64 - arm);
  oval(g, 53 + arm * .6, 64 - arm, 4, 4, '#f0c8a2');
  line(g, brass, 3, 16, 48, 45, 48); line(g, brass, 2, 19, 67, 44, 67);
  for (let y = 52; y <= 63; y += 5) oval(g, 32, y, 2, 2, brass);
  box(g, 18, 19, 29, 24, 7, '#edbe95', ink);
  box(g, 12, 4, 39, 18, [6, 6, 3, 3], wash(g, 4, 18, '#577386', '#273847'), ink);
  line(g, brass, 3, 14, 20, 49, 20);
  oval(g, 25, 29, 1.5, 2, ink); oval(g, 38, 29, 1.5, 2, ink);
  line(g, '#65464b', 2, 28, 36, 36, 36);
}

function mouse(g: Ink, i: number) {
  const body = i === 0 ? '#8c7886' : i === 1 ? '#9e7366' : '#7e93a3';
  shadow(g, 34, 55, 24);
  line(g, '#bd8d9a', 3, 18, 44, 8, 49, 3, 42);
  oval(g, 32, 42, 20, i === 3 ? 8 : 13, body);
  oval(g, 45, 36, 12, 10, body);
  oval(g, 41, 28, 6, 6, '#d7a4a3'); oval(g, 51, 29, 5, 5, '#bd949e');
  oval(g, 55, 39, 2.3, 2, '#3b2c3a');
  if (i === 3) line(g, brass, 2, 43, 19, 47, 15, 50, 20);
  else oval(g, 48, 35, 1.5, 1.5, ink);
}

function toy(g: Ink, i: number) {
  shadow(g, 24, 42, 20);
  const colors = ['#ceb08a', '#538a83', '#b44d56', '#a5525e', '#cf9448', '#7c92aa', '#464252'];
  const color = colors[i] ?? paper;
  if (i === 0) { oval(g, 23, 32, 14, 10, color); oval(g, 32, 20, 9, 8, color); oval(g, 30, 12, 3, 9, color); }
  else if (i === 4) { oval(g, 17, 33, 11, 8, color); line(g, brass, 5, 20, 30, 39, 9); line(g, ink, 1, 17, 34, 39, 10); }
  else {
    box(g, 7, 19, 34, 21, i === 5 ? [15, 15, 3, 3] : 4, color, ink);
    if (i === 1 || i === 2) { oval(g, 14, 39, 4, 4, ink); oval(g, 34, 39, 4, 4, ink); }
    if (i === 3 || i === 5) { line(g, brass, 3, 24, 18, 24, 39); line(g, brass, 3, 8, 27, 40, 27); }
    if (i === 6) line(g, '#a298ad', 2, 12, 29, 24, 23, 32, 28);
  }
}

function paint(g: Ink, id: ImageId, i: number, w: number, h: number) {
  switch (id) {
    case 'workshop-floor': floor(g, w, h); break;
    case 'windows-frame': windows(g, w, h); break;
    case 'christmas-tree': tree(g); break;
    case 'stations': station(g, i); break;
    case 'nutcracker': nutcracker(g, i); break;
    case 'mice': mouse(g, i); break;
    case 'mouse-king':
      g.save(); g.scale(2, 2); mouse(g, i); line(g, brass, 2, 40, 26, 37, 18, 43, 20, 46, 16, 49, 21, 54, 18, 51, 27); g.restore();
      line(g, '#e3b879', 5, 76, 97, 115, i === 1 ? 38 : 58); break;
    case 'toys': toy(g, i); break;
    case 'clients':
      shadow(g, 48, 87, 33); box(g, 19, 45, 58, 42, 15, wash(g, 45, 42, '#728e9c', '#434762'), ink);
      oval(g, 48, 34, 17, 18, '#ecc39d'); box(g, 29, 8, 38, 15, 6, '#977286', ink);
      oval(g, 42, 34, 2, 2, ink); oval(g, 55, 34, 2, 2, ink);
      line(g, ink, 2, 42, 44, 49, i === 3 ? 48 : i === 2 ? 40 : 44, 56, 44); break;
    case 'panel-frames':
      box(g, 3, 3, 90, 90, 12, '#25394ae6', brass); box(g, 8, 8, 80, 80, 8, '#35506166', '#d7b38299');
      if (i === 1) { line(g, '#e0f5ef', 4, 26, 48, 70, 48); line(g, '#e0f5ef', 4, 48, 26, 48, 70); }
      if (i === 2) { box(g, 28, 37, 40, 26, 4, '#bc695a', ink); line(g, paper, 4, 48, 37, 48, 63); }
      if (i === 3) line(g, paper, 6, 28, 50, 43, 64, 70, 32);
  }
}

export function placeholder(id: ImageId): HTMLCanvasElement {
  const { width, height, frames } = images[id];
  const canvas = document.createElement('canvas');
  canvas.width = width * (frames?.length ?? 1); canvas.height = height;
  const g = canvas.getContext('2d');
  if (!g) throw new Error('Canvas 2D is unavailable');
  for (let i = 0; i < (frames?.length ?? 1); i++) {
    g.save(); g.translate(i * width, 0); g.beginPath(); g.rect(0, 0, width, height); g.clip();
    paint(g, id, i, width, height);
    g.restore();
  }
  return canvas;
}
