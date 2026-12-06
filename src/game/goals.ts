// "What should I do now?" for each Nutcracker. Drives the hint line and the bouncing arrow.
import { DRIVE, MUSIC_BOX, SNOW_PILE, STATIONS, onSnowPile } from '../config/hall';
import { availableAction, orderById, type ActionKind } from '../sim/factory';
import { distance, type Point } from '../sim/geometry';
import { kingActive } from '../sim/king';
import { BIG_BALL } from '../sim/snow';
import type { Player, World } from '../sim/types';
import type { StringKey } from '../i18n';

export type Goal = { text: StringKey; at: Point | null; key: 'action' | 'snow' | null; values?: Record<string, number> };

const PILE: Point = { x: SNOW_PILE.x, y: SNOW_PILE.y };

const ACTION_TEXT: Record<ActionKind, StringKey> = {
  'take-parts': 'goal.take-parts',
  assemble: 'goal.assemble',
  'belt-busy': 'goal.belt-busy',
  pack: 'goal.pack',
  'pack-beat': 'goal.pack-rhythm',
  deliver: 'goal.deliver',
  'pick-toy': 'goal.pick-toy',
};

/** A player can wind the music box when standing by it with nothing else to do there. */
export const atMusicBox = (world: World, player: Player) =>
  world.phase === 'play' && !player.work && distance(player, MUSIC_BOX.use) < MUSIC_BOX.reach && !availableAction(world, player);

export function nextGoal(world: World, player: Player): Goal | null {
  if (player.stun || world.phase === 'ready' || world.phase === 'finale') return null;
  if (world.phase === 'loot') {
    const nearest = [...world.loot].sort((a, b) => distance(a, player) - distance(b, player))[0];
    // Instead of a hint, how many of the stolen gifts have reached Ayaz Ata.
    return nearest ? { text: 'goal.loot', at: nearest, key: null, values: { n: world.lootTotal - world.loot.length, total: world.lootTotal } } : null;
  }

  const king = world.king;
  const thief = world.mice.find(m => m.carrying !== null && m.state === 'flee');
  const driveTrouble = world.drive.mode === 'hot' || world.mice.some(m => m.role === 'saboteur' && m.state === 'work');

  if (player.charge) {
    if (kingActive(king) && player.charge < BIG_BALL && onSnowPile(player)) return { text: 'goal.roll-bigger', at: null, key: 'snow' };
    if (king.phase === 'stunned') return { text: 'goal.king-big', at: { x: king.x, y: king.y - 80 }, key: 'snow' };
    if (thief) return { text: 'goal.throw-thief', at: thief, key: 'snow' };
    if (driveTrouble) return { text: 'goal.throw-drive', at: DRIVE, key: 'snow' };
    if (king.phase === 'aim' || king.phase === 'stalk' || king.phase === 'hunt') return { text: 'goal.king-trap', at: king, key: 'snow' };
    return { text: 'goal.throw', at: null, key: 'snow' };
  }

  if (player.work?.kind === 'assemble') return { text: 'goal.assembling', at: null, key: null };
  const action = availableAction(world, player);
  if (action) return { text: ACTION_TEXT[action.kind], at: action.at, key: action.kind === 'belt-busy' ? null : 'action' };
  if (atMusicBox(world, player)) return { text: 'goal.music-box', at: null, key: 'action' };

  const held = orderById(world, player.carry);
  if (held) {
    if (held.stage === 'parts') return { text: 'goal.to-bench', at: STATIONS.workbench, key: null };
    if (held.stage === 'toy') return { text: 'goal.to-table', at: STATIONS.packTable, key: null };
    return { text: 'goal.to-window', at: STATIONS.window, key: null };
  }

  // Hands are free: threats first, then the line.
  if (king.phase === 'stunned' || king.phase === 'aim') return { text: king.phase === 'stunned' ? 'goal.king-big' : 'goal.king-trap', at: PILE, key: 'snow' };
  if (thief) return { text: 'goal.stop-thief', at: PILE, key: 'snow' };
  if (driveTrouble) return { text: 'goal.cool-drive', at: PILE, key: 'snow' };

  const loose = world.orders.find(o => o.stage === 'floor' && o.at);
  if (loose?.at) return { text: 'goal.pick-toy', at: loose.at, key: null };
  if (world.orders.some(o => o.stage === 'table')) return { text: 'goal.pack', at: STATIONS.packTable, key: null };
  if (world.orders.some(o => o.stage === 'crate')) return { text: 'goal.to-crate', at: STATIONS.crate, key: null };
  if (world.orders.some(o => o.stage === 'belt')) return { text: 'goal.to-table-wait', at: STATIONS.packTable, key: null };
  return { text: 'goal.roll', at: PILE, key: 'snow' };
}
