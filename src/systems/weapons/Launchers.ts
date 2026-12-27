import {
  BackSide, CylinderGeometry, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  SphereGeometry, Sprite, SpriteMaterial, Vector3, type Object3D,
} from 'three';
import type { Entity, V3 } from '../../core/entities';
import type { Game } from '../../core/Game';
import { WEAPONS } from '../../data/weapons';
import { flashTexture } from '../../gfx/Effects';
import { Groups, type RaycastHit } from '../../physics/Physics';
import type { MultiplayerSystem } from '../multiplayer';
import type { FireParams } from './Hitscan';

export type Launcher = 'rocket' | 'grenade';
export const isLauncher = (id: string): id is Launcher => id === 'rocket' || id === 'grenade';
export const ROUNDS = {
  rocket: { speed: 79, gravity: 0, fuse: WEAPONS.rocket.range / 79, radius: 8.8, force: 26000 },
  grenade: { speed: 31, gravity: 16, fuse: 2.23, radius: 6.3, force: 17000 },
};
const targets = Groups.STATIC | Groups.VEHICLE | Groups.PED;
const forward = new Vector3(0, 0, 1);

interface Round {
  id: Launcher;
  serial: number;
  from: string | null;
  owner: 'player' | Entity;
  exclude?: Entity;
  damage: number;
  mesh: Group;
  velocity: Vector3;
  age: number;
  nextPuff: number;
  level: string | null;
  bounces: number;
  resting: boolean;
}

export function stepArc(v: Vector3, gravity: number, dt: number, travel: Vector3): void {
  travel.copy(v).multiplyScalar(dt);
  travel.y -= .5 * gravity * dt * dt;
  v.y -= gravity * dt;
}

/** Swept projectiles. The shooter resolves the world hit, including any bounces.
 * Other clients render a prediction until the shooter's burst packet arrives. */
export class Launchers {
  readonly rounds: Round[] = [];
  private serial = 0;
  private readonly body = new CylinderGeometry(.058, .058, .52, 10).rotateX(Math.PI / 2);
  private readonly ember = new SpriteMaterial({ map: flashTexture(), color: 0xffd997, depthWrite: false, toneMapped: false });
  private readonly nose = new CylinderGeometry(.012, .06, .15, 10).rotateX(Math.PI / 2);
  private readonly jet = new CylinderGeometry(.076, .003, .73, 10).rotateX(Math.PI / 2);
  private readonly sphere = new SphereGeometry(1, 10, 7);
  private readonly lacquer = new MeshStandardMaterial({ color: 0x20485d, roughness: .4 });
  private readonly glow = new MeshBasicMaterial({ color: 0xffda71, toneMapped: false });
  private readonly light = new MeshBasicMaterial({ color: 0xff762e, toneMapped: false });
  private readonly ink = new MeshBasicMaterial({ color: 0xffcd53, toneMapped: false });
  private readonly edge = new MeshBasicMaterial({ color: 0x132b39, side: BackSide, toneMapped: false });
  private readonly outlines = new InstancedMesh(this.sphere, this.edge, 24);
  private readonly dots = new InstancedMesh(this.sphere, this.ink, 24);
  private readonly matrix = new Matrix4();
  private readonly travel = new Vector3();
  private readonly start = new Vector3();
  private readonly direction = new Vector3();
  private readonly cursor = new Vector3();
  private readonly vector = new Vector3();
  private readonly hit: RaycastHit = {
    entity: null, point: new Vector3(), normal: new Vector3(), toi: 0, collider: null as unknown as RaycastHit['collider'],
  };

  constructor(private readonly game: Game) {
    this.outlines.frustumCulled = this.dots.frustumCulled = false;
    this.outlines.visible = this.dots.visible = false;
    this.dots.name = 'Grenade trajectory';
    game.actorsRoot.add(this.outlines, this.dots);
  }

  private spawn(id: Launcher, serial: number, origin: V3, direction: V3, from: string | null, p?: FireParams): void {
    const mesh = new Group();
    mesh.name = id;
    if (id === 'rocket') {
      const cone = new Mesh(this.nose, this.light);
      cone.position.z = .33;
      const fire = new Mesh(this.jet, this.glow);
      fire.position.z = -.61;
      const core = new Sprite(this.ember);
      core.position.z = -.968;
      core.scale.setScalar(.95);
      core.renderOrder = 12;
      mesh.add(new Mesh(this.body, this.lacquer), cone, fire, core);
    } else {
      const orb = new Mesh(this.sphere, this.light);
      orb.scale.setScalar(.098);
      const band = new Mesh(this.body, this.glow);
      band.scale.set(1.79, 1.79, .137);
      mesh.add(orb, band);
    }
    this.game.actorsRoot.add(mesh);
    mesh.position.copy(origin);
    const velocity = new Vector3().copy(direction).normalize();
    mesh.quaternion.setFromUnitVectors(forward, velocity);
    this.rounds.push({
      id, serial, from, mesh, velocity: velocity.multiplyScalar(ROUNDS[id].speed),
      owner: p?.shooter ?? 'player', exclude: p?.exclude ?? undefined,
      damage: WEAPONS[id].damage * (p?.damageMultiplier ?? 1),
      age: 0, nextPuff: .025, bounces: 0, resting: false, level: this.game.state.interior,
    });
  }

  /** Resolve parallax once at launch. Sweep from the shoulder first so a long
   * barrel poking through a shop wall cannot shoot through it. */
  private solution(id: Launcher, eye: V3, ray: V3, muzzle: V3, exclude: Entity | null, player: boolean, tip?: Object3D): void {
    const physics = this.game.physics;
    const h = physics.raycastInto(this.hit, eye, ray, WEAPONS[id].range, { groups: targets, exclude: exclude ?? undefined });
    this.cursor.copy(eye).addScaledVector(ray, h?.toi ?? WEAPONS[id].range);
    this.start.copy(muzzle);
    if (player) {
      const chest = this.vector.copy(this.game.player.position);
      chest.y += 1.42;
      this.start.copy(chest).addScaledVector(this.game.camera.right(this.travel), .16);
      this.start.addScaledVector(ray, id === 'rocket' ? .92 : .71);
      // The newly selected prop can still have its bind transform on the
      // first fixed step. A forward-facing tip at the feet is not a muzzle.
      if (tip && tip.getWorldDirection(this.travel).dot(ray) > .986) {
        tip.getWorldPosition(this.travel);
        if (this.travel.distanceToSquared(this.start) < .52 ** 2) this.start.copy(this.travel);
      }
      const delta = this.travel.subVectors(this.start, chest);
      const length = delta.length();
      const wall = physics.raycastInto(this.hit, chest, delta.normalize(), length + .09, { groups: targets, exclude: exclude ?? undefined });
      if (wall) this.start.copy(chest).addScaledVector(delta, Math.max(0, wall.toi - .08));
    }
    this.direction.subVectors(this.cursor, this.start).normalize();
    if (this.direction.dot(ray) < .45) this.direction.copy(ray);
  }

  launch(id: Launcher, p: FireParams, anchor?: Object3D): void {
    this.solution(id, p.origin, p.direction, p.muzzle, p.exclude, p.shooter === 'player', anchor);
    const origin = this.start.clone();
    const direction = this.direction.clone();
    const shotId = ++this.serial;
    this.spawn(id, shotId, origin, direction, null, p);
    this.game.particles?.emit('muzzleFlash', origin, { direction, anchor, scale: 1.38 });
    this.game.audio.play(p.def.sounds.fire, { position: origin });
    this.game.events.emit('weapon:fired', { weaponId: id, shooter: p.shooter, shotId, origin, direction });
  }

  preview(visible: boolean, eye: V3, ray: V3, tip?: Object3D): void {
    this.outlines.visible = this.dots.visible = visible;
    if (!visible) return;
    this.solution('grenade', eye, ray, this.start, this.game.player.entity, true, tip);
    const { speed, gravity, fuse } = ROUNDS.grenade;
    this.cursor.copy(this.start);
    this.vector.copy(this.direction).multiplyScalar(speed);
    this.dots.count = 0;
    for (let i = 0; i < 24; i++) {
      stepArc(this.vector, gravity, fuse / 24, this.travel);
      const length = this.travel.length();
      const h = this.game.physics.raycastInto(this.hit, this.cursor, this.travel.normalize(), length, { groups: targets });
      this.cursor.addScaledVector(this.travel, h ? Math.max(0, h.toi - .03) : length);
      const size = h ? .133 : .021 + .0051 * i;
      if (h) this.cursor.addScaledVector(h.normal, .109);
      this.dots.setMatrixAt(i, this.matrix.makeScale(size, size, size).setPosition(this.cursor));
      const border = size * (h ? 1.23 : 1.57);
      this.outlines.setMatrixAt(i, this.matrix.makeScale(border, border, border).setPosition(this.cursor));
      this.dots.count++;
      if (h || this.cursor.y <= -.35) break;
    }
    this.outlines.count = this.dots.count;
    this.outlines.instanceMatrix.needsUpdate = this.dots.instanceMatrix.needsUpdate = true;
  }

  remote(from: string, id: Launcher, serial: number, origin: V3, direction: V3, burst?: boolean): void {
    if (burst) {
      const i = this.rounds.findIndex(r => r.from === from && r.serial === serial && r.id === id);
      if (i < 0) return;
      this.remove(i);
      this.game.particles?.emit('explosion', origin, { scale: ROUNDS[id].radius / 6 });
      this.game.audio.play('explosion.large', { position: origin });
    } else if (this.rounds.length < 48) {
      this.spawn(id, serial, origin, direction, from);
      this.game.audio.play(WEAPONS[id].sounds.fire, { position: origin });
    }
  }

  update(dt: number): void {
    for (let i = this.rounds.length - 1; i >= 0; i--) {
      const shot = this.rounds[i];
      if (this.game.state.interior !== shot.level) { this.remove(i); continue; }
      const spec = ROUNDS[shot.id];
      const step = Math.min(dt, spec.fuse - shot.age);
      shot.age += dt;
      const at = shot.mesh.position;
      if (step > 0 && !shot.resting) this.advance(shot, step);
      if (shot.from) {
        // A late or dropped relay message must not leave an object behind.
        if (shot.age > spec.fuse + 1) this.remove(i);
        continue;
      }
      if (shot.age + 1e-6 >= spec.fuse || (shot.resting && shot.id === 'rocket')) {
        this.remove(i);
        if (shot.owner === 'player') this.game.events.emit('weapon:detonated', {
          weaponId: shot.id, shotId: shot.serial, point: at.clone(), radius: spec.radius,
        });
        this.game.damage?.explode(at, spec.radius, shot.damage, spec.force, shot.owner);
      }
    }
  }

  private advance(shot: Round, dt: number): void {
    const { velocity: v, mesh, id } = shot;
    const at = mesh.position;
    stepArc(v, ROUNDS[id].gravity, dt, this.travel);
    const len = this.travel.length();
    const d = this.travel.normalize();
    const h = this.game.physics.raycastInto(this.hit, at, d, len + .055, {
      groups: shot.from ? Groups.STATIC : shot.owner === 'player' ? targets : targets | Groups.PLAYER,
      exclude: shot.exclude,
    });
    const peer = !shot.from && shot.owner === 'player'
      ? this.game.systems.get<MultiplayerSystem>('multiplayer')?.projectileContact(at, d, len) ?? Infinity : Infinity;
    if (peer <= len && peer < (h?.toi ?? Infinity)) {
      at.addScaledVector(d, peer);
      shot.age = ROUNDS[id].fuse;
    } else if (h) {
      at.addScaledVector(d, Math.max(0, h.toi - .056));
      if (id === 'rocket' || h.entity?.kind === 'ped' || h.entity?.kind === 'player' || h.entity?.kind === 'vehicle') {
        shot.resting = true;
        if (!shot.from) shot.age = ROUNDS[id].fuse;
      } else {
        v.reflect(h.normal).multiplyScalar(.54);
        // The previous offset was along the shot ray. At grazing angles
        // that left the centre inside the floor for the next bounce.
        at.addScaledVector(h.normal, .088 + .056 * Math.min(0, d.dot(h.normal)));
        if (++shot.bounces >= 4 || v.lengthSq() < 5) shot.resting = true;
        this.game.audio.play('weapon.grenade.bounce', { position: at });
        this.game.particles?.emit('sparks', at, { direction: h.normal, scale: .4 });
      }
    } else {
      at.addScaledVector(d, len);
    }
    if (at.y < -.35 && !shot.level) {
      at.y = -.35;
      this.game.particles?.emit('impactWater', at, { scale: 1.4 });
      shot.resting = true;
      if (!shot.from) shot.age = ROUNDS[id].fuse;
    }
    mesh.quaternion.setFromUnitVectors(forward, d);
    if (shot.age >= shot.nextPuff && !shot.resting) {
      shot.nextPuff += id === 'rocket' ? .016 : .073;
      const tail = this.vector.copy(at).addScaledVector(d, id === 'rocket' ? -.92 : -.08);
      this.game.particles?.emit('exhaust', tail, { scale: id === 'rocket' ? 1 : .47 });
    }
  }

  private remove(i: number): void {
    this.rounds[i].mesh.removeFromParent();
    this.rounds.splice(i, 1);
  }

  clear(): void {
    while (this.rounds.length) this.remove(this.rounds.length - 1);
    this.outlines.visible = this.dots.visible = false;
  }

  dispose(): void {
    this.clear();
    this.ember.map?.dispose();
    this.ember.dispose();
    this.dots.removeFromParent();
    this.outlines.removeFromParent();
    for (const part of [this.outlines, this.edge, this.dots, this.sphere, this.jet, this.nose, this.body, this.ink, this.lacquer, this.light, this.glow]) part.dispose();
  }
}
