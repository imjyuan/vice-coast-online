import type { Vector3 } from 'three';
import { Config } from '../../core/Config';
import type { V3 } from '../../core/entities';
import type { Game } from '../../core/Game';
import { PRIORITY, type GameSystem, type SystemModule } from '../../core/System';
import { Interiors, type InteriorDefinition } from '../../world/interiors/Interiors';

const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Exposes the Interiors framework as `game.interiors` and handles the door
 * prompt / E key. Agent 9 owns this folder from Stage 3 and adds content; the
 * framework class itself lives in `src/world/interiors/Interiors.ts`.
 */
interface VillaStation {
  id: string;
  x: number;
  y: number;
  z: number;
  radius: number;
  label: string;
}

const VILLA_STATIONS: readonly VillaStation[] = [
  { id: 'bar', x: 829.2, y: 0.05, z: 54.5, radius: 2.6, label: '饮用热带冰沙 (+35 生命)' },
  { id: 'dj', x: 827.2, y: 0.05, z: 48.2, radius: 2.6, label: '开关别墅音响' },
  { id: 'sofa1', x: 835.2, y: 0.05, z: 54.5, radius: 2.4, label: '休息并快速存档' },
  { id: 'sofa2', x: 836.0, y: 4.05, z: 53.5, radius: 2.4, label: '休息并快速存档 (二楼VIP)' },
  { id: 'safe', x: 826.8, y: 4.05, z: 55.8, radius: 2.3, label: '打开别墅保险箱 (+$500)' },
];

export class InteriorsSystem implements GameSystem {
  readonly framework: Interiors;
  private readonly prompt = { key: 'E', text: '' };
  private promptShown = false;
  private villaSafeReadyAt = 0;
  private villaMusicOn = false;

  constructor(private readonly game: Game) {
    this.framework = new Interiors(game);
  }

  init(): void {
    if (this.game.systems.has('world')) this.framework.buildDoorMarkers(this.game.world.landmarks.list);
  }

  // --- Public API (TEAM-PLAN §3.6) -------------------------------------------

  register(def: InteriorDefinition): void {
    this.framework.register(def);
  }

  enter(id: string): Promise<boolean> {
    return this.framework.enter(id);
  }

  exit(): Promise<boolean> {
    return this.framework.exit();
  }

  forceExit(): void {
    this.framework.forceExit();
  }

  get current(): string | null {
    return this.framework.current;
  }

  get isInside(): boolean {
    return this.framework.current !== null;
  }

  has(id: string): boolean {
    return this.framework.has(id);
  }

  get registeredIds(): string[] {
    return this.framework.registeredIds;
  }

  // --- Loop ------------------------------------------------------------------

  update(dt: number): void {
    this.framework.update(dt);
    if (!this.game.systems.has('player')) return;
    const player = this.game.player;
    if (player.isMounted || !player.isAlive || this.framework.transitioning) {
      this.setPrompt(null);
      return;
    }
    const pos = player.position;
    if (this.framework.current) {
      const exit = this.framework.currentExitTrigger();
      const near = exit !== null && exit.distanceToSquared(pos) < Config.interiors.doorRadius ** 2 * 1.5;
      this.setPrompt(near ? '离开室内' : null);
      if (near && this.game.input.wasPressed('KeyE')) void this.framework.exit();
      return;
    }
    const door = this.framework.doorNear(pos, Config.interiors.doorRadius);
    if (!door || !door.interiorId) {
      this.updateVillaStations(pos);
      return;
    }
    // Stores lock their doors for the rest of the day after a hold-up.
    const open = this.framework.has(door.interiorId) && !(this.game.shops?.isStoreClosed(door.interiorId) ?? false);
    this.setPrompt(open ? `进入 ${door.name}` : `${door.name} (已打烊)`);
    if (this.game.input.wasPressed('KeyE')) {
      if (open) void this.framework.enter(door.interiorId);
      else {
        this.game.events.emit('notification', {
          text: `${door.name} 已打烊。`,
          kind: 'info',
        });
        this.game.audio.play('store.closed');
      }
    }
  }

  /** Interior-root-local point → world space (the framework builds every interior around one origin). */
  toWorld(local: V3, out: Vector3): Vector3 {
    const o = this.framework.origin;
    return out.set(o.x + local.x, o.y + local.y, o.z + local.z);
  }

  /**
   * Fade to black, run `atBlack`, fade back in. Shared by respray and the chop
   * shop so exterior services get the same transition as walking through a door.
   * Uses the same #fade overlay as the framework; callers never run while a door
   * transition is in flight (both require the player to be outside and stationary).
   */
  async fadeThrough(atBlack: () => void, holdSeconds = 0.6): Promise<void> {
    const el = document.getElementById('fade');
    const ms = Config.interiors.fadeSeconds * 1000;
    el?.classList.add('visible');
    await wait(ms);
    atBlack();
    await wait(holdSeconds * 1000);
    el?.classList.remove('visible');
    await wait(ms);
  }

  private updateVillaStations(pos: V3): void {
    let hit: VillaStation | null = null;
    for (const s of VILLA_STATIONS) {
      if (Math.abs(pos.y - s.y) > 1.8) continue;
      const dx = pos.x - s.x;
      const dz = pos.z - s.z;
      if (dx * dx + dz * dz <= s.radius * s.radius) {
        hit = s;
        break;
      }
    }
    if (!hit) {
      this.setPrompt(null);
      return;
    }
    this.setPrompt(hit.label);
    if (!this.game.input.wasPressed('KeyE')) return;

    if (hit.id === 'bar') {
      const ent = this.game.player.entity;
      ent.health = Math.min(Config.player.maxHealth, ent.health + 35);
      this.game.audio?.play('pickup.health');
      this.game.events.emit('notification', { text: '饮用热带冰沙！生命值 +35', kind: 'info' });
    } else if (hit.id === 'dj') {
      this.villaMusicOn = !this.villaMusicOn;
      this.game.audio?.radio(this.villaMusicOn);
      this.game.events.emit('notification', { text: this.villaMusicOn ? '别墅音响：已开启' : '别墅音响：已关闭', kind: 'info' });
    } else if (hit.id === 'sofa1' || hit.id === 'sofa2') {
      const ent = this.game.player.entity;
      ent.health = Config.player.maxHealth;
      this.game.save.save();
      this.game.audio?.play('ui.select');
      this.game.events.emit('notification', { text: '休息恢复并已保存进度！', kind: 'info' });
    } else if (hit.id === 'safe') {
      const now = this.game.time.elapsed;
      if (now < this.villaSafeReadyAt) {
        const left = Math.ceil(this.villaSafeReadyAt - now);
        this.game.events.emit('notification', { text: `保险箱空了，${left} 秒后刷新`, kind: 'info' });
      } else {
        this.villaSafeReadyAt = now + 60;
        this.game.economy?.add(500, 'chopshop');
        this.game.audio?.play('pickup.cash');
        this.game.events.emit('notification', { text: '打开别墅保险箱：+$500', kind: 'money' });
      }
    }
  }

  private setPrompt(text: string | null): void {
    const prompts = this.game.state.prompts;
    if (text === null) {
      if (this.promptShown) {
        const idx = prompts.indexOf(this.prompt);
        if (idx >= 0) prompts.splice(idx, 1);
        this.promptShown = false;
      }
      return;
    }
    this.prompt.text = text;
    if (!this.promptShown) {
      prompts.push(this.prompt);
      this.promptShown = true;
    }
  }

  dispose(): void {
    this.setPrompt(null);
    this.framework.dispose();
  }

  debugActions = {
    enter: (id: unknown): Promise<boolean> => this.enter(String(id)),
    exit: (): Promise<boolean> => this.exit(),
    list: (): string[] => this.registeredIds,
    current: (): string | null => this.current,
  };
}

const module: SystemModule = {
  id: 'interiors',
  priority: PRIORITY.interiors,
  create: (game) => new InteriorsSystem(game),
};

export default module;
