import { Group, Vector3 } from 'three';
import type { Game } from '../../core/Game';
import { CastActor } from '../../gfx/CastActor';
import { getLoadedModel } from '../../gfx/ModelAssets';

const NPC_POS = { x: 897.5, z: 33.5 };
const TALK_RANGE = 3.2;
const FACE_RANGE = 5.0;

const CONVERSATION_LINES = [
  { speaker: '灵汐 (海滩向导)', text: '嗨，欢迎来到罪恶海岸！今天的阳光、椰林和海风真是太舒服了。' },
  { speaker: '主角', text: '谢谢，这片海滨大道、游艇码头和别墅区的风景确实很漂亮。' },
  { speaker: '灵汐 (海滩向导)', text: '往前走就是海滨别墅、酒店和超跑停放区，按 F 键就能上车全地形兜风！' },
  { speaker: '灵汐 (海滩向导)', text: '小心点，街头有些人脾气可不好——受伤记得去地图红十字【医院】买药按 H 治疗。' },
  { speaker: '主角', text: '明白，祝你在海滩玩得开心，回见！' },
];

/**
 * Interactive beach guide NPC stationed near the player's starting spawn with
 * idle/talking animations and E-key talk prompt.
 */
export class DialogueNpc {
  private readonly root = new Group();
  private readonly actor = new CastActor(getLoadedModel('sol') ? 'sol' : 'luz');
  private readonly pos = new Vector3(NPC_POS.x, 0.1, NPC_POS.z);
  private talking = false;
  private promptShown = false;

  constructor(private readonly game: Game) {
    const ground = game.physics.groundHeightAt(NPC_POS.x, NPC_POS.z);
    if (ground !== null) this.pos.y = ground;

    const root = this.root;
    root.add(this.actor.root);
    root.position.copy(this.pos);
    root.rotation.y = Math.PI * 0.5;
    game.actorsRoot.add(root);

    // Static collider so the player cannot walk through her.
    game.physics.addStaticCuboid({ x: this.pos.x, y: this.pos.y + 0.9, z: this.pos.z }, { x: 0.35, y: 0.9, z: 0.35 });
  }

  update(dt: number): void {
    this.actor.update(dt);

    const game = this.game;
    if (!game.systems.has('player') || !game.player.isAlive || game.player.isMounted || game.state.interior || Math.abs(game.player.position.y - this.pos.y) > 1.8) {
      this.clearPrompt();
      return;
    }

    const pp = game.player.position;
    const dx = pp.x - this.pos.x;
    const dz = pp.z - this.pos.z;
    const dist = Math.hypot(dx, dz);

    if (dist <= FACE_RANGE) {
      const targetYaw = Math.atan2(dx, dz);
      let diff = targetYaw - this.root.rotation.y;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.root.rotation.y += diff * Math.min(1, dt * 6);
    }

    if (dist <= TALK_RANGE && !this.talking && !game.input.isBlocked && !(game.ui?.isModal ?? false)) {
      if (!this.promptShown) {
        game.ui?.prompt('KeyE', '向灵汐打听附近的去处');
        this.promptShown = true;
      }
      if (game.input.wasPressed('KeyE')) {
        game.input.consume('KeyE');
        this.startDialogue();
      }
    } else {
      this.clearPrompt();
    }
  }

  private startDialogue(): void {
    const ui = this.game.ui;
    if (!ui) return;
    this.talking = true;
    this.clearPrompt();
    this.actor.play('talk');
    void ui.dialogue.show(CONVERSATION_LINES).finally(() => {
      this.talking = false;
      this.actor.play('idle');
    });
  }

  private clearPrompt(): void {
    if (!this.promptShown) return;
    this.promptShown = false;
    this.game.ui?.clearPrompt('KeyE');
  }

  dispose(): void {
    this.clearPrompt();
    this.actor.dispose();
    this.root.removeFromParent();
  }
}
