import {
  AnimationAction,
  AnimationClip,
  AnimationMixer,
  Box3,
  BoxGeometry,
  Color,
  DynamicDrawUsage,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  type BufferGeometry,
  type Object3D,
} from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { Ped } from '../../entities/Ped';
import { cloneWeaponModel, getLoadedAnimations, getLoadedModel, type ModelAssetKey } from '../../gfx/ModelAssets';
import {
  computePedPartMatrices,
  PED_HAIR,
  PED_PART_COUNT,
  pedPartGeometries,
  type PedPalette,
  type PedPose,
} from '../../gfx/PedBuilder';
import { PedConfig } from './config';

const ZERO_MATRIX = new Matrix4().makeScale(0, 0, 0);

type AnimState = 'idle' | 'walk' | 'run' | 'punch' | 'block' | 'drive' | 'sit' | 'aim';

interface NpcVariant {
  key: ModelAssetKey;
  height: number;
  yawOffset: number;
}

const CIVILIAN_VARIANTS: readonly NpcVariant[] = [
  { key: 'npc_obj_beach_f', height: 1.67, yawOffset: 0 },
  { key: 'npc_obj_club_f', height: 1.68, yawOffset: 0 },
  { key: 'npc_obj_office_f', height: 1.66, yawOffset: 0 },
  { key: 'npc_obj_jogger_f', height: 1.68, yawOffset: 0 },
  { key: 'npc_obj_street_m', height: 1.78, yawOffset: 0 },
  { key: 'npc_obj_business_m', height: 1.80, yawOffset: 0 },
  { key: 'npc_obj_swimmer_m', height: 1.80, yawOffset: 0 },
  { key: 'npc_obj_casual_m', height: 1.81, yawOffset: 0 },
  { key: 'npc_obj_gang_m', height: 1.83, yawOffset: 0 },
  { key: 'npc_obj_elder_m', height: 1.74, yawOffset: 0 },
];

const VARIANT_BY_KEY = new Map<ModelAssetKey, NpcVariant>(CIVILIAN_VARIANTS.map((v) => [v.key, v]));

const TYPE_VARIANT_KEYS: Partial<Record<string, readonly ModelAssetKey[]>> = {
  beachgoer: ['npc_obj_beach_f', 'npc_obj_swimmer_m', 'npc_obj_street_m', 'npc_obj_jogger_f'],
  tourist: ['npc_obj_beach_f', 'npc_obj_street_m', 'npc_obj_casual_m', 'npc_obj_elder_m'],
  clubber: ['npc_obj_club_f', 'npc_obj_beach_f', 'npc_obj_street_m'],
  business: ['npc_obj_office_f', 'npc_obj_business_m'],
  jogger: ['npc_obj_jogger_f', 'npc_obj_swimmer_m'],
  elderly: ['npc_obj_elder_m', 'npc_obj_office_f'],
  worker: ['npc_obj_casual_m', 'npc_obj_gang_m', 'npc_obj_street_m'],
  gang: ['npc_obj_gang_m', 'npc_obj_casual_m'],
  dealer: ['npc_obj_gang_m', 'npc_obj_street_m', 'npc_obj_casual_m'],
  clerk: ['npc_obj_business_m', 'npc_obj_office_f', 'npc_obj_casual_m'],
};

const POLICE_VARIANT: NpcVariant = { key: 'npc_police', height: 1.82, yawOffset: 0 };
const SWAT_VARIANT: NpcVariant = { key: 'npc_police', height: 1.85, yawOffset: 0 };

interface RiggedSlot {
  root: Group;
  inner: Group;
  variantKey: ModelAssetKey;
  mixer: AnimationMixer;
  actions: Record<AnimState, AnimationAction | null>;
  state: AnimState;
  active: boolean;
  pose: PedPose;
  handBone: Object3D | null;
  gunMount: Group;
  gunMesh: Group | null;
  weaponId: string | null;
}

function findRightHandBone(root: Object3D): Object3D | null {
  let found: Object3D | null = null;
  root.traverse((o) => {
    if (found) return;
    const n = o.name;
    if (n === 'DEF-hand.R' || n === 'RightHand' || n.endsWith(':RightHand') || n === 'mixamorigRightHand') {
      found = o;
    }
  });
  return found;
}

/**
 * Renders all street, beach, armed, and police NPCs with skinned 3D models,
 * dedicated police officer models for cops/SWAT, and visible 3D held weapons.
 */
export class PedRenderer {
  readonly capacity = PedConfig.sim.capacity;
  private readonly meshes: InstancedMesh[] = [];
  private readonly material: MeshStandardMaterial;
  private readonly hairGeometry: BufferGeometry;
  private readonly freeSlots: number[] = [];
  private readonly matrices: Matrix4[] = [];
  private readonly color = new Color();
  private readonly colorScratch = [0, 0, 0, 0, 0, 0, 0];
  private readonly rigged: (RiggedSlot | null)[] = [];
  private sharedClips: AnimationClip[] = [];
  private clipMap: Partial<Record<AnimState, AnimationClip | null>> = {};
  private readonly baseHeights = new Map<ModelAssetKey, number>();

  constructor(private readonly root: Group) {
    const g = pedPartGeometries();
    this.hairGeometry = new BoxGeometry(PED_HAIR.w, PED_HAIR.h, PED_HAIR.d);
    this.material = new MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, metalness: 0 });
    const parts: BufferGeometry[] = [g.head, this.hairGeometry, g.torso, g.arm, g.arm, g.leg, g.leg];
    for (let i = 0; i < PED_PART_COUNT; i++) {
      const mesh = new InstancedMesh(parts[i], this.material, this.capacity);
      mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.castShadow = true;
      mesh.receiveShadow = false;
      mesh.name = `peds-part-${i}`;
      for (let k = 0; k < this.capacity; k++) {
        mesh.setMatrixAt(k, ZERO_MATRIX);
        mesh.setColorAt(k, this.color.setHex(0xffffff));
      }
      mesh.count = this.capacity;
      this.meshes.push(mesh);
      root.add(mesh);
      this.matrices.push(new Matrix4());
    }

    this.initSharedClips();
    for (let k = this.capacity - 1; k >= 0; k--) this.freeSlots.push(k);
  }

  private initSharedClips(): void {
    this.sharedClips = getLoadedAnimations('player_heroine');
    if (this.sharedClips.length === 0) return;
    const find = (re: RegExp): AnimationClip | null => this.sharedClips.find((c) => re.test(c.name)) ?? null;
    const idle = find(/^Idle_Loop$/i) ?? find(/idle/i) ?? this.sharedClips[0];
    const walk = find(/^Walk_Loop$/i) ?? find(/walk/i) ?? idle;
    const run = find(/^Sprint_Loop$/i) ?? find(/jog|run/i) ?? walk;
    this.clipMap = {
      idle,
      walk,
      run,
      punch: find(/^Punch_Jab$/i) ?? find(/punch/i),
      block: find(/^Sword_Idle$/i) ?? find(/block|guard/i),
      drive: find(/^Driving_Loop$/i) ?? find(/^Sitting_Idle_Loop$/i),
      sit: find(/^Sitting_Idle_Loop$/i) ?? find(/^Driving_Loop$/i),
      aim: find(/^Pistol_Aim_Neutral$/i) ?? find(/^Pistol_Idle_Loop$/i) ?? idle,
    };
  }

  private resolveVariant(ped: Ped, slot: number): NpcVariant | null {
    if (ped.typeId === 'swat' && getLoadedModel(SWAT_VARIANT.key)) return SWAT_VARIANT;
    if ((ped.isCop || ped.typeId === 'cop' || ped.typeId === 'guard') && getLoadedModel(POLICE_VARIANT.key)) {
      return POLICE_VARIANT;
    }
    const preferredKeys = TYPE_VARIANT_KEYS[ped.typeId];
    if (preferredKeys) {
      const matched = preferredKeys
        .map((k) => VARIANT_BY_KEY.get(k))
        .filter((v): v is NpcVariant => v !== undefined && getLoadedModel(v.key) !== null);
      if (matched.length > 0) return matched[(ped.id + slot) % matched.length];
    }
    const available = CIVILIAN_VARIANTS.filter((v) => getLoadedModel(v.key) !== null);
    if (available.length === 0) return getLoadedModel(POLICE_VARIANT.key) ? POLICE_VARIANT : null;
    return available[(ped.id + slot) % available.length];
  }

  private ensureRiggedSlot(ped: Ped, slot: number): RiggedSlot | null {
    if (this.sharedClips.length === 0) return null;
    const variant = this.resolveVariant(ped, slot);
    if (!variant) return null;

    const existing = this.rigged[slot];
    if (existing && existing.variantKey === variant.key) {
      existing.active = true;
      return existing;
    }
    if (existing) {
      existing.mixer.stopAllAction();
      this.root.remove(existing.root);
      this.rigged[slot] = null;
    }

    const src = getLoadedModel(variant.key);
    if (!src) return null;
    let baseH = this.baseHeights.get(variant.key);
    if (baseH === undefined) {
      const box = new Box3().setFromObject(src);
      baseH = Math.max(0.1, box.max.y - box.min.y);
      this.baseHeights.set(variant.key, baseH);
    }
    const scale = variant.height / baseH;
    const inner = cloneSkinned(src) as Group;
    inner.scale.setScalar(scale);
    inner.rotation.y = variant.yawOffset;
    inner.traverse((o) => {
      const m = o as Mesh;
      if (!m.isMesh) return;
      m.castShadow = true;
      m.receiveShadow = false;
      // Give SWAT a dark tactical armored tint on top of the police rig
      if (ped.typeId === 'swat' && m.material && !Array.isArray(m.material)) {
        const mat = (m.material as MeshStandardMaterial).clone();
        mat.color.multiplyScalar(0.38);
        m.material = mat;
      }
    });

    const wrapper = new Group();
    wrapper.visible = false;
    wrapper.add(inner);
    this.root.add(wrapper);

    const handBone = findRightHandBone(inner);
    const gunMount = new Group();
    if (handBone) {
      // Scale inversely so world weapon size is accurate regardless of inner scale
      gunMount.scale.setScalar(1 / scale);
      gunMount.position.set(0, 0.06 / scale, 0.02 / scale);
      gunMount.rotation.set(Math.PI / 2, 0, 0);
      handBone.add(gunMount);
    } else {
      gunMount.position.set(-0.24, 1.15, 0.32);
      wrapper.add(gunMount);
    }

    const mixer = new AnimationMixer(inner);
    const bind = (clip: AnimationClip | null | undefined) => (clip ? mixer.clipAction(clip) : null);
    const idle = bind(this.clipMap.idle);
    const actions: Record<AnimState, AnimationAction | null> = {
      idle,
      walk: bind(this.clipMap.walk),
      run: bind(this.clipMap.run),
      punch: bind(this.clipMap.punch),
      block: bind(this.clipMap.block),
      drive: bind(this.clipMap.drive),
      sit: bind(this.clipMap.sit),
      aim: bind(this.clipMap.aim),
    };
    idle?.play();

    const rigSlot: RiggedSlot = {
      root: wrapper,
      inner,
      variantKey: variant.key,
      mixer,
      actions,
      state: 'idle',
      active: true,
      pose: { phase: 0, speed01: 0, aiming: false, handsUp: false, fallen: 0, punch: 0, blocking: false },
      handBone,
      gunMount,
      gunMesh: null,
      weaponId: null,
    };
    this.rigged[slot] = rigSlot;
    return rigSlot;
  }

  private syncHeldWeapon(rig: RiggedSlot, weaponId: string | null, visible: boolean): void {
    const want = visible && weaponId && weaponId !== 'fists' ? weaponId : null;
    if (want === rig.weaponId) {
      if (rig.gunMesh) rig.gunMesh.visible = want !== null;
      return;
    }
    if (rig.gunMesh) {
      rig.gunMount.remove(rig.gunMesh);
      rig.gunMesh = null;
    }
    rig.weaponId = want;
    if (want) {
      const gun = cloneWeaponModel(want);
      if (gun) {
        rig.gunMount.add(gun);
        rig.gunMesh = gun;
      }
    }
  }

  /** Reserves an instance slot and writes the palette; returns -1 when full. */
  acquire(palette: PedPalette): number {
    const slot = this.freeSlots.pop();
    if (slot === undefined) return -1;
    const rig = this.rigged[slot];
    if (rig) {
      rig.active = true;
      rig.root.visible = false;
    } else {
      this.setPalette(slot, palette);
    }
    return slot;
  }

  release(slot: number): void {
    if (slot < 0) return;
    const rig = this.rigged[slot];
    if (rig) {
      rig.active = false;
      rig.root.visible = false;
      this.syncHeldWeapon(rig, null, false);
    }
    for (let i = 0; i < PED_PART_COUNT; i++) {
      this.meshes[i].setMatrixAt(slot, ZERO_MATRIX);
      this.meshes[i].instanceMatrix.needsUpdate = true;
    }
    this.freeSlots.push(slot);
  }

  setPalette(slot: number, palette: PedPalette): void {
    if (this.rigged[slot]) return;
    const c = this.colorScratch;
    c[0] = palette.skin;
    c[1] = palette.hair;
    c[2] = c[3] = c[4] = palette.shirt;
    c[5] = c[6] = palette.pants;
    for (let i = 0; i < PED_PART_COUNT; i++) {
      const mesh = this.meshes[i];
      mesh.setColorAt(slot, this.color.setHex(c[i]));
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }

  /** Writes the transform/pose for one ped (call once per frame per live ped). */
  write(ped: Ped): void {
    const slot = ped.instanceIndex;
    if (slot < 0) return;
    const rig = this.ensureRiggedSlot(ped, slot);
    if (rig) {
      // Hide fallback instanced box meshes whenever a skinned rig renders this slot
      for (let i = 0; i < PED_PART_COUNT; i++) this.meshes[i].setMatrixAt(slot, ZERO_MATRIX);
      if (!ped.active) {
        rig.root.visible = false;
        this.syncHeldWeapon(rig, null, false);
        return;
      }
      if (ped.vehicle) {
        const v = ped.vehicle as typeof ped.vehicle & { heading?: number; archetype?: { dims: { width: number } } };
        const heading = v.heading ?? ped.heading;
        const isBike = (v.archetype?.dims.width ?? 2) < 1.1;
        const isPassenger = ped.seat % 2 === 1;
        // Left-hand-drive: seat 0/2 (driver / rear-left) on +X, seat 1/3 (front passenger / rear-right) on -X.
        const seatX = isBike ? 0 : isPassenger ? -0.38 : 0.38;
        const seatY = isBike ? 0.22 : 0.16;
        const seatZ = isBike ? -0.12 : ped.seat >= 2 ? -0.75 : 0.08;
        const sinH = Math.sin(heading);
        const cosH = Math.cos(heading);
        rig.root.visible = true;
        rig.root.position.set(
          v.position.x + seatX * cosH + seatZ * sinH,
          v.position.y + seatY,
          v.position.z - seatX * sinH + seatZ * cosH,
        );
        rig.root.rotation.set(0, heading, 0, 'YXZ');
        this.syncHeldWeapon(rig, null, false);
        const targetSeatState: AnimState = ped.seat === 0 ? 'drive' : 'sit';
        if (rig.state !== targetSeatState) {
          const prev = rig.actions[rig.state];
          const next = rig.actions[targetSeatState] ?? rig.actions.drive ?? rig.actions.idle;
          if (next) {
            next.reset().setEffectiveWeight(1).play();
            if (prev && prev !== next) prev.crossFadeTo(next, 0.16, false);
          }
          rig.state = targetSeatState;
        }
        return;
      }
      rig.root.visible = true;
      rig.root.position.copy(ped.position);
      if (ped.ragdolled) {
        rig.root.quaternion.copy(ped.bodyQuat);
      } else {
        rig.root.rotation.set(-ped.pose.fallen * (Math.PI / 2), ped.heading, 0, 'YXZ');
        if (ped.pose.fallen > 0) rig.root.position.y += ped.pose.fallen * 0.15;
      }
      rig.pose.punch = ped.pose.punch ?? 0;
      rig.pose.blocking = ped.pose.blocking ?? false;

      const hasGun = ped.isAlive && ped.weaponId !== null && ped.weaponId !== 'fists';
      const aimingGun = hasGun && (ped.state === 'fight' || ped.pose.aiming || ped.isCop);
      this.syncHeldWeapon(rig, ped.weaponId, ped.isAlive);

      const nextState: AnimState =
        (ped.pose.punch ?? 0) > 0
          ? 'punch'
          : ped.pose.blocking
            ? 'block'
            : ped.pose.speed01 >= 0.6
              ? 'run'
              : ped.pose.speed01 >= 0.08
                ? 'walk'
                : aimingGun && rig.actions.aim
                  ? 'aim'
                  : 'idle';
      if (nextState !== rig.state) {
        const prev = rig.actions[rig.state];
        const next = rig.actions[nextState];
        if (next) {
          next.reset().setEffectiveWeight(1).play();
          if (prev && prev !== next) prev.crossFadeTo(next, 0.16, false);
        }
        rig.state = nextState;
      }
      return;
    }

    if (ped.vehicle || !ped.active) {
      for (let i = 0; i < PED_PART_COUNT; i++) this.meshes[i].setMatrixAt(slot, ZERO_MATRIX);
      return;
    }
    computePedPartMatrices(ped.pose, ped.heading, ped.position, this.matrices, ped.ragdolled ? ped.bodyQuat : undefined);
    for (let i = 0; i < PED_PART_COUNT; i++) this.meshes[i].setMatrixAt(slot, this.matrices[i]);
  }

  /** Flags instance buffers for upload, advances skeletal animations, and applies combat poses. */
  commit(dt = 0): void {
    for (let i = 0; i < PED_PART_COUNT; i++) this.meshes[i].instanceMatrix.needsUpdate = true;
    if (dt > 0) {
      for (let i = 0; i < this.rigged.length; i++) {
        const rig = this.rigged[i];
        if (rig && rig.active && rig.root.visible) {
          rig.mixer.update(dt);
        }
      }
    }
  }

  dispose(): void {
    for (const rig of this.rigged) {
      if (!rig) continue;
      rig.mixer.stopAllAction();
      this.root.remove(rig.root);
    }
    for (const m of this.meshes) {
      this.root.remove(m);
      m.dispose();
    }
    this.hairGeometry.dispose();
    this.material.dispose();
  }
}
