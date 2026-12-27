import { Vector3 } from 'three';
import type { Game } from '../../core/Game';
import { Vehicle } from '../../entities/Vehicle';
import { VehicleConfig } from './config';

function isVehicle(e: unknown): e is Vehicle {
  return e instanceof Vehicle;
}

const I = VehicleConfig.interaction;

interface PendingEnter {
  vehicle: Vehicle;
  elapsed: number;
  duration: number;
  carjack: boolean;
  driverPulled: boolean;
  doorOpened: boolean;
  startPos: Vector3;
  approachSide: number;
}

/**
 * The player's side of vehicles: the F prompt (enter / carjack / exit), driving
 * input → `vehicle.controls`, horn / lights, and `game.state.vehicle`.
 */
export class PlayerControl {
  /** Vehicle the player is currently driving. */
  vehicle: Vehicle | null = null;
  private pending: PendingEnter | null = null;
  private readonly prompt = { key: 'F', text: '' };
  private promptShown = false;
  private readonly stateInfo = { id: 'sedan', speedKmh: 0, direction: 'N' as 'D' | 'N' | 'R', health: 0 };
  private readonly door = new Vector3();
  private readonly boarding = new Vector3();

  constructor(
    private readonly game: Game,
    private readonly nearestEnterable: (pos: Vector3, radius: number) => Vehicle | null,
  ) {}

  private get canInteract(): boolean {
    const g = this.game;
    if (!g.systems.has('player')) return false;
    return g.player.isAlive && g.state.interior === null && !g.input.isBlocked;
  }

  fixedUpdate(dt: number): void {
    const g = this.game;
    if (!g.systems.has('player')) return;
    const player = g.player;
    const input = g.input;

    if (this.vehicle) {
      const v = this.vehicle;
      if (!v.isAlive || !v.playerDriven) {
        // Exploded or despawned under us: the FX code already dismounted the player.
        this.vehicle = null;
        return;
      }
      if (!player.isAlive) {
        // Died in the seat (shot, BUSTED): Player.fixedUpdate skips the death timer while
        // mounted, so leave the car now; the camera follows the on-foot target automatically.
        this.exitCurrent();
        return;
      }
      const blocked = input.isBlocked;
      const c = v.controls;
      c.throttle = !blocked && input.isDown('KeyW') ? 1 : 0;
      c.brake = !blocked && input.isDown('KeyS') ? 1 : 0;
      c.steer = blocked ? 0 : (input.isDown('KeyD') ? 1 : 0) - (input.isDown('KeyA') ? 1 : 0);
      c.handbrake = !blocked && input.isDown('Space');
      return;
    }

    if (this.pending) {
      this.tickPending(dt);
      return;
    }

    // Mounted by someone else (missions, debug): adopt the car so driving input works.
    const mounted = player.mountedVehicle;
    if (mounted && isVehicle(mounted) && mounted.playerDriven) {
      this.vehicle = mounted;
      this.setPrompt(null);
      return;
    }

    if (!this.canInteract || player.isMounted) {
      this.setPrompt(null);
      return;
    }
    const target = this.nearestEnterable(player.position, I.enterRadius);
    if (!target) {
      this.setPrompt(null);
      return;
    }
    const carjack = target.driver !== null || target.driverEntity !== null;
    this.setPrompt(`${carjack ? '拉下车主抢车' : target.archetype.id === 'scooter' ? '骑上' : '上车'} ${target.archetype.name}`);
  }

  private tickPending(dt: number): void {
    const p = this.pending as PendingEnter;
    const g = this.game;
    const player = g.player;
    const v = p.vehicle;
    const far = player.position.distanceTo(v.position) > I.cancelDistance + v.length / 2;
    if (!v.isAlive || !player.isAlive || player.isMounted || !this.canInteract || far || !v.canEnter(player.entity)) {
      player.entity.boarding = null;
      this.pending = null;
      return;
    }

    // Hold vehicle stationary while the door is opened & driver is pulled out.
    if (v.driver) v.setDriver(null);
    v.controls.throttle = 0;
    v.controls.brake = 1;
    v.controls.handbrake = true;
    const lv = v.body.linvel();
    v.body.setLinvel({ x: lv.x * 0.72, y: lv.y, z: lv.z * 0.72 }, true);
    p.elapsed += dt;

    const door = v.seatDoorPosition(p.approachSide, this.door);
    const isBike = v.archetype.dims.width < 1.1;
    const sinH = Math.sin(v.heading);
    const cosH = Math.cos(v.heading);
    const seatX = isBike ? 0 : 0.38;
    const seatZ = isBike ? -0.12 : 0.08;
    const seatWorldX = v.position.x + seatX * cosH + seatZ * sinH;
    const seatWorldY = v.position.y + (isBike ? 0.22 : 0.16);
    const seatWorldZ = v.position.z - seatX * sinH + seatZ * cosH;

    // Phase 1: Walk smoothly to the driver door (0 -> 0.35s)
    const walkEnd = 0.35;
    const climbStart = p.carjack ? 0.92 : 0.45;
    if (p.elapsed < walkEnd) {
      const t = Math.min(1, p.elapsed / walkEnd);
      const nx = p.startPos.x + (door.x - p.startPos.x) * t;
      const nz = p.startPos.z + (door.z - p.startPos.z) * t;
      const faceDoor = Math.atan2(v.position.x - door.x, v.position.z - door.z);
      player.entity.teleport({ x: nx, y: door.y, z: nz }, faceDoor);
      player.entity.moveSpeed01 = 0.35;
      return;
    }

    // Open door cue right after reaching the door
    if (!isBike && !p.doorOpened) {
      p.doorOpened = true;
      player.entity.triggerPunch();
      g.audio.play('vehicle.door.open', { position: door });
    }

    // Phase 2 (Carjack only): Pull/yank driver out of the car before climbing in!
    if (p.carjack && p.elapsed < climbStart) {
      const faceCar = Math.atan2(v.position.x - door.x, v.position.z - door.z);
      player.entity.teleport({ x: door.x, y: door.y, z: door.z }, faceCar);
      player.entity.moveSpeed01 = 0;
      if (!p.driverPulled && p.elapsed >= 0.52) {
        p.driverPulled = true;
        player.entity.triggerPunch();
        const driverTypeId = v.driverTypeId ?? (v.isPolice ? 'cop' : 'business');
        v.setDriver(null);
        v.driverTypeId = null;
        if (v.driverEntity && v.driverEntity !== player.entity) {
          v.exit(v.driverEntity);
        }
        // Drop the pulled-out driver slightly outside the door so the player visibly yanks them out.
        const outX = door.x + cosH * 0.65;
        const outZ = door.z - sinH * 0.65;
        const pos = { x: outX, y: door.y, z: outZ };
        g.audio.play('ped.punch', { position: door });
        g.events.emit('vehicle:carjacked', { vehicle: v, position: pos, heading: v.heading + Math.PI / 2, driverTypeId });
        g.events.emit('crime:committed', { type: v.isPolice ? 'steal_police_vehicle' : 'carjack', position: pos, actor: 'player', loud: false });
      }
      return;
    }

    // Phase 3: Smoothly climb/slide from door into the driver's seat
    if (p.elapsed < p.duration) {
      const t = Math.min(1, (p.elapsed - climbStart) / Math.max(0.05, p.duration - climbStart));
      const nx = door.x + (seatWorldX - door.x) * t;
      const ny = door.y + (seatWorldY - door.y) * t;
      const nz = door.z + (seatWorldZ - door.z) * t;
      // Never push the chassis sideways with the kinematic capsule.
      player.entity.boarding = this.boarding.set(nx, ny, nz);
      player.entity.teleport(door, v.heading);
      player.entity.moveSpeed01 = 0.25;
      return;
    }

    player.entity.boarding = null;
    this.pending = null;
    this.completeEnter(v, p.carjack && !p.driverPulled);
  }

  private beginEnter(v: Vehicle, carjack: boolean): void {
    this.setPrompt(null);
    const player = this.game.player;
    // Immediately detach AI driver & engage handbrake so a carjacked car never drives away on its own.
    if (carjack) {
      v.setDriver(null);
      v.controls.throttle = 0;
      v.controls.brake = 1;
      v.controls.handbrake = true;
    }
    this.pending = {
      vehicle: v,
      elapsed: 0,
      duration: carjack ? 1.32 : v.archetype.id === 'scooter' ? .69 : .82,
      carjack,
      driverPulled: false,
      doorOpened: false,
      startPos: player.position.clone(),
      approachSide: !carjack && (player.position.x - v.position.x) * Math.cos(v.heading)
        - (player.position.z - v.position.z) * Math.sin(v.heading) < 0 ? 1 : 0,
    };
  }

  private completeEnter(v: Vehicle, carjack: boolean): void {
    const g = this.game;
    const door = v.seatDoorPosition(0, this.door);
    v.setDriver(null);
    if (v.driverEntity && v.driverEntity !== g.player.entity) {
      v.exit(v.driverEntity);
    }
    if (carjack) {
      const driverTypeId = v.driverTypeId ?? (v.isPolice ? 'cop' : 'business');
      v.driverTypeId = null;
      const pos = { x: door.x, y: door.y, z: door.z };
      g.events.emit('vehicle:carjacked', { vehicle: v, position: pos, heading: v.heading, driverTypeId });
      g.events.emit('crime:committed', { type: v.isPolice ? 'steal_police_vehicle' : 'carjack', position: pos, actor: 'player', loud: false });
    }
    v.controls.handbrake = false;
    v.controls.brake = 0;
    const seat = v.enter(g.player.entity, 0);
    if (seat < 0) return;
    g.player.mount(v, seat);
    this.vehicle = v;
    if (v.archetype.id !== 'scooter') g.audio.play('vehicle.door.close', { position: door });
    g.audio.play('vehicle.engine.start', { position: v.position });
  }

  /** Same as pressing F next to a car; returns the vehicle being entered (mount completes after the timer). */
  enterNearest(): Vehicle | null {
    if (this.vehicle) return this.vehicle;
    if (!this.canInteract || this.game.player.isMounted) return null;
    const target = this.nearestEnterable(this.game.player.position, I.enterRadius);
    if (!target) return null;
    this.beginEnter(target, target.driver !== null || target.driverEntity !== null);
    return target;
  }

  exitCurrent(): void {
    const v = this.vehicle;
    if (!v || !this.game.systems.has('player')) return;
    const g = this.game;
    const speed = v.state.speedMs;
    const door = v.seatDoorPosition(0, this.door);
    v.exit(g.player.entity);
    g.player.dismount(door);
    if (v.archetype.id !== 'scooter') g.audio.play('vehicle.door.open', { position: door });
    this.vehicle = null;
    if (speed > I.exitDamageSpeed) g.player.applyDamage({ amount: speed * I.exitDamagePerMs, type: 'fall', source: v });
  }

  /** Called by the system when a vehicle is despawned while the player is inside it. */
  forceExit(v: Vehicle): void {
    if (this.vehicle === v) this.exitCurrent();
    if (this.pending?.vehicle === v) {
      if (this.game.systems.has('player')) this.game.player.entity.boarding = null;
      this.pending = null;
    }
  }

  private honk(v: Vehicle): void {
    this.game.audio.play(v.archetype.hornSound, { position: v.position });
    this.game.events.emit('vehicle:horn', { vehicle: v });
  }

  /** Edge-triggered actions run once per render frame. At >60 Hz there may be no
   * physics tick for an F press, and at <60 Hz several ticks can see the same press. */
  update(): void {
    const input = this.game.input;
    if (!this.pending && this.canInteract) {
      if (this.vehicle) {
        if (input.wasPressed('KeyH')) this.honk(this.vehicle);
        if (input.wasPressed('KeyL')) this.vehicle.lightsOverride = !this.vehicle.state.lightsOn;
        if (input.wasPressed('KeyF')) this.exitCurrent();
      } else if (input.wasPressed('KeyF')) {
        this.enterNearest();
      }
    }
    const v = this.vehicle;
    const s = this.game.state;
    if (v) {
      this.stateInfo.id = v.archetypeId;
      this.stateInfo.speedKmh = Math.round(v.state.speedMs * 3.6);
      this.stateInfo.direction = v.state.forwardSpeed < -0.25 ? 'R' : v.state.forwardSpeed > 0.25 ? 'D' : 'N';
      this.stateInfo.health = Math.max(0, Math.round(v.state.health));
      s.vehicle = this.stateInfo;
    } else if (s.vehicle === this.stateInfo) {
      s.vehicle = null;
    }
  }

  private setPrompt(text: string | null): void {
    const prompts = this.game.state.prompts;
    if (text === null) {
      if (this.promptShown) {
        const idx = prompts.indexOf(this.prompt);
        if (idx >= 0) prompts.splice(idx, 1);
        this.promptShown = false;
      }
      return;
    }
    this.prompt.text = text;
    if (!this.promptShown) {
      prompts.push(this.prompt);
      this.promptShown = true;
    }
  }

  dispose(): void {
    this.setPrompt(null);
    if (this.game.state.vehicle === this.stateInfo) this.game.state.vehicle = null;
  }
}
