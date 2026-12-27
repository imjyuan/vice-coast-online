import type { Collider } from '@dimforge/rapier3d-compat';
import {
  BoxGeometry,
  CanvasTexture,
  Color,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  PointLight,
  SRGBColorSpace,
  Vector3,
  type BufferGeometry,
  type Material,
} from 'three';
import type { V3 } from '../../core/entities';
import { Groups } from '../../physics/Physics';
import type { InteriorBuildContext, FloorMap, Facility } from './Interiors';
import { RoomArt } from './RoomArt';
import { vista } from './RoomShell';

/**
 * Shared primitives for the store interiors. Every store is built inside the
 * framework's single interior root, so each one is shifted along +X by its own
 * offset; all points in a StoreLayout are already in root-local space (offset
 * included) and the shop systems add the framework origin to get world space.
 */

export interface Post {
  pos: V3;
  heading: number;
}

export interface StoreLayout {
  /** Where the player stands to use the counter (food / gun store UI). */
  counter: V3;
  /** Where the clerk is posted; null for unstaffed interiors. */
  clerk: Post | null;
  /** Where robbery cash appears (on the register). */
  register: V3;
  guards: Post[];
  /** Save-point bed (safehouse only). */
  bed: V3 | null;
  interactRadius: number;
}

export interface RoomSpec {
  w: number;
  d: number;
  h: number;
  floor: number;
  wall: number;
  ceiling: number;
  /** Trim colour used for the door frame and skirting. */
  accent: number;
}

/** Spacing between store interiors along +X so their colliders never overlap (casino sits at 0). */
export const STORE_SLOT_SPACING = 120;

export function storeOffset(slot: number): number {
  return STORE_SLOT_SPACING * slot;
}

export class StoreKit {
  readonly art: RoomArt;
  readonly facilities: Facility[] = [];
  private readonly materials = new Map<string, Material>();
  private readonly geometries = new Map<string, BufferGeometry>();
  private readonly textures: CanvasTexture[] = [];
  private readonly lights: PointLight[] = [];
  private readonly colliders: Collider[] = [];
  private readonly obstacles: { x: number; z: number; w: number; d: number }[] = [];

  floorMap(room: { w: number; d: number }, layout: StoreLayout): FloorMap {
    this.art.finish();
    const service = layout.bed ?? layout.counter;
    return { ox: this.ox, oz: 0, width: room.w, depth: room.d, obstacles: [...this.obstacles, ...this.art.footprints],
      facilities: this.facilities,
      points: [...this.facilities, { x: service.x - this.ox, z: service.z, action: layout.bed ? 'rest' : 'talk' }] };
  }
  private readonly tmp = new Vector3();

  constructor(
    private readonly ctx: InteriorBuildContext,
    readonly ox: number,
  ) {
    const seed = Math.abs(ox);
    this.art = new RoomArt(ctx, seed, seed / STORE_SLOT_SPACING, ox);
  }

  /** Root-local point for this store: offsets x, passes y/z through. */
  p(x: number, y: number, z: number): V3 {
    return { x: x + this.ox, y, z };
  }

  post(x: number, z: number, heading: number): Post {
    return { pos: this.p(x, 0, z), heading };
  }

  std(color: number, roughness = 0.85, metalness = 0): MeshStandardMaterial {
    const key = `s${color}|${roughness}|${metalness}`;
    let m = this.materials.get(key) as MeshStandardMaterial | undefined;
    if (!m) {
      m = new MeshStandardMaterial({ color, roughness, metalness });
      this.materials.set(key, m);
    }
    return m;
  }

  glow(color: number, intensity = 1): MeshStandardMaterial {
    const key = `g${color}|${intensity}`;
    let m = this.materials.get(key) as MeshStandardMaterial | undefined;
    if (!m) {
      m = new MeshStandardMaterial({
        color: 0x111111,
        emissive: new Color(color),
        emissiveIntensity: intensity,
        roughness: 0.4,
      });
      this.materials.set(key, m);
    }
    return m;
  }

  private boxGeometry(w: number, h: number, d: number): BufferGeometry {
    const key = `${w}|${h}|${d}`;
    let g = this.geometries.get(key);
    if (!g) {
      g = new BoxGeometry(w, h, d);
      this.geometries.set(key, g);
    }
    return g;
  }

  /**
   * Box with its base at `y` (not its centre) placed at store-local x/z.
   * `collide` adds a matching static collider in world space.
   */
  box(
    parent: Group,
    w: number,
    h: number,
    d: number,
    material: Material,
    x: number,
    y: number,
    z: number,
    opts: { collide?: boolean; rotY?: number; shadow?: boolean } = {},
  ): Mesh {
    const mesh = new Mesh(this.boxGeometry(w, h, d), material);
    mesh.position.set(x + this.ox, y + h / 2, z);
    if (opts.rotY) mesh.rotation.y = opts.rotY;
    mesh.castShadow = opts.shadow ?? true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    if (opts.collide) this.collider(w, h, d, x, y, z, opts.rotY ?? 0);
    return mesh;
  }

  /** Static cuboid collider with its base at `y`; rotation is snapped to the nearest quarter turn (all our furniture is axis-aligned). */
  collider(w: number, h: number, d: number, x: number, y: number, z: number, rotY = 0): void {
    const quarter = Math.round(rotY / (Math.PI / 2)) % 2 !== 0;
    const hw = (quarter ? d : w) / 2;
    const hd = (quarter ? w : d) / 2;
    const o = this.ctx.origin;
    if (y < 1.5 && y + h > .08) this.obstacles.push({ x, z, w: hw * 2, d: hd * 2 });
    this.tmp.set(o.x + x + this.ox, o.y + y + h / 2, o.z + z);
    this.colliders.push(this.ctx.physics.addStaticCuboid(this.tmp, { x: hw, y: h / 2, z: hd }, { groups: Groups.STATIC }));
  }

  light(parent: Group, color: number, intensity: number, distance: number, x: number, y: number, z: number): PointLight {
    const l = new PointLight(color, intensity, distance, 1.6);
    l.position.set(x + this.ox, y, z);
    parent.add(l);
    this.lights.push(l);
    return l;
  }

  /** Canvas-textured sign (title + optional subtitle) facing `rotY` (0 = faces +Z). */
  sign(parent: Group, title: string, sub: string, color: string, w: number, h: number, x: number, y: number, z: number, rotY = 0): Mesh {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = Math.max(64, Math.round((512 * h) / w));
    const c = canvas.getContext('2d');
    if (c) {
      c.fillStyle = '#0b0b12';
      c.fillRect(0, 0, canvas.width, canvas.height);
      c.strokeStyle = color;
      c.lineWidth = 10;
      c.strokeRect(8, 8, canvas.width - 16, canvas.height - 16);
      c.fillStyle = color;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      const titleSize = Math.min(canvas.height * 0.5, 110);
      c.font = `900 ${titleSize}px system-ui, sans-serif`;
      c.fillText(title, canvas.width / 2, sub ? canvas.height * 0.4 : canvas.height / 2, canvas.width - 40);
      if (sub) {
        c.fillStyle = '#f5f5ff';
        c.font = `600 ${Math.min(canvas.height * 0.22, 44)}px system-ui, sans-serif`;
        c.fillText(sub, canvas.width / 2, canvas.height * 0.78, canvas.width - 38);
      }
    }
    const tex = new CanvasTexture(canvas);
    tex.colorSpace = SRGBColorSpace;
    this.textures.push(tex);
    const mat = new MeshBasicMaterial({ map: tex, side: DoubleSide });
    this.materials.set(`sign${this.textures.length}`, mat);
    const mesh = new Mesh(new PlaneGeometry(w, h), mat);
    this.geometries.set(`plane${this.textures.length}`, mesh.geometry);
    mesh.position.set(x + this.ox, y, z);
    mesh.rotation.y = rotY;
    parent.add(mesh);
    return mesh;
  }

  /** Floor, ceiling and four walls. A closed visual door and a real
   * threshold collider keep the room sealed throughout an exit fade. */
  room(parent: Group, spec: RoomSpec, timber = false, seaside = false): void {
    const { w, d, h } = spec;
    const t = 0.3;
    const a = this.art;
    a.floor(0, w, d, timber);
    for (const side of [-1, 1]) {
      a.wall(0, h - .142, side * (d / 2 - .084), w, .232, .169, spec.accent);
      a.wall(side * (w / 2 - .084), h - .142, 0, .169, .232, d, spec.accent);
      a.glow.addBox(0, h - .253, side * (d / 2 - .133), w, .038, .085, 0xffd99f);
      a.glow.addBox(side * (w / 2 - .133), h - .253, 0, .085, .038, d, 0xffd99f);
      a.wall(side * (w / 2 - .023), .116, 0, .065, .232, d, 0x4a2b28);
      a.prop('BellSconce', side * (w * .29), d / 2 - .132, Math.PI, 1.982);
      for (const z of [-1, 1]) a.prop('PaperGlobe', side * w * .237, d * .256 * z, 0, h - .746, .704);
    }
    // Thick safety floor collider underneath so player/peds can never tunnel through into the void.
    this.collider(w + 4, 1.0, d + 4, 0, -1.05, 0);
    this.box(parent, w, 0.1, d, this.std(spec.ceiling, 1), 0, h, 0, {
      shadow: false,
    });
    const wall = this.std(spec.wall);
    // Back wall (-Z) and side walls.
    this.box(parent, w + t * 2, h, t, wall, 0, 0, -d / 2 - t / 2, {
      collide: true,
    });
    if (seaside && this.ctx.place) {
      const edge = -w / 2, width = 4.16;
      this.collider(t, h, d, edge - t / 2, 0, 0);
      const length = (d - width) / 2;
      for (const s of [-1, 1]) a.wall(edge - t / 2, h / 2, (d - length) * .5 * s, t, h, length, spec.wall);
      a.wall(edge - t / 2, .43, 0, t, .86, width, spec.accent);
      a.wall(edge - t / 2, (h + 3.72) / 2, 0, t, h - 3.72, width, spec.wall);
      vista(a, this.ctx.place, edge, 0, width, -1);
    } else this.box(parent, t, h, d, wall, -w / 2 - t / 2, 0, 0, { collide: true });
    this.box(parent, t, h, d, wall, w / 2 + t / 2, 0, 0, { collide: true });
    // Front wall (+Z) split around a 2.4 m door.
    const door = 2.4;
    const side = (w - door) / 2;
    this.box(parent, side, h, t, wall, -(door / 2 + side / 2), 0, d / 2 + t / 2, { collide: true });
    this.box(parent, side, h, t, wall, door / 2 + side / 2, 0, d / 2 + t / 2, {
      collide: true,
    });
    this.box(parent, door + 0.4, h - 2.6, t, wall, 0, 2.6, d / 2 + t / 2, {
      collide: true,
    });
    this.box(parent, door, 2.6, t, this.std(0x16343d), 0, 0, d / 2 + t / 2, { collide: true });
    for (const s of [-1, 1]) a.prop('ShopDoor', .588 * s, d / 2 - .043, Math.PI, .03, .996, false);
    a.label(0, 2.649, d / 2 - .141, 2.39, '出口   EXIT', Math.PI);
    // Door frame + exit mat so the player can see where the trigger is.
    const accent = this.std(spec.accent, 0.5, 0.3);
    this.box(parent, 0.12, 2.6, t + 0.05, accent, -door / 2, 0, d / 2 + t / 2);
    this.box(parent, 0.12, 2.6, t + 0.05, accent, door / 2, 0, d / 2 + t / 2);
    this.box(parent, door, 0.02, 1.2, this.std(0x3a2a22), 0, 0, d / 2 - 0.6, {
      shadow: false,
    });
    // Skirting.
    this.box(parent, w, 0.12, 0.04, accent, 0, 0, -d / 2 + 0.02, {
      shadow: false,
    });
  }

  dispose(): void {
    this.art.dispose();
    for (const m of this.materials.values()) m.dispose();
    for (const g of this.geometries.values()) g.dispose();
    for (const t of this.textures) t.dispose();
    for (const l of this.lights) l.dispose();
    for (const c of this.colliders) this.ctx.physics.removeCollider(c);
    this.materials.clear();
    this.geometries.clear();
    this.textures.length = 0;
    this.lights.length = 0;
    this.colliders.length = 0;
  }
}

/** Standard entrance geometry shared by every store: spawn just inside the door, exit trigger on the mat. */
export function entrance(
  ox: number,
  depth: number,
): {
  spawnPoint: V3;
  spawnHeading: number;
  exitTrigger: V3;
  exitRadius: number;
} {
  return {
    spawnPoint: { x: ox, y: 0, z: depth / 2 - 2.4 },
    spawnHeading: Math.PI,
    exitTrigger: { x: ox, y: 0, z: depth / 2 - 0.4 },
    exitRadius: 1.1,
  };
}

/** Rows of shelving: a spine with three loaded shelves, goods as coloured blocks. */
export function shelfRun(kit: StoreKit, parent: Group, x: number, z: number, length: number, rotY: number, goods: number[]): void {
  const spine = kit.std(0xd6d6dc, 0.6, 0.2);
  kit.box(parent, length, 1.8, 0.5, spine, x, 0, z, { collide: true, rotY });
  const along = Math.cos(rotY);
  const across = Math.sin(rotY);
  for (let level = 0; level < 3; level++) {
    const y = 0.35 + level * 0.55;
    const count = Math.max(2, Math.floor(length / 0.45));
    for (let i = 0; i < count; i++) {
      const t = -length / 2 + 0.25 + (i * (length - 0.5)) / Math.max(1, count - 1);
      const color = goods[(i + level) % goods.length];
      for (const side of [-1, 1]) {
        const dx = t * along + side * 0.3 * across;
        const dz = -t * across + side * 0.3 * along;
        kit.box(parent, 0.3, 0.3, 0.16, kit.std(color, 0.7), x + dx, y, z + dz, { rotY, shadow: false });
      }
    }
  }
}

/** Sales counter with a register block; returns the register top point for cash pickups. */
export function counter(kit: StoreKit, parent: Group, x: number, z: number, length: number, rotY: number, color: number): V3 {
  kit.box(parent, length, 1.05, 0.8, kit.std(color, 0.6), x, 0, z, {
    collide: true,
    rotY,
  });
  kit.box(parent, length + 0.1, 0.06, 0.9, kit.std(0x2b2b33, 0.3, 0.4), x, 1.05, z, { rotY, shadow: false });
  const rx = x + Math.cos(rotY) * (length / 2 - 0.7);
  const rz = z - Math.sin(rotY) * (length / 2 - 0.7);
  kit.box(parent, 0.45, 0.32, 0.4, kit.std(0x1a1a22, 0.4, 0.5), rx, 1.11, rz, {
    rotY,
  });
  kit.box(parent, 0.3, 0.2, 0.05, kit.glow(0x63f5b2, 0.8), rx, 1.25, rz + 0.22 * Math.cos(rotY), { rotY, shadow: false });
  return kit.p(rx, 1.1, rz);
}
