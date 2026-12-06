// Grid path finding for mice and the King. The grid is built once per body size;
// drifts are passed per query because they appear and melt all the time.
import { FLOOR } from '../config/hall';
import { firstContact, overlaps, sub, type Circle, type Point, type Shape } from './geometry';

const CELL = 24;
/** Cells this close to an obstacle count as blocked, so no waypoint lies exactly on its edge. */
const MARGIN = 1;

export type NavGrid = Readonly<{ cols: number; rows: number; radius: number; solids: readonly Shape[]; blocked: Uint8Array }>;

const center = (grid: NavGrid, index: number): Point => ({
  x: FLOOR.left + (index % grid.cols + .5) * CELL,
  y: FLOOR.top + (Math.floor(index / grid.cols) + .5) * CELL,
});

function insideFloor(p: Point, radius: number) {
  return p.x >= FLOOR.left + radius && p.x <= FLOOR.right - radius && p.y >= FLOOR.top + radius && p.y <= FLOOR.bottom - radius;
}

export function buildGrid(radius: number, solids: readonly Shape[]): NavGrid {
  const cols = Math.floor((FLOOR.right - FLOOR.left) / CELL);
  const rows = Math.floor((FLOOR.bottom - FLOOR.top) / CELL);
  const grid = { cols, rows, radius, solids, blocked: new Uint8Array(cols * rows) };
  for (let i = 0; i < cols * rows; i++) {
    const p = center(grid, i);
    if (!insideFloor(p, radius + MARGIN) || solids.some(s => overlaps(p, radius + MARGIN, s))) grid.blocked[i] = 1;
  }
  return grid;
}

export function lineIsClear(grid: NavGrid, a: Point, b: Point, extra: readonly Circle[] = []) {
  return !firstContact(a, sub(b, a), grid.radius, FLOOR, [...grid.solids, ...extra]);
}

function cellOf(grid: NavGrid, p: Point) {
  const x = Math.min(grid.cols - 1, Math.max(0, Math.floor((p.x - FLOOR.left) / CELL)));
  const y = Math.min(grid.rows - 1, Math.max(0, Math.floor((p.y - FLOOR.top) / CELL)));
  return y * grid.cols + x;
}

function nearestFree(grid: NavGrid, start: number, blocked: (i: number) => boolean) {
  if (!blocked(start)) return start;
  const seen = new Set([start]);
  const queue = [start];
  for (let q = 0; q < queue.length && q < 400; q++) {
    const i = queue[q]!;
    for (const n of neighbours(grid, i)) {
      if (seen.has(n)) continue;
      if (!blocked(n)) return n;
      seen.add(n); queue.push(n);
    }
  }
  return -1;
}

function* neighbours(grid: NavGrid, i: number) {
  const x = i % grid.cols, y = Math.floor(i / grid.cols);
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    if (!dx && !dy) continue;
    const nx = x + dx, ny = y + dy;
    if (nx >= 0 && ny >= 0 && nx < grid.cols && ny < grid.rows) yield ny * grid.cols + nx;
  }
}

/** Waypoints from `from` to `to`, not including `from`. `null` when the goal cannot be reached. */
export function findPath(grid: NavGrid, from: Point, to: Point, extra: readonly Circle[] = []): Point[] | null {
  if (lineIsClear(grid, from, to, extra)) return [to];
  const dynamic = new Uint8Array(grid.blocked.length);
  for (const c of extra) {
    const reach = c.radius + grid.radius + MARGIN;
    const lo = cellOf(grid, { x: c.x - reach, y: c.y - reach }), hi = cellOf(grid, { x: c.x + reach, y: c.y + reach });
    for (let y = Math.floor(lo / grid.cols); y <= Math.floor(hi / grid.cols); y++) {
      for (let x = lo % grid.cols; x <= hi % grid.cols; x++) {
        const i = y * grid.cols + x;
        if (overlaps(center(grid, i), grid.radius + MARGIN, c)) dynamic[i] = 1;
      }
    }
  }
  const blocked = (i: number) => grid.blocked[i] === 1 || dynamic[i] === 1;
  const start = nearestFree(grid, cellOf(grid, from), blocked);
  const goal = nearestFree(grid, cellOf(grid, to), blocked);
  if (start < 0 || goal < 0) return null;

  const cost = new Float32Array(grid.blocked.length).fill(Infinity);
  const came = new Int32Array(grid.blocked.length).fill(-1);
  const goalPoint = center(grid, goal);
  const guess = (i: number) => {
    const p = center(grid, i);
    const dx = Math.abs(p.x - goalPoint.x), dy = Math.abs(p.y - goalPoint.y);
    return Math.max(dx, dy) + (Math.SQRT2 - 1) * Math.min(dx, dy);
  };
  const open: { i: number; f: number }[] = [{ i: start, f: guess(start) }];
  cost[start] = 0;
  while (open.length) {
    let best = 0;
    for (let k = 1; k < open.length; k++) if (open[k]!.f < open[best]!.f) best = k;
    const { i } = open.splice(best, 1)[0]!;
    if (i === goal) break;
    for (const n of neighbours(grid, i)) {
      if (blocked(n)) continue;
      const diagonal = n % grid.cols !== i % grid.cols && Math.floor(n / grid.cols) !== Math.floor(i / grid.cols);
      // A diagonal step between two blocked cells would clip the corner of whatever blocks them.
      if (diagonal && (blocked(Math.floor(i / grid.cols) * grid.cols + n % grid.cols) || blocked(Math.floor(n / grid.cols) * grid.cols + i % grid.cols))) continue;
      const step = cost[i]! + (diagonal ? CELL * Math.SQRT2 : CELL);
      if (step >= cost[n]!) continue;
      cost[n] = step; came[n] = i;
      open.push({ i: n, f: step + guess(n) });
    }
  }
  if (came[goal] === -1 && goal !== start) return null;

  const cells: Point[] = [];
  for (let i = goal; i !== -1 && i !== start; i = came[i]!) cells.push(center(grid, i));
  // From a spot pressed against furniture the next cell may be out of straight reach: step to the middle of the own cell first.
  const first = cells[cells.length - 1];
  if (first && !lineIsClear(grid, from, first, extra)) cells.push(center(grid, start));
  cells.reverse();
  if (!blocked(cellOf(grid, to))) cells.push(to);

  // Skip waypoints that can be walked straight past.
  const path: Point[] = [];
  let at = from;
  for (let k = 0; k < cells.length;) {
    let far = k;
    while (far + 1 < cells.length && lineIsClear(grid, at, cells[far + 1]!, extra)) far++;
    path.push(cells[far]!);
    at = cells[far]!;
    k = far + 1;
  }
  return path;
}
