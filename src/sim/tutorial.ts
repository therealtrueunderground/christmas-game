import type { WorldEvent } from './world';

export const INTRO_MS = 5000;
export const INTRO_PULL_MS = 2450;
export const INTRO_SKIP_DELAY_MS = 500;
export const TUTORIAL_IDLE_MS = 15_000;
export const TUTORIAL_CAP_MS = 30_000;
const EPSILON = 1e-7;

export type TutorialPhase = 'intro_king' | 'roll_snow' | 'throw_snow' | 'deliver_first' | 'completed';
export type TutorialTargetId = 'snow_pile' | 'drive' | 'first_mouse' | 'packing_table' | 'window';
export type TutorialHintKey = 'tutorial.intro' | 'tutorial.roll' | 'tutorial.throw_drive' | 'tutorial.throw_mouse' | 'tutorial.pack' | 'tutorial.deliver';
export type TutorialSkipEvent = { kind: 'skip_intro' | 'skip_tutorial' };
export type TutorialEvent = Pick<WorldEvent, 'kind'> | TutorialSkipEvent;
export type TutorialState = Readonly<{
  phase: TutorialPhase;
  introMs: number;
  hintMs: number;
  idleMs: number;
  motorHot: boolean;
  packed: boolean;
  pullCued: boolean;
  reason: 'delivered' | 'skipped' | 'timeout' | null;
}>;
export type TutorialFrame = Readonly<{
  state: TutorialState;
  targetId: TutorialTargetId | null;
  i18nKey: TutorialHintKey | null;
  canSkip: boolean;
  events: readonly { kind: 'tutorial_overheat' }[];
}>;

export function createTutorial(motorHot = false): TutorialState {
  return { phase: 'intro_king', introMs: 0, hintMs: 0, idleMs: 0, motorHot, packed: false, pullCued: false, reason: null };
}

function frame(state: TutorialState, events: TutorialFrame['events'] = []): TutorialFrame {
  switch (state.phase) {
    case 'intro_king': return { state, events, targetId: null, i18nKey: 'tutorial.intro', canSkip: state.introMs + EPSILON >= INTRO_SKIP_DELAY_MS };
    case 'roll_snow': return { state, events, targetId: 'snow_pile', i18nKey: 'tutorial.roll', canSkip: true };
    case 'throw_snow': return { state, events, targetId: state.motorHot ? 'drive' : 'first_mouse',
      i18nKey: state.motorHot ? 'tutorial.throw_drive' : 'tutorial.throw_mouse', canSkip: true };
    case 'deliver_first': return { state, events, targetId: state.packed ? 'window' : 'packing_table',
      i18nKey: state.packed ? 'tutorial.deliver' : 'tutorial.pack', canSkip: true };
    case 'completed': return { state, events, targetId: null, i18nKey: null, canSkip: false };
  }
}

// dt is in milliseconds, like the core frame clock. Only the caller can act on tutorial_overheat.
export function stepTutorial(state: TutorialState, dt: number, worldEvents: readonly TutorialEvent[]): TutorialFrame {
  if (state.phase === 'completed' || !Number.isFinite(dt) || dt < 0) return frame(state);
  let next = { ...state };
  let advance = dt;
  let milestone = 0;
  let skipIntro = false, skipHints = false;
  for (const event of worldEvents) {
    switch (event.kind) {
      case 'skip_intro': skipIntro = true; break;
      case 'skip_tutorial': skipHints = true; break;
      case 'overheat': next.motorHot = true; break;
      case 'grow': case 'throw': milestone = Math.max(milestone, 1); break;
      case 'cool': next.motorHot = false; milestone = Math.max(milestone, 2); break;
      case 'hit': milestone = Math.max(milestone, 2); break;
      case 'pack-done': milestone = Math.max(milestone, 3); break;
      case 'deliver': milestone = 4; break;
    }
  }

  const effects: { kind: 'tutorial_overheat' }[] = [];
  if (next.phase === 'intro_king') {
    const end = next.introMs + dt;
    const naturalEnd = end + EPSILON >= INTRO_MS;
    next.introMs = naturalEnd ? INTRO_MS : end;
    const skip = (skipIntro || skipHints) && end + EPSILON >= INTRO_SKIP_DELAY_MS;
    // A player who is already playing should not be punished with a second overheat cue.
    if (!next.pullCued && !milestone && (skip || end + EPSILON >= INTRO_PULL_MS)) {
      next.pullCued = next.motorHot = true;
      effects.push({ kind: 'tutorial_overheat' });
    }
    if (!naturalEnd && !skip && !milestone) return frame(next, effects);
    next.phase = 'roll_snow';
    advance = naturalEnd && end - INTRO_MS > EPSILON ? end - INTRO_MS : 0;
    skipHints = false;
  }

  const budget = Math.min(TUTORIAL_IDLE_MS - next.idleMs, TUTORIAL_CAP_MS - next.hintMs);
  const timedOut = advance + EPSILON >= budget;
  const spent = timedOut ? budget : advance;
  next.hintMs += spent;
  next.idleMs += spent;
  if (timedOut || skipHints || milestone === 4) {
    return frame({ ...next, phase: 'completed', reason: timedOut ? 'timeout' : milestone === 4 ? 'delivered' : 'skipped' }, effects);
  }

  if (milestone >= 2 && next.phase !== 'deliver_first') {
    next = { ...next, phase: 'deliver_first', idleMs: 0 };
  } else if (milestone === 1 && next.phase === 'roll_snow') {
    next = { ...next, phase: 'throw_snow', idleMs: 0 };
  }
  if (milestone === 3 && !next.packed) next = { ...next, packed: true, idleMs: 0 };
  return frame(next, effects);
}
