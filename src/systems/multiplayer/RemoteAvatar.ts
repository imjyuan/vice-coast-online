import {
  CanvasTexture,
  Group,
  Mesh,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  Vector3,
} from 'three';
import type { V3 } from '../../core/entities';
import type { Object3D } from 'three';
import { isVehicleArchetypeId, scooterLean, VEHICLES } from '../../data/vehicles';
import { DisplayCar } from '../../gfx/MotorWorks';
import { Aircraft } from '../../gfx/Aircraft';
import { Runabout } from '../../gfx/Runabout';
import { fixture } from '../../gfx/Atelier';
import { CastActor, type CastMotion } from '../../gfx/CastActor';
import type { CastKey } from '../../gfx/ModelAssets';
import type { PlayerNetState } from './protocol';

const REMOTE_MODELS: readonly CastKey[] = [
  'mira', 'kai', 'ines', 'vega', 'theo', 'reef', 'sol', 'luz', 'nika', 'ben', 'axel', 'omar',
];

/**
 * Renders one remote online player with skeletal animations, shared Blender vehicle chassis,
 * smooth position/yaw dead-reckoning, and a crisp floating nametag + health + badge sprite.
 */
export class RemoteAvatar {
  readonly id: string;
  readonly root = new Group();
  readonly charPivot = new Group();
  readonly pos = new Vector3();
  private readonly targetPos = new Vector3();
  private heading = 0;
  private targetHeading = 0;

  private actor: CastActor;
  private readonly aimDirection = new Vector3();
  private readonly travel = new Vector3();
  private shotWeapon?: string;

  private car?: DisplayCar;
  private launch?: Runabout;
  private aircraft?: Aircraft;
  private flightTime = 0;
  private board?: Mesh;
  private boardId = -1;

  private readonly tagCanvas: HTMLCanvasElement;
  private readonly tagCtx: CanvasRenderingContext2D;
  private readonly tagTex: CanvasTexture;
  private readonly tagSprite: Sprite;
  private lastTagKey = '';

  state: PlayerNetState;

  constructor(initial: PlayerNetState, slotIndex: number, parent: Group) {
    this.id = initial.id;
    this.state = { ...initial };
    this.pos.set(initial.x, initial.y, initial.z);
    this.targetPos.copy(this.pos);
    this.heading = initial.heading;
    this.targetHeading = initial.heading;

    this.root.name = `remote_player_${initial.id}`;
    this.root.position.copy(this.pos);
    this.root.add(this.charPivot);

    this.actor = new CastActor(initial.actor === 'mira' || initial.actor === 'kai'
      ? initial.actor : REMOTE_MODELS[slotIndex % REMOTE_MODELS.length]);
    this.charPivot.add(this.actor.root);

    // Floating nametag + health bar + crown/bounty badge
    this.tagCanvas = document.createElement('canvas');
    this.tagCanvas.width = 256;
    this.tagCanvas.height = 76;
    this.tagCtx = this.tagCanvas.getContext('2d')!;
    this.tagTex = new CanvasTexture(this.tagCanvas);
    this.tagTex.colorSpace = SRGBColorSpace;
    this.tagSprite = new Sprite(new SpriteMaterial({ map: this.tagTex, transparent: true, depthTest: false }));
    this.tagSprite.scale.set(1.9, 0.56, 1);
    this.tagSprite.position.set(0, 2.15, 0);
    this.tagSprite.renderOrder = 20;
    this.root.add(this.tagSprite);

    this.redrawTag('');
    parent.add(this.root);
  }

  private ensureVehicleMesh(arch: string, colorHex: number, dt: number): void {
    const id = isVehicleArchetypeId(arch) ? arch : 'sedan';
    if (!this.car || this.car.id !== id) {
      this.car?.dispose();
      this.car = new DisplayCar(id);
      this.root.add(this.car.root);
    }
    this.car.paint.color.setHex(colorHex);
    this.car.root.visible = true;
    const velocity = this.state.forwardSpeed ?? 15 * this.state.speed01;
    this.car.root.rotation.z = id === 'scooter' ? scooterLean(this.state.steer, velocity) : 0;
    this.car.roll(dt * velocity / VEHICLES[id].dims.wheelRadius, this.state.steer);
  }

  applyNetState(next: PlayerNetState): void {
    if (next.interior !== this.state.interior) this.pos.set(next.x, next.y, next.z);
    this.state = { ...next };
    this.targetPos.set(next.x, next.y, next.z);
    this.targetHeading = next.heading;
  }

  fire(id: string, direction: V3): Object3D | undefined {
    const s = this.state;
    if (!s.alive || s.driving || s.swimming || s.emote || s.aircraft) return;
    // A trigger message can arrive before the next 20 Hz inventory snapshot.
    this.shotWeapon = id;
    return this.actor.fire(id, direction);
  }

  update(dt: number, badge: string): void {
    // Smooth interpolation (teleport snap if far away)
    if (this.pos.distanceToSquared(this.targetPos) > 100) {
      this.pos.copy(this.targetPos);
    } else {
      this.pos.lerp(this.targetPos, Math.min(1, dt * 14));
    }
    let diff = this.targetHeading - this.heading;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.heading += diff * Math.min(1, dt * 14);

    this.travel.subVectors(this.targetPos, this.pos);
    this.root.position.copy(this.pos);
    this.root.rotation.y = this.heading;

    const s = this.state;
    if ((s.actor === 'mira' || s.actor === 'kai') && s.actor !== this.actor.key) {
      this.actor.dispose();
      this.actor = new CastActor(s.actor);
      this.charPivot.add(this.actor.root);
    }
    this.actor.dress(s.outfit && [1, 2, 3, 4].includes(s.outfit) ? s.outfit : 0);
    this.charPivot.rotation.z = 0;
    if (s.driving && s.vehicleArchetype) {
      this.ensureVehicleMesh(s.vehicleArchetype, s.vehicleColor, dt);
      const isBike = s.vehicleArchetype === 'bike' || s.vehicleArchetype === 'scooter';
      const seat = s.seat ?? 0;
      this.charPivot.position.set(isBike ? 0 : seat % 2 ? -.38 : .38, isBike ? .22 : .16, isBike ? -.12 : seat >= 2 ? -.75 : .08);
      if (isBike && this.car) {
        this.charPivot.position.applyQuaternion(this.car.root.quaternion);
        this.charPivot.rotation.z = this.car.root.rotation.z;
      }
      this.tagSprite.position.y = 2.45;
    } else {
      if (this.car) this.car.root.visible = false;
      this.charPivot.position.set(0, 0, 0);
      this.tagSprite.position.y = 2.15;
    }

    const flying = s.alive && !s.driving && !s.swimming && !s.interior ? s.aircraft : undefined;
    this.charPivot.visible = !flying;
    if (this.aircraft && this.aircraft.type !== flying) {
      this.aircraft.dispose();
      this.aircraft = undefined;
    }
    if (flying) {
      if (!this.aircraft) {
        this.aircraft = new Aircraft(flying);
        this.root.add(this.aircraft.root);
      }
      this.aircraft.root.rotation.set(-(s.nose ?? 0), 0, s.bank ?? 0, 'YXZ');
      this.flightTime += dt;
      this.aircraft.animate(this.flightTime, dt, flying === 'helicopter' ? 1 : .48 + s.speed01 * .5);
      this.tagSprite.position.y = 4.55;
    }
    const helm = !flying && !s.driving && s.alive && s.emote === 'helm';
    if (helm && !this.launch) {
      this.launch = new Runabout();
      this.root.add(this.launch.root);
    }
    if (this.launch) this.launch.root.visible = helm;
    const skin = s.swimming && s.alive && !s.driving && s.emote?.match(/^board[012]$/) ? Number(s.emote[5]) : -1;
    if (this.boardId !== skin) {
      this.board?.removeFromParent();
      this.boardId = skin;
      this.board = skin >= 0 ? fixture('Longboard' + skin)?.clone() : undefined;
      if (this.board) {
        this.board.rotation.x = Math.PI / 2;
        this.board.position.set(0, 1.247, -1.32);
        this.root.add(this.board);
      }
    }
    let motion: CastMotion = 'idle';
    if (s.driving) motion = s.vehicleArchetype === 'scooter' ? 'ride' : s.seat ? 'sit' : 'drive';
    else if (s.alive) {
      if (s.emote === 'welcome' || s.emote === 'lounge' || s.emote === 'dance' || s.emote === 'pass') motion = s.emote;
      else if (helm) motion = 'drive';
      else if (this.board) motion = 'paddle';
      else if (s.swimming) motion = s.speed01 >= 0.15 ? 'swimFwd' : 'swimIdle';
      else if (s.jumping) motion = 'jump';
      else if (s.speed01 >= 0.6) motion = 'run';
      else if (s.speed01 >= 0.08) motion = 'walk';
    }
    const fallen = !s.alive && !s.driving;
    this.charPivot.rotation.x = fallen ? -Math.PI / 2 : 0;
    if (fallen) this.charPivot.position.y = 0.15;
    this.actor.fitSeat(s.driving ? s.vehicleArchetype ?? undefined : undefined);
    if (!this.actor.firing || s.weaponId === this.shotWeapon) this.shotWeapon = undefined;
    const weapon = this.shotWeapon ?? s.weaponId;
    const armed = s.alive && !s.emote && !s.driving && !s.swimming && weapon !== 'fists';
    this.actor.hold(armed ? weapon : null);
    const aiming = armed && typeof s.aimPitch === 'number' && Number.isFinite(s.aimPitch);
    if (aiming) {
      const pitch = s.aimPitch ?? 0;
      this.aimDirection.set(Math.sin(this.heading) * Math.cos(pitch), Math.sin(pitch), Math.cos(this.heading) * Math.cos(pitch));
      if (motion === 'idle') motion = 'aim';
    }
    this.actor.play(motion, aiming, aiming ? this.aimDirection : undefined, this.travel);
    this.actor.update(dt);

    this.redrawTag(badge);
  }

  private redrawTag(badge: string): void {
    const s = this.state;
    const hp = Math.max(0, Math.min(100, Math.round(s.health)));
    const key = `${s.name}|${hp}|${s.bounty}|${badge}|${s.color}`;
    if (key === this.lastTagKey) return;
    this.lastTagKey = key;

    const ctx = this.tagCtx;
    ctx.clearRect(0, 0, 256, 76);

    // Pill background
    ctx.fillStyle = 'rgba(10, 14, 22, 0.72)';
    ctx.beginPath();
    ctx.roundRect(16, 8, 224, 58, 12);
    ctx.fill();
    ctx.strokeStyle = s.bounty > 0 ? '#ff4444' : s.color || '#35e6ff';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Name + badge
    const label = badge ? `${badge} ${s.name}` : s.bounty > 0 ? `💀 ${s.name} ($${s.bounty})` : s.name;
    ctx.font = 'bold 21px "Segoe UI", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(label.slice(0, 18), 128, 29);

    // Health bar
    ctx.fillStyle = 'rgba(255, 255, 255, 0.18)';
    ctx.fillRect(36, 48, 184, 8);
    ctx.fillStyle = hp > 50 ? '#4ee06a' : hp > 25 ? '#ffd23f' : '#ff3b3b';
    ctx.fillRect(36, 48, (184 * hp) / 100, 8);

    this.tagTex.needsUpdate = true;
  }

  dispose(): void {
    this.actor.dispose();
    this.root.parent?.remove(this.root);
    this.launch?.dispose();
    this.tagTex.dispose();
    (this.tagSprite.material as SpriteMaterial).dispose();
    this.aircraft?.dispose();
    this.car?.dispose();
  }
}
