// Draw order. Things standing on the floor are sorted by where their feet are.
import type Phaser from 'phaser';

export const DEPTH = {
  sky: -30,
  outside: -20,
  /** Behind the hall picture: visible only through the transparent window glass. */
  behindGlass: -10,
  hall: 0,
  floorLight: 10,
  floorDecal: 20,
  telegraph: 30,
  /** Lamp light: over people and furniture, under weather and popups. */
  lamplight: 4000,
  overlay: 5000,
  popup: 6000,
} as const;

/** Same font stack as the HTML interface (see style.css). */
export const FONT = '"Game", "Trebuchet MS", Verdana, sans-serif';

/** Each hero's colour for labels, arrows and aim lines: the Nutcracker's red coat, the ballerina's pink. */
export const PLAYER_COLORS = [0xff5a4e, 0xff7ad8] as const;
export const PLAYER_CSS = ['#ff5a4e', '#ff7ad8'] as const;

/** Looks earned with trophies (see game/trophies.ts), switched on or off in the trophies screen. */
export type Looks = { goldenSnow: boolean; crown: boolean };

/** Depth for an object whose feet touch the floor at `y`. */
export const standing = (y: number) => 100 + y;

/** Keeps one game object per simulation entity, creating and destroying them as entities come and go. */
export class Pool<T extends { id: number }, O extends Phaser.GameObjects.GameObject> {
  private readonly live = new Map<number, O>();

  constructor(private readonly create: (item: T) => O, private readonly update: (object: O, item: T) => void) {}

  sync(items: readonly T[]) {
    const seen = new Set<number>();
    for (const item of items) {
      seen.add(item.id);
      let object = this.live.get(item.id);
      if (!object) this.live.set(item.id, object = this.create(item));
      this.update(object, item);
    }
    for (const [id, object] of this.live) {
      if (seen.has(id)) continue;
      object.destroy();
      this.live.delete(id);
    }
  }

  get(id: number) {
    return this.live.get(id);
  }
}
