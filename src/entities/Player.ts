import RAPIER, { type Collider, type KinematicCharacterController, type RigidBody } from '@dimforge/rapier3d-compat';
import { Group, Mesh, Quaternion, Vector3 } from 'three';
import { fixture } from '../gfx/Atelier';
import { Config } from '../core/Config';
import {
  allocEntityId,
  type CameraTarget,
  type DamageInfo,
  type Entity,
  type IDamageable,
  type IEnterable,
  type V3,
} from '../core/entities';
import type { Game } from '../core/Game';
import { animatePed, buildPed, type PedPose, type PedRig } from '../gfx/PedBuilder';
import { Groups, interactionGroups } from '../physics/Physics';

export interface PlayerMoveInput {
  /** Camera-relative axes: x right, y forward, each -1..1. */
  x: number;
  y: number;
  cameraYaw: number;
  sprint: boolean;
  walk: boolean;
  jump: boolean;
  dive: boolean;
  aiming: boolean;
}

const P = Config.player;
const CAPSULE_HALF_HEIGHT = (P.capsuleHeight - 2 * P.capsuleRadius) / 2;
const CAPSULE_CENTER_Y = P.capsuleHeight / 2;
const UP = new Vector3(0, 1, 0);

/**
 * The protagonist: kinematic character controller on a capsule, procedural rig,
 * health/armor with regen, death → respawn, mount/dismount for vehicles.
 * All simulation happens in `fixedUpdate`; `update` only interpolates visuals.
 */
export class Player implements Entity, IDamageable {
  readonly id = allocEntityId();
  readonly kind = 'player' as const;
  readonly object3d: Group;
  /** Feet position (interpolated for rendering). */
  readonly position = new Vector3();
  isAlive = true;

  readonly body: RigidBody;
  readonly collider: Collider;
  readonly controller: KinematicCharacterController;
  readonly rig: PedRig;
  /** Visual approach to a seat. The solid capsule stays safely beside the door. */
  boarding: V3 | null = null;

  /** Horizontal velocity (m/s), y is the vertical velocity. */
  readonly velocity = new Vector3();
  heading = 0;
  chair: (V3 & { heading: number }) | null = null;
  readonly sportTarget = new Vector3();
  sport: 'idle' | 'walk' | 'run' | 'pass' | 'drive' | null = null;
  greeting = 0;
  dancing = 0;
  private board: Mesh | null = null;
  private boardId = -1;
  grounded = false;
  aiming = false;
  health = P.maxHealth;
  armor = P.maxArmor;
  spareArmor = 0;
  medkits = 0;
  stamina = 1;
  private staminaExhausted = false;
  breath = 1;
  inWater = false;
  swimming = false;
  submerged = false;
  private drownDamageTimer = 0;
  mounted: { vehicle: IEnterable & Entity; seat: number } | null = null;
  deathTimer = 0;
  /** Seconds since last damage (drives regen). */
  sinceDamage = Infinity;
  moveSpeed01 = 0;
  /** Per-character tuning (characters system): 1 = baseline. */
  readonly stats = { sprintMultiplier: 1, recoilMultiplier: 1, damageMultiplier: 1 };

  readonly cameraTarget: CameraTarget;

  private readonly prevPos = new Vector3();
  private readonly currPos = new Vector3();
  private readonly desired = new Vector3();
  private readonly tmp = new Vector3();
  private readonly wantVel = new Vector3();
  private readonly pose: PedPose = { phase: 0, speed01: 0, aiming: false, handsUp: false, fallen: 0, punch: 0 };
  private jumpHeld = false;
  private jumpBuffer = 0;
  private coyoteTimer = 0;
  private punchTimer = 0;
  private lastActualSpeed = 0;
  private readonly quat = new Quaternion();

  constructor(private readonly game: Game, spawn: V3, heading: number) {
    this.heading = heading;
    this.rig = buildPed('lucia');
    this.object3d = this.rig.root;
    this.object3d.name = 'player';
    game.actorsRoot.add(this.object3d);

    const physics = game.physics;
    this.body = physics.createKinematicBody({ x: spawn.x, y: spawn.y + CAPSULE_CENTER_Y, z: spawn.z });
    const desc = RAPIER.ColliderDesc.capsule(CAPSULE_HALF_HEIGHT, P.capsuleRadius).setMass(P.mass);
    this.collider = physics.addCollider(desc, this.body, this, {
      groups: Groups.PLAYER,
      filter: Groups.STATIC | Groups.VEHICLE | Groups.PED | Groups.PICKUP | Groups.TRIGGER,
      events: true,
      friction: 0,
    });
    this.controller = physics.world.createCharacterController(Config.physics.characterOffset);
    this.controller.setUp({ x: 0, y: 1, z: 0 });
    this.controller.enableAutostep(P.autostepHeight, P.autostepMinWidth, false);
    this.controller.enableSnapToGround(P.snapToGround);
    this.controller.setApplyImpulsesToDynamicBodies(true);
    this.controller.setCharacterMass(P.mass);
    this.controller.setMaxSlopeClimbAngle((50 * Math.PI) / 180);
    this.controller.setMinSlopeSlideAngle((55 * Math.PI) / 180);
    this.controller.setSlideEnabled(true);

    this.currPos.set(spawn.x, spawn.y, spawn.z);
    this.prevPos.copy(this.currPos);
    this.position.copy(this.currPos);
    this.cameraTarget = { position: this.position, quaternion: this.quat, velocity: this.velocity, kind: 'onFoot' };
    this.syncVisual(1);
  }

  // --- Simulation ------------------------------------------------------------

  fixedUpdate(dt: number, input: PlayerMoveInput): void {
    this.prevPos.copy(this.currPos);
    if (this.mounted) return;
    if (!this.isAlive) {
      // Real time: the WASTED card runs the clock at 0.25x and must line up with the respawn.
      const scale = this.game.time.scale;
      this.deathTimer -= scale > 0 ? dt / scale : dt;
      this.velocity.x = 0;
      this.velocity.z = 0;
      this.applyGravityOnly(dt);
      return;
    }
    this.sinceDamage += dt;
    if (this.sport) {
      this.currPos.copy(this.sportTarget);
      this.body.setNextKinematicTranslation({ x: this.currPos.x, y: this.currPos.y + CAPSULE_CENTER_Y, z: this.currPos.z });
      this.velocity.set(0, 0, 0);
      this.grounded = true;
      return;
    }
    // Health no longer regenerates automatically — player must buy and use medicine from the Hospital.

    const world = this.game.systems.has('world') ? this.game.world : undefined;
    const surfaceY = world ? world.waterLevelAt(this.currPos.x, this.currPos.z) : null;
    const waterDepth = surfaceY !== null ? surfaceY - this.currPos.y : -999;
    this.inWater = surfaceY !== null && waterDepth > 0.25;
    if (this.swimming) {
      if (surfaceY === null || waterDepth < 0.72) this.swimming = false;
    } else if (surfaceY !== null && waterDepth >= 0.95) {
      this.swimming = true;
      // Knocking the incoming fall speed down on contact keeps an ordinary
      // beach entry afloat. Diving remains a deliberate input.
      if (!input.dive) this.velocity.y = Math.max(this.velocity.y, -1.98);
    }
    this.submerged = surfaceY !== null && waterDepth >= 1.48;

    this.aiming = input.aiming && !this.swimming;
    const len = Math.hypot(input.x, input.y);
    const wantsSprint = input.sprint && !input.walk && len > 0.05 && (this.grounded || this.swimming);
    const canSprint = wantsSprint && !this.staminaExhausted && this.stamina > 0;
    if (canSprint) {
      const drain = this.swimming ? 0.18 : 0.22;
      this.stamina = Math.max(0, this.stamina - drain * dt);
      if (this.stamina <= 0) this.staminaExhausted = true;
    } else {
      const regenRate = len > 0.05 ? (this.swimming ? 0.12 : 0.14) : this.swimming ? 0.22 : 0.26;
      this.stamina = Math.min(1, this.stamina + regenRate * dt);
      if (this.stamina >= 0.22) this.staminaExhausted = false;
    }

    if (this.submerged) {
      const breathDrain = canSprint ? 0.085 : 0.055;
      this.breath = Math.max(0, this.breath - breathDrain * dt);
      if (this.breath <= 0) {
        this.drownDamageTimer += dt;
        if (this.drownDamageTimer >= 0.5) {
          this.drownDamageTimer -= 0.5;
          this.applyDamage({ amount: 6, type: 'drown' });
          if (!this.isAlive) return;
        }
      }
    } else {
      this.breath = Math.min(1, this.breath + 0.32 * dt);
      this.drownDamageTimer = 0;
    }

    const ix = len > 1 ? input.x / len : input.x;
    const iy = len > 1 ? input.y / len : input.y;
    const sinY = Math.sin(input.cameraYaw);
    const cosY = Math.cos(input.cameraYaw);
    // Camera yaw 0 looks toward -Z; "forward" is the camera's horizontal forward.
    const fwdX = -sinY;
    const fwdZ = -cosY;
    const rightX = cosY;
    const rightZ = -sinY;

    if (this.swimming && surfaceY !== null) {
      const board = (this.game.interiors?.life.journal.board ?? -1) >= 0 && !this.submerged;
      const maxSpeed = (canSprint ? 5.2 * this.stats.sprintMultiplier : 3.1) * (board ? 1.45 : 1);
      this.wantVel.set((fwdX * iy + rightX * ix) * maxSpeed, 0, (fwdZ * iy + rightZ * ix) * maxSpeed);
      const accel = len > 0.01 ? 9 : 6.5;
      this.tmp.set(this.wantVel.x - this.velocity.x, 0, this.wantVel.z - this.velocity.z);
      const dvLen = this.tmp.length();
      const maxDv = accel * dt;
      if (dvLen > maxDv) this.tmp.multiplyScalar(maxDv / dvLen);
      this.velocity.x += this.tmp.x;
      this.velocity.z += this.tmp.z;

      this.controller.disableSnapToGround();
      const floatFeetY = surfaceY - 1.24;
      let targetVy: number;
      if (input.dive) {
        targetVy = -2.4;
      } else if (input.jump) {
        targetVy = this.currPos.y >= floatFeetY - 0.18 ? 3.8 : 3.2;
      } else if (board) {
        targetVy = Math.max(-1.3, Math.min(1.3, (floatFeetY - this.currPos.y) * 7.2));
      } else if (this.currPos.y < floatFeetY - 0.15) {
        targetVy = Math.min(0.65, (floatFeetY - this.currPos.y) * 0.8);
      } else {
        targetVy = Math.max(-2.0, Math.min(2.0, (floatFeetY - this.currPos.y) * 5.0));
      }
      this.velocity.y += (targetVy - this.velocity.y) * Math.min(1, dt * 6);
      this.jumpBuffer = 0;
      this.coyoteTimer = 0;
      this.jumpHeld = input.jump;
      if (this.punchTimer > 0) this.punchTimer = Math.max(0, this.punchTimer - dt);

      this.moveBody(dt);

      let targetHeading = this.heading;
      if (len > 0.01) targetHeading = Math.atan2(this.wantVel.x, this.wantVel.z);
      this.heading = turnToward(this.heading, targetHeading, P.turnRateRadPerSec * 0.55 * dt);

      const horizontalSpeed = Math.hypot(this.velocity.x, this.velocity.z);
      this.moveSpeed01 = Math.min(1, horizontalSpeed / 5.2);
      this.pose.phase += dt * (4 + 5 * this.moveSpeed01);
      return;
    }

    const maxSpeed = input.walk ? P.walkSpeed : canSprint ? P.sprintSpeed * this.stats.sprintMultiplier : P.runSpeed;
    this.wantVel.set((fwdX * iy + rightX * ix) * maxSpeed, 0, (fwdZ * iy + rightZ * ix) * maxSpeed);

    const accel = len > 0.01 ? P.acceleration : P.deceleration;
    this.tmp.set(this.wantVel.x - this.velocity.x, 0, this.wantVel.z - this.velocity.z);
    const dvLen = this.tmp.length();
    const maxDv = accel * dt;
    if (dvLen > maxDv) this.tmp.multiplyScalar(maxDv / dvLen);
    this.velocity.x += this.tmp.x;
    this.velocity.z += this.tmp.z;

    if (input.jump && !this.jumpHeld) this.jumpBuffer = 0.14;
    else this.jumpBuffer = Math.max(0, this.jumpBuffer - dt);
    if (this.grounded) this.coyoteTimer = 0.12;
    else this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);

    if (this.jumpBuffer > 0 && this.coyoteTimer > 0) {
      this.velocity.y = P.jumpSpeed;
      this.stamina = Math.max(0, this.stamina - 0.12);
      if (this.stamina <= 0) this.staminaExhausted = true;
      this.grounded = false;
      this.jumpBuffer = 0;
      this.coyoteTimer = 0;
      this.controller.disableSnapToGround();
    } else if (this.grounded) {
      this.controller.enableSnapToGround(P.snapToGround);
      if (this.velocity.y < 0) this.velocity.y = 0;
    } else {
      if (this.velocity.y <= 0) this.controller.enableSnapToGround(P.snapToGround);
      this.velocity.y = Math.max(P.terminalFall, this.velocity.y + P.gravity * dt);
    }
    this.jumpHeld = input.jump;
    if (this.punchTimer > 0) this.punchTimer = Math.max(0, this.punchTimer - dt);

    this.moveBody(dt);

    // Facing: toward movement (or camera yaw while aiming), limited turn rate.
    let targetHeading = this.heading;
    // Camera yaw 0 looks toward -Z while rig heading 0 faces +Z, hence the π offset.
    if (this.aiming || this.rig.actor.firing) targetHeading = input.cameraYaw + Math.PI;
    else if (len > 0.01) targetHeading = Math.atan2(this.wantVel.x, this.wantVel.z);
    this.heading = turnToward(this.heading, targetHeading, P.turnRateRadPerSec * dt);

    const horizontalSpeed = Math.min(Math.hypot(this.velocity.x, this.velocity.z), this.lastActualSpeed + 0.8);
    const targetSpeed01 = Math.min(1, horizontalSpeed / P.sprintSpeed);
    this.moveSpeed01 += (targetSpeed01 - this.moveSpeed01) * Math.min(1, dt * 14);
    this.pose.phase += dt * (4 + 6 * this.moveSpeed01) * (horizontalSpeed > 0.2 ? 1 : 0);
  }

  triggerPunch(): void {
    this.punchTimer = 0.28;
    this.stamina = Math.max(0, this.stamina - 0.07);
    if (this.stamina <= 0) this.staminaExhausted = true;
  }

  private applyGravityOnly(dt: number): void {
    if (!this.grounded) this.velocity.y = Math.max(P.terminalFall, this.velocity.y + P.gravity * dt);
    else this.velocity.y = 0;
    this.moveBody(dt);
  }

  private moveBody(dt: number): void {
    const wasGrounded = this.grounded;
    this.desired.set(this.velocity.x * dt, wasGrounded && this.velocity.y <= 0 ? 0 : this.velocity.y * dt, this.velocity.z * dt);
    this.controller.computeColliderMovement(
      this.collider,
      this.desired,
      RAPIER.QueryFilterFlags.EXCLUDE_SENSORS,
      interactionGroups(Groups.PLAYER, Groups.STATIC | Groups.VEHICLE | Groups.PED),
    );
    const move = this.controller.computedMovement();
    const desH = Math.hypot(this.desired.x, this.desired.z);
    let moveX = move.x;
    let moveY = move.y;
    let moveZ = move.z;
    // Clear Rapier f32 phantom grazing stops on large flat ground cuboids/seams with a tiny +2 cm lift retry.
    if (wasGrounded && desH > 0.002 && Math.hypot(moveX, moveZ) < desH * 0.35) {
      this.desired.y = 0.02;
      this.controller.computeColliderMovement(
        this.collider,
        this.desired,
        RAPIER.QueryFilterFlags.EXCLUDE_SENSORS,
        interactionGroups(Groups.PLAYER, Groups.STATIC | Groups.VEHICLE | Groups.PED),
      );
      const liftRetry = this.controller.computedMovement();
      if (Math.hypot(liftRetry.x, liftRetry.z) > Math.hypot(moveX, moveZ)) {
        moveX = liftRetry.x;
        moveY = liftRetry.y;
        moveZ = liftRetry.z;
      }
    }
    if (desH > 0.002 && Math.hypot(moveX, moveZ) < desH * 0.25) {
      // Never let a dense NPC crowd on the sidewalk/road trap the player capsule.
      this.desired.y = wasGrounded ? 0.02 : this.desired.y;
      this.controller.computeColliderMovement(
        this.collider,
        this.desired,
        RAPIER.QueryFilterFlags.EXCLUDE_SENSORS,
        interactionGroups(Groups.PLAYER, Groups.STATIC | Groups.VEHICLE),
      );
      const retry = this.controller.computedMovement();
      if (Math.hypot(retry.x, retry.z) > Math.hypot(moveX, moveZ)) {
        moveX = retry.x;
        moveY = retry.y;
        moveZ = retry.z;
      }
    }
    this.lastActualSpeed = dt > 1e-4 ? Math.hypot(moveX, moveZ) / dt : 0;
    this.grounded = this.controller.computedGrounded();
    const t = this.body.translation();
    const nx = t.x + moveX;
    const ny = t.y + moveY;
    const nz = t.z + moveZ;
    this.body.setNextKinematicTranslation({ x: nx, y: ny, z: nz });
    this.currPos.set(nx, ny - CAPSULE_CENTER_Y, nz);
    if (this.grounded && this.velocity.y < 0) this.velocity.y = 0;
    // Hitting a ceiling while rising: kill vertical velocity so we do not "stick".
    if (this.velocity.y > 0 && moveY < this.desired.y * 0.5) this.velocity.y = 0;
  }

  // --- Visuals ---------------------------------------------------------------

  update(dt: number, alpha: number): void {
    this.syncVisual(alpha, dt);
  }

  private syncVisual(alpha: number, dt = 0): void {
    if (this.mounted) {
      const v = this.mounted.vehicle as IEnterable &
        Entity & {
          heading?: number;
          archetype?: { id: string; dims: { width: number }; seats: number };
          controls?: { steer: number };
          quaternion?: Quaternion;
        };
      this.position.copy(v.position);
      const heading = v.heading ?? this.heading;
      const isBike = (v.archetype?.dims.width ?? 2) < 1.1;
      const seatIdx = this.mounted.seat;
      const isPassenger = seatIdx % 2 === 1;
      const seatLocalX = isBike ? 0 : isPassenger ? -0.38 : 0.38;
      const seatLocalY = isBike ? 0.22 : 0.16;
      const seatLocalZ = isBike ? -0.12 : seatIdx >= 2 ? -0.75 : 0.08;
      const sinH = Math.sin(heading);
      const cosH = Math.cos(heading);
      this.object3d.visible = true;
      this.object3d.position.set(
        v.position.x + seatLocalX * cosH + seatLocalZ * sinH,
        v.position.y + seatLocalY,
        v.position.z - seatLocalX * sinH + seatLocalZ * cosH,
      );
      this.object3d.rotation.set(0, heading, 0);
      if (isBike && v.quaternion) {
        this.object3d.position.set(seatLocalX, seatLocalY, seatLocalZ).applyQuaternion(v.quaternion).add(v.position);
        this.object3d.quaternion.copy(v.quaternion);
      }
      this.heading = heading;
      this.quat.setFromAxisAngle(UP, heading);
      this.pose.speed01 = 0;
      this.pose.jumping = false;
      this.pose.aiming = false;
      this.pose.blocking = false;
      this.pose.punch = 0;
      this.pose.fallen = 0;
      this.pose.vehicleArchetype = v.archetype?.id;
      this.pose.driving = seatIdx === 0;
      this.pose.sitting = seatIdx !== 0;
      this.pose.swimming = false;
      this.pose.steer = seatIdx !== 0 ? 0 : (v.controls?.steer ?? 0);
      animatePed(this.rig, this.pose, dt);
      return;
    }
    this.pose.driving = false;
    this.greeting = Math.max(0, this.greeting - dt);
    this.dancing = Math.max(0, this.dancing - dt);
    this.pose.sitting = !!this.chair && this.isAlive;
    this.pose.steer = this.sport === 'drive' ? this.game.interiors?.life.boating.steer ?? 0 : 0;
    this.position.lerpVectors(this.prevPos, this.currPos, alpha);
    this.object3d.position.copy(this.boarding ?? this.position);
    this.object3d.rotation.set(0, this.heading, 0);
    this.pose.vehicleArchetype = undefined;
    if (this.chair && this.isAlive) {
      this.object3d.position.set(this.chair.x, this.chair.y, this.chair.z);
      this.object3d.rotation.y = this.chair.heading;
    }
    const boardId = this.swimming && !this.submerged && this.isAlive ? this.game.interiors?.life.journal.board ?? -1 : -1;
    if (this.boardId !== boardId) {
      this.board?.removeFromParent();
      this.boardId = boardId;
      this.board = boardId < 0 ? null : fixture('Longboard' + boardId)?.clone() ?? null;
      if (this.board) {
        this.board.rotation.x = Math.PI / 2;
        this.board.position.set(0, 1.247, -1.32);
        this.object3d.add(this.board);
      }
    }
    if (this.board) this.board.position.y = 1.247 + .021 * Math.sin(this.game.time.elapsed * 3);
    this.quat.setFromAxisAngle(UP, this.heading);
    this.pose.velocity = this.velocity;
    this.pose.speed01 = this.isAlive ? this.moveSpeed01 : 0;
    const free = this.isAlive && !this.swimming && this.moveSpeed01 < .043 && !this.aiming && !this.rig.actor.firing && this.punchTimer <= 0;
    this.pose.gesture = this.sport ?? (this.board && this.swimming ? 'paddle' : this.pose.sitting ? 'lounge'
      : free && this.dancing > 0 ? 'dance' : free && this.greeting > 0 ? 'welcome' : undefined);
    this.pose.swimming = this.swimming && this.isAlive;
    // Debounce airborne state with coyoteTimer so 1-frame road/curb contact blips never flash Jump_Loop.
    this.pose.jumping = !this.grounded && (this.coyoteTimer <= 0 || this.velocity.y > 0.6) && !this.swimming && this.isAlive;
    const isFists = !this.game.systems.has('weapons') || this.game.weapons?.current === 'fists';
    this.pose.blocking = this.aiming && isFists && this.isAlive && !this.swimming;
    this.pose.aiming = (this.aiming || this.rig.actor.firing) && !isFists && this.isAlive && !this.swimming;
    if (this.pose.aiming) {
      const dir = this.pose.aimDirection ??= new Vector3();
      this.game.viewCamera.getWorldDirection(dir);
    }
    this.pose.weaponId = this.isAlive && !this.swimming ? (this.game.weapons?.current ?? null) : null;
    this.pose.punch = this.isAlive && !this.swimming && this.punchTimer > 0 ? 1 - this.punchTimer / 0.28 : 0;
    this.pose.fallen = this.isAlive ? 0 : Math.min(1, (P.deathDuration - this.deathTimer) / 0.45);
    animatePed(this.rig, this.pose, dt);
  }

  // --- Damage / death --------------------------------------------------------

  applyDamage(info: DamageInfo): void {
    if (!this.isAlive || (this.mounted !== null && info.type === 'vehicle')) return;
    let amount = info.amount;
    if (this.pose.blocking && info.type === 'melee') {
      amount *= 0.3;
    }
    if (this.armor > 0 && info.type !== 'drown') {
      const absorbed = Math.min(this.armor, amount * P.armorAbsorb);
      this.armor -= absorbed;
      amount -= absorbed;
      if (this.armor <= 0 && this.spareArmor > 0 && amount < this.health) {
        this.armor = this.spareArmor;
        this.spareArmor = 0;
        this.game.ui?.notify('已穿上备用防弹衣');
        this.game.audio.play('pickup.armor');
      }
    }
    this.health -= amount;
    this.sinceDamage = 0;
    // Hurt/death/jump cues are played by the audio system (eventCues / footstepDriver) from these events.
    this.game.events.emit('player:damaged', { amount: info.amount, source: info.source ?? null });
    if (this.health <= 0) this.die();
  }

  private die(): void {
    this.health = 0;
    this.isAlive = false;
    this.deathTimer = P.deathDuration;
    this.velocity.set(0, this.velocity.y, 0);
    this.game.events.emit('player:died', { position: { x: this.position.x, y: this.position.y, z: this.position.z } });
  }

  /** Called by the system when the death timer expires. */
  respawn(position: V3, heading: number, reason: 'wasted' | 'busted'): void {
    this.health = P.maxHealth;
    this.armor = 0;
    this.spareArmor = 0;
    this.stamina = 1;
    this.staminaExhausted = false;
    this.breath = 1;
    this.inWater = false;
    this.swimming = false;
    this.submerged = false;
    this.drownDamageTimer = 0;
    this.isAlive = true;
    this.deathTimer = 0;
    this.sinceDamage = Infinity;
    this.teleport(position, heading);
    this.game.events.emit('player:respawned', { position: { x: position.x, y: position.y, z: position.z }, reason });
  }

  // --- Placement -------------------------------------------------------------

  teleport(position: V3, heading?: number): void {
    const center = { x: position.x, y: position.y + CAPSULE_CENTER_Y, z: position.z };
    this.body.setTranslation(center, true);
    this.body.setNextKinematicTranslation(center);
    // The character controller reads the collider's pose, which otherwise lags one step behind.
    this.game.physics.world.propagateModifiedBodyPositionsToColliders();
    this.currPos.set(position.x, position.y, position.z);
    this.prevPos.copy(this.currPos);
    this.velocity.set(0, 0, 0);
    this.grounded = false;
    if (heading !== undefined) this.heading = heading;
    this.syncVisual(1);
  }

  mount(vehicle: IEnterable & Entity, seat: number): void {
    if (this.mounted) return;
    this.pose.gesture = undefined;
    this.board?.removeFromParent();
    this.board = null;
    this.boardId = -1;
    this.boarding = null;
    this.mounted = { vehicle, seat };
    this.collider.setEnabled(false);
    this.object3d.visible = true;
    this.velocity.set(0, 0, 0);
    this.aiming = false;
    this.inWater = false;
    this.swimming = false;
    this.submerged = false;
    this.game.events.emit('player:mounted', { vehicle, seat });
  }

  dismount(position: V3): void {
    if (!this.mounted) return;
    this.mounted = null;
    this.pose.driving = false;
    this.pose.steer = 0;
    this.collider.setEnabled(true);
    this.object3d.visible = true;
    this.teleport(position);
    this.game.events.emit('player:dismounted', { position: { x: position.x, y: position.y, z: position.z } });
  }

  dispose(): void {
    this.rig.actor.dispose();
    this.game.actorsRoot.remove(this.object3d);
    this.game.physics.world.removeCharacterController(this.controller);
    this.game.physics.removeBody(this.body);
  }
}

function turnToward(current: number, target: number, maxDelta: number): number {
  let diff = target - current;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  if (Math.abs(diff) <= maxDelta) return target;
  return current + Math.sign(diff) * maxDelta;
}
