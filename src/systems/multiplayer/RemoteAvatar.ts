import {
  BoxGeometry,
  CanvasTexture,
  Group,
  Mesh,
  MeshStandardMaterial,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  Vector3,
} from 'three';
import { CastActor, type CastMotion } from '../../gfx/CastActor';
import type { CastKey } from '../../gfx/ModelAssets';
import type { PlayerNetState } from './protocol';

const REMOTE_MODELS: readonly CastKey[] = [
  'mira', 'kai', 'ines', 'vega', 'theo', 'reef', 'sol', 'luz', 'nika', 'ben', 'axel', 'omar',
];

/**
 * Renders one remote online player with skeletal animations, optional simplified vehicle chassis,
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

  private readonly actor: CastActor;

  private vehicleGroup: Group | null = null;
  private vehiclePaintMat: MeshStandardMaterial | null = null;
  private currentVehArch: string | null = null;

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

    this.actor = new CastActor(REMOTE_MODELS[slotIndex % REMOTE_MODELS.length]);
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

  private ensureVehicleMesh(arch: string, colorHex: number): void {
    if (!this.vehicleGroup) {
      const g = new Group();
      const paint = new MeshStandardMaterial({ color: colorHex, roughness: 0.32, metalness: 0.45 });
      this.vehiclePaintMat = paint;
      const glass = new MeshStandardMaterial({ color: 0x182532, roughness: 0.15, metalness: 0.8 });
      const dark = new MeshStandardMaterial({ color: 0x161618, roughness: 0.85 });

      const chassis = new Mesh(new BoxGeometry(1.9, 0.68, 4.2), paint);
      chassis.position.set(0, 0.56, 0);
      chassis.castShadow = true;
      const cabin = new Mesh(new BoxGeometry(1.64, 0.52, 2.0), glass);
      cabin.position.set(0, 1.12, -0.15);
      cabin.castShadow = true;
      const roof = new Mesh(new BoxGeometry(1.58, 0.08, 1.85), paint);
      roof.position.set(0, 1.39, -0.15);

      g.add(chassis, cabin, roof);
      for (const [wx, wz] of [
        [-0.92, 1.3],
        [0.92, 1.3],
        [-0.92, -1.3],
        [0.92, -1.3],
      ]) {
        const wheel = new Mesh(new BoxGeometry(0.24, 0.62, 0.62), dark);
        wheel.position.set(wx, 0.31, wz);
        g.add(wheel);
      }
      this.vehicleGroup = g;
      this.root.add(g);
    }
    if (this.currentVehArch !== arch) {
      this.currentVehArch = arch;
      const isBike = arch === 'bike' || arch === 'scooter';
      this.vehicleGroup.scale.set(isBike ? 0.38 : 1, isBike ? 0.62 : 1, isBike ? 0.55 : 1);
    }
    this.vehiclePaintMat?.color.setHex(colorHex || 0x35e6ff);
    this.vehicleGroup.visible = true;
  }

  applyNetState(next: PlayerNetState): void {
    this.state = { ...next };
    this.targetPos.set(next.x, next.y, next.z);
    this.targetHeading = next.heading;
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

    this.root.position.copy(this.pos);
    this.root.rotation.y = this.heading;

    const s = this.state;
    if (s.driving && s.vehicleArchetype) {
      this.ensureVehicleMesh(s.vehicleArchetype, s.vehicleColor);
      const isBike = s.vehicleArchetype === 'bike' || s.vehicleArchetype === 'scooter';
      this.charPivot.position.set(isBike ? 0 : 0.38, isBike ? 0.22 : 0.16, isBike ? -0.12 : 0.08);
      this.tagSprite.position.y = 2.45;
    } else {
      if (this.vehicleGroup) this.vehicleGroup.visible = false;
      this.charPivot.position.set(0, 0, 0);
      this.tagSprite.position.y = 2.15;
    }

    let motion: CastMotion = 'idle';
    if (s.driving) motion = 'drive';
    else if (s.alive) {
      if (s.swimming) motion = s.speed01 >= 0.15 ? 'swimFwd' : 'swimIdle';
      else if (s.jumping) motion = 'jump';
      else if (s.speed01 >= 0.6) motion = 'run';
      else if (s.speed01 >= 0.08) motion = 'walk';
    }
    const fallen = !s.alive && !s.driving;
    this.charPivot.rotation.x = fallen ? -Math.PI / 2 : 0;
    if (fallen) this.charPivot.position.y = 0.15;
    this.actor.fitSeat(s.driving ? s.vehicleArchetype ?? undefined : undefined);
    this.actor.hold(s.alive && !s.driving && !s.swimming ? s.weaponId : null);
    this.actor.play(motion);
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
    this.tagTex.dispose();
    (this.tagSprite.material as SpriteMaterial).dispose();
    this.vehiclePaintMat?.dispose();
  }
}
