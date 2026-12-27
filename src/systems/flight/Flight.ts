import type { Collider } from '@dimforge/rapier3d-compat';
import { MathUtils, Mesh, Vector3 } from 'three';
import type { V3 } from '../../core/entities';
import type { Game } from '../../core/Game';
import { Aircraft, aircraftPart } from '../../gfx/Aircraft';
import { Wake } from '../../gfx/Runabout';
import { Groups, type RaycastHit } from '../../physics/Physics';
import { MAST } from '../../world/city/Airfield';
import { BEACH_GATE, FLOAT_GATE, FLOATS, PAD } from '../../world/city/AirStation';
import type { LoopHandle } from '../audio/api';
import type { Journal } from '../interiors/Journal';
import { Cockpit } from './Cockpit';
import { AirTraffic } from './AirTraffic';
import { FlightModel, SEA, type FlightKind, type Parking } from './FlightModel';
import { Instruments } from './Instruments';
import { FLIGHT_BONUS, Tour } from './Tour';

const onPad = (p: Parking) => Math.hypot(p.x - PAD.x, p.z - PAD.z) < 4.2 && Math.abs(p.y - PAD.y) < .48;
const landed = (p: Parking) => ({ ...p, y: p.y + .085 });

export class Flight {
  private heli?: Aircraft;
  private plane?: Aircraft;
  private sock?: Mesh;
  private rig?: Aircraft;
  private engine?: LoopHandle;
  private readonly wake = new Wake();
  private readonly hud = new Instruments();
  private tour?: Tour;
  private cockpit?: Cockpit;
  get bankView(): number { return this.view === 1 ? -(this.run?.roll ?? 0) * Math.cos(this.lookYaw) : 0; }
  private parking: Parking = PAD;
  private hull?: Collider;
  private readonly mooring: Collider[] = [];
  private readonly aim = new Vector3();
  private readonly vector = new Vector3();
  private readonly hit: RaycastHit = {
    entity: null, point: new Vector3(), normal: new Vector3(), toi: 0, collider: null as unknown as RaycastHit['collider'],
  };
  private readonly controls = { throttle: 0, lift: 0, steer: 0 };
  private readonly sample = (x: number, z: number) => this.game.physics.groundHeightAt(x, z, 270, 278) ?? SEA;
  private lookYaw = 0;
  private lookPitch = 0;
  private mouseIdle = 0;
  private view = 0;
  private blockHint = 0;
  private dustAt = 0;
  traffic?: AirTraffic;
  run?: FlightModel;
  get active(): boolean { return !!this.run; }
  get returnPoint(): Parking | undefined { return this.run && landed(this.run.helicopter ? BEACH_GATE : FLOAT_GATE); }

  constructor(private readonly game: Game, private readonly journal: Journal) {}

  init(): void {
    const g = this.game;
    this.cockpit = new Cockpit(g.worldRoot);
    this.traffic = new AirTraffic(g);
    this.tour = new Tour(g.worldRoot);
    this.heli = new Aircraft('helicopter');
    this.plane = new Aircraft('seaplane');
    this.sock = aircraftPart('WindSleeve');
    this.wake.connect(g.world.dayNight.weather);
    g.worldRoot.add(this.heli.root, this.plane.root, this.sock, this.wake.mesh);
    this.park();
    g.navigation?.addBlip({ id:'bay-airport', kind:'airport', position:BEACH_GATE, label:'北湾空港 · 直升机 / 水上飞机' });
  }

  private park(): void {
    if (!this.heli || !this.plane) return;
    for (const [body, p] of [[this.heli.root, this.parking], [this.plane.root, FLOATS]] as const) {
      body.position.copy(p);
      body.rotation.set(0, p.heading, 0, 'YXZ');
      body.visible = true;
    }
    if (this.hull) this.game.physics.removeCollider(this.hull);
    const p = this.parking;
    this.hull = this.game.physics.addStaticCuboid({ x: p.x, y: p.y + 1.36, z: p.z }, { x: 1.04, y: 1.06, z: 2.02 },
      { rotation: { x: 0, y: Math.sin(p.heading / 2), z: 0, w: Math.cos(p.heading / 2) } });
    if (!this.mooring.length) {
      // The moored Kestrel faces east. Keep the gap between its pontoons
      // open and leave the adjacent boarding strip on the pier walkable.
      const { x, y, z } = FLOATS;
      const physics = this.game.physics;
      this.mooring.push(physics.addStaticCuboid({ x: x + .32, y: y + 1.86, z }, { x: 2.47, y: .72, z: .74 }));
      for (const side of [-1, 1]) {
        this.mooring.push(physics.addStaticCuboid({ x, y: y + .06, z: z + side * 1.156 }, { x: 2.92, y: .28, z: .29 }));
      }
    }
    if (onPad(p)) this.game.navigation?.removeBlip('air-parked');
    else this.game.navigation?.addBlip({ id:'air-parked', kind:'airport', position:p, label:'停放的直升机' });
  }

  private releaseMooring(): void {
    for (const c of this.mooring) this.game.physics.removeCollider(c);
    this.mooring.length = 0;
  }

  offer(p: V3, prompt: (label: string | null) => void): boolean {
    const g = this.game;
    if (!this.heli || !this.plane || g.player.entity.swimming || g.input.isBlocked) return false;
    const atDock = Math.abs(p.y - FLOAT_GATE.y) < .61 && Math.hypot(p.x - FLOAT_GATE.x, p.z - FLOAT_GATE.z) < 2.72;
    const h = this.parking;
    const atPad = Math.abs(p.y - PAD.y) < .74 && Math.hypot(p.x - PAD.x, p.z - PAD.z) < 5.73;
    const atHeli = Math.abs(p.y - h.y) < .82 && Math.hypot(p.x - h.x, p.z - h.z) < 4.45;
    if (!atDock && !atHeli && !atPad) return false;
    prompt(atDock ? '驾驶「海燕」水上飞机  ·  W 滑跑' : atHeli ? '驾驶「红鹭」直升机  ·  空格起飞' :
      !onPad(h) ? '召回直升机到停机坪' : '靠近直升机登机');
    if (g.input.wasPressed('KeyE')) {
      g.input.consume('KeyE');
      prompt(null);
      if (atDock || atHeli) this.begin(atDock ? 'seaplane' : 'helicopter');
      else if (!onPad(h)) {
        // Don't materialise a solid fuselage over the player in the centre of H.
        if (Math.abs(p.x - PAD.x) < 2.62 && Math.abs(p.z - PAD.z) < 1.68) {
          g.player.teleport(landed(BEACH_GATE), BEACH_GATE.heading, false);
          g.camera.setOrbit(BEACH_GATE.heading + Math.PI, .15);
          g.camera.snap();
        }
        this.parking = PAD;
        this.park();
        g.audio.play('ui.blip');
      }
    }
    return true;
  }

  private begin(kind: FlightKind): void {
    const g = this.game, hero = g.player.entity;
    const craft = kind === 'helicopter' ? this.heli : this.plane;
    if (!craft || this.run || hero.sport || hero.mounted || !hero.isAlive || hero.swimming || g.state.interior) return;
    this.run = new FlightModel(kind, kind === 'helicopter' ? this.parking : FLOATS);
    this.rig = craft;
    craft.root.visible = true;
    if (!this.run.helicopter) this.releaseMooring();
    else if (this.hull) {
      g.physics.removeCollider(this.hull);
      this.hull = undefined;
      g.navigation?.removeBlip('air-parked');
    }
    this.view = this.lookYaw = this.lookPitch = this.mouseIdle = this.blockHint = 0;
    hero.greeting = hero.dancing = 0;
    hero.aiming = false;
    hero.sport = 'drive';
    hero.object3d.visible = false;
    hero.moveSpeed01 = 0;
    this.setTarget();
    hero.teleport(hero.sportTarget, this.run.heading);
    g.input.pushBlocker('flight');
    this.hud.visible(true);
    this.draw(0);
    this.engine = g.audio.loop(this.run.helicopter ? 'vehicle.engine.helicopter.loop' : 'vehicle.engine.airboat.loop',
      { volume: .26, bus: 'engine', pitch: .75 });
    g.audio.play('vehicle.engine.start');
    g.camera.snap();
  }

  private setTarget(): void {
    const run = this.run!, hero = this.game.player.entity;
    hero.sportTarget.set(run.x, run.y + .59, run.z);
    hero.heading = run.heading;
    hero.moveSpeed01 = run.speed01;
  }

  fixedUpdate(dt: number): void {
    const run = this.run;
    if (!run || !this.game.player.isAlive || this.game.input.blockedExcept('flight')) return;
    const i = this.game.input;
    this.controls.throttle = +i.isDown('KeyW') - +i.isDown('KeyS');
    this.controls.steer = +i.isDown('KeyA') - +i.isDown('KeyD');
    this.controls.lift = +i.isDown('Space') - +(i.isDown('ShiftLeft') || i.isDown('ShiftRight'));
    run.step(dt, this.controls, this.sample);
    this.setTarget();
    const tour = this.tour!;
    if (tour.update(dt, run)) {
      const g = this.game;
      if (tour.active) g.audio.play('ui.blip');
      else {
        const best = Math.round(tour.elapsed*100);
        const record = !this.journal.airTime || best < this.journal.airTime;
        if (record) this.journal.airTime = best;
        const paid = this.journal.firstToday('tour:flight', g.time.day);
        if (paid) g.economy?.add(FLIGHT_BONUS, 'air_circuit');
        g.audio.play('pickup.cash');
        g.ui?.notify((record ? '环岛新纪录 ' : '环岛完成 ') + tour.elapsed.toFixed(2) + ' 秒' +
          (paid ? '  +$' + FLIGHT_BONUS : '  ·  今日已领奖'), 'money');
      }
    }
  }

  /** Runs even during walks and other outdoor activities. */
  update(dt: number): void {
    const g = this.game, time = g.time.elapsed;
    this.traffic?.update(dt);
    if (this.sock) {
      const angle = -.61 + .406 * Math.sin(time * .452);
      this.sock.rotation.set(.05 * Math.cos(time * 4.9), angle, .039 * Math.cos(time * 6.56), 'YXZ');
      this.sock.position.set(MAST.x + .48 * Math.sin(angle), MAST.height, MAST.z + .48 * Math.cos(angle));
    }
    const run = this.run;
    if (!run || run.helicopter) {
      const hull = this.plane?.root;
      if (hull) {
        hull.position.y = SEA + .037 * Math.sin(time * 1.81);
        hull.rotation.x = .014 * Math.sin(time * 1.42);
        hull.rotation.z = .017 * Math.cos(time * 1.38);
      }
    }
    if (!run) return;
    const input = g.input;
    if (!g.player.isAlive || g.player.isMounted || g.state.interior || g.camera.mode === 'cinematic') {
      this.close(!g.state.interior && g.player.isAlive && !g.player.isMounted);
      return;
    }
    if (input.blockedExcept('flight')) return;
    if (input.wasPressed('KeyJ') || input.wasPressed('Backspace') || input.wasPressed('Escape')) {
      for (const key of ['KeyJ', 'Backspace', 'Escape']) input.consume(key);
      this.close(true);
      return;
    }
    if (input.wasPressed('KeyE')) {
      input.consume('KeyE');
      if (run.stopped) {
        if (!run.helicopter) { this.close(true); return; }
        const exit = this.exitPoint(run);
        if (exit) { this.close(true, exit); return; }
        g.ui?.notify('舱门旁有障碍 · 换一处开阔地，或按 J 返航');
      } else if (time > this.blockHint) {
        this.blockHint = time + 2.5;
        g.ui?.notify('请先降落并停稳，或按 J 直接返航');
      }
    }
    if (input.wasPressed('KeyC')) {
      input.consume('KeyC');
      this.view = (this.view + 1) % 3;
      this.lookYaw = this.lookPitch = 0;
      g.camera.snap();
    }
    if (input.wasPressed('KeyR')) {
      input.consume('KeyR');
      this.tour!.toggle(run);
      const best = this.journal.airTime;
      g.ui?.notify(this.tour!.active ? '环岛穿环  ·  依次飞过九道光环' + (best ? '  ·  最快 ' + (best / 100).toFixed(2) + ' 秒' : '  ·  首次完成 $' + FLIGHT_BONUS) : '已返回自由飞行');
    }
    if (input.wasPressed('KeyP')) {
      input.consume('KeyP');
      if (g.save.save()) g.ui?.notify('已保存 · 读档后回到北湾空港');
    }
    this.draw(dt);
  }

  private draw(dt: number): void {
    const run = this.run!, g = this.game, time = g.time.elapsed;
    const craft = this.rig!, body = craft.root;
    const swell = !run.helicopter && run.onSurface ? .038 * Math.sin(time * 2.4) : 0;
    body.position.set(run.x, run.y + swell, run.z);
    body.rotation.set(-run.pitch + swell * .22, run.heading, run.roll + .37 * swell, 'YXZ');
    craft.animate(time, dt, run.power);
    if (!run.helicopter) this.wake.update(run.x, run.z, run.heading, run.onSurface ? run.speed : 0, time, g.world.night01);
    else if (run.power > .86 && run.height < 3.8 && time > this.dustAt && run.x > 878 && run.x < 937 && Math.abs(run.z)<415) {
      this.dustAt = time + .112;
      this.vector.set(run.x + 3.46 * Math.sin(time * 6), .19, run.z + 3.46 * Math.cos(time * 6));
      g.particles?.emit('dust', this.vector, { scale: .45 });
    }
    if (this.engine) {
      g.audio.setLoopParams(this.engine, { volume: .29 + run.power * .157, pitch: .69 + .314 * run.power + .13 * run.speed01 });
      if (!run.helicopter) g.audio.engine(this.engine, run.power, .7, run.speed);
    }
    this.hud.show(run, this.tour!, run.helicopter ? PAD : FLOATS, this.view);
  }

  /** Use the fixed-step pose directly so a dropped render frame cannot put
   * the camera a full plane length behind the aircraft. */
  frame(pos: Vector3, look: Vector3): number {
    const r = this.run!, g = this.game, i = g.input, dt = g.time.realDt;
    if (!i.blockedExcept('flight') && (i.mouseDeltaX || i.mouseDeltaY)) {
      this.lookYaw -= i.mouseDeltaX * .0031;
      this.lookPitch = MathUtils.clamp(this.lookPitch + i.mouseDeltaY * .0028, -1.21, 1.19);
      this.mouseIdle = 0;
    } else {
      this.mouseIdle += dt;
      if (this.mouseIdle > 1.55 || i.isDown('Home')) {
        this.lookYaw = MathUtils.damp(Math.atan2(Math.sin(this.lookYaw),Math.cos(this.lookYaw)), 0, 3.75, dt);
        this.lookPitch = MathUtils.damp(this.lookPitch, 0, 3.75, dt);
      }
    }
    const angle = r.heading + this.lookYaw;
    this.rig!.root.visible = this.view !== 1;
    this.cockpit!.root.visible = this.view === 1;
    this.aim.set(r.x, r.y + 1.63, r.z);
    if (this.view === 1) {
      this.lookYaw = MathUtils.clamp(this.lookYaw, -1.4, 1.4);
      this.cockpit!.frame(r, pos, look, this.lookYaw, this.lookPitch, g.viewCamera.aspect);
      return 73 + r.speed01 * 5;
    }
    const profile = this.view === 2;
    const bearing = profile ? angle + 2.19 : angle;
    const elevation = MathUtils.clamp((profile ? .132 : .267) + this.lookPitch - .36 * r.pitch, -1.37, 1.46);
    const length = ((profile ? 18.6 : r.helicopter ? 13.67 : 16.41) + r.speed01 * 2.6)
      * Math.max(1, 1.07 / Math.max(.32, g.viewCamera.aspect));
    const range = Math.cos(elevation) * length;
    pos.set(this.aim.x - Math.sin(bearing)*range, Math.max(r.ground + .68, this.aim.y + Math.sin(elevation)*length),
      this.aim.z - Math.cos(bearing)*range);
    const ray = this.vector.subVectors(pos,this.aim);
    const dist = ray.length();
    const h = g.physics.raycastInto(this.hit, this.aim, ray.normalize(), dist, {groups:Groups.STATIC});
    if (h) pos.copy(this.aim).addScaledVector(ray, Math.max(.24,h.toi-.45));
    if (h && h.toi < 4.56) this.rig!.root.visible = false;
    look.copy(this.aim);
    if (!profile) {
      look.x += Math.sin(angle)*3.43;
      look.z += Math.cos(angle)*3.43;
      look.y += .53 + r.pitch*3.8;
    }
    return profile ? 47 : 56 + r.speed01 * 7;
  }

  private exitPoint(run: FlightModel): Parking | undefined {
    for (const offset of [Math.PI/2,-Math.PI/2,0,Math.PI]) {
      const angle = run.heading + offset;
      const x = run.x + 2.83 * Math.sin(angle), z = run.z + 2.83 * Math.cos(angle);
      const y = this.sample(x,z);
      if (Math.abs(y-run.y) > .48 || y < SEA + .04) continue;
      const step = { x, y: y+.092, z, heading: angle + Math.PI };
      if (this.game.physics.canStandAt(step)) return step;
    }
    return undefined;
  }

  close(returnToBase = false, exit?: Parking): void {
    const r = this.run;
    if (!r) return;
    const g = this.game, landing = exit ?? this.returnPoint!;
    if (r.helicopter) this.parking = exit ? { x:r.x, y:r.y, z:r.z, heading:r.heading } : PAD;
    this.run = undefined;
    this.rig = undefined;
    if (this.cockpit) this.cockpit.root.visible = false;
    this.plane?.animate(0, 0, 0);
    this.heli?.animate(0, 0, 0);
    this.park();
    this.wake.clear();
    if (this.tour?.active) this.tour.toggle(r);
    if (this.engine) g.audio.stop(this.engine);
    this.engine = undefined;
    g.input.popBlocker('flight');
    this.hud.visible(false);
    if (g.systems.has('player')) {
      const hero = g.player.entity;
      hero.object3d.visible = true;
      hero.sport = null;
      hero.moveSpeed01 = 0;
      if (returnToBase && hero.isAlive && !hero.mounted && !g.state.interior) {
        hero.teleport(landing, landing.heading);
        g.camera.setOrbit(landing.heading + Math.PI, .167);
      }
    }
    if (g.systems.has('camera')) g.camera.snap();
  }

  reset(): void {
    this.close();
    this.parking = PAD;
    this.park();
  }

  dispose(): void {
    this.close();
    if (this.hull) this.game.physics.removeCollider(this.hull);
    this.releaseMooring();
    this.heli?.dispose();
    this.plane?.dispose();
    this.cockpit?.dispose();
    this.traffic?.dispose();
    this.sock?.removeFromParent();
    this.wake.dispose();
    this.tour?.dispose();
    this.hud.dispose();
    this.game.navigation?.removeBlip('air-parked');
    this.game.navigation?.removeBlip('bay-airport');
  }
}
