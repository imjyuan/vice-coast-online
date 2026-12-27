import { BoxGeometry, Group, Mesh, MeshBasicMaterial, RingGeometry, Vector3 } from 'three';
import { lightLevel } from '../../world/city/BeaconSite';
import { Config } from '../../core/Config';
import type { CameraTarget, DamageInfo, Entity, IEnterable, V3 } from '../../core/entities';
import type { Game } from '../../core/Game';
import { PRIORITY, type GameSystem, type SystemModule } from '../../core/System';
import { Player, type PlayerMoveInput } from '../../entities/Player';

const P = Config.player;
const MEDKIT_PRICE = 150;
const MEDKIT_HEAL = 60;
const MAX_MEDKITS = 5;
const HOSPITAL_INTERACT_RADIUS = 2.25;

/**
 * Drives the Player entity from input, handles death/respawn, and publishes
 * player state. Public API used by other agents: `entity`, `mount`, `dismount`,
 * `teleport`, `applyDamage`, `position`, `heading`, `cameraTarget`.
 */
export class PlayerSystem implements GameSystem {
  entity!: Player;
  private readonly moveInput: PlayerMoveInput = { x: 0, y: 0, cameraYaw: 0, sprint: false, walk: false, jump: false, dive: false, aiming: false };
  private readonly axis = { x: 0, y: 0 };
  private respawnPending = false;
  private hospitalPos: V3 | null = null;
  private hospitalMarker: Group | null = null;
  private showingHospitalPrompt = false;
  private readonly pharmacyPrompt = { key: 'E', text: '' };
  private prevKeyE = false;
  private prevKeyH = false;
  private markerTime = 0;

  constructor(private readonly game: Game) {}

  init(): void {
    const spawn = this.resolveSpawn();
    this.entity = new Player(this.game, spawn, spawn.heading);
    this.setupHospitalPharmacy();
    this.publishState();
  }

  private setupHospitalPharmacy(): void {
    if (!this.game.systems.has('world')) return;
    const hospital = this.game.world.landmarks.byId('hospital');
    if (!hospital) return;
    this.hospitalPos = { x: hospital.door.x, y: hospital.door.y, z: hospital.door.z };
    const g = new Group();
    g.name = 'hospital_pharmacy_marker';
    const ring = new Mesh(
      new RingGeometry(1.1, 1.45, 28),
      new MeshBasicMaterial({ color: 0x39ff88, transparent: true, opacity: 0.85, side: 2 }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.08;
    const crossMat = new MeshBasicMaterial({ color: 0xff3b3b });
    const vBar = new Mesh(new BoxGeometry(0.28, 0.9, 0.14), crossMat);
    const hBar = new Mesh(new BoxGeometry(0.9, 0.28, 0.14), crossMat);
    const cross = new Group();
    cross.name = 'cross';
    cross.position.y = 1.65;
    cross.add(vBar, hBar);
    g.add(ring, cross);
    g.position.set(hospital.door.x, hospital.door.y + 0.05, hospital.door.z);
    this.game.worldRoot.add(g);
    this.hospitalMarker = g;
  }

  buyMedkit(): boolean {
    if (this.entity.medkits >= MAX_MEDKITS) {
      this.game.ui?.notify(`药品已携带上限（${MAX_MEDKITS}/${MAX_MEDKITS}），用完再来医院买`, 'info');
      return false;
    }
    const econ = this.game.economy;
    if (econ && !econ.trySpend(MEDKIT_PRICE, 'hospital_medicine')) {
      this.game.ui?.notify(`现金不足！医院买药需要 $${MEDKIT_PRICE}`, 'warning');
      return false;
    }
    this.entity.medkits += 1;
    this.game.audio.play('pickup.health');
    this.game.ui?.notify(`在医院购买了药品（库存 ${this.entity.medkits}/${MAX_MEDKITS}），按 H 吃药回血`, 'money');
    return true;
  }

  useMedkit(): boolean {
    if (!this.entity.isAlive) return false;
    if (this.entity.medkits <= 0) {
      this.game.ui?.notify('没有药品了！请前往地图红十字【医院】买药', 'warning');
      return false;
    }
    if (this.entity.health >= P.maxHealth - 0.5) {
      this.game.ui?.notify('当前生命值已满，无需用药', 'info');
      return false;
    }
    this.entity.medkits -= 1;
    this.heal(MEDKIT_HEAL);
    this.game.audio.play('pickup.health');
    const rem = this.entity.medkits;
    this.game.ui?.notify(
      rem > 0 ? `已吃药治疗 +${MEDKIT_HEAL} 生命值（剩余药品 ${rem}/${MAX_MEDKITS}）` : `已吃药治疗 +${MEDKIT_HEAL} 生命值（药品已用完，需去医院再买）`,
      'info',
    );
    return true;
  }

  /** Scene queries only see colliders after the first physics step, so snap on the first tick. */
  private needsGroundSnap = true;

  private resolveSpawn(): { x: number; y: number; z: number; heading: number } {
    const raw = this.game.params.get('spawn');
    if (raw) {
      const parts = raw.split(',').map(Number);
      if (parts.length >= 2 && parts.every((n) => Number.isFinite(n))) {
        return { x: parts[0], y: 0, z: parts[1], heading: parts[2] ?? P.spawn.heading };
      }
    }
    return { ...P.spawn };
  }

  // --- Public API --------------------------------------------------------------

  get position(): Vector3 {
    return this.entity.position;
  }

  get heading(): number {
    return this.entity.heading;
  }

  get velocity(): Vector3 {
    return this.entity.velocity;
  }

  get isAlive(): boolean {
    return this.entity.isAlive;
  }

  get health(): number {
    return this.entity.health;
  }

  get armor(): number {
    return this.entity.armor;
  }

  get cameraTarget(): CameraTarget {
    return this.entity.cameraTarget;
  }

  get isMounted(): boolean {
    return this.entity.mounted !== null;
  }

  get mountedVehicle(): (IEnterable & Entity) | null {
    return this.entity.mounted?.vehicle ?? null;
  }

  applyDamage(info: DamageInfo): void {
    this.entity.applyDamage(info);
  }

  heal(amount: number): void {
    this.entity.health = Math.min(P.maxHealth, this.entity.health + amount);
  }

  addArmor(amount: number): void {
    this.entity.armor = Math.min(P.maxArmor, this.entity.armor + amount);
  }

  /** Teleports to `position` (y is snapped to the ground when `snapToGround`). */
  teleport(position: V3, heading?: number, snapToGround = true): void {
    let y = position.y;
    if (snapToGround) {
      const ground = this.game.physics.groundHeightAt(position.x, position.z);
      if (ground !== null) y = ground + 0.05;
    }
    this.needsGroundSnap = false;
    this.entity.teleport({ x: position.x, y, z: position.z }, heading);
    if (this.game.systems.has('camera')) this.game.camera.snap();
  }

  /** Hides the character and parents it to the vehicle; the camera follows the vehicle target. */
  mount(vehicle: IEnterable & Entity, seat = 0): void {
    this.entity.mount(vehicle, seat);
    const cam = this.game.systems.has('camera') ? this.game.camera : undefined;
    const target = (vehicle as unknown as { cameraTarget?: CameraTarget }).cameraTarget;
    if (cam && target) cam.setTarget(target);
  }

  dismount(position: V3): void {
    this.entity.dismount(position);
    const cam = this.game.systems.has('camera') ? this.game.camera : undefined;
    if (cam) cam.setTarget(this.entity.cameraTarget);
  }

  /** Kills the player immediately (used by BUSTED/debug). `reason` selects the respawn point. */
  kill(reason: 'wasted' | 'busted' = 'wasted'): void {
    this.entity.applyDamage({ amount: 1e6, type: 'fall' });
    this.pendingReason = reason;
  }

  private pendingReason: 'wasted' | 'busted' = 'wasted';

  // --- Loop ------------------------------------------------------------------

  fixedUpdate(dt: number): void {
    if (this.needsGroundSnap) {
      this.needsGroundSnap = false;
      const p = this.entity.position;
      const ground = this.game.physics.groundHeightAt(p.x, p.z);
      if (ground !== null && Math.abs(ground - p.y) > 0.02) this.entity.teleport({ x: p.x, y: ground + 0.05, z: p.z });
    }
    const input = this.game.input;
    const blocked = input.isBlocked;
    input.moveAxis(this.axis);
    const cam = this.game.systems.has('camera') ? this.game.camera : undefined;
    const mi = this.moveInput;
    mi.x = blocked ? 0 : this.axis.x;
    mi.y = blocked ? 0 : this.axis.y;
    mi.cameraYaw = cam ? cam.yaw : this.entity.heading + Math.PI;
    mi.sprint = !blocked && (input.isDown('ShiftLeft') || input.isDown('ShiftRight'));
    mi.walk = !blocked && input.isDown('AltLeft');
    mi.jump = !blocked && input.isDown('Space');
    mi.dive = !blocked && (input.isDown('ControlLeft') || input.isDown('ControlRight') || input.isDown('KeyC'));
    mi.aiming = !blocked && input.aim && this.entity.isAlive;
    this.entity.fixedUpdate(dt, mi);

    if (cam && !this.entity.mounted && (cam.mode === 'thirdPerson' || cam.mode === 'aim')) {
      cam.setMode(mi.aiming ? 'aim' : 'thirdPerson');
    }

    if (!this.entity.isAlive && this.entity.deathTimer <= 0 && !this.respawnPending) {
      this.respawnPending = true;
      this.respawn(this.pendingReason);
      this.pendingReason = 'wasted';
      this.respawnPending = false;
    }
  }

  private respawn(reason: 'wasted' | 'busted'): void {
    // Dying inside a store/casino must cleanly restore the outdoor world before teleporting to hospital/police.
    this.game.interiors?.forceExit();
    // 'wasted' hospital fee is owned by the economy system (on `player:respawned`); only bail is billed here.
    const economy = this.game.economy;
    if (economy && reason === 'busted') {
      const loss = Math.min(P.deathCashMax, Math.floor(economy.cash * P.deathCashFraction));
      if (loss > 0) economy.trySpend(loss, 'bail');
    }
    const point = this.respawnPoint(reason);
    this.entity.respawn(point, point.heading, reason);
    if (this.game.systems.has('camera')) this.game.camera.snap();
    // Autosave after the wallet fee and the teleport so Continue resumes outside the hospital.
    this.game.save.save();
  }

  private respawnPoint(reason: 'wasted' | 'busted'): { x: number; y: number; z: number; heading: number } {
    const world = this.game.systems.has('world') ? this.game.world : undefined;
    const kind = reason === 'wasted' ? 'hospital' : 'police';
    const landmark = world?.landmarks.nearestOfKind(this.entity.position, kind);
    if (landmark) {
      const ground = this.game.physics.groundHeightAt(landmark.door.x, landmark.door.z) ?? 0;
      return { x: landmark.door.x, y: ground + 0.05, z: landmark.door.z, heading: landmark.doorHeading };
    }
    return { ...P.spawn };
  }

  update(dt: number, alpha: number): void {
    this.entity.update(dt, alpha);
    this.updateMedicineControls(dt);
    this.publishState();
  }

  private updateMedicineControls(dt: number): void {
    if (this.hospitalMarker) {
      this.markerTime += dt;
      const cross = this.hospitalMarker.getObjectByName('cross');
      if (cross) {
        cross.rotation.y = this.markerTime * 1.8;
        cross.position.y = 1.65 + Math.sin(this.markerTime * 3) * 0.14;
      }
    }

    const input = this.game.input;
    const blocked = input.isBlocked;
    const keyH = !blocked && input.isDown('KeyH');
    const keyE = !blocked && input.isDown('KeyE');

    // Press H on foot to consume 1 Medkit and heal +60 HP
    if (keyH && !this.prevKeyH && !this.entity.mounted && this.entity.isAlive) {
      this.useMedkit();
    }
    this.prevKeyH = keyH;

    // Check proximity to Hospital pharmacy entrance
    const hp = this.hospitalPos;
    const nearHospital =
      hp !== null &&
      this.entity.isAlive &&
      !this.entity.mounted &&
      !this.game.state.interior &&
      Math.hypot(this.entity.position.x - hp.x, this.entity.position.z - hp.z) <= HOSPITAL_INTERACT_RADIUS;

    if (nearHospital) {
      const text =
        this.entity.medkits >= MAX_MEDKITS
          ? `医院药房：药品已满 (${this.entity.medkits}/${MAX_MEDKITS}) · 按 H 吃药`
          : `在医院买药 ($${MEDKIT_PRICE}/份，回血+${MEDKIT_HEAL}) · 库存 ${this.entity.medkits}/${MAX_MEDKITS}`;
      this.setHospitalPrompt(text);
      if (keyE && !this.prevKeyE) {
        this.buyMedkit();
      }
    } else if (this.showingHospitalPrompt) {
      this.clearHospitalPrompt();
    }
    this.prevKeyE = keyE;
  }

  private setHospitalPrompt(text: string): void {
    const prompts = this.game.state.prompts;
    this.pharmacyPrompt.text = text;
    if (!prompts.includes(this.pharmacyPrompt)) prompts.push(this.pharmacyPrompt);
    this.showingHospitalPrompt = true;
  }

  private clearHospitalPrompt(): void {
    const prompts = this.game.state.prompts;
    const i = prompts.indexOf(this.pharmacyPrompt);
    if (i >= 0) prompts.splice(i, 1);
    this.showingHospitalPrompt = false;
  }

  private publishState(): void {
    const s = this.game.state;
    s.health = this.entity.health;
    s.armor = this.entity.armor;
    s.medkits = this.entity.medkits;
    s.abilityCharge = this.entity.stamina;
    s.breath = this.entity.breath;
    s.inWater = this.entity.swimming || this.entity.inWater;
    s.underwater = this.entity.submerged;
    s.playerPos.x = this.entity.position.x;
    s.playerPos.y = this.entity.position.y;
    s.playerPos.z = this.entity.position.z;
    s.playerHeading = this.entity.heading;
  }

  dispose(): void {
    this.clearHospitalPrompt();
    if (this.hospitalMarker) {
      this.hospitalMarker.parent?.remove(this.hospitalMarker);
      this.hospitalMarker = null;
    }
    this.entity.dispose();
  }

  serialize(): unknown {
    const shore = this.game.interiors?.life.flight.returnPoint ?? this.game.interiors?.life.boating.returnPoint;
    const street = this.game.interiors?.framework.streetExit() ?? shore;
    const p = street ?? this.entity.position;
    return {
      x: p.x,
      y: p.y,
      z: p.z,
      heading: street?.heading ?? this.entity.heading,
      health: this.entity.health,
      armor: this.entity.armor,
      spareArmor: this.entity.spareArmor,
      medkits: this.entity.medkits,
    };
  }

  deserialize(data: unknown): void {
    const d = data as { x: number; y: number; z: number; heading: number; health: number; armor: number; spareArmor?: number; medkits?: number };
    if (!d || typeof d.x !== 'number') return;
    this.game.interiors?.life.flight.close();
    this.game.interiors?.forceExit();
    const landing = lightLevel(d);
    if (landing !== null) this.teleport({ x:d.x, y:landing+.11, z:d.z }, d.heading, false);
    else if (d.y > 500) this.teleport(P.spawn, P.spawn.heading);
    else this.teleport({ x: d.x, y: d.y, z: d.z }, d.heading, !(d.y >= 0 && d.y < 3));
    // A save written mid-death would otherwise resume with 0 hp but `isAlive` true.
    if (typeof d.health === 'number' && Number.isFinite(d.health)) this.entity.health = Math.max(1, d.health);
    if (typeof d.armor === 'number' && Number.isFinite(d.armor)) this.entity.armor = Math.max(0, d.armor);
    this.entity.spareArmor = typeof d.spareArmor === 'number' && Number.isFinite(d.spareArmor) ? Math.min(P.maxArmor, Math.max(0, d.spareArmor)) : 0;
    if (typeof d.medkits === 'number' && Number.isFinite(d.medkits)) {
      this.entity.medkits = Math.max(0, Math.min(MAX_MEDKITS, Math.round(d.medkits)));
    }
  }

  debugActions = {
    teleport: (x: unknown, z: unknown, heading?: unknown): V3 => {
      this.teleport({ x: Number(x), y: 0, z: Number(z) }, heading === undefined ? undefined : Number(heading));
      return { x: this.position.x, y: this.position.y, z: this.position.z };
    },
    pos: (): V3 => ({ x: this.position.x, y: this.position.y, z: this.position.z }),
    damage: (amount: unknown): number => {
      this.applyDamage({ amount: Number(amount), type: 'bullet' });
      return this.entity.health;
    },
    kill: (reason?: unknown): void => this.kill(reason === 'busted' ? 'busted' : 'wasted'),
    heal: (): void => {
      this.entity.health = P.maxHealth;
    },
    armor: (amount: unknown): void => {
      this.entity.armor = Math.min(P.maxArmor, Number(amount));
    },
    face: (heading: unknown): void => {
      this.entity.heading = Number(heading);
    },
  };
}

const module: SystemModule = {
  id: 'player',
  priority: PRIORITY.player,
  create: (game) => new PlayerSystem(game),
};

export default module;
