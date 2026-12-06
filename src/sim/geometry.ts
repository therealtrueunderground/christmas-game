export type Point = { x: number; y: number };
export type Circle = Point & { radius: number };
export type Box = { left: number; top: number; right: number; bottom: number };
export type Shape = Circle | Box;
export type Contact = { fraction: number; normal: Point; shape?: Shape };

export const zero = { x: 0, y: 0 };
export const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
export const sub = (a: Point, b: Point): Point => ({ x: a.x - b.x, y: a.y - b.y });
export const add = (a: Point, b: Point): Point => ({ x: a.x + b.x, y: a.y + b.y });
export const scale = (a: Point, n: number): Point => ({ x: a.x * n, y: a.y * n });
export const dot = (a: Point, b: Point) => a.x * b.x + a.y * b.y;
export const magnitude = (a: Point) => Math.hypot(a.x, a.y);
export const distance = (a: Point, b: Point) => magnitude(sub(a, b));
export const unit = (p: Point) => magnitude(p) > 1e-8 ? scale(p, 1 / magnitude(p)) : zero;
export const along = (p: Point, direction: Point, amount: number): Point => add(p, scale(direction, amount));

export function overlaps(p: Point, radius: number, s: Shape) {
  if ('radius' in s) return distance(p, s) < radius + s.radius - 1e-7;
  return p.x > s.left - radius + 1e-7 && p.x < s.right + radius - 1e-7 &&
    p.y > s.top - radius + 1e-7 && p.y < s.bottom + radius - 1e-7;
}

export function hitShape(from: Point, delta: Point, radius: number, shape: Shape): Contact | undefined {
  if ('radius' in shape) {
    const offset = sub(from, shape);
    const a = dot(delta, delta), b = dot(offset, delta);
    const c = dot(offset, offset) - (radius + shape.radius) ** 2;
    if (a === 0 || b >= 0 && !(c < 0 && magnitude(offset) < 1e-8)) return undefined;
    const d = b * b - a * c;
    if (d < 0) return undefined;
    const fraction = Math.max(0, (-b - Math.sqrt(d)) / a);
    const normal = unit(sub(along(from, delta, fraction), shape));
    return fraction <= 1 ? { fraction, normal: magnitude(normal) ? normal : scale(unit(delta), -1), shape } : undefined;
  }
  let near = -Infinity, far = Infinity, normal = zero;
  for (const [axis, lo, hi] of [['x', shape.left - radius, shape.right + radius], ['y', shape.top - radius, shape.bottom + radius]] as const) {
    const v = delta[axis], pos = from[axis];
    if (!v) {
      if (pos <= lo || pos >= hi) return undefined;
      continue;
    }
    const entry = ((v > 0 ? lo : hi) - pos) / v;
    const exit = ((v > 0 ? hi : lo) - pos) / v;
    if (entry > near) { near = entry; normal = axis === 'x' ? { x: -Math.sign(v), y: 0 } : { x: 0, y: -Math.sign(v) }; }
    far = Math.min(far, exit);
  }
  if (near > far || far <= 0 || near > 1) return undefined;
  if (near < 0 && !overlaps(add(from, delta), radius, shape)) return undefined;
  if (near < 0 && dot(delta, normal) >= 0) return undefined;
  return { fraction: Math.max(0, near), normal, shape };
}

export function firstContact(from: Point, delta: Point, radius: number, bounds: Box, obstacles: readonly Shape[]): Contact | undefined {
  let best: Contact | undefined;
  const wall = (edge: number, pos: number, speed: number, normal: Point) => {
    const fraction = (edge - pos) / speed;
    if (fraction <= 1 && (!best || fraction < best.fraction)) best = { fraction: Math.max(0, fraction), normal };
  };
  if (delta.x < 0) wall(bounds.left + radius, from.x, delta.x, { x: 1, y: 0 });
  if (delta.x > 0) wall(bounds.right - radius, from.x, delta.x, { x: -1, y: 0 });
  if (delta.y < 0) wall(bounds.top + radius, from.y, delta.y, { x: 0, y: 1 });
  if (delta.y > 0) wall(bounds.bottom - radius, from.y, delta.y, { x: 0, y: -1 });
  for (const shape of obstacles) {
    const hit = hitShape(from, delta, radius, shape);
    if (hit && (!best || hit.fraction < best.fraction)) best = hit;
  }
  return best;
}

export function moved(from: Point, delta: Point, radius: number, bounds: Box, obstacles: readonly Shape[]) {
  const hit = firstContact(from, delta, radius, bounds, obstacles);
  return { pos: along(from, delta, hit?.fraction ?? 1), hit };
}

/** Like `moved`, but what is left of the step after a bump slides along the obstacle instead of being lost. */
export function slid(from: Point, delta: Point, radius: number, bounds: Box, obstacles: readonly Shape[]) {
  const first = moved(from, delta, radius, bounds, obstacles);
  if (!first.hit) return first;
  const n = first.hit.normal;
  const rest = scale(delta, 1 - first.hit.fraction);
  const across = dot(rest, n);
  const second = moved(first.pos, { x: rest.x - n.x * across, y: rest.y - n.y * across }, radius, bounds, obstacles);
  return { pos: second.pos, hit: first.hit };
}

export function segmentDistance(p: Point, a: Point, b: Point) {
  const d = sub(b, a);
  const t = clamp(dot(sub(p, a), d) / (dot(d, d) || 1), 0, 1);
  return distance(p, along(a, d, t));
}
