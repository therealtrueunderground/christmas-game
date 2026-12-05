// Geometry of the workshop painted on public/assets/env/hall_bg.png (1920x1280).
// Numbers come from the artist's level.json; anything the art does not cover is marked "ours".
import type { Box, Circle, Point } from '../sim/geometry';

export const WORLD = { width: 1920, height: 1280 } as const;

/**
 * The part of the hall the camera shows on a screen of the given shape. It always fills the screen:
 * on wide screens the whole width of the hall is seen and the camera slides up and down, on squarer
 * ones the whole height is seen and it slides sideways. One unit stays one pixel of the art.
 */
export function viewFor(screenWidth: number, screenHeight: number) {
  const aspect = screenWidth > 0 && screenHeight > 0 ? screenWidth / screenHeight : 16 / 9;
  return aspect >= WORLD.width / WORLD.height
    ? { width: WORLD.width, height: Math.round(WORLD.width / aspect) }
    : { width: Math.round(WORLD.height * aspect), height: WORLD.height };
}

/** Walkable floor. The back wall ends at y = 430. */
export const FLOOR: Box = { left: 40, top: 430, right: 1880, bottom: 1270 };

const box = (x: number, y: number, w: number, h: number): Box => ({ left: x, top: y, right: x + w, bottom: y + h });

/**
 * Furniture painted on the background. Blocks people, mice and snowballs.
 * Boxes are the part standing on the floor, not the whole picture: in a 3/4 view you can walk
 * behind the top of a tall thing (the view draws a cropped copy over you, see HallView).
 * Ours: the shelves and the boiler were narrowed to their footprint so the corridors painted
 * between them are walkable (with the full-picture boxes the issue window was cut off).
 */
export const FURNITURE = {
  counter: box(1620, 375, 205, 70),
  crate: box(125, 525, 163, 119),
  workbench: box(319, 475, 256, 163),
  packTable: box(1356, 475, 269, 169),
  shelfTop: box(1572, 740, 247, 66),
  shelfBottom: box(1572, 890, 250, 79),
  boiler: box(1031, 1000, 282, 156),
  throne: box(1550, 1013, 131, 143),
  tree: box(200, 1040, 240, 100),
} as const;

/**
 * The conveyor belt, which lies low on the floor. The King cannot cross it; mice scurry over it,
 * snowballs fly over it, and a Nutcracker can step across slowly while it carries him along
 * (the bridge is the quick way). `BELT_FLOW` is the direction each part moves.
 */
export const BELT_SOLIDS: readonly Box[] = [
  box(400, 588, 75, 343),
  box(400, 856, 300, 75),
  box(813, 856, 718, 75),
  box(1450, 600, 81, 331),
];
export const BELT_FLOW: readonly Point[] = [{ x: 0, y: 1 }, { x: 1, y: 0 }, { x: 1, y: 0 }, { x: 0, y: -1 }];

/** The drive sits on the floor next to the boiler (ours: the art has no drive painted). */
export const DRIVE: Circle = { x: 930, y: 1072, radius: 58 };
export const DRIVE_FOOT: Point = { x: 930, y: 1112 };
export const LEVER: Point = { x: 1010, y: 1120 };

/** Toys travel from under the workbench to under the packing table. */
export const BELT_PATH: readonly Point[] = [
  { x: 437, y: 640 }, { x: 437, y: 893 }, { x: 1490, y: 893 }, { x: 1490, y: 640 },
];

/** Where a player has to stand near to use a station, and how close. */
export const STATIONS = {
  crate: { x: 206, y: 660, reach: 90 },
  workbench: { x: 447, y: 655, reach: 115 },
  packTable: { x: 1490, y: 660, reach: 125 },
  window: { x: 1722, y: 460, reach: 105 },
} as const;
export type StationId = keyof typeof STATIONS;

/** The heap of snow under the open window. */
export const SNOW_PILE = { x: 919, y: 563, rx: 269, ry: 106 } as const;

export const MOUSE_HOLES: readonly Point[] = [{ x: 69, y: 881 }, { x: 1869, y: 1069 }, { x: 1600, y: 1238 }];
export const THRONE: Point = { x: 1615, y: 1170 };
export const DOOR: Point = { x: 222, y: 450 };
export const PLAYER_STARTS: readonly Point[] = [{ x: 860, y: 760 }, { x: 980, y: 760 }];

/** Heat from the boiler melts snow; the open window and the snow pile keep it cold (ours). */
export const HOT_SPOTS: readonly Circle[] = [{ x: 1172, y: 1040, radius: 250 }];
export const COLD_SPOTS: readonly Circle[] = [{ x: 919, y: 560, radius: 330 }];

/** Where things are seen through the glass (ours, measured on hall_bg.png). */
export const CLIENT_SPOT: Point = { x: 1724, y: 372 };
export const OPEN_WINDOW: Point = { x: 958, y: 300 };

export function onSnowPile(p: Point) {
  const dx = (p.x - SNOW_PILE.x) / SNOW_PILE.rx, dy = (p.y - SNOW_PILE.y) / SNOW_PILE.ry;
  return dx * dx + dy * dy <= 1;
}
