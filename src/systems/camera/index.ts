import { MathUtils, PerspectiveCamera, Vector3 } from 'three';
import { atLight, LIGHT_TOP } from '../../world/city/BeaconSite';
import { FLOATS } from '../../world/city/AirStation';
import { YACHT } from '../../world/city/Moorings';
import { Config } from '../../core/Config';
import type { CameraTarget, V3 } from '../../core/entities';
import type { Game } from '../../core/Game';
import { PRIORITY, type GameSystem, type SystemModule } from '../../core/System';
import { Groups, type RaycastHit } from '../../physics/Physics';
import { CinematicController } from './cinematic';

export type CameraMode = 'thirdPerson' | 'aim' | 'vehicle' | 'cinematic' | 'map';

const C = Config.camera;

/**
 * GTA V-style camera. Yaw 0 looks toward -Z; forward = (-sin yaw, 0, -cos yaw).
 * Pitch is positive when the camera is above the pivot looking down.
 */
export class CameraSystem implements GameSystem {
  readonly three: PerspectiveCamera;
  mode: CameraMode = 'thirdPerson';
  yaw = Math.PI;
  pitch = 0.18;
  target: CameraTarget | null = null;
  readonly cinematic: CinematicController;

  /** Smoothed camera state. */
  readonly position = new Vector3();
  readonly lookAt = new Vector3();
  fov = C.thirdPerson.fov;
  private currentDistance = C.thirdPerson.distance;
  private shakeStrength = 0;
  private shakeTime = 0;
  private shakeDuration = 0;
  private fovKickAmount = 0;
  private mouseIdle = 0;
  private aimBlend = 0;
  private tracking?: Vector3;
  private prevMode: CameraMode = 'thirdPerson';
  private initialised = false;

  private readonly pivot = new Vector3();
  private readonly desiredPos = new Vector3();
  private readonly desiredLook = new Vector3();
  private readonly dir = new Vector3();
  private readonly rayDir = new Vector3();
  private readonly shakeOffset = new Vector3();
  private readonly velDir = new Vector3();
  private readonly hit: RaycastHit = {
    entity: null,
    point: new Vector3(),
    normal: new Vector3(),
    toi: 0,
    collider: null as unknown as RaycastHit['collider'],
  };

  constructor(private readonly game: Game) {
    this.three = game.viewCamera;
    this.cinematic = new CinematicController(this);
  }

  init(): void {
    const player = this.game.systems.has('player') ? this.game.player : undefined;
    if (player) {
      this.setTarget(player.cameraTarget);
      this.yaw = player.heading + Math.PI;
    }
  }

  // --- Public API --------------------------------------------------------------

  setTarget(target: CameraTarget): void {
    this.target = target;
    if (target.kind === 'vehicle' && this.mode !== 'cinematic' && this.mode !== 'map') this.mode = 'vehicle';
    if (target.kind === 'onFoot' && this.mode === 'vehicle') this.mode = 'thirdPerson';
  }

  setMode(mode: CameraMode): void {
    if (mode === this.mode) return;
    if (mode === 'aim') {
      this.aimBlend = 0;
      this.fov = C.aim.fovStart;
    }
    if (this.mode !== 'cinematic') this.prevMode = this.mode;
    this.mode = mode;
  }

  /** Returns to the mode that was active before the last cinematic/map switch. */
  restoreMode(): void {
    this.mode = this.prevMode;
  }

  /** Set the orbit angles directly (autotests, cutscene hand-off). */
  setOrbit(yaw: number, pitch: number): void {
    this.yaw = yaw;
    this.mouseIdle = 0;
    this.pitch = MathUtils.clamp(pitch, C.pitchMin, C.pitchMax);
  }

  shake(strength: number, seconds: number): void {
    this.shakeStrength = Math.max(this.shakeStrength, strength);
    this.shakeDuration = Math.max(this.shakeDuration - this.shakeTime, seconds);
    this.shakeTime = 0;
  }

  fovKick(delta: number): void {
    this.fovKickAmount += delta;
  }

  /** Horizontal forward vector for the current yaw. */
  forward(out: Vector3): Vector3 {
    return out.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
  }

  right(out: Vector3): Vector3 {
    return out.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
  }

  /** Snap the smoothed state to the desired state (after teleports). */
  snap(): void {
    this.initialised = false;
  }

  // --- Update ------------------------------------------------------------------

  update(_dt: number): void {
    const dt = this.game.time.realDt;
    const input = this.game.input;
    if (this.mode !== 'cinematic' && this.mode !== 'map' && !input.isBlocked) {
      const dx = input.mouseDeltaX;
      const tilt = Number(input.isDown('PageDown')) - Number(input.isDown('PageUp'));
      const dy = input.mouseDeltaY + tilt * dt * 1.52 / C.mouseSensitivity;
      if (input.wasPressed('Home')) {
        this.pitch = .15;
        this.mouseIdle = 0;
      } else if (dx !== 0 || dy !== 0) {
        this.yaw -= dx * C.mouseSensitivity;
        this.pitch = MathUtils.clamp(this.pitch + dy * C.mouseSensitivity, C.pitchMin, C.pitchMax);
        this.mouseIdle = 0;
      } else {
        this.mouseIdle += dt;
      }
    }

    const flight = this.game.interiors?.life.flight;
    if (input.isDown('KeyY') && !input.isBlocked && !this.game.state.interior && this.target
      && (this.mode === 'thirdPerson' || this.mode === 'vehicle')) {
      if (!this.tracking && flight?.traffic) {
        this.pivot.copy(this.target.position);
        this.pivot.y += this.mode === 'vehicle' ? 2.5 : 1.55;
        this.tracking = flight.traffic.nearest(this.pivot);
      }
      if (this.tracking) {
        this.rayDir.copy(this.tracking).sub(this.target.position);
        const { x, y, z } = this.rayDir;
        const horizontal = Math.hypot(x,z);
        // Avoid flipping the orbit over the player's head as a flight
        // crosses the zenith. The actual sightline still tracks the aircraft.
        const yaw = lerpAngle(this.yaw, Math.atan2(-x,-z), 1 - Math.exp(-(horizontal < 9 ? 3 : 14)*dt));
        this.setOrbit(yaw, -Math.atan2(y - 1.4, horizontal));
      }
    } else this.tracking = undefined;
    let stiffness = C.thirdPerson.stiffness;
    let targetFov = C.thirdPerson.fov;
    const viewfinder = this.game.interiors?.life.finder;
    const volley = this.game.interiors?.life.volley;
    const billiards = this.game.interiors?.life.billiards;
    const kitchen = this.game.interiors?.life.kitchen;
    const training = this.game.interiors?.life.treadmill;
    const boating = this.game.interiors?.life.boating;
    const watch = this.game.interiors?.life.watch;
    if (flight?.active && this.mode !== 'cinematic') {
      targetFov = flight.frame(this.desiredPos, this.desiredLook);
      this.initialised = false;
    } else if (watch?.active && this.mode !== 'cinematic') {
      targetFov = watch.frame(this.desiredPos,this.desiredLook);
      this.initialised = false;
    } else if (boating?.active && this.mode !== 'cinematic') {
      targetFov = boating.frame(this.desiredPos, this.desiredLook);
      this.initialised = false;
    } else if (billiards?.run && this.mode !== 'cinematic') {
      targetFov = billiards.frame(this.desiredPos,this.desiredLook);
      this.initialised = false;
    } else if (kitchen?.active && this.mode !== 'cinematic') {
      targetFov = kitchen.frame(this.desiredPos, this.desiredLook);
      this.initialised = false;
    } else if (training?.active && this.mode !== 'cinematic') {
      targetFov = training.frame(this.desiredPos, this.desiredLook);
      this.initialised = false;
    } else if (volley?.active && this.mode !== 'cinematic') {
      targetFov = volley.frame(this.desiredPos, this.desiredLook);
      this.initialised = false;
    } else if (viewfinder?.active && this.mode !== 'cinematic') {
      targetFov = viewfinder.frame(this.desiredPos, this.desiredLook);
      // Keep the camera perfectly in phase with an ascending or descending cabin.
      this.initialised = false;
    } else switch (this.mode) {
      case 'thirdPerson':
        this.computeThirdPerson(C.thirdPerson.distance, 0, C.pivotHeight, 0.3);
        break;
      case 'aim': {
        this.aimBlend = Math.min(1, this.aimBlend + dt / 0.25);
        this.computeThirdPerson(C.aim.distance, Math.min(C.aim.offsetX, .51 * this.three.aspect), C.aim.height, 0);
        stiffness = C.aim.stiffness;
        targetFov = MathUtils.lerp(C.aim.fovStart, C.aim.fovEnd, this.aimBlend);
        break;
      }
      case 'vehicle':
        targetFov = this.computeVehicle(dt);
        stiffness = C.vehicle.stiffness;
        break;
      case 'cinematic':
        this.cinematic.update(dt, this.desiredPos, this.desiredLook);
        targetFov = this.cinematic.fov;
        stiffness = 1e6;
        break;
      case 'map':
        this.computeMap();
        stiffness = 1e6;
        break;
    }

    if (this.tracking) {
      this.rayDir.copy(this.tracking).sub(this.desiredPos);
      const distance = Math.max(1, this.rayDir.length());
      // Maintain a useful apparent wingspan from both the promenade and the far shore.
      const halfFrame = 26 / Math.min(1, this.three.aspect);
      targetFov = MathUtils.clamp(MathUtils.radToDeg(2*Math.atan(halfFrame / distance)), 11, 49);
      this.desiredLook.copy(this.desiredPos).addScaledVector(this.rayDir, 6 / distance);
      stiffness = 18;
    }

    if (!this.initialised) {
      this.position.copy(this.desiredPos);
      this.lookAt.copy(this.desiredLook);
      this.fov = targetFov;
      this.initialised = true;
    } else {
      const k = 1 - Math.exp(-stiffness * dt);
      const kLook = 1 - Math.exp(-(this.tracking ? 21 : C.thirdPerson.lookStiffness) * dt);
      this.position.lerp(this.desiredPos, k);
      this.lookAt.lerp(this.desiredLook, kLook);
      this.fov += (targetFov - this.fov) * (1 - Math.exp(-8 * dt));
    }

    // Decay kicks and shake.
    this.fovKickAmount *= Math.exp(-6 * dt);
    if (this.shakeDuration > 0) {
      this.shakeTime += dt;
      const t = this.shakeTime / this.shakeDuration;
      if (t >= 1) {
        this.shakeDuration = 0;
        this.shakeStrength = 0;
        this.shakeOffset.set(0, 0, 0);
      } else {
        const env = this.shakeStrength * (1 - t) * (1 - t);
        const w = this.game.time.realElapsed * C.shakeFrequency;
        this.shakeOffset.set(Math.sin(w * 1.1) * env, Math.sin(w * 1.7 + 1.3) * env, Math.sin(w * 0.9 + 2.1) * env * 0.5);
      }
    }

    const cam = this.three;
    cam.position.copy(this.position).add(this.shakeOffset);
    cam.lookAt(this.lookAt);
    if (flight?.active && this.mode !== 'cinematic' && flight.bankView) cam.rotateZ(flight.bankView);
    const fov = this.fov + this.fovKickAmount;
    if (Math.abs(cam.fov - fov) > 0.01) {
      cam.fov = fov;
      cam.updateProjectionMatrix();
    }
    const t = this.target;
    this.game.audio.setListener(cam.position, cam.quaternion, t ? t.velocity : ZERO);
  }

  private computeThirdPerson(distance: number, offsetX: number, pivotHeight: number, heightAbovePivot: number): void {
    const t = this.target;
    if (!t) {
      this.desiredPos.set(0, 3, 8);
      this.desiredLook.set(0, 1, 0);
      return;
    }
    // On foot and in water, the stick is relative to the camera. Following
    // the old velocity here feeds yaw back into the controls during a turn.
    const stair = this.mode === 'thirdPerson' && atLight(t.position,5.69) && t.position.y < LIGHT_TOP-.34;
    const underWing = this.mode === 'thirdPerson' && Math.abs(t.position.x - FLOATS.x) < 2.47
      && Math.abs(t.position.z - FLOATS.z) < 6.9 && t.position.y < 1.52;
    const onDeck = Math.abs(t.position.z - YACHT.z) < 3.36 && Math.abs(t.position.x - YACHT.x) < 9.1 && t.position.y < 2.9;
    const chair = this.mode === 'thirdPerson' && this.game.systems.has('player') ? this.game.player.entity.chair : null;
    if (chair) {
      this.pivot.set(chair.x, chair.y + 1.249, chair.z);
      distance = 3.2;
    } else {
      const indoor = this.mode === 'thirdPerson' && (this.game.state.interior || onDeck);
      if (onDeck) distance = Math.min(distance, 3.22);
      if (underWing) { distance = Math.min(distance, 2.72); pivotHeight = 1.04; offsetX = .79 * MathUtils.clamp(this.three.aspect, .4, 1); }
      if (stair) distance = Math.min(distance, 2.33);
      const washroom = indoor && this.game.interiors?.life.visit?.home?.inBath();
      if (washroom) distance = Math.min(distance, 2.473);
      this.pivot.set(t.position.x, t.position.y + (stair ? 1.39 : washroom ? 1.319 : indoor ? 1.08 : pivotHeight), t.position.z);
    }
    if (!chair && this.mode === 'thirdPerson' && (this.game.state.interior || onDeck)) {
      // A fixed offset puts the actor beyond the left edge of a portrait viewport.
      offsetX = (onDeck ? .37 : .562) * MathUtils.smoothstep(this.three.aspect, .46, 1.4);
    }
    // Keep the muzzle to the right of the silhouette even when hip firing.
    // The normal camera spring handles the transition on equip / holster.
    const armed = this.mode === 'thirdPerson' && t.kind === 'onFoot' && this.game.systems.has('player')
      && this.game.player.entity.rig.actor.armed;
    if (armed) {
      const shoulder = this.game.state.interior || onDeck || stair ? .61 : .87;
      offsetX = Math.max(offsetX, shoulder * MathUtils.clamp(this.three.aspect, .43, 1));
    }
    // Swing clear of the silhouette before the ground shortens the orbit.
    const sky = MathUtils.smoothstep(-this.pitch, .025, .56);
    offsetX = MathUtils.lerp(offsetX, this.mode === 'aim' ? .73 : .98 + .79 * MathUtils.smoothstep(-this.pitch, .94, 1.48), sky);
    if (this.tracking) offsetX = Math.max(1.31, offsetX);
    if (offsetX !== 0) {
      this.right(this.dir);
      // Do not shift the pivot through a nearby wall or parked vehicle.
      if (armed || this.tracking || sky > 0 || this.mode === 'aim') offsetX = Math.min(offsetX, this.collisionDistance(offsetX, 0));
      this.pivot.addScaledVector(this.dir, offsetX);
    }
    const cp = Math.cos(this.pitch);
    this.dir.set(Math.sin(this.yaw) * cp, Math.sin(this.pitch), Math.cos(this.yaw) * cp);
    const clearance = Math.max(.32, this.pivot.y - t.position.y - .48);
    const allowed = this.collisionDistance(this.dir.y < 0 ? Math.min(distance, clearance / -this.dir.y) : distance, .15);
    this.currentDistance = !this.initialised || allowed < this.currentDistance ? allowed : this.currentDistance + (allowed - this.currentDistance) * Math.min(1, this.game.time.realDt * 4);
    this.desiredPos.copy(this.pivot).addScaledVector(this.dir, this.currentDistance);
    this.desiredPos.y += heightAbovePivot * (this.currentDistance / distance) * (1 - sky);
    if (onDeck) this.desiredPos.y = Math.min(2.57, this.desiredPos.y);
    if (underWing) this.desiredPos.y = Math.min(2.013, this.desiredPos.y);
    // Keep the camera cleanly below interior ceilings so tilting steeply down never pokes into the sky.
    if (this.game.state.interior) {
      const maxIndoorY = t.position.y + 2.65;
      if (this.desiredPos.y > maxIndoorY) this.desiredPos.y = maxIndoorY;
    }
    // Look slightly ahead of the character so it sits left of center like GTA.
    this.forward(this.rayDir);
    this.desiredLook.copy(this.pivot).addScaledVector(this.rayDir, chair ? .12 : this.game.state.interior ? .7 : 1.5);
    if (chair) this.desiredLook.y -= .431;
    this.lookSkyward(sky, distance);
  }

  /** Once the boom hits the floor, tilt the sightline independently of its length. */
  private lookSkyward(blend: number, distance: number): void {
    if (!blend) return;
    this.rayDir.copy(this.desiredPos).addScaledVector(this.dir, -distance);
    this.desiredLook.lerp(this.rayDir, blend);
  }

  private computeVehicle(dt: number): number {
    const t = this.target;
    if (!t) return C.vehicle.fovLow;
    const size = t.size ?? 4.5;
    const distance = MathUtils.clamp(C.vehicle.minDistance + (size - 4) * 0.6, C.vehicle.minDistance, C.vehicle.maxDistance);
    const speed = Math.hypot(t.velocity.x, t.velocity.z);
    // Auto-center behind the direction of travel once the mouse has been idle.
    if (this.mouseIdle > C.vehicle.autoCenterDelay && speed > 1.5) {
      this.velDir.set(t.velocity.x, 0, t.velocity.z).normalize();
      const targetYaw = Math.atan2(-this.velDir.x, -this.velDir.z);
      this.yaw = lerpAngle(this.yaw, targetYaw, 1 - Math.exp(-C.vehicle.autoCenterRate * dt));
      this.pitch += (0.15 - this.pitch) * (1 - Math.exp(-2 * dt));
    }
    this.pivot.set(t.position.x, t.position.y + 1.0, t.position.z);
    const cp = Math.cos(this.pitch);
    this.dir.set(Math.sin(this.yaw) * cp, Math.sin(this.pitch), Math.cos(this.yaw) * cp);
    // Lift the eye above the roof as we look up, even in a stationary car.
    const sky = this.tracking ? 1 : MathUtils.smoothstep(-this.pitch, .018, .68);
    const rise = sky * MathUtils.clamp(size * .36, 1.48, 2.88);
    if (rise > 0) {
      this.rayDir.copy(this.dir);
      this.dir.set(0, 1, 0);
      this.pivot.y += this.collisionDistance(rise, 0);
      this.dir.copy(this.rayDir);
    }
    const allowed = this.collisionDistance(distance * (1 - sky), 0);
    this.currentDistance = !this.initialised || allowed < this.currentDistance ? allowed : this.currentDistance + (allowed - this.currentDistance) * Math.min(1, dt * 4);
    this.desiredPos.copy(this.pivot).addScaledVector(this.dir, this.currentDistance);
    this.desiredPos.y += (C.vehicle.height - 1.0) * (this.currentDistance / distance);
    this.desiredLook.copy(this.pivot);
    this.lookSkyward(sky, distance);
    return MathUtils.lerp(C.vehicle.fovLow, C.vehicle.fovHigh, MathUtils.clamp(speed / C.vehicle.fovSpeedMs, 0, 1));
  }

  private computeMap(): void {
    const t = this.target;
    const x = t ? t.position.x : 0;
    const z = t ? t.position.z : 0;
    this.desiredPos.set(x, C.map.height, z + 0.01);
    this.desiredLook.set(x, 0, z);
  }

  /** Raycast from the pivot along the camera offset; returns the max safe distance. */
  private collisionDistance(distance: number, minimum = .5): number {
    const player = this.game.systems.has('player') ? this.game.player.entity : undefined;
    // While driving, the player's own car must not push the camera in.
    const exclude = player?.mounted ? player.mounted.vehicle : player;
    const hit = this.game.physics.raycastInto(this.hit, this.pivot, this.dir, distance + C.collisionRadius, {
      groups: Groups.STATIC | Groups.VEHICLE,
      exclude,
    });
    if (!hit) return distance;
    return Math.max(minimum, hit.toi - C.collisionRadius);
  }

  debugActions = {
    setOrbit: (yaw: unknown, pitch: unknown): void => this.setOrbit(Number(yaw), Number(pitch)),
    setMode: (mode: unknown): void => this.setMode(String(mode) as CameraMode),
    shake: (strength: unknown, seconds: unknown): void => this.shake(Number(strength), Number(seconds)),
    moveTo: (x: unknown, y: unknown, z: unknown, lx: unknown, ly: unknown, lz: unknown, seconds: unknown): Promise<void> =>
      this.cinematic.moveTo(v3(x, y, z), v3(lx, ly, lz), Number(seconds ?? 0)),
    orbit: (cx: unknown, cz: unknown, radius: unknown, height: unknown, speed: unknown): void =>
      this.cinematic.orbit({ x: Number(cx), y: 0, z: Number(cz) }, Number(radius), Number(height), Number(speed)),
    restore: (): void => this.restoreMode(),
    state: (): Record<string, unknown> => ({ mode: this.mode, yaw: this.yaw, pitch: this.pitch, fov: this.fov, position: this.position.toArray() }),
  };
}

const ZERO = new Vector3();

function v3(x: unknown, y: unknown, z: unknown): V3 {
  return { x: Number(x), y: Number(y), z: Number(z) };
}

function lerpAngle(a: number, b: number, t: number): number {
  let diff = b - a;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

const module: SystemModule = {
  id: 'camera',
  priority: PRIORITY.camera,
  create: (game) => new CameraSystem(game),
};

export default module;
