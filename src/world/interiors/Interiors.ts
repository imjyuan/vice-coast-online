import { Group, Object3D, Vector3 } from 'three';
import { Config } from '../../core/Config';
import type { V3 } from '../../core/entities';
import type { Game } from '../../core/Game';
import { along, type Place } from '../Places';
import type { Physics } from '../../physics/Physics';

/** Measured in local metres around (ox, oz), including the same obstacles used by Rapier. */
export interface Facility {
  x: number;
  z: number;
  action: 'wardrobe' | 'seat' | 'bank' | 'coffee' | 'arcade' | 'inspect' | 'read' | 'dispatch' | 'tea';
  label: string;
  seat?: { x: number; z: number; heading: number };
}

export interface FloorMap {
  ox: number;
  oz: number;
  width: number;
  depth: number;
  cx?: number;
  obstacles: readonly { x: number; z: number; w: number; d: number }[];
  facilities?: readonly Facility[];
  points: readonly { x: number; z: number; action?: string }[];
}

export interface InteriorHandle {
  map?: FloorMap;
  root: Object3D;
  dispose(): void;
  /** Called every frame while the interior is active. */
  update?(dt: number): void;
  /** Called when the player enters / leaves (guards, clerks, music). */
  onEnter?(): void;
  onExit?(): void;
}

export interface InteriorBuildContext {
  readonly place?: Place;
  /** Group already positioned at the interior origin; add meshes here in local coordinates. */
  root: Group;
  physics: Physics;
  game: Game;
  /** World position of the interior origin (`Config.interiors.origin`). */
  origin: Vector3;
  /** Converts a local point to world space (for colliders, which are always world-space). */
  toWorld(local: V3): Vector3;
}

export interface InteriorDefinition {
  /** Optional street address for a room reached via its building's lift. */
  streetId?: string;
  id: string;
  build(ctx: InteriorBuildContext): InteriorHandle;
  transient?: boolean;
  /** Local position where the player appears on entering. */
  spawnPoint: V3;
  /** Rig heading on entering (0 faces +Z). */
  spawnHeading?: number;
  /** Local point that acts as the exit door (default: spawnPoint). */
  exitTrigger?: V3;
  /** World exit position; defaults to the matching landmark door. */
  exitPoint?: V3;
  exitHeading?: number;
}

/** Active rooms own their physics state. Only legacy shops occupy dedicated slots. */
export class Interiors {
  readonly origin = new Vector3(Config.interiors.origin.x, Config.interiors.origin.y, Config.interiors.origin.z);
  private readonly definitions = new Map<string, InteriorDefinition>();
  private readonly handles = new Map<string, InteriorHandle>();
  private readonly roots = new Map<string, Group>();
  current: string | null = null;
  transitioning = false;
  private revision = 0;
  private readonly fadeEl: HTMLElement | null;
  private readonly tmp = new Vector3();

  constructor(private readonly game: Game) {
    this.fadeEl = document.getElementById('fade');
  }

  register(def: InteriorDefinition): void {
    this.definitions.set(def.id, def);
  }

  has(id: string): boolean {
    return this.definitions.has(id);
  }

  get registeredIds(): string[] {
    return [...this.definitions.values()].filter(d => !d.streetId).map(d => d.id);
  }

  get upperIds(): string[] {
    return [...this.definitions.values()].filter(d => d.streetId).map(d => d.id);
  }

  get floorMap(): FloorMap | undefined {
    return this.current ? this.handles.get(this.current)?.map : undefined;
  }

  landmarkFor(interiorId: string): Place | undefined {
    const address = this.definitions.get(interiorId)?.streetId ?? interiorId;
    return this.game.world.city.places.find((l) => l.interiorId === address);
  }

  /** Nearest door marker within `radius` of a world position. */
  doorNear(pos: V3, radius: number): Place | null {
    let best: Place | null = null;
    let bestD = radius * radius;
    for (const l of this.game.world.city.places) {
      if (!l.interiorId || Math.abs(l.door.y - pos.y) > 1.8) continue;
      const dx = l.door.x - pos.x;
      const dz = l.door.z - pos.z;
      const d = dx * dx + dz * dz;
      if (d < bestD) {
        bestD = d;
        best = l;
      }
    }
    return best;
  }

  private getHandle(def: InteriorDefinition): InteriorHandle {
    let handle = this.handles.get(def.id);
    if (handle) return handle;
    const root = new Group();
    root.name = `interior:${def.id}`;
    root.position.copy(this.origin);
    root.visible = false;
    this.game.interiorRoot.add(root);
    const ctx: InteriorBuildContext = {
      root, place: this.landmarkFor(def.id),
      physics: this.game.physics,
      game: this.game,
      origin: this.origin,
      toWorld: (local) => new Vector3(local.x, local.y, local.z).add(this.origin),
    };
    try {
      handle = def.build(ctx);
    } catch (error) {
      root.removeFromParent();
      throw error;
    }
    this.handles.set(def.id, handle);
    this.roots.set(def.id, root);
    return handle;
  }

  /** Save and network positions must resolve to a safe street-level doorway. */
  streetExit(id = this.current): (V3 & { heading: number }) | null {
    if (!id) return null;
    const def = this.definitions.get(id);
    const door = this.landmarkFor(id);
    if (!def?.exitPoint && !door) return null;
    const heading = def?.exitHeading ?? door!.doorHeading;
    const p = def?.exitPoint;
    const step = p
      ? { x: p.x + Math.sin(heading), y: p.y, z: p.z + Math.cos(heading) }
      : along(door!, 0, .86);
    return { ...step, y: step.y + .12, heading };
  }

  async enter(id: string): Promise<boolean> {
    const def = this.definitions.get(id);
    if (!def || this.transitioning || this.current === id) return false;
    if (this.game.systems.has('player') && (this.game.player.isMounted || !this.game.player.isAlive)) return false;
    return this.transition(() => {
      if (this.current) this.deactivate(this.current);
      const handle = this.getHandle(def);
      this.roots.get(id)!.visible = true;
      this.game.worldRoot.visible = false;
      this.current = this.game.state.interior = id;
      const p = def.spawnPoint;
      this.move(this.tmp.set(p.x, p.y, p.z).add(this.origin), def.spawnHeading ?? 0);
      handle.onEnter?.();
      this.game.events.emit('interior:entered', { id });
    });
  }

  private streetLanding(door: V3 & { heading: number }): V3 | null {
    // Keep the saved/navigation anchor stable. Check passing traffic only at the end of the fade.
    const { physics } = this.game;
    const s = Math.sin(door.heading), c = Math.cos(door.heading);
    const expected = door.y - .12;
    for (const forward of [0, -.72, .65, 1.22]) {
      for (const side of [0, -.82, .82, -1.25, 1.25, -1.78, 1.78, -2.05, 2.05]) {
        if (Math.hypot(.86 + forward, side) > 2.26) continue;
        const x = door.x + s * forward + c * side;
        const z = door.z + c * forward - s * side;
        // Cast from knee height to ignore awnings and balconies above storefronts.
        const floor = physics.groundHeightAt(x, z, expected + .32, .75);
        if (floor === null || Math.abs(floor - expected) > .32) continue;
        const feet = { x, y: Math.max(door.y, floor + .09), z };
        if (physics.canStandAt(feet)) return feet;
      }
    }
    return null;
  }

  async exit(destination?: V3 & { heading: number }): Promise<boolean> {
    const id = this.current;
    const door = destination ?? this.streetExit();
    if (!id || !door || this.transitioning) return false;
    return this.transition(() => {
      const target = destination ?? this.streetLanding(door);
      if (!target) {
        this.game.events.emit('notification', { text: '门口有人或车辆挡住了，请稍后再试', kind: 'info' });
        return false;
      }
      this.deactivate(id);
      this.game.worldRoot.visible = true;
      this.current = this.game.state.interior = null;
      this.move(target, door.heading);
      this.game.events.emit('interior:exited', { id });
      return true;
    });
  }

  private move(p: V3, heading: number): void {
    if (!this.game.systems.has('player')) return;
    this.game.player.teleport(p, heading, false);
    if (this.game.systems.has('camera')) {
      this.game.camera.setOrbit(heading + Math.PI, .14);
      this.game.camera.snap();
    }
  }

  private async transition(change: () => void | boolean): Promise<boolean> {
    const rev = ++this.revision;
    this.transitioning = true;
    try {
      await this.fade(true);
      if (rev !== this.revision) return false;
      const changed = change() !== false;
      await this.fade(false);
      return changed && rev === this.revision;
    } catch (error) {
      console.error('Room transition failed', error);
      const door = this.streetExit();
      this.forceExit();
      if (door) this.move(door, door.heading);
      this.game.events.emit('notification', { text: '房间加载失败，已返回街道', kind: 'info' });
      return false;
    } finally {
      if (rev === this.revision) {
        this.fadeEl?.classList.remove('visible');
        this.transitioning = false;
      }
    }
  }

  /** Cancel even a pending fade so a delayed callback cannot undo a respawn. */
  forceExit(): void {
    this.revision++;
    this.transitioning = false;
    this.fadeEl?.classList.remove('visible');
    const id = this.current;
    if (!id) return;
    this.deactivate(id);
    this.game.worldRoot.visible = true;
    this.current = this.game.state.interior = null;
    this.game.events.emit('interior:exited', { id });
  }

  private deactivate(id: string): void {
    const root = this.roots.get(id);
    if (root) root.visible = false;
    const handle = this.handles.get(id);
    handle?.onExit?.();
    if (this.definitions.get(id)?.transient) {
      handle?.dispose();
      root?.removeFromParent();
      this.handles.delete(id);
      this.roots.delete(id);
    }
  }

  update(dt: number): void {
    if (this.current) this.handles.get(this.current)?.update?.(dt);
  }

  /** Local-space exit trigger of the current interior (for the prompt/E key). */
  currentExitTrigger(): Vector3 | null {
    if (!this.current) return null;
    const def = this.definitions.get(this.current);
    if (!def) return null;
    const p = def.exitTrigger ?? def.spawnPoint;
    return this.tmp.set(p.x, p.y, p.z).add(this.origin);
  }

  private fade(toBlack: boolean): Promise<void> {
    const el = this.fadeEl;
    if (!el) return Promise.resolve();
    el.classList.toggle('visible', toBlack);
    return new Promise((resolve) => setTimeout(resolve, Config.interiors.fadeSeconds * 1000));
  }

  dispose(): void {
    for (const h of this.handles.values()) h.dispose();
    this.handles.clear();
    for (const root of this.roots.values()) root.removeFromParent();
    this.roots.clear();
    this.revision++;
  }
}
