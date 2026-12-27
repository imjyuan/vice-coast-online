import { BufferGeometry, Color, Float32BufferAttribute, AnimationAction, AnimationClip, AnimationMixer, Group, Mesh, MeshStandardMaterial, Quaternion, SkinnedMesh } from 'three';
import type { Object3D } from 'three';
import type { V3 } from '../core/entities';
import { gripGeometry } from './GripGeometry';
import { WeaponPose } from './WeaponPose';
import { detailLevel } from './DetailLevels';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { heldProp, getLoadedAnimations, getLoadedModel, motionBank, type CastKey } from './ModelAssets';

/** The two skeletons use identical action names and metre scale. */
export const CAST_MOTIONS = {
  idle: 'Idle_Loop',
  welcome: 'Welcome',
  dance: 'Disco_Step',
  paddle: 'Longboard_Paddle',
  lounge: 'Lounge_Seat',
  talk: 'Idle_Talking_Loop',
  walk: 'Walk_Loop',
  run: 'Sprint_Loop',
  jump: 'Jump_Loop',
  punch: 'Punch_Jab',
  block: 'Sword_Idle',
  drive: 'Driving_Loop',
  ride: 'Scooter_Ride',
  pass: 'Volley_Pass',
  sit: 'Sitting_Idle_Loop',
  swimIdle: 'Swim_Idle_Loop',
  swimFwd: 'Swim_Fwd_Loop',
  aim: 'Pistol_Aim_Neutral',
  handsUp: 'Hands_Up',
} as const;
export type CastMotion = keyof typeof CAST_MOTIONS;
const SEATED = new Set<CastMotion>(['drive', 'ride', 'sit', 'lounge']);

/** The portrait atlas already contains soft tissue shading. Rebalance harsh
 * directional shadows on that UV island with diffuse sky and window light.
 * Pins, eyes, hair, knit and jewellery retain their normal PBR highlights. */
function portraitLight(material: MeshStandardMaterial): void {
  if (material.onBeforeCompile === wrapSkin || !material.map) return;
  material.onBeforeCompile = wrapSkin;
}
const wrapSkin: MeshStandardMaterial['onBeforeCompile'] = shader => {
  shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
    #ifdef USE_MAP
      float portraitMask = step(vMapUv.x, .456) * step(vMapUv.y, .495) * smoothstep(.204,.279,vMapUv.y);
      // The tapered strip above the brow shares the portrait's lighting.
      float fringe = smoothstep(.775, .827, vMapUv.y) * (1.0 - smoothstep(.862, .879, vMapUv.y))
        * (1.0 - smoothstep(.085,.172,abs(vMapUv.x - .5)));
      portraitMask = max(portraitMask, fringe);
      float exposure = .132;
      #if NUM_HEMI_LIGHTS > 0
        exposure += dot(hemisphereLights[0].skyColor, vec3(.241,.331,.205));
      #endif
      #if NUM_DIR_LIGHTS > 0
        exposure += dot(directionalLights[0].color, vec3(.047,.069,.044));
      #endif
      float skinTone = smoothstep(.059,.253,diffuseColor.r);
      vec3 softLight = diffuseColor.rgb * min(exposure,1.085) * vec3(1.045,.994,1.02);
      outgoingLight = mix(outgoingLight,softLight,.638*portraitMask*mix(.53,1.,skinTone));
    #endif
    #include <opaque_fragment>
  `);
};

/** The ensemble uses a single vertex-painted mesh each. Sample the bind pose
 * once per vertex so the bounce light stays on the face in every animation.
 * Follow the sky and key light levels, including at night and indoors. */
const lightEnsemble: MeshStandardMaterial['onBeforeCompile'] = shader => {
  const mask = 'varying float vPortrait;\n';
  shader.vertexShader = mask + shader.vertexShader.replace('#include <begin_vertex>', `
    #include <begin_vertex>
    vPortrait = smoothstep(1.318,1.495,position.y) * smoothstep(-.022,.057,position.z)
      * (1. - smoothstep(.079, .124, abs(position.x)));
  `);
  shader.fragmentShader = mask + shader.fragmentShader.replace('#include <opaque_fragment>', `
    float bounce = .077;
    #if NUM_HEMI_LIGHTS > 0
      bounce += dot(hemisphereLights[0].skyColor, vec3(.249,.306,.198));
    #endif
    #if NUM_DIR_LIGHTS > 0
      bounce += dot(directionalLights[0].color, vec3(.062,.059,.052));
    #endif
    vec3 pigment = diffuseColor.rgb * min(bounce, 1.05) * vec3(1.064,1.012,.99);
    float skin = smoothstep(.022,.171,diffuseColor.r) * smoothstep(-.03,.036,diffuseColor.r - diffuseColor.b);
    outgoingLight = mix(outgoingLight, pigment, skin * vPortrait * .476);
    #include <opaque_fragment>
  `);
};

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
  const lower = /^(Hips|(?:Right|Left)(?:UpLeg|Leg|Foot|Pleat|Drape))\./;
  const tracks = steps.tracks.filter((t) => lower.test(t.name));
  for (const t of aim.tracks) {
    if (lower.test(t.name)) continue;
    tracks.push(t === aimSpine ? spine : t);
  }
  const clip = new AnimationClip(steps.name + '_Aim', steps.duration, tracks);
  aimedStrides.set(steps, clip);
  return clip;
}

/** Independent bones and mixer per actor. Geometry, vertex colours and authored clips stay shared. */
export class CastActor {
  readonly root: Group;
  readonly mixer: AnimationMixer;
  private current: AnimationAction;
  private motion: CastMotion = 'idle';
  private aimingOnMove = false;
  private weapon?: WeaponPose;
  private aimDirection?: V3;
  private strideVelocity?: V3;
  private readonly ownedMaterials: MeshStandardMaterial[] = [];
  private clothing?: { mesh: SkinnedMesh; original: BufferGeometry; material: MeshStandardMaterial; dyed?: BufferGeometry };
  private outfit = 0;
  private level = 0;
  private silhouette?: { mesh: SkinnedMesh; full: BufferGeometry };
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
      if (mesh instanceof SkinnedMesh) this.silhouette = { mesh, full: mesh.geometry };
      mesh.castShadow = castShadow;
      mesh.receiveShadow = false;
      if (tactical && mesh.material instanceof MeshStandardMaterial) {
        const material = mesh.material.clone();
        material.color.multiplyScalar(0.58);
        this.ownedMaterials.push(material);
        mesh.material = material;
      }
      if (mesh.material instanceof MeshStandardMaterial) {
        if (key === 'mira') portraitLight(mesh.material);
        else mesh.material.onBeforeCompile = lightEnsemble;
      }
    });
    this.leftArm = this.root.getObjectByName('LeftArm');
    this.rightArm = this.root.getObjectByName('RightArm');
    this.mixer = new AnimationMixer(this.root);
    this.current = this.action('idle').play();
    this.mixer.update(0);
  }

  get state(): CastMotion { return this.motion; }

  /** Only background crowds call this. Hysteresis prevents flicker during a pan. */
  distance(squared: number): void {
    if (!this.silhouette || this.clothing || this.key === 'mira') return;
    const mid = this.level ? 12 : 15;
    const far = this.level === 2 ? 33 : 39;
    const level = squared > far * far ? 2 : squared > mid * mid ? 1 : 0;
    if (level === this.level) return;
    this.level = level;
    this.refreshHands();
  }

  private refreshHands(): void {
    if (!this.silhouette) return;
    const { mesh, full } = this.silhouette;
    const base = this.clothing?.dyed ?? detailLevel(full, this.level);
    mesh.geometry = this.weapon ? gripGeometry(mesh, base, this.key === 'mira') : base;
  }

  private action(motion: CastMotion, aimingOnMove = false): AnimationAction {
    // Bind lazily. Far pedestrians and parked drivers only ever need one or two actions.
    const clips = getLoadedAnimations(motionBank(this.key));
    const clip = clips.find((c) => c.name === CAST_MOTIONS[motion]);
    if (!clip) throw new Error('Missing cast animation: ' + CAST_MOTIONS[motion]);
    const aim = aimingOnMove && clips.find((c) => c.name === CAST_MOTIONS.aim);
    return this.mixer.clipAction(aim ? movingAim(clip, aim) : clip);
  }

  play(motion: CastMotion, aiming = false, direction?: V3, velocity?: V3): void {
    this.aimDirection = direction;
    if (this.firing) {
      aiming = true;
      if (motion === 'idle' || motion === 'talk') motion = 'aim';
    }
    const moving = motion === 'walk' || motion === 'run';
    const aimingOnMove = moving && aiming;
    this.strideVelocity = aimingOnMove ? velocity : undefined;
    if (motion === this.motion && aimingOnMove === this.aimingOnMove) return;
    this.weapon?.restore();
    this.aimingOnMove = aimingOnMove;
    const next = this.action(motion, aimingOnMove).reset();
    const stride = moving && (this.motion === 'walk' || this.motion === 'run');
    if (stride) next.time = this.current.time / this.current.getClip().duration * next.getClip().duration;
    if (SEATED.has(motion) || SEATED.has(this.motion)) {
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
    const tall = archetype === 'suv' || archetype === 'pickup' || archetype === 'van' || archetype === 'swat';
    this.root.position.y = compact ? -.062 : muscle ? -.035 : tall ? .188 : .026;
  }

  hold(id?: string | null): void {
    const wanted = id && id !== 'fists' ? id : null;
    if (wanted === (this.weapon?.id ?? null)) return;
    this.weapon?.dispose();
    this.weapon = undefined;
    if (wanted) {
      const prop = heldProp(wanted);
      if (prop) this.weapon = new WeaponPose(this.root, prop, wanted, this.key === 'mira');
    }
    this.refreshHands();
  }

  /** Fired in a simulation step. Read the marker only after the next pose sample. */
  fire(id: string, direction: V3): Object3D | undefined {
    this.hold(id);
    return this.weapon?.fire(direction);
  }

  get armed(): boolean { return !!this.weapon; }
  get firing(): boolean { return this.weapon?.firing === true; }

  update(dt: number, steer = 0, elapsed = dt): void {
    // Restore the authored pose before animation sampling. Three may skip writes for
    // constant tracks, so directly accumulating a delta would twist the arms over time.
    if (this.steering && this.leftArm && this.rightArm) {
      this.leftArm.quaternion.copy(this.steering.left);
      this.rightArm.quaternion.copy(this.steering.right);
    }
    this.weapon?.restore();
    // Reverse only the stride phase when retreating. Recoil and fades
    // continue on positive simulation time, independent of leg cadence.
    this.current.timeScale = this.weapon?.stride(this.aimDirection, this.strideVelocity) ?? 1;
    this.mixer.update(dt);
    this.weapon?.update(elapsed, this.motion === 'aim' || this.aimingOnMove, this.aimDirection);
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

  /** Tint only the knit and skirt UV islands (Mira), or jacket pigment (Kai).
   * The cache is shared with pedestrians and networked players, never mutate it. */
  dress(choice: number): void {
    if (choice === this.outfit || (this.key !== 'mira' && this.key !== 'kai')) return;
    if (!this.clothing) {
      this.distance(0);
      this.root.traverse(mesh => {
        if (mesh instanceof SkinnedMesh && mesh.material instanceof MeshStandardMaterial) {
          this.clothing = { mesh, original: this.silhouette?.full ?? mesh.geometry, material: mesh.material };
        }
      });
    }
    if (!this.clothing) return;
    const { mesh, original, material } = this.clothing;
    if (this.clothing.dyed) {
      if (mesh.geometry !== this.clothing.dyed) mesh.geometry.dispose();
      this.clothing.dyed.dispose();
      this.clothing.dyed = undefined;
      (mesh.material as MeshStandardMaterial).dispose();
      mesh.geometry = original;
      mesh.material = material;
    }
    this.outfit = choice;
    if (!choice) return this.refreshHands();
    const top = new Color([0xffffff, 0x75f1ff, 0xfa86a1, 0x4775ba, 0xc080f8][choice]);
    const skirt = new Color([0xffffff, 0xfdf4de, 0xb4ceff, 0xffdfa3, 0xffc35f][choice]);
    const geo = original.clone();
    const uv = geo.getAttribute('uv');
    const colors = original.getAttribute('color');
    const count = geo.getAttribute('position').count;
    const dye = new Float32Array(count * 3);
    const c = new Color();
    for (let i = 0; i < count; i++) {
      if (colors) c.setRGB(colors.getX(i), colors.getY(i), colors.getZ(i));
      else c.set(0xffffff);
      if (this.key === 'mira' && uv) {
        const u = uv.getX(i) * 1536, v = uv.getY(i) * 1536;
        if (u >= 1288 && u < 1524 && v <= 618) c.copy(top);
        if (u > 790 && u < 1244 && v >= 760 && v <= 1015) c.copy(skirt);
      } else if (this.key === 'kai' && c.g > .09 && c.g < .43 && c.b > .08 && c.r < c.g * .27) {
        c.copy(top).multiplyScalar(Math.min(1, colors.getY(i) * 2.3));
      }
      c.toArray(dye, i * 3);
    }
    geo.setAttribute('color', new Float32BufferAttribute(dye, 3));
    this.clothing.dyed = geo;
    this.refreshHands();
    const local = material.clone();
    local.vertexColors = true;
    if (this.key === 'mira') portraitLight(local);
    else local.onBeforeCompile = lightEnsemble;
    mesh.material = local;
  }

  dispose(): void {
    this.hold(null);
    this.dress(0);
    this.root.removeFromParent();
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.root);
    this.root.traverse((mesh) => {
      if (mesh instanceof SkinnedMesh) mesh.skeleton.dispose();
    });
    for (const material of this.ownedMaterials) material.dispose();
  }
}
