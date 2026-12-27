import {
  BoxGeometry,
  Color,
  CylinderGeometry,
  DoubleSide, DynamicDrawUsage, MeshStandardMaterial,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  Quaternion,
  Vector3,
  type BufferGeometry,
  type Material,
} from 'three';
import type { CoastView } from '../gfx/CoastView';
import type { Random } from '../core/Random';
import { along, type Place } from './Places';
import { GeometryBatch } from '../gfx/GeometryBatch';
import { fixture } from '../gfx/Atelier';
import type { CityMaterials } from '../gfx/Materials';
import { Groups, type Physics } from '../physics/Physics';
import { buildCoconutPalm } from './city/BeachPlants';
import type { StaticEntities, StaticEntity } from './city/StaticEntities';
import { createStreetLighting, LAMP } from './city/StreetLighting';

export type PropKind =
  | 'lampPost'
  | 'lampGlow'
  | 'trafficPole'
  | 'signalLamp'
  | 'palm'
  | 'bench'
  | 'hydrant'
  | 'dumpster'
  | 'bollard'
  | 'reeds'
  | 'container'
  | 'umbrella'
  | 'cypress'
  | 'pump'
  | 'lift' | 'patioPalm'
  | 'flame' | 'lilac' | 'parterre' | 'hibiscus' | 'arbour'
  | 'lifeguard'
  | 'cafeSet' | 'dune' | 'planter' | 'cabana' | 'scope' | 'mail' | 'promenadeLamp';

interface PropDef {
  geometry: BufferGeometry;
  material: Material;
  /** Collider half extents and center height; undefined = no collision. */
  collider?: { hx: number; hy: number; hz: number; cy: number };
  entity: StaticEntity;
  castShadow: boolean;
}

export interface PropInstance {
  x: number;
  y: number;
  z: number;
  rotY: number;
  scale: number;
  color: number;
}

const UP = new Vector3(0, 1, 0);

/**
 * All small repeated street furniture as InstancedMesh per kind (one draw call each).
 * Traffic signal lamps expose `setSignal(nodeId, nsGreen)` for the traffic system.
 */
export class Props {
  private readonly defs = new Map<PropKind, PropDef>();
  private readonly instances = new Map<PropKind, PropInstance[]>();
  private readonly meshes = new Map<PropKind, InstancedMesh>();
  private lighting: ReturnType<typeof createStreetLighting> = null;
  /** nodeId -> signal lamp instance indices with their axis. */
  private readonly signals = new Map<number, { index: number; axis: 'ns' | 'ew' }[]>();
  private readonly paint = new MeshStandardMaterial({ vertexColors: true, roughness: .803, side: DoubleSide });
  private revision = -1;
  private readonly anchor = new Vector3(Infinity, 0, Infinity);
  private readonly ranges: {
    mesh: InstancedMesh; min: number; max: number; items: { m: Matrix4; color: number }[];
  }[] = [];

  private readonly tmpMatrix = new Matrix4();
  private readonly tmpQuat = new Quaternion();
  private readonly tmpPos = new Vector3();
  private readonly tmpScale = new Vector3();
  private readonly tmpColor = new Color();

  constructor(
    private readonly materials: CityMaterials,
    private readonly physics: Physics,
    private readonly entities: StaticEntities,
    rng: Random,
  ) {
    this.defineAll(rng);
  }

  private define(kind: PropKind, def: PropDef): void {
    this.defs.set(kind, def);
    this.instances.set(kind, []);
  }

  private defineAll(rng: Random): void {
    const flat = this.materials.flat;
    const E = this.entities;

    // Lamp post: pole + arm + head; the glowing head is a separate kind.
    const lamp = new GeometryBatch();
    lamp.addGeometry(new CylinderGeometry(0.08, 0.12, 7, 6), new Matrix4().makeTranslation(0, 3.5, 0), 0x3a3f46);
    lamp.addBox(0.9, 6.9, 0, 1.8, 0.1, 0.1, 0x3a3f46);
    lamp.addBox(LAMP.arm, LAMP.bulbY + 0.08, 0, 0.7, 0.18, 0.35, 0x2a2e33);
    this.define('lampPost', { geometry: lamp.build(), material: flat, collider: { hx: 0.14, hy: 3.5, hz: 0.14, cy: 3.5 }, entity: E.metalProp, castShadow: true });
    this.define('lampGlow', { geometry: new BoxGeometry(0.6, 0.08, 0.3), material: this.materials.lampGlow, entity: E.metalProp, castShadow: false });

    // Traffic light: pole, mast arm and a housing; the lit lamp is instanced separately.
    const tl = new GeometryBatch();
    tl.addGeometry(new CylinderGeometry(0.09, 0.11, 5.2, 6), new Matrix4().makeTranslation(0, 2.6, 0), 0x2f3338);
    tl.addBox(-2.2, 5.1, 0, 4.6, 0.12, 0.12, 0x2f3338);
    tl.addBox(-4.2, 4.5, 0, 0.36, 1.05, 0.36, 0x1d1f22);
    tl.addBox(-4.2, 4.85, 0.19, 0.2, 0.2, 0.02, 0x3a1010);
    tl.addBox(-4.2, 4.15, 0.19, 0.2, 0.2, 0.02, 0x0f2a12);
    this.define('trafficPole', { geometry: tl.build(), material: flat, collider: { hx: 0.12, hy: 2.6, hz: 0.12, cy: 2.6 }, entity: E.metalProp, castShadow: true });
    this.define('signalLamp', { geometry: new BoxGeometry(0.22, 0.22, 0.06), material: this.materials.signal, entity: E.metalProp, castShadow: false });

    const shape = (key: string) => fixture(key)?.geometry.clone();
    this.define('palm', { geometry: shape('PalmSilhouette') ?? buildCoconutPalm(), material: this.paint, collider: { hx: 0.28, hy: 3.6, hz: 0.28, cy: 3.6 }, entity: E.wood, castShadow: true });

    this.define('bench', { geometry: shape('ArcadeBench') ?? new BoxGeometry(1.8, .54, .6), material: this.paint, collider: { hx: 0.9, hy: 0.45, hz: 0.3, cy: 0.45 }, entity: E.wood, castShadow: true });

    const hydrant = new GeometryBatch();
    hydrant.addGeometry(new CylinderGeometry(0.14, 0.16, 0.7, 8), new Matrix4().makeTranslation(0, 0.35, 0), 0xc93a2e);
    hydrant.addBox(0, 0.5, 0, 0.5, 0.12, 0.14, 0xc93a2e);
    hydrant.addGeometry(new CylinderGeometry(0.1, 0.14, 0.15, 8), new Matrix4().makeTranslation(0, 0.77, 0), 0xa02a22);
    this.define('hydrant', { geometry: hydrant.build(), material: flat, collider: { hx: 0.18, hy: 0.4, hz: 0.18, cy: 0.4 }, entity: E.metalProp, castShadow: true });

    const dumpster = new GeometryBatch();
    dumpster.addBox(0, 0.62, 0, 1.9, 1.1, 1.2, 0x2f5e3a);
    dumpster.addBox(0, 1.2, 0, 1.94, 0.08, 1.24, 0x244a2c);
    dumpster.addBox(-0.8, 0.08, 0, 0.14, 0.16, 1.1, 0x1a1a1a);
    dumpster.addBox(0.8, 0.08, 0, 0.14, 0.16, 1.1, 0x1a1a1a);
    this.define('dumpster', { geometry: dumpster.build(), material: flat, collider: { hx: 0.97, hy: 0.62, hz: 0.62, cy: 0.62 }, entity: E.metalProp, castShadow: true });

    this.define('bollard', {
      geometry: new CylinderGeometry(0.12, 0.14, 0.9, 8).translate(0, 0.45, 0),
      material: flat,
      collider: { hx: 0.14, hy: 0.45, hz: 0.14, cy: 0.45 },
      entity: E.metalProp,
      castShadow: true,
    });

    const reeds = new GeometryBatch();
    for (let i = 0; i < 9; i++) {
      const a = rng.range(0, Math.PI * 2);
      const r = rng.range(0, 0.6);
      const h = rng.range(1.2, 2.2);
      reeds.addGeometry(
        new CylinderGeometry(0.01, 0.05, h, 4),
        new Matrix4().compose(new Vector3(Math.cos(a) * r, h / 2, Math.sin(a) * r), new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), rng.range(-0.15, 0.15)), new Vector3(1, 1, 1)),
        i % 3 === 0 ? 0x8a8a3a : 0x5f7a2f,
      );
    }
    this.define('reeds', { geometry: reeds.build(), material: flat, entity: E.dirt, castShadow: false });

    const container = new GeometryBatch();
    container.addBox(0, 1.3, 0, 12.2, 2.6, 2.44, 0xffffff);
    container.addBox(0, 1.3, 0, 12.3, 2.3, 2.5, 0xe0e0e0);
    this.define('container', { geometry: container.build(), material: flat, collider: { hx: 6.1, hy: 1.3, hz: 1.22, cy: 1.3 }, entity: E.metalProp, castShadow: true });

    this.define('umbrella', { geometry: shape('ParasolSea') ?? new CylinderGeometry(.06, 1.45, .6, 8).translate(0, 2, 0), material: this.paint,
      collider: { hx: .13, hy: 1.1, hz: .13, cy: 1.1 }, entity: E.wood, castShadow: true });

    const cypress = new GeometryBatch();
    cypress.addGeometry(new CylinderGeometry(0.25, 0.55, 9, 6), new Matrix4().makeTranslation(0, 4.5, 0), 0x5a4633);
    cypress.addGeometry(new CylinderGeometry(0.2, 2.6, 6, 7), new Matrix4().makeTranslation(0, 9.5, 0), 0x3e5f2e);
    cypress.addGeometry(new CylinderGeometry(0.1, 1.6, 4, 7), new Matrix4().makeTranslation(0, 13, 0), 0x4a6f34);
    this.define('cypress', { geometry: cypress.build(), material: flat, collider: { hx: 0.5, hy: 4.5, hz: 0.5, cy: 4.5 }, entity: E.wood, castShadow: true });

    const pump = new GeometryBatch();
    pump.addBox(0, 0.9, 0, 0.9, 1.8, 0.5, 0xe8e8e8);
    pump.addBox(0, 1.35, 0.26, 0.7, 0.5, 0.04, 0x1a1a2a);
    pump.addBox(0, 0.1, 0, 1.2, 0.2, 0.8, 0x777777);
    this.define('pump', { geometry: pump.build(), material: flat, collider: { hx: 0.5, hy: 0.9, hz: 0.3, cy: 0.9 }, entity: E.metalProp, castShadow: true });

    const outdoor = (key: PropKind, name: string, hx: number, hy: number, hz: number, shadow = true) => {
      this.define(key, { geometry: shape(name) ?? new BoxGeometry(hx * 2, hy * 2, hz * 2).translate(0, hy, 0),
        material: this.paint, collider: hx ? { hx, hy, hz, cy: hy } : undefined, entity: E.wood, castShadow: shadow });
    };
    outdoor('lift', 'SkyLift', 2.16, 2.128, 1.415);
    outdoor('patioPalm','PatioPalm',.587,.372,.587);
    outdoor('flame', 'FlameTree', .277, 1.26, .277);
    outdoor('lilac', 'Jacaranda', .277, 1.26, .277);
    outdoor('parterre', 'GardenParterre', 0, 0, 0, false);
    outdoor('hibiscus', 'HibiscusBorder', 0, 0, 0);
    outdoor('arbour', 'GardenArbour', 0, 0, 0);
    outdoor('lifeguard', 'RescueBay', 1.395, 2.207, 1.489);
    outdoor('cafeSet', 'TerraceSet', 1.076, .423, .374);
    outdoor('dune', 'DunePatch', 0, 0, 0, false);
    outdoor('planter', 'StoneBed', 1.385, .375, .393);
    outdoor('cabana', 'Cabanita', 1.58, .392, 1.386);
    outdoor('scope', 'Binoculars', .271, .821, .267);
    outdoor('mail', 'Mailbox', .351, .836, .332);
    outdoor('promenadeLamp', 'BoulevardLamp', .177, 1.889, .173);
  }

  locations(kind: PropKind): readonly PropInstance[] { return this.instances.get(kind) ?? []; }

  add(kind: PropKind, x: number, y: number, z: number, rotY = 0, scale = 1, color = 0xffffff): number {
    const list = this.instances.get(kind);
    if (!list) throw new Error(`unknown prop kind ${kind}`);
    list.push({ x, y, z, rotY, scale, color });
    return list.length - 1;
  }

  /** Lamp post whose arm points along `rotY` (toward the road); adds the glow head too. */
  addLamp(x: number, y: number, z: number, rotY: number): void {
    this.add('lampPost', x, y, z, rotY);
    this.add('lampGlow', x + Math.cos(rotY) * LAMP.arm, y + LAMP.bulbY, z - Math.sin(rotY) * LAMP.arm, rotY);
  }

  /** Traffic light for one approach at a node; the mast arm extends along `rotY` toward the road. */
  addTrafficLight(nodeId: number, axis: 'ns' | 'ew', x: number, y: number, z: number, rotY: number, green: boolean): void {
    this.add('trafficPole', x, y, z, rotY);
    const lampIndex = this.add('signalLamp', x + Math.cos(rotY) * 4.2, y + 4.5, z - Math.sin(rotY) * 4.2, rotY, 1, green ? 0x2eff4a : 0xff2a2a);
    let list = this.signals.get(nodeId);
    if (!list) {
      list = [];
      this.signals.set(nodeId, list);
    }
    list.push({ index: lampIndex, axis });
  }

  /** Sets the signal colors at an intersection: NS approaches green when `nsGreen`, or all red when null. */
  setSignal(nodeId: number, nsGreen: boolean | null, yellowAxis: 'ns' | 'ew' | null = null): void {
    const list = this.signals.get(nodeId);
    const mesh = this.meshes.get('signalLamp');
    if (!list || !mesh) return;
    for (const s of list) {
      let color = 0xff2a2a;
      if (yellowAxis === s.axis) color = 0xffc23a;
      else if (nsGreen !== null && (s.axis === 'ns') === nsGreen) color = 0x2eff4a;
      mesh.setColorAt(s.index, this.tmpColor.set(color));
    }
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }

  get signalNodeIds(): number[] {
    return [...this.signals.keys()];
  }

  count(kind: PropKind): number {
    return this.instances.get(kind)?.length ?? 0;
  }

  /** Leave a clear approach on both sides of the threshold. Slide a tree or
   * lamp along its sidewalk before creating either the mesh or the collider. */
  private clearDoors(places: readonly Place[]): void {
    const lamps = this.instances.get('lampGlow')!;
    const near = (p: Place, x: number, z: number): boolean => {
      const dx = x - p.door.x, dz = z - p.door.z;
      // Keep the zebra crossing and the framed view from the promenade open.
      if (p.venue === 'villa' && dx > -2 && dx < 32 && Math.abs(dz) < 3.38) return true;
      if (dx * dx + dz * dz > 30) return false;
      const s = Math.sin(p.doorHeading), c = Math.cos(p.doorHeading);
      const along = dx * s + dz * c;
      return Math.abs(dx * c - dz * s) < 2.87 && along >= -1.3 && along < 3.1;
    };
    const neighbours = ['lampPost', 'palm', 'bench', 'hydrant', 'dumpster', 'planter', 'scope', 'mail', 'promenadeLamp', 'cafeSet'] as const;
    for (const kind of neighbours) {
      for (const [index, prop] of this.instances.get(kind)!.entries()) {
        if (prop.y > 6) continue;
        const p = places.find(q => near(q, prop.x, prop.z));
        if (!p) continue;
        const tx = Math.cos(p.doorHeading), tz = -Math.sin(p.doorHeading);
        const offset = tx * (prop.x - p.door.x) + tz * (prop.z - p.door.z);
        const sign = Math.sign(offset) || 1;
        for (const dist of [3.7, -3.7, 5, -5, 6.15, -6.15, 8.7, -8.7]) {
          const delta = dist * sign - offset;
          const x = prop.x + tx * delta, z = prop.z + tz * delta;
          if (places.some(q => near(q, x, z))) continue;
          if (neighbours.some(k => this.instances.get(k)!.some(o => o !== prop && Math.abs(prop.y - o.y) < 2 && (x - o.x) ** 2 + (z - o.z) ** 2 < 2.56))) continue;
          prop.x = x;
          prop.z = z;
          if (kind === 'lampPost') {
            lamps[index].x += tx * delta;
            lamps[index].z += tz * delta;
          }
          break;
        }
      }
    }
  }

  build(parent: Group, places: readonly Place[] = []): Mesh[] {
    this.clearDoors(places);
    // Street mailboxes share the same rendered instances, collider, interaction
    // and directions as the promenade boxes. Install after clearing the entrance.
    for (const place of places) {
      if (place.venue !== 'post') continue;
      const box = along(place, -2.388, 1.072 - place.setback);
      this.add('mail', box.x, box.y, box.z, place.doorHeading + .19);
    }
    const out: Mesh[] = [];
    for (const [kind, def] of this.defs) {
      const list = this.instances.get(kind) as PropInstance[];
      if (list.length === 0) continue;
      const mesh = new InstancedMesh(def.geometry, def.material, list.length);
      const range = (key: string, target: InstancedMesh, min: number, max: number) => {
        target.name = 'props:' + key;
        target.frustumCulled = false;
        target.count = 0;
        const group = { mesh: target, min: min * min, max: max * max, items: [] as { m: Matrix4; color: number }[] };
        this.ranges.push(group);
        return group;
      };
      const distance: Partial<Record<PropKind, number>> = {
        palm: 360, umbrella: 116, cabana: 272, dune: 92, lifeguard: 356, lift:245, patioPalm:84, flame: 236, lilac: 236, parterre: 325, arbour: 229, hibiscus: 105,
      };
      const far = def.material === this.paint ? range(kind, mesh, 0, distance[kind] ?? 122) : undefined;
      const extra = kind === 'palm' ? fixture('RoyalPalm') : kind === 'umbrella' ? fixture('ParasolSun') : kind === 'lifeguard' ? fixture('RescueSun') : undefined;
      const alt = extra && far ? range(extra.name, new InstancedMesh(extra.geometry, this.paint, list.length), 0,
        kind === 'palm' ? 69 : Math.sqrt(far.max)) : undefined;
      if (alt && far) {
        if (kind === 'palm') far.min = alt.max;
        alt.mesh.castShadow = true;
        alt.mesh.receiveShadow = true;
        parent.add(alt.mesh);
        out.push(alt.mesh);
      }
      const shade = kind === 'umbrella' && fixture('ParasolFar');
      const distant = shade && far ? range('parasolFar', new InstancedMesh(shade.geometry, this.paint, list.length), 116, 496) : undefined;
      if (distant) {
        parent.add(distant.mesh);
        out.push(distant.mesh);
      }
      mesh.name = `props:${kind}`;
      mesh.castShadow = def.castShadow && (kind !== 'palm' || !alt);
      mesh.receiveShadow = def.castShadow;
      list.forEach((inst, i) => {
        if (def.collider) {
          const { x, y, z, scale, rotY } = inst;
          const c = def.collider;
          this.physics.addStaticCuboid({ x, y: y + c.cy * scale, z },
            { x: c.hx * scale, y: c.hy * scale, z: c.hz * scale },
            { entity: def.entity, groups: Groups.STATIC, rotationY: rotY });
        }
        this.tmpQuat.setFromAxisAngle(UP, inst.rotY);
        this.tmpPos.set(inst.x, inst.y, inst.z);
        this.tmpScale.setScalar(inst.scale);
        this.tmpMatrix.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
        if (far) {
          const entry = { m: this.tmpMatrix.clone(), color: inst.color };
          if (distant) distant.items.push(entry);
          if (alt && (kind === 'palm' || (i % 3 === 0))) alt.items.push(entry);
          if (!alt || kind === 'palm' || i % 3 !== 0) far.items.push(entry);
          return;
        }
        mesh.setMatrixAt(i, this.tmpMatrix);
        mesh.setColorAt(i, this.tmpColor.set(inst.color));
      });
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) {
        mesh.instanceColor.needsUpdate = true;
        if (kind === 'signalLamp') mesh.instanceColor.setUsage(DynamicDrawUsage);
      }
      if (!far) mesh.computeBoundingSphere();
      parent.add(mesh);
      this.meshes.set(kind, mesh);
      out.push(mesh);
    }
    this.lighting = createStreetLighting(this.instances.get('lampPost') ?? []);
    if (this.lighting) {
      parent.add(this.lighting);
      out.push(this.lighting);
    }
    return out;
  }

  /** Submit only nearby, detailed landscaping. Other instances never change
   * order because the traffic controller addresses their original slot. */
  updateView(view: Vector3, cone?: CoastView): void {
    const revision=cone?.revision ?? 0;
    if (revision===this.revision && (this.anchor.x - view.x) ** 2 + (this.anchor.z - view.z) ** 2 < 16) return;
    this.revision=revision;
    this.anchor.copy(view);
    for (const { mesh, min, max, items } of this.ranges) {
      let i = 0;
      for (const { m, color } of items) {
        const dx=m.elements[12]-view.x, dz=m.elements[14]-view.z;
        const d=dx*dx+dz*dz;
        if (d < min || d >= max || (cone && !cone.includes(dx,dz,23))) continue;
        mesh.setMatrixAt(i, m);
        mesh.setColorAt(i++, this.tmpColor.setHex(color));
      }
      mesh.count = i;
      mesh.visible = i > 0;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }

  setNight(night01: number): void {
    if (!this.lighting) return;
    this.lighting.visible = night01 > 0.001;
    this.lighting.material.uniforms.night.value = night01;
  }

  disposeLighting(): void {
    if (!this.lighting) return;
    this.lighting.removeFromParent();
    this.lighting.geometry.dispose();
    this.lighting.material.dispose();
    this.lighting.dispose();
    this.lighting = null;
  }

  dispose(): void {
    this.disposeLighting();
    this.paint.dispose();
    for (const { mesh } of this.ranges) {
      if (this.defs.has(mesh.name.slice(6) as PropKind)) continue;
      mesh.removeFromParent();
      mesh.dispose();
    }
    this.ranges.length = 0;
    for (const mesh of this.meshes.values()) {
      mesh.parent?.remove(mesh);
      mesh.dispose();
    }
    for (const def of this.defs.values()) def.geometry.dispose();
  }
}
