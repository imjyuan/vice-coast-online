import { AnimationAction, AnimationClip, AnimationMixer, Group, Mesh, MeshStandardMaterial, Quaternion, SkinnedMesh } from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { cloneWeaponModel, getLoadedAnimations, getLoadedModel, motionBank, type CastKey } from './ModelAssets';

/** The two skeletons use identical action names and metre scale. */
export const CAST_MOTIONS = {
  idle: 'Idle_Loop',
  talk: 'Idle_Talking_Loop',
  walk: 'Walk_Loop',
  run: 'Sprint_Loop',
  jump: 'Jump_Loop',
  punch: 'Punch_Jab',
  block: 'Sword_Idle',
  drive: 'Driving_Loop',
  sit: 'Sitting_Idle_Loop',
  swimIdle: 'Swim_Idle_Loop',
  swimFwd: 'Swim_Fwd_Loop',
  aim: 'Pistol_Aim_Neutral',
  handsUp: 'Hands_Up',
} as const;
export type CastMotion = keyof typeof CAST_MOTIONS;

const aimedStrides = new WeakMap<AnimationClip, AnimationClip>();

/** Keep the authored foot contacts while stabilizing the torso and weapon against hip rotation. */
function movingAim(steps: AnimationClip, aim: AnimationClip): AnimationClip {
  const cached = aimedStrides.get(steps);
  if (cached) return cached;
  const hips = steps.tracks.find((t) => t.name === 'Hips.quaternion');
  const aimHips = aim.tracks.find((t) => t.name === 'Hips.quaternion');
  const aimSpine = aim.tracks.find((t) => t.name === 'Spine.quaternion');
  if (!hips || !aimHips || !aimSpine) return steps;
  const spine = hips.clone();
  spine.name = aimSpine.name;
  const target = new Quaternion().fromArray(aimHips.values).multiply(new Quaternion().fromArray(aimSpine.values));
  const q = new Quaternion();
  for (let i = 0; i < hips.values.length; i += 4) {
    q.fromArray(hips.values, i).invert().multiply(target).toArray(spine.values, i);
  }
  const lower = /^(Hips|(?:Right|Left)(?:UpLeg|Leg|Foot))\./;
  const tracks = steps.tracks.filter((t) => lower.test(t.name));
  for (const t of aim.tracks) {
    if (lower.test(t.name)) continue;
    tracks.push(t === aimSpine ? spine : t);
  }
  const clip = new AnimationClip(steps.name + '_Aim', steps.duration, tracks);
  aimedStrides.set(steps, clip);
  return clip;
}

// Distance from the centre of the normalized weapon to its grip along the barrel and up.
const GRIPS: Record<string, [number, number]> = {
  pistol: [0.095, 0.035],
  smg: [0.075, 0.04],
  shotgun: [0.19, 0.041],
  rifle: [0.135, 0.051],
  sniper: [0.22, 0.022],
};

/** Independent bones and mixer per actor. Geometry, vertex colours and authored clips stay shared. */
export class CastActor {
  readonly root: Group;
  readonly mixer: AnimationMixer;
  private current: AnimationAction;
  private motion: CastMotion = 'idle';
  private aimingOnMove = false;
  private weapon: Group | null = null;
  private weaponId: string | null = null;
  private readonly ownedMaterials: MeshStandardMaterial[] = [];
  private readonly leftArm;
  private readonly rightArm;
  private steering?: { left: Quaternion; right: Quaternion };

  constructor(readonly key: CastKey, readonly tactical = false, castShadow = true) {
    const src = getLoadedModel(key) ?? getLoadedModel(motionBank(key));
    if (!src) throw new Error('Cast must be loaded before spawning actors');
    this.root = cloneSkinned(src) as Group;
    this.root.name = 'cast-' + key;
    this.root.traverse((mesh) => {
      if (!(mesh instanceof Mesh)) return;
      mesh.castShadow = castShadow;
      mesh.receiveShadow = false;
      if (tactical && mesh.material instanceof MeshStandardMaterial) {
        const material = mesh.material.clone();
        material.color.multiplyScalar(0.58);
        this.ownedMaterials.push(material);
        mesh.material = material;
      }
    });
    this.leftArm = this.root.getObjectByName('LeftArm');
    this.rightArm = this.root.getObjectByName('RightArm');
    this.mixer = new AnimationMixer(this.root);
    this.current = this.action('idle').play();
    this.mixer.update(0);
  }

  get state(): CastMotion {
    return this.motion;
  }

  private action(motion: CastMotion, aimingOnMove = false): AnimationAction {
    // Bind lazily. Far pedestrians and parked drivers only ever need one or two actions.
    const clips = getLoadedAnimations(motionBank(this.key));
    const clip = clips.find((c) => c.name === CAST_MOTIONS[motion]);
    if (!clip) throw new Error('Missing cast animation: ' + CAST_MOTIONS[motion]);
    const aim = aimingOnMove && clips.find((c) => c.name === CAST_MOTIONS.aim);
    return this.mixer.clipAction(aim ? movingAim(clip, aim) : clip);
  }

  play(motion: CastMotion, aiming = false): void {
    const moving = motion === 'walk' || motion === 'run';
    const aimingOnMove = moving && aiming;
    if (motion === this.motion && aimingOnMove === this.aimingOnMove) return;
    this.aimingOnMove = aimingOnMove;
    const next = this.action(motion, aimingOnMove).reset();
    const stride = moving && (this.motion === 'walk' || this.motion === 'run');
    if (stride) next.time = this.current.time / this.current.getClip().duration * next.getClip().duration;
    if (motion === 'drive' || motion === 'sit' || this.motion === 'drive' || this.motion === 'sit') {
      // Seat changes teleport the root. Blending from a standing pose would pass through the roof.
      this.mixer.stopAllAction();
    } else {
      this.current.crossFadeTo(next, motion === 'punch' ? 0.055 : 0.15, false);
    }
    this.current = next.play();
    this.motion = motion;
  }

  /** Preserve vehicle seat coordinates. The low coupe roof is only 1.20 m above its wheels. */
  fitSeat(archetype?: string): void {
    const compact = archetype === 'sports';
    const muscle = archetype === 'muscle';
    this.root.scale.setScalar(compact ? 0.84 : muscle ? 0.93 : 1);
    this.root.position.y = compact ? -0.06 : muscle ? -0.035 : 0;
  }

  hold(id?: string | null): void {
    const wanted = id && Object.hasOwn(GRIPS, id) ? id : null;
    if (wanted === this.weaponId) return;
    this.weapon?.removeFromParent();
    this.weapon = null;
    this.weaponId = wanted;
    if (!wanted) return;
    const hand = this.root.getObjectByName('RightHand');
    const gun = cloneWeaponModel(wanted);
    if (!hand || !gun) return;
    const [forward, height] = GRIPS[wanted];
    // In aim pose, local +Y points from wrist through fingers, +Z above the knuckles.
    const compact = this.key === 'mira';
    gun.position.set(0, (compact ? 0.047 : 0.073) + forward, (compact ? 0.019 : 0.026) + height);
    gun.rotation.set(Math.PI / 2, Math.PI, 0);
    hand.add(gun);
    this.weapon = gun;
  }

  update(dt: number, steer = 0): void {
    // Restore the authored pose before animation sampling. Three may skip writes for
    // constant tracks, so directly accumulating a delta would twist the arms over time.
    if (this.steering && this.leftArm && this.rightArm) {
      this.leftArm.quaternion.copy(this.steering.left);
      this.rightArm.quaternion.copy(this.steering.right);
    }
    this.mixer.update(dt);
    if (this.motion === 'drive' && steer && this.leftArm && this.rightArm) {
      this.steering ??= { left: new Quaternion(), right: new Quaternion() };
      this.steering.left.copy(this.leftArm.quaternion);
      this.steering.right.copy(this.rightArm.quaternion);
      this.leftArm.rotateX(-steer * 0.14);
      this.rightArm.rotateX(steer * 0.14);
    } else {
      this.steering = undefined;
    }
  }

  dispose(): void {
    this.root.removeFromParent();
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.root);
    this.root.traverse((mesh) => {
      if (mesh instanceof SkinnedMesh) mesh.skeleton.dispose();
    });
    for (const material of this.ownedMaterials) material.dispose();
  }
}
