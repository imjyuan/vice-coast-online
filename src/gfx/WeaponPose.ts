import { Euler, Group, MathUtils, Object3D, Quaternion, Vector3 } from 'three';
import type { V3 } from '../core/entities';

// Both Blender rigs point bone +Y down the fingers and +Z over the knuckles.
// In the prop's coordinate frame the barrel is +Z and the sights are +Y.
const palm = new Quaternion(0, Math.SQRT1_2, Math.SQRT1_2, 0);
const axis = new Vector3();
const along = new Vector3();
const bend = new Vector3();
const elbow = new Vector3();
const wrist = new Vector3();
const segment = new Vector3();
const orient = new Quaternion();
const parentSpace = new Quaternion();
const handFrame = new Quaternion();
const localAim = new Vector3();
const upAxis = new Vector3(0, 1, 0);
const angles = new Euler(0, 0, 0, 'YXZ');

/** Two rigid segments, solved in the armature's local frame. Child offsets
 * on Mira's shorter forearms are off-axis, so use the actual bind vectors. */
class Arm {
  readonly shoulder = new Vector3();
  private readonly upper: Object3D;
  private readonly lower: Object3D;
  private readonly hand: Object3D;
  private readonly a: number;
  private readonly b: number;

  constructor(root: Group, private readonly side: -1 | 1) {
    const prefix = side < 0 ? 'Right' : 'Left';
    this.upper = root.getObjectByName(prefix + 'Arm')!;
    this.lower = root.getObjectByName(prefix + 'ForeArm')!;
    this.hand = root.getObjectByName(prefix + 'Hand')!;
    this.a = this.lower.position.length();
    this.b = this.hand.position.length();
  }

  sample(torso: Quaternion): void {
    this.shoulder.copy(this.upper.position);
    torso.identity();
    for (let parent = this.upper.parent; parent; parent = parent.parent) {
      this.shoulder.applyQuaternion(parent.quaternion).add(parent.position);
      torso.premultiply(parent.quaternion);
      if (parent.name === 'Hips') break;
    }
  }

  reach(torso: Quaternion, frame: Quaternion, long: boolean): void {
    along.subVectors(wrist, this.shoulder);
    const distance = MathUtils.clamp(along.length(), Math.abs(this.a - this.b) + .001, this.a + this.b - .001);
    along.normalize();
    const u = (this.a ** 2 - this.b ** 2 + distance ** 2) / (2 * distance);
    const v = Math.sqrt(Math.max(0, this.a ** 2 - u ** 2));
    // Elbows stay soft, outside the rib cage, and below the line of sight.
    bend.set(this.side * (long && this.side < 0 ? .77 : .46), -1, -.36);
    bend.addScaledVector(along, -bend.dot(along)).normalize();
    elbow.copy(this.shoulder).addScaledVector(along, u).addScaledVector(bend, v);
    segment.subVectors(elbow, this.shoulder);
    alignBone(this.lower.position, segment, torso, this.upper);
    parentSpace.copy(torso).multiply(this.upper.quaternion);
    segment.copy(this.shoulder).addScaledVector(along, distance).sub(elbow);
    alignBone(this.hand.position, segment, parentSpace, this.lower);
    parentSpace.multiply(this.lower.quaternion);
    const roll = long && this.side > 0 ? -1.17 : 0;
    const yaw = this.side > 0 ? long ? -.31 : -.4 : .029;
    handFrame.setFromEuler(angles.set(0, yaw, roll)).multiply(palm).premultiply(frame);
    this.hand.quaternion.copy(parentSpace).invert().multiply(handFrame);
  }
}

function alignBone(bind: Vector3, target: Vector3, parent: Quaternion, bone: Object3D): void {
  axis.copy(bind).normalize().applyQuaternion(palm);
  orient.setFromUnitVectors(axis, target.normalize()).multiply(palm);
  bone.quaternion.copy(parent).invert().multiply(orient);
}

const kicks: Record<string, number> = { pistol: .105, smg: .051, rifle: .062, shotgun: .128, sniper: .092, revolver: .148, grenade: .09, rocket: .063 };

/** Aim, two-hand carry and a short spring-like recoil on top of the Blender
 * stride. The same physical tip drives the flash and all pellet trails. */
export class WeaponPose {
  readonly tip: Object3D;
  private readonly support: Vector3;
  private readonly brace?: Vector3;
  private readonly right: Arm;
  private readonly left: Arm;
  private readonly torso = new Quaternion();
  private readonly saved: { bone: Object3D; base: Quaternion }[];
  private readonly direction = new Vector3();
  private readonly size: number;
  private raised = 0;
  private shotAge = Infinity;
  private sampled = false;
  private readonly hips: Object3D;
  private readonly spine: Object3D;
  private readonly neck: Object3D;
  private stepTarget = 0;
  private stepAngle = 0;

  constructor(
    private readonly root: Group,
    private readonly gun: Group,
    readonly id: string,
    private readonly compact: boolean,
  ) {
    this.tip = gun.getObjectByName(id + '_Tip')!;
    this.support = gun.getObjectByName(id + '_Support')!.position;
    this.brace = gun.getObjectByName(id + '_Brace')?.position;
    this.right = new Arm(root, -1);
    this.left = new Arm(root, 1);
    this.hips = root.getObjectByName('Hips')!;
    this.spine = root.getObjectByName('Spine')!;
    this.neck = root.getObjectByName('Neck')!;
    this.saved = ['Hips', 'Spine', 'Neck', 'RightArm', 'RightForeArm', 'RightHand', 'LeftArm', 'LeftForeArm', 'LeftHand']
      .map(name => ({ bone: root.getObjectByName(name)!, base: new Quaternion() }));
    this.size = compact ? .88 : 1;
    gun.scale.setScalar(this.size);
    this.hips.parent!.add(gun);
  }

  get firing(): boolean { return this.shotAge < .52; }

  fire(direction: V3): Object3D {
    this.direction.copy(direction);
    this.shotAge = 0;
    return this.tip;
  }

  /** Bias the planted feet towards actual travel while strafing. Angles
   * beyond a sideways step become a backwards walk with reversed phase. */
  stride(direction?: V3, velocity?: V3): number {
    this.stepTarget = 0;
    const aim = direction ?? (this.firing ? this.direction : undefined);
    if (!aim || !velocity || velocity.x ** 2 + velocity.z ** 2 < 1e-6) return 1;
    const dot = velocity.x * aim.x + velocity.z * aim.z;
    const cross = velocity.x * aim.z - velocity.z * aim.x;
    const sign = dot < -.32 * Math.abs(cross) ? -1 : 1;
    this.stepTarget = MathUtils.clamp(Math.atan2(sign * cross, sign * dot), -1.04, 1.04);
    return sign;
  }

  /** Restore before AnimationMixer samples constant tracks or binds new ones. */
  restore(): void {
    if (!this.sampled) return;
    for (const s of this.saved) s.bone.quaternion.copy(s.base);
    this.sampled = false;
  }

  update(dt: number, aiming: boolean, direction?: V3): void {
    for (const s of this.saved) s.base.copy(s.bone.quaternion);
    this.sampled = true;
    const up = aiming || this.firing;
    this.raised = this.firing ? 1 : MathUtils.damp(this.raised, up ? 1 : 0, up ? 21 : 11, dt);
    const low = 1 - this.raised;
    const aim = this.shotAge < .065 ? this.direction : direction ?? (this.firing ? this.direction : undefined);
    let pitch = 0;
    let turn = 0;
    if (up && aim && this.root.parent) {
      this.root.parent.getWorldQuaternion(parentSpace);
      localAim.copy(aim).applyQuaternion(parentSpace.invert());
      turn = Math.atan2(localAim.x, localAim.z);
      pitch = MathUtils.clamp(Math.atan2(localAim.y, Math.hypot(localAim.x, localAim.z)), -1.1, 1.535);
    }
    this.root.rotation.y = up ? turn : MathUtils.damp(this.root.rotation.y, 0, 15, dt);
    const t = this.shotAge / .044;
    const kick = t < 9 ? t * Math.exp(1 - t) : 0;
    this.shotAge += dt;
    this.stepAngle = MathUtils.damp(this.stepAngle, this.stepTarget, 13, dt);
    if (Math.abs(this.stepAngle) > .001) {
      // Apply the inverse change at the spine so the shoulders and the
      // line of sight are invariant under the rotated lower-body stride.
      orient.copy(this.hips.quaternion).multiply(this.spine.quaternion);
      this.hips.quaternion.premultiply(parentSpace.setFromAxisAngle(upAxis, this.stepAngle));
      this.spine.quaternion.copy(this.hips.quaternion).invert().multiply(orient);
    }
    this.neck.rotateX(-Math.min(pitch, 1.21) * .57 * this.raised + (.082 - .042 * kick) * this.raised);
    if (this.brace) this.neck.rotateZ(.129 * this.raised);
    const gun = this.gun;
    this.right.sample(this.torso);
    this.left.sample(this.torso);
    const long = !!this.brace;
    const lift = this.raised * pitch + kick * kicks[this.id] - low * (long ? .56 : .92);
    gun.rotation.set(-lift, low * (long ? .31 : .16), -low * .09, 'YXZ');
    const s = this.size;
    if (this.brace) {
      gun.position.copy(this.right.shoulder);
      gun.position.x += (this.compact ? .066 : .101) - .113 * MathUtils.smoothstep(lift, .47, 1.42);
      if (this.id === 'rocket') gun.position.x -= .107;
      gun.position.y += (this.id === 'rocket' ? .115 : .069) - .132 * low;
      gun.position.z += .094 - kick * .025;
      gun.position.sub(axis.copy(this.brace).multiplyScalar(s).applyQuaternion(gun.quaternion));
    } else {
      gun.position.lerpVectors(this.right.shoulder, this.left.shoulder, .46);
      axis.set(0, .1 - low * .124, (this.compact ? .442 : .527) - low * .144 - kick * .038);
      gun.position.add(axis.applyQuaternion(gun.quaternion));
      gun.position.z += .223 * MathUtils.smoothstep(lift, .83, 1.55);
    }

    const palmDepth = this.compact ? .047 : .078;
    const palmHeight = this.compact ? .003 : .006;
    wrist.set(-.036 * s, -palmHeight, -palmDepth).applyQuaternion(gun.quaternion).add(gun.position);
    this.right.reach(this.torso, gun.quaternion, long);
    wrist.copy(this.support).multiplyScalar(s);
    wrist.x += (long ? .021 : .019) * s;
    wrist.y -= long ? .022 * s : palmHeight;
    wrist.z -= palmDepth * (long ? .73 : .9);
    wrist.applyQuaternion(gun.quaternion).add(gun.position);
    this.left.reach(this.torso, gun.quaternion, long);
  }

  dispose(): void {
    this.restore();
    this.root.rotation.y = 0;
    this.gun.removeFromParent();
  }
}
