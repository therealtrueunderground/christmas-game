import { createBoss, stepBoss, type BossEvent } from './boss';
import { queueOrder } from './factory';
import { MOTOR } from './layout';
import { dispatchRaid, driveProtected } from './raids';
import { breakStreak, createScore, scoreDelivery, scoreShot, summarizeRun } from './scoring';
import { createTutorial, stepTutorial, type TutorialSkipEvent } from './tutorial';
import { computeModifiers, type UpgradeId } from './upgrades';
import { BOSS_ARRIVAL_MS, chooseUpgrade, createProgression, stepProgression, WAVES } from './waves';
import { createWorld, step, TICK_MS, type Flight, type TickInput, type World, type WorldEvent } from './world';

export function createRun(seed: number) {
  const world = createWorld(seed, 0);
  world.heatRate = WAVES[1].overheatRate;
  world.motor.mode = 'normal';
  queueOrder(world, 0, 0, WAVES[1].goldenChance, 4500);
  for (const mouse of world.mice) {
    mouse.rest = Infinity;
    mouse.visit = { phase: 'hidden', since: 0, route: 'patrol', stuck: 0 };
  }
  return { world, progression: createProgression(seed), guide: stepTutorial(createTutorial(), 0, []),
    boss: createBoss({ x: 1080, y: 806 }), score: createScore() };
}

export type Run = ReturnType<typeof createRun>;
export const running = ({ progression }: Run) => progression.phase === 'wave_active' || progression.phase === 'overtime';

export function upgradeRun(run: Run, id: UpgradeId) {
  const { state, events } = chooseUpgrade(run.progression, id);
  if (!events.length) return false;
  run.progression = state;
  run.world.modifiers = computeModifiers(state.ownedIds);
  run.world.heatRate = WAVES[state.wave].overheatRate;
  run.world.den.capacity = 2;
  return true;
}

function overheat(world: World, events: WorldEvent[]) {
  if (world.motor.mode === 'hot' || driveProtected(world)) return;
  world.motor.mode = 'hot';
  events.push({ kind: 'overheat', at: MOTOR });
}


export function tickRun(run: Run, input: TickInput, skip: readonly TutorialSkipEvent[] = []) {
  const bossEvents: BossEvent[] = [];
  if (!running(run)) return { worldEvents: [] as WorldEvent[], bossEvents, stop: 0 };
  const { world } = run;
  const wasIntro = run.guide.state.phase === 'intro_king';

  const intercept = (ball: Flight | null) => {
    const updated = stepBoss(run.boss, TICK_MS, { wave: run.progression.wave, player: world.player, motor: MOTOR,
      drifts: world.drifts, ice: world.ice, snowballs: ball ? [ball] : [] });
    run.boss = updated.state;
    bossEvents.push(...updated.events);
    return updated.events.some(event => event.kind === 'boss_damaged' || event.kind === 'boss_deflected');
  };
  const bossArriving = WAVES[run.progression.wave].spawnBoss && run.progression.activeMs + TICK_MS + 1e-6 >= BOSS_ARRIVAL_MS;
  const worldEvents = step(world, input, bossArriving ? intercept : undefined);
  let stop = 0;
  for (const event of worldEvents) {
    if (event.kind === 'hit' || event.kind === 'cool' || event.kind === 'deliver') {
      const base = event.points;
      event.points = event.kind === 'deliver' ? scoreDelivery(run.score, event.toy, base)
        : scoreShot(run.score, event.shotId, event.combo, base);
      world.score += event.points - base;
      if (event.kind !== 'deliver') stop += event.hitstop;
    } else if (event.kind === 'miss' || event.kind === 'expire') breakStreak(run.score);
  }
  for (const event of bossEvents) {
    switch (event.kind) {
      case 'boss_scepter_overheat': overheat(world, worldEvents); break;
      case 'boss_spawn_minions':
        if (event.count > 0) dispatchRaid(world, 'thief');
        if (event.count > 1) dispatchRaid(world, 'saboteur');
        break;
      case 'boss_player_hit': world.integrity = Math.max(0, world.integrity - 1); breakStreak(run.score); break;
      case 'boss_damaged': world.score += scoreShot(run.score, event.ballId, 1, 350); stop = Math.max(stop, event.hitstop); break;
      case 'boss_deflected': if (event.ballId !== run.score.lastShot) breakStreak(run.score); break;
    }
  }
  run.guide = stepTutorial(run.guide.state, TICK_MS, [...worldEvents, ...skip]);
  if (run.guide.events.length) overheat(world, worldEvents);

  if (!wasIntro || world.integrity <= 0) {
    const { state, events } = stepProgression(run.progression, TICK_MS, {
      integrity: world.integrity, activeOrders: world.orders.length, bossDefeated: run.boss.phase === 'defeated',
    });
    run.progression = state;
    for (const event of events) {
      switch (event.kind) {
        case 'order_due': {
          const config = WAVES[state.wave];
          const countLeft = world.orders.filter(order => order.slot === 0).length;
          const slot = countLeft < world.orders.length - countLeft ? 0 : countLeft > world.orders.length - countLeft ? 1 : (world.orderSeq % 2 === 0 ? 0 : 1);
          // Two windows can serve larger queues without giving multiple customers the same deadline.
          const until = Math.max(world.tick + 4500, ...world.orders.map(order => order.until + 850));
          queueOrder(world, world.tick, slot, config.goldenChance, until - world.tick);
          break;
        }
        case 'spawn_thief': dispatchRaid(world, 'thief'); break;
        case 'spawn_saboteur': dispatchRaid(world, 'saboteur'); break;
        case 'victory': case 'defeat': world.shiftOver = true; break;
      }
    }
  }
  return { worldEvents, bossEvents, stop };
}

export function runSummary(run: Run) {
  const { progression, world, score } = run;
  if (progression.phase !== 'victory' && progression.phase !== 'defeat') return null;
  return summarizeRun(score, progression.phase === 'victory' ? 'victory' : progression.reason,
    world.score, world.delivered, progression.activeMs);
}
