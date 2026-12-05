type Origin = readonly [x: number, y: number];
export type ImageSpec = { path: string; width: number; height: number; origin: Origin; frames?: readonly string[] };

function image(path: string, width: number, height: number, origin: Origin): ImageSpec {
  return { path, width, height, origin };
}

function sheet(path: string, width: number, height: number, origin: Origin, ...frames: string[]): ImageSpec {
  return { path, width, height, origin, frames };
}

// Sheet frames are numbered left to right, then top to bottom. PNG dimensions refer to each cell.
export const images = {
  'workshop-floor': image('bg/workshop-floor.png', 1920, 1080, [0, 0]),
  'windows-frame': image('bg/windows-frame.png', 1920, 320, [0, 0]),
  'christmas-tree': image('props/christmas-tree.png', 192, 256, [.5, .98]),
  stations: sheet('props/stations-sheet.png', 128, 128, [.5, .91], 'workbench', 'packing-table', 'snow-pile', 'motor-normal', 'motor-overheated', 'motor-cooled', 'mouse-hole'),
  nutcracker: sheet('sprites/nutcracker.png', 64, 96, [.5, .94], 'idle', 'walk-1', 'walk-2', 'walk-3', 'roll-1', 'roll-2', 'throw-1', 'throw-2'),
  mice: sheet('sprites/mice.png', 64, 64, [.5, .9], 'thief', 'saboteur', 'slip', 'stun'),
  'mouse-king': sheet('sprites/mouse-king.png', 128, 128, [.5, .94], 'walk', 'scepter-windup', 'dash', 'stun'),
  toys: sheet('sprites/toys.png', 48, 48, [.5, .9], 'rabbit', 'locomotive', 'red-wagon', 'wrapped-gift', 'golden-dombra', 'ornament-yurt', 'karaganda-coal'),
  clients: sheet('sprites/clients.png', 96, 96, [.5, .94], 'calm', 'impatient', 'angry', 'happy'),
  'panel-frames': sheet('ui/panel-frames.png', 96, 96, [.5, .5], 'order-frame', 'snow-icon', 'action-icon', 'complete-icon'),
} as const;

export type ImageId = keyof typeof images;

const character = (name: string, size: number, count: number) =>
  sheet(`chars/${name}.png`, size, size, [.5, 1], ...Array.from({ length: count }, (_, i) => String(i)));

// Full-pack textures keep their authored frame indices; the compact sheets remain fallbacks.
export const designerImages = {
  chars_nutcracker_idle: character('nutcracker_idle', 160, 1),
  chars_nutcracker_walk: character('nutcracker_walk', 160, 4),
  chars_nutcracker_actions: character('nutcracker_actions', 160, 4),
  chars_mouse_thief: character('mouse_thief', 96, 4),
  chars_mouse_saboteur: character('mouse_saboteur', 96, 3),
  chars_mouse_king: character('mouse_king', 224, 4),
  chars_client_girl: character('client_girl', 192, 2),
  chars_client_miner: character('client_miner', 192, 2),
  chars_client_ayaz_ata: character('client_ayaz_ata', 192, 2),
  env_floor_wood: image('env/floor_wood.png', 256, 256, [0, 0]),
} as const;
export type DesignerTexture = keyof typeof designerImages;

export function frameIndex(id: ImageId, frame: string): number {
  const index = images[id].frames?.indexOf(frame) ?? -1;
  if (index < 0) throw new Error(`Unknown frame: ${id}/${frame}`);
  return index;
}

export function acceptsDimensions(spec: ImageSpec, width: number, height: number): boolean {
  if (!spec.frames) return width === spec.width && height === spec.height;
  return width > 0 && height > 0 && width % spec.width === 0 && height % spec.height === 0 &&
    width / spec.width * (height / spec.height) >= spec.frames.length;
}

type SoundSpec = { path: string; notes: readonly number[]; beat: number; gain: number; wave: OscillatorType; loop?: boolean };

export const sounds = {
  'bgm-workshop': { path: 'audio/bgm-workshop.mp3', notes: [262, 330, 392, 0, 349, 330, 294, 0, 262, 349, 392, 0, 330, 294, 262, 0], beat: .34, gain: .025, wave: 'sine', loop: true },
  'bgm-boss': { path: 'audio/bgm-boss.mp3', notes: [147, 220, 147, 175, 139, 207, 139, 165, 131, 196, 131, 156, 110, 165, 139, 0], beat: .22, gain: .031, wave: 'triangle', loop: true },
  'sfx-snow-roll': { path: 'audio/sfx-snow-roll.mp3', notes: [220, 280, 390], beat: .06, gain: .04, wave: 'triangle' },
  'sfx-throw': { path: 'audio/sfx-throw.mp3', notes: [510, 310, 160], beat: .055, gain: .055, wave: 'triangle' },
  'sfx-hit': { path: 'audio/sfx-hit.mp3', notes: [178, 94, 0, 520], beat: .065, gain: .12, wave: 'triangle' },
  'sfx-steam': { path: 'audio/sfx-steam.mp3', notes: [730, 678, 590], beat: .095, gain: .03, wave: 'sine' },
  'sfx-pack': { path: 'audio/sfx-pack.mp3', notes: [330, 440, 660], beat: .1, gain: .06, wave: 'sine' },
  'sfx-pickup': { path: 'audio/sfx-pickup.mp3', notes: [178, 120], beat: .041, gain: .16, wave: 'triangle' },
  'sfx-gold-deliver': { path: 'audio/sfx-gold-deliver.mp3', notes: [392, 494, 587, 784], beat: .51, gain: .13, wave: 'sine' },
  'sfx-deliver': { path: 'audio/sfx-deliver.mp3', notes: [390, 495, 580, 780], beat: .115, gain: .055, wave: 'triangle' },
  'sfx-boss-laugh': { path: 'audio/sfx-boss-laugh.mp3', notes: [230, 170, 0, 205, 145, 0, 170, 110], beat: .075, gain: .055, wave: 'triangle' },
  'sfx-miss': { path: 'audio/sfx-miss.mp3', notes: [370, 226], beat: .075, gain: .036, wave: 'sine' },
  'sfx-drift': { path: 'audio/sfx-drift.mp3', notes: [146, 86], beat: .08, gain: .065, wave: 'sine' },
  'sfx-thaw': { path: 'audio/sfx-thaw.mp3', notes: [510, 390, 280], beat: .05, gain: .033, wave: 'sine' },
  'sfx-slip': { path: 'audio/sfx-slip.mp3', notes: [310, 510, 690], beat: .045, gain: .049, wave: 'sine' },
  'sfx-steal': { path: 'audio/sfx-steal.mp3', notes: [580, 870, 480], beat: .06, gain: .048, wave: 'triangle' },
  'sfx-drop-part': { path: 'audio/sfx-drop-part.mp3', notes: [212, 116], beat: .07, gain: .080, wave: 'triangle' },
  'sfx-pack-miss': { path: 'audio/sfx-pack-miss.mp3', notes: [190, 158], beat: .072, gain: .046, wave: 'triangle' },
  'sfx-pack-done': { path: 'audio/sfx-pack-done.mp3', notes: [523, 659, 784], beat: .072, gain: .047, wave: 'sine' },
} as const satisfies Record<string, SoundSpec>;

export type SoundId = keyof typeof sounds;
