import { AnimationAction, AnimationMixer, Box3, Group, Mesh, Vector3 } from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { Game } from '../../core/Game';
import { getLoadedAnimations, getLoadedModel } from '../../gfx/ModelAssets';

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
  private root: Group | null = null;
  private mixer: AnimationMixer | null = null;
  private idleAction: AnimationAction | null = null;
  private talkAction: AnimationAction | null = null;
  private readonly pos = new Vector3(NPC_POS.x, 0.1, NPC_POS.z);
  private talking = false;
  private promptShown = false;

  constructor(private readonly game: Game) {
    const src = getLoadedModel('npc_obj_beach_f') ?? getLoadedModel('npc_obj_club_f');
    if (!src) return;

    const ground = game.physics.groundHeightAt(NPC_POS.x, NPC_POS.z);
    if (ground !== null) this.pos.y = ground;

    const root = new Group();
    const inner = cloneSkinned(src) as Group;
    const box = new Box3().setFromObject(inner);
    const h = box.max.y - box.min.y;
    const s = h > 0.1 ? 1.67 / h : 1;
    inner.scale.setScalar(s);
    inner.position.y = -box.min.y * s;
    inner.traverse((c) => {
      const m = c as Mesh;
      if (m.isMesh) {
        m.castShadow = true;
        m.receiveShadow = false;
      }
    });
    root.add(inner);
    root.position.copy(this.pos);
    root.rotation.y = Math.PI * 0.5;
    game.actorsRoot.add(root);
    this.root = root;

    // Static collider so the player cannot walk through her.
    game.physics.addStaticCuboid({ x: this.pos.x, y: this.pos.y + 0.9, z: this.pos.z }, { x: 0.35, y: 0.9, z: 0.35 });

    const clips = getLoadedAnimations('player_heroine');
    const idleClip = clips.find((c) => /^Idle_Loop$/i.test(c.name)) ?? clips[0] ?? null;
    const talkClip = clips.find((c) => /^Idle_Talking_Loop$/i.test(c.name)) ?? idleClip;
    if (idleClip) {
      this.mixer = new AnimationMixer(inner);
      this.idleAction = this.mixer.clipAction(idleClip);
      this.talkAction = talkClip ? this.mixer.clipAction(talkClip) : null;
      this.idleAction.play();
    }
  }

  update(dt: number): void {
    if (!this.root) return;
    if (this.mixer && dt > 0) this.mixer.update(dt);

    const game = this.game;
    if (!game.systems.has('player') || !game.player.isAlive || game.player.isMounted) {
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
        game.ui?.prompt('KeyE', '与 灵汐 对话');
        this.promptShown = true;
      }
      if (game.input.wasPressed('KeyE')) {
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
    if (this.talkAction && this.idleAction && this.talkAction !== this.idleAction) {
      this.talkAction.reset().setEffectiveWeight(1).play();
      this.idleAction.crossFadeTo(this.talkAction, 0.2, false);
    }
    void ui.dialogue.show(CONVERSATION_LINES).finally(() => {
      this.talking = false;
      if (this.idleAction && this.talkAction && this.talkAction !== this.idleAction) {
        this.idleAction.reset().setEffectiveWeight(1).play();
        this.talkAction.crossFadeTo(this.idleAction, 0.2, false);
      }
    });
  }

  private clearPrompt(): void {
    if (!this.promptShown) return;
    this.promptShown = false;
    this.game.ui?.clearPrompt('KeyE');
  }

  dispose(): void {
    this.clearPrompt();
    this.mixer?.stopAllAction();
    if (this.root) this.game.actorsRoot.remove(this.root);
    this.root = null;
  }
}
