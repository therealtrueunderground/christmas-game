import { clamp } from '../sim/geometry';
import { MOUSE_FADE_TICKS, type Mouse } from '../sim/mouse';

export function mouseAppearance(mouse: Mouse, tick: number) {
  const phase = mouse.visit?.phase;
  const progress = mouse.visit ? clamp((tick - mouse.visit.since) / MOUSE_FADE_TICKS, 0, 1) : 1;
  const alpha = mouse.rest || phase === 'hidden' ? 0 : phase === 'emerging' ? progress : phase === 'retreating' ? 1 - progress : 1;
  return { alpha, scale: .74 + .26 * alpha };
}
