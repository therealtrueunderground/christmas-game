// Every picture the game loads.
// Furniture, belt, tree, boiler, holes and windows are painted into env/hall_bg.png and are not loaded separately.
import type Phaser from 'phaser';
import { CUTOUTS, type CutoutId } from '../config/hall';
import type { ClientId, Toy } from '../sim/types';

const IMAGES = {
  hall: 'env/hall_bg.png',
  'view-day': 'env/view_day.png',
  'view-dusk': 'env/view_dusk.png',
  'view-night': 'env/view_night.png',
  'view-dawn': 'env/view_dawn.png',
  garland: 'env/garland_front.png',
  'window-snow': 'env/window_snow_front.png',
  'thanks-card': 'ui/thanks_card.png',
  'belt-left': 'fx/belt_left.png',
  'belt-bottom-a': 'fx/belt_bottom_a.png',
  'belt-bottom-b': 'fx/belt_bottom_b.png',
  'belt-right': 'fx/belt_right.png',
  'drive-running': 'props/drive_normal.png',
  'drive-hot': 'props/drive_hot.png',
  'drive-cooled': 'props/drive_frozen.png',
  lever: 'props/lever.png',
  'gift-pile': 'props/gift_pile.png',
  'nutcracker-idle': 'chars/nutcracker_idle.png',
  'ballerina-idle': 'chars/ballerina_idle.png',
  'king-windup': 'chars/mouse_king_windup.png',
  'king-lunge': 'chars/mouse_king_dash_wide.png',
  'client-girl-angry': 'chars/client_girl_angry.png',
  'client-boy-angry': 'chars/client_boy_angry.png',
  'client-miner-angry': 'chars/client_miner_angry.png',
  'client-grandma-angry': 'chars/client_grandma_angry.png',
  puddle: 'fx/water_puddle.png',
  'ice-patch': 'fx/ice_patch.png',
  snowball: 'fx/snowball.png',
  drift: 'fx/snow_drift.png',
  ice: 'fx/ice_trail.png',
  snowflake: 'fx/snowflake.png',
  steam: 'fx/steam_puff.png',
  smoke: 'fx/smoke_puff.png',
  sparkle: 'fx/sparkle.png',
  fog: 'fx/fog_overlay.png',
  aurora: 'fx/aurora_overlay.png',
  firework: 'fx/firework_burst.png',
  'light-pool': 'fx/light_pool.png',
  shanyrak: 'fx/shanyrak_light.png',
  'toy-rabbit': 'toys/toy_rabbit.png',
  'toy-train': 'toys/toy_train.png',
  'toy-tulpar': 'toys/toy_tulpar.png',
  'toy-dombra': 'toys/toy_dombra.png',
  'toy-yurt': 'toys/toy_yurt.png',
  'toy-ugolyok': 'toys/toy_ugolyok.png',
  parts: 'toys/toy_wagon.png',
  gift: 'toys/gift_box.png',
} as const;

/** Sprite sheets: one row of frames, square unless a frame height is given. */
const SHEETS = {
  'window-sash': ['env/window_sash.png', 120, 324],
  'nutcracker-walk': ['chars/nutcracker_walk.png', 160],
  'nutcracker-actions': ['chars/nutcracker_actions.png', 160],
  'nutcracker-push': ['chars/nutcracker_push.png', 160],
  'ballerina-walk': ['chars/ballerina_walk.png', 160],
  'ballerina-actions': ['chars/ballerina_actions.png', 160],
  'ballerina-push': ['chars/ballerina_push.png', 160],
  'nutcracker-emotions': ['chars/nutcracker_emotions.png', 160],
  'ballerina-emotions': ['chars/ballerina_emotions.png', 160],
  'ayaz-sleigh': ['chars/ayaz_sleigh.png', 384, 156],
  hammer: ['fx/hammer.png', 72],
  'music-box': ['props/musicbox_spin.png', 192, 240],
  'hammer-spark': ['fx/hammer_spark.png', 30],
  'gift-build': ['fx/gift_build.png', 72],
  'ayaz-sleigh-far': ['chars/ayaz_sleigh_far.png', 192, 81],
  thief: ['chars/mouse_thief.png', 96],
  saboteur: ['chars/mouse_saboteur.png', 96],
  king: ['chars/mouse_king.png', 224],
  'client-girl': ['chars/client_girl.png', 192],
  'client-boy': ['chars/client_boy.png', 192],
  'client-miner': ['chars/client_miner.png', 192],
  'client-grandma': ['chars/client_grandma.png', 192],
  'client-ayaz': ['chars/client_ayaz_ata.png', 192],
} as const;

export type ImageKey = keyof typeof IMAGES | keyof typeof SHEETS;

/** Named frames, so view code never uses bare numbers. */
export const FRAME = {
  nutcracker: { push: 0, windup: 1, throw: 2, hammer: 3 },
  thief: { runA: 0, runB: 1, carry: 2, stun: 3 },
  saboteur: { stepA: 0, stepB: 1, stun: 2 },
  king: { walkA: 0, walkB: 1, lever: 2, stun: 3 },
  client: { wait: 0, happy: 1 },
  /** gift_build.png: empty box, toy inside, lid, ribbon, bow with sparks. */
  giftBuild: { toyIn: 1, lid: 2, ribbon: 3, bow: 4 },
  /** The hammer comes down on the toy in this frame of hammer.png. */
  hammerImpact: 2,
} as const;

export const toyKey = (toy: Toy) => `toy-${toy}` as const;
export const clientKey = (client: ClientId) => `client-${client}` as const;
export const angryClientKey = (client: ClientId) => `client-${client}-angry` as const;
export const cutoutKey = (id: CutoutId) => `cut-${id}` as const;
const fullCutoutKey = (id: CutoutId) => `cut-${id}-full` as const;

export const assetUrl = (path: string) => `assets/${path}`;

export function loadAssets(scene: Phaser.Scene) {
  for (const [key, path] of Object.entries(IMAGES)) scene.load.image(key, assetUrl(path));
  for (const [key, sheet] of Object.entries(SHEETS)) {
    const [path, width, height = width]: readonly [string, number, number?] = sheet;
    scene.load.spritesheet(key, assetUrl(path), { frameWidth: width, frameHeight: height });
  }
  for (const cut of CUTOUTS) scene.load.image(fullCutoutKey(cut.id), assetUrl(`env/cut/${cut.id}.png`));
}

/**
 * The cut-out files are the size of the whole hall and mostly empty. Keeping eight of them would
 * cost about 80 MB of video memory, so only each piece of furniture's own rectangle is kept.
 */
export function trimCutouts(scene: Phaser.Scene) {
  const textures = scene.textures;
  for (const cut of CUTOUTS) {
    if (textures.exists(cutoutKey(cut.id))) continue;
    const width = cut.right - cut.left, height = cut.bottom - cut.top;
    const piece = textures.createCanvas(cutoutKey(cut.id), width, height);
    if (!piece) throw new Error(`Could not make a texture for the ${cut.id} cut-out`);
    const full = textures.get(fullCutoutKey(cut.id)).getSourceImage() as CanvasImageSource;
    piece.context.drawImage(full, cut.left, cut.top, width, height, 0, 0, width, height);
    piece.refresh();
    textures.remove(fullCutoutKey(cut.id));
  }
}

export function createAnimations(scene: Phaser.Scene) {
  const anims = scene.anims;
  const make = (key: string, sheet: ImageKey, frames: number[], frameRate: number) =>
    anims.exists(key) || anims.create({ key, frames: anims.generateFrameNumbers(sheet, { frames }), frameRate, repeat: -1 });
  make('window-sash', 'window-sash', [0, 1, 2, 3, 2, 1], 4);
  make('window-sash-gale', 'window-sash', [0, 1, 2, 3, 2, 1], 9);
  make('nutcracker-walk', 'nutcracker-walk', [0, 1, 2, 3], 10);
  make('ballerina-walk', 'ballerina-walk', [0, 1, 2, 3], 10);
  make('ballerina-push', 'ballerina-push', [0, 1, 2, 3], 8);
  // Frames 0 and 1 of the emotion sheets are the two cheering poses.
  make('nutcracker-joy', 'nutcracker-emotions', [0, 1], 4);
  make('ballerina-joy', 'ballerina-emotions', [0, 1], 4);
  make('ayaz-sleigh', 'ayaz-sleigh', [0, 1, 2, 3], 8);
  make('hammer', 'hammer', [0, 1, 2, 3], 10);
  make('music-box', 'music-box', [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], 8);
  if (!anims.exists('hammer-spark')) anims.create({ key: 'hammer-spark', frames: anims.generateFrameNumbers('hammer-spark', { frames: [0, 1, 2] }), frameRate: 16, hideOnComplete: true });
  make('ayaz-sleigh-far', 'ayaz-sleigh-far', [0, 1, 2, 3], 8);
  make('nutcracker-push', 'nutcracker-push', [0, 1, 2, 3], 8);
  make('thief-run', 'thief', [FRAME.thief.runA, FRAME.thief.runB], 10);
  make('saboteur-step', 'saboteur', [FRAME.saboteur.stepA, FRAME.saboteur.stepB], 8);
  make('king-walk', 'king', [FRAME.king.walkA, FRAME.king.walkB], 5);
}
