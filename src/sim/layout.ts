import type { Shape } from './geometry';

export const FIELD = { width: 1920, height: 1080 } as const;
export const FLOOR = { left: 0, top: 320, right: FIELD.width, bottom: FIELD.height } as const;
export const SPAWN = { x: 500, y: 650 } as const;
export const SNOW = { x: 520, y: 650, radius: 160 } as const;
export const PACK = { x: 1530, y: 725, radius: 45, reach: 112 } as const;
export const MOTOR = { x: 1320, y: 650, radius: 42 } as const;
export const DEN = { x: 1710, y: 440, radius: 59 } as const;
export const TREE = { x: 420, y: 455, radius: 56 } as const;
export const BENCH = { x: 684, y: 471, radius: 53, reach: 94 } as const;
export const CRATES = { x: 304, y: 531, radius: 34, reach: 88 } as const;
export const UNLOAD = { x: MOTOR.x + 87, y: 585, reach: 83 } as const;
export const RAID_PERCH = { x: MOTOR.x + 71, y: 540 } as const;
export const SABOTAGE_PERCH = { x: MOTOR.x + 81, y: MOTOR.y } as const;
export const WINDOWS = [
  { x: 1648, y: 581, radius: 36, reach: 84 },
  { x: 1770, y: 750, radius: 36, reach: 84 },
] as const;
export const BELT = [{ x: 775, y: 408 }, { x: MOTOR.x, y: 408 }, { x: MOTOR.x, y: 582 }] as const;
export const RAILS = [
  { left: 750, right: MOTOR.x + 26, top: 383, bottom: 433 },
  { left: MOTOR.x - 25, right: MOTOR.x + 25, top: 433, bottom: 587 },
] as const;
export const SOLIDS: readonly Shape[] = [TREE, BENCH, CRATES, PACK, MOTOR, ...WINDOWS, ...RAILS];
export const MOUSE_ROUTES = [
  [{ x: 865, y: 650 }, { x: 742, y: 650 }, { x: 742, y: 823 }, { x: 1350, y: 855 }, { x: 1555, y: 485 }, DEN],
  [{ x: 1010, y: 800 }, { x: 1305, y: 800 }, { x: 1350, y: 585 }, { x: 1530, y: 470 }, DEN],
] as const;
