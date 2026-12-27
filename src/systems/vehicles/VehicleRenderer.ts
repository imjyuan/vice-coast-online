import { Color, DynamicDrawUsage, Group, InstancedMesh, Matrix4, Quaternion, Vector3, type BufferGeometry, type Material } from 'three';
import { detailLevel } from '../../gfx/DetailLevels';
import { BODY_PARTS, coachwork, enamel } from '../../gfx/MotorWorks';
import { fixture } from '../../gfx/Atelier';
import type { VehicleArchetypeId } from '../../core/peers';
import { CastActor } from '../../gfx/CastActor';
import type { Vehicle } from '../../entities/Vehicle';
import type { CastKey } from '../../gfx/ModelAssets';
import {
  CAR_PART_INSTANCES,
  CAR_PART_KINDS,
  CAR_RIGHT_AXIS,
  CAR_UP,
  carPartGeometries,
  createCarMaterials,
  materialForPart,
  type CarMaterials,
  type CarPart,
  type CarPartKind,
} from '../../gfx/CarBuilder';
import { VEHICLE_IDS } from '../../data/vehicles';
import { VehicleConfig } from './config';
import { damageTier } from './VehicleFx';

const WHITE = new Color(1, 1, 1);
const GLASS = new Color(0x1c2733);
const GLASS_WRECK = new Color(0x0d0f12);
const DARK = new Color(0x2a2a2e);
const DARK_WRECK = new Color(0x0c0c0c);
const RUBBER = new Color(0x141414);
const HEAD_OFF = new Color(0.5, 0.5, 0.45);
const HEAD_ON = new Color(1.0, 0.96, 0.8);
const HEAD_WRECK = new Color(0.12, 0.12, 0.1);
const TAIL_OFF = new Color(0.32, 0.05, 0.05);
const TAIL_ON = new Color(0.72, 0.08, 0.08);
const TAIL_BRAKE = new Color(1.0, 0.14, 0.12);
const TAIL_WRECK = new Color(0.08, 0.02, 0.02);
const BAR_OFF = new Color(0x1a1a28);
const BAR_RED = new Color(1.0, 0.1, 0.1);
const BAR_BLUE = new Color(0.2, 0.35, 1.0);
const TAXI_SIGN = new Color(1.0, 0.82, 0.25);
const TAXI_SIGN_DAY = new Color(0.75, 0.62, 0.2);

/** Pack active instances densely every frame. The physical slot stays stable
 * for its driver. Hidden vehicles no longer submit connector triangles, wheels
 * or a glTF scene with dozens of independent material draws. */
export class VehicleRenderer {
  private readonly panelSets = new Map<VehicleArchetypeId, InstancedMesh[]>();
  private readonly distant = new Map<VehicleArchetypeId, InstancedMesh[]>();
  private readonly distantTyre: InstancedMesh;
  private readonly batches: InstancedMesh[] = [];
  private readonly finishes = BODY_PARTS.map(enamel);
  private readonly fallback = new Set<BufferGeometry>();
  private readonly wheel = fixture('RoadWheel');
  private readonly unit = new Vector3(1, 1, 1);
  private readonly meshes = new Map<CarPartKind, InstancedMesh>();
  private readonly freeSlots: number[] = [];
  private readonly materials: CarMaterials;
  private readonly mat = new Matrix4();
  private readonly pos = new Vector3();
  private readonly scale = new Vector3();
  private readonly quat = new Quaternion();
  private readonly steerQuat = new Quaternion();
  private readonly spinQuat = new Quaternion();
  private readonly color = new Color();
  private readonly base = new Color();
  private readonly parent: Group;
  private readonly npcDrivers = new Map<number, { root: Group; actor: CastActor; isPolice: boolean }>();
  private readonly driverOffset = new Vector3();

  constructor(parent: Group, readonly capacity: number) {
    this.parent = parent;
    this.materials = createCarMaterials();
    const geometries = carPartGeometries();
    for (const geo of Object.values(geometries)) this.fallback.add(geo);
    const batch = (name: string, geometry: BufferGeometry, material: Material, n: number, shadow: boolean) => {
      const mesh = new InstancedMesh(geometry, material, capacity * n);
      mesh.name = 'vehicles:' + name;
      mesh.castShadow = shadow;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      mesh.count = 0;
      mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      mesh.setColorAt(0, WHITE);
      mesh.instanceColor!.setUsage(DynamicDrawUsage);
      this.batches.push(mesh);
      parent.add(mesh);
      return mesh;
    };
    for (const id of VEHICLE_IDS) {
      const body = BODY_PARTS.map(part => coachwork(id, part));
      if (body.some(geo => !geo)) continue;
      const full = body.map((geo, i) => batch(id + BODY_PARTS[i], geo!, this.finishes[i], 1, i === 0));
      this.panelSets.set(id, full);
      this.distant.set(id, full.map((mesh, i) => {
        const low = detailLevel(mesh.geometry, 1);
        return low === mesh.geometry ? mesh : batch(id + BODY_PARTS[i] + 'Far', low, this.finishes[i], 1, false);
      }));
    }
    for (const kind of CAR_PART_KINDS) {
      const tyre = kind === 'wheel' && this.wheel;
      const geo = tyre ? tyre.geometry : geometries[kind];
      const material = tyre ? this.finishes[2] : materialForPart(kind, this.materials);
      this.meshes.set(kind, batch(kind, geo, material, CAR_PART_INSTANCES[kind], kind === 'body' || kind === 'roof'));
    }
    const tyre = this.meshes.get('wheel')!;
    const low = detailLevel(tyre.geometry, 1);
    this.distantTyre = low === tyre.geometry ? tyre : batch('wheelFar', low, tyre.material as Material, 4, false);
    for (let i = capacity - 1; i >= 0; i--) this.freeSlots.push(i);
  }

  get freeCount(): number {
    return this.freeSlots.length;
  }

  alloc(): number {
    return this.freeSlots.length ? (this.freeSlots.pop() as number) : -1;
  }

  free(slot: number): void {
    if (slot < 0) return;
    this.hide(slot);
    this.freeSlots.push(slot);
  }

  begin(): void {
    for (const batch of this.batches) batch.count = 0;
  }

  hide(slot: number): void {
    const driver = this.npcDrivers.get(slot);
    if (driver) driver.root.visible = false;
  }

  private updateNpcDriver(v: Vehicle, slot: number, distanceSq: number): void {
    const show = distanceSq < 37 ** 2 && v.isAlive && !v.state.wrecked && !v.playerDriven && v.state.occupants.length === 0 && (v.driver !== null || v.driverTypeId !== null);
    let entry = this.npcDrivers.get(slot);
    if (!show) {
      if (entry) entry.root.visible = false;
      return;
    }
    if (!entry || entry.isPolice !== v.isPolice) {
      if (entry) {
        entry.actor.dispose();
        this.parent.remove(entry.root);
      }
      const pool: readonly CastKey[] = ['kai', 'ines', 'theo', 'reef', 'omar', 'ben'];
      const key = v.isPolice ? 'vega' : pool[slot % pool.length];
      const actor = new CastActor(key, false, false);

      const root = new Group().add(actor.root);
      this.parent.add(root);
      entry = { root, actor, isPolice: v.isPolice };
      this.npcDrivers.set(slot, entry);
    }
    entry.actor.distance(distanceSq);
    entry.actor.fitSeat(v.archetype.id);
    const isBike = v.archetype.dims.width < 1.1;
    const motion = isBike ? 'ride' : 'drive';
    if (entry.actor.state !== motion) {
      entry.actor.play(motion);
      entry.actor.update(.1);
    }
    this.driverOffset.set(isBike ? 0 : 0.38, isBike ? 0.22 : 0.16, isBike ? -0.12 : 0.08);
    this.driverOffset.applyQuaternion(v.quaternion).add(v.position);
    entry.root.visible = true;
    entry.root.position.copy(this.driverOffset);
    entry.root.quaternion.copy(v.quaternion);
  }

  /** Writes matrices and colours for one visible vehicle. */
  write(v: Vehicle, night01: number, timeSec: number, distanceSq = 0): void {
    const slot = v.slot;
    if (slot < 0) return;
    const layout = v.layout;
    const parts = layout.parts;
    const tier = damageTier(v);
    this.base.set(v.color).multiplyScalar(VehicleConfig.damage.tierDarkening[tier]);
    const wrecked = v.state.wrecked;
    const lightsOn = v.state.lightsOn && !wrecked;
    const braking = !wrecked && v.hasController && v.controls.brake > 0.1 && v.state.forwardSpeed > 0.3;
    const sirenRed = v.state.sirenOn && (timeSec % VehicleConfig.lights.sirenFlashPeriod) * 2 < VehicleConfig.lights.sirenFlashPeriod;

    const panels = (distanceSq > 54 ** 2 ? this.distant : this.panelSets).get(v.archetype.id);
    if (panels) {
      this.mat.compose(v.position, v.quaternion, this.unit);
      for (let i = 0; i < panels.length; i++) {
        const panel = panels[i];
        panel.setMatrixAt(panel.count, this.mat);
        panel.setColorAt(panel.count++, i === 0 ? this.base : wrecked ? DARK : WHITE);
      }
    }
    for (const part of parts) {
      if (panels && part.wheel < 0 && part.role !== 'headlight' && part.role !== 'taillight' && part.role !== 'lightbar' && part.role !== 'taxi') continue;
      this.writePart(v, part, night01, lightsOn, braking, sirenRed, wrecked, distanceSq > 29 ** 2);
    }
    this.updateNpcDriver(v, slot, distanceSq);
  }

  private writePart(v: Vehicle, p: CarPart, night01: number, lightsOn: boolean, braking: boolean, sirenRed: boolean, wrecked: boolean, far: boolean): void {
    const mesh = far && p.wheel >= 0 ? this.distantTyre : this.meshes.get(p.kind)!;
    const index = mesh.count++;
    this.pos.copy(p.offset).applyQuaternion(v.quaternion).add(v.position);
    this.quat.copy(v.quaternion);
    if (p.wheel >= 0) {
      if (p.wheel < 2) this.quat.multiply(this.steerQuat.setFromAxisAngle(CAR_UP, -v.steerVisual));
      this.quat.multiply(this.spinQuat.setFromAxisAngle(CAR_RIGHT_AXIS, v.wheelSpin));
    } else if (p.rotX !== 0) {
      this.quat.multiply(this.steerQuat.setFromAxisAngle(CAR_RIGHT_AXIS, p.rotX));
    }
    this.scale.copy(p.size);
    this.mat.compose(this.pos, this.quat, this.scale);
    mesh.setMatrixAt(index, this.mat);

    const c = this.color;
    switch (p.role) {
      case 'paint':
        c.copy(this.base);
        break;
      case 'glass':
        c.copy(wrecked ? GLASS_WRECK : GLASS);
        break;
      case 'dark':
        c.copy(wrecked ? DARK_WRECK : DARK);
        break;
      case 'rubber':
        c.copy(this.wheel ? (wrecked ? DARK : WHITE) : RUBBER);
        break;
      case 'headlight':
        c.copy(wrecked ? HEAD_WRECK : lightsOn ? HEAD_ON : HEAD_OFF);
        break;
      case 'taillight':
        c.copy(wrecked ? TAIL_WRECK : braking ? TAIL_BRAKE : lightsOn ? TAIL_ON : TAIL_OFF);
        break;
      case 'lightbar':
        c.copy(wrecked ? DARK_WRECK : v.state.sirenOn ? (sirenRed ? BAR_RED : BAR_BLUE) : BAR_OFF);
        break;
      case 'taxi':
        c.copy(wrecked ? DARK_WRECK : night01 > 0.5 ? TAXI_SIGN : TAXI_SIGN_DAY);
        break;
    }
    mesh.setColorAt(index, c);
  }

  /** Upload the changed buffers once per frame. */
  commit(): void {
    for (const mesh of this.batches) {
      mesh.visible = mesh.count > 0;
      if (!mesh.visible) continue;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }

  dispose(parent: Group): void {
    for (const geo of this.fallback) geo.dispose();
    for (const finish of this.finishes) finish.dispose();
    this.panelSets.clear();
    this.distant.clear();
    for (const d of this.npcDrivers.values()) {
      d.actor.dispose();
      parent.remove(d.root);
    }
    this.npcDrivers.clear();
    for (const mesh of this.batches) {
      parent.remove(mesh);
      mesh.dispose();
    }
    for (const m of Object.values(this.materials)) m.dispose();
    this.meshes.clear();
  }
}
