import { expect, test } from 'vitest';
import { DRIVE, FURNITURE, PLAYER_STARTS, SNOW_PILE, STATIONS } from '../config/hall';
import { distance, type Point } from './geometry';
import { buildGrid, findPath } from './nav';
import { PLAYER_RADIUS } from './world';

// Nutcrackers can step over the belt, so only furniture and the drive block them.
const grid = buildGrid(PLAYER_RADIUS, [...Object.values(FURNITURE), DRIVE]);

type Spot = Point & { reach: number };
const PILE: Spot = { x: SNOW_PILE.x, y: SNOW_PILE.y, reach: 60 };

function pathLength(from: Point, path: Point[]) {
  let length = 0, at = from;
  for (const p of path) { length += distance(at, p); at = p; }
  return length;
}

/** Free spots close enough to use a station. */
function spotsAround(station: Spot): Point[] {
  const spots: Point[] = [];
  for (let a = 0; a < 24; a++) {
    for (const r of [.5, .75, .95]) {
      const spot = { x: station.x + Math.cos(a / 24 * Math.PI * 2) * station.reach * r, y: station.y + Math.sin(a / 24 * Math.PI * 2) * station.reach * r };
      const path = findPath(grid, spot, spot);
      if (path && distance(path[path.length - 1]!, spot) < 1) spots.push(spot);
    }
  }
  return spots;
}

/** Shortest walk between any spot at one station and any spot at the other. */
function walk(from: Spot, to: Spot) {
  let best = Infinity;
  const targets = spotsAround(to);
  for (const a of spotsAround(from).filter((_, i) => i % 3 === 0)) {
    for (const b of targets.filter((_, i) => i % 3 === 0)) {
      const path = findPath(grid, a, b);
      if (path && distance(path[path.length - 1]!, b) < 1) best = Math.min(best, pathLength(a, path));
    }
  }
  return best;
}

test('every station can be used from the floor', () => {
  for (const [name, station] of Object.entries({ ...STATIONS, pile: PILE })) expect(spotsAround(station).length, name).toBeGreaterThan(0);
});

test('the work loop is a short walk between neighbouring stations', () => {
  const start = { ...PLAYER_STARTS[0]!, reach: 1 };
  expect(walk(start, PILE)).toBeLessThan(400);
  expect(walk(STATIONS.crate, STATIONS.workbench)).toBeLessThan(400);
  expect(walk(STATIONS.packTable, STATIONS.window)).toBeLessThan(500);
  expect(walk(STATIONS.workbench, STATIONS.packTable)).toBeLessThan(1300);
});
