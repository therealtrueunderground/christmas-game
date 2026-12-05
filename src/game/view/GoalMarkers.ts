// A bouncing arrow over the place each Nutcracker should go next.
import type Phaser from 'phaser';
import type { Goal } from '../goals';
import { DEPTH, PLAYER_COLORS } from './layers';

export class GoalMarkers {
  private readonly arrows: Phaser.GameObjects.Graphics;

  constructor(private readonly scene: Phaser.Scene) {
    this.arrows = scene.add.graphics().setDepth(DEPTH.popup - 20);
  }

  sync(goals: readonly (Goal | null)[], visible: boolean) {
    const g = this.arrows.clear();
    if (!visible) return;
    const bob = Math.sin(this.scene.time.now / 180) * 10;
    goals.forEach((goal, i) => {
      if (!goal?.at) return;
      // Two players heading to the same spot get their arrows side by side.
      const x = goal.at.x + (goals.length > 1 ? (i ? 22 : -22) : 0);
      const y = goal.at.y - 130 + bob;
      g.fillStyle(0x2a1622, .9).fillTriangle(x - 24, y - 30, x + 24, y - 30, x, y + 6);
      g.fillStyle(PLAYER_COLORS[i]!, 1).fillTriangle(x - 17, y - 26, x + 17, y - 26, x, y);
    });
  }
}
