import { Group, type Object3D } from 'three';
import type { V3 } from '../../core/entities';
import type { PedTypeId } from '../../data/peds';
import type { Ped } from '../../entities/Ped';
import { CastActor, type CastMotion } from '../../gfx/CastActor';
import { getLoadedModel, type CastKey } from '../../gfx/ModelAssets';
import { PLAYER_CAST } from '../../gfx/PedBuilder';
import { PedConfig } from './config';

const TYPE_VARIANTS: Record<PedTypeId, readonly CastKey[]> = {
  beachgoer: ['sol', 'reef', 'kai', 'nika'],
  tourist: ['sol', 'kai', 'ben', 'omar'],
  clubber: ['luz', 'sol', 'kai'],
  business: ['ines', 'theo'],
  jogger: ['nika', 'reef'],
  elderly: ['omar'],
  worker: ['ben', 'axel', 'kai'],
  gang: ['axel', 'ben'],
  dealer: ['axel', 'kai', 'ben'],
  clerk: ['theo', 'ines', 'ben'],
  cop: ['vega'],
  swat: ['vega'],
  guard: ['vega'],
  lucia: [PLAYER_CAST.lucia],
  jason: [PLAYER_CAST.jason],
};

interface RiggedSlot {
  root: Group;
  actor: CastActor;
  elapsed: number;
  cadence: number;
  shaded: boolean;
}

function motionFor(ped: Ped): CastMotion {
  if (ped.pose.handsUp) return 'handsUp';
  if (ped.pose.punch) return 'punch';
  if (ped.pose.blocking) return 'block';
  if (ped.social) return ped.social.motion;
  if (ped.state === 'idleGroup' && ((ped.stateTime + ped.id * 1.2) % 6.8) < 2.92) return 'talk';
  if (ped.pose.speed01 >= 0.6) return 'run';
  if (ped.pose.speed01 >= 0.08) return 'walk';
  if (ped.pose.aiming) return 'aim';
  return 'idle';
}

/** Each pooled entity owns an independently posed clone of one of the Blender actors. */
export class PedRenderer {
  readonly capacity = PedConfig.sim.capacity;
  private readonly freeSlots: number[] = [];
  private readonly rigged: (RiggedSlot | undefined)[] = [];

  constructor(private readonly root: Group) {
    for (let k = this.capacity - 1; k >= 0; k--) this.freeSlots.push(k);
  }

  acquire(ped: Ped): number {
    const slot = this.freeSlots.pop();
    if (slot === undefined) return -1;
    const choices = TYPE_VARIANTS[ped.typeId as PedTypeId] ?? TYPE_VARIANTS.tourist;
    const preferred = choices[ped.id % choices.length];
    const key = getLoadedModel(preferred) ? preferred : choices.find((k) => getLoadedModel(k)) ?? 'sol';
    const tactical = ped.typeId === 'swat';
    let rig = this.rigged[slot];
    if (!rig || rig.actor.key !== key || rig.actor.tactical !== tactical) {
      rig?.actor.dispose();
      const root = rig?.root ?? new Group();
      const actor = new CastActor(key, tactical);
      root.visible = false;
      root.add(actor.root);
      if (!rig) this.root.add(root);
      rig = this.rigged[slot] = { root, actor, elapsed: 0, cadence: 0, shaded: true };
    }
    rig.elapsed = 0;
    rig.actor.play('idle');
    // Desynchronize pedestrians waiting side by side.
    rig.actor.update((ped.id * 0.71) % 2);
    return slot;
  }

  release(slot: number): void {
    const rig = this.rigged[slot];
    if (!rig) return;
    rig.root.visible = false;
    rig.actor.hold(null);
    this.freeSlots.push(slot);
  }

  fire(ped: Ped, id: string, direction: V3): Object3D | undefined {
    const rig = this.rigged[ped.instanceIndex];
    if (!rig?.root.visible || ped.handsUp) return;
    return rig.actor.fire(id, direction);
  }

  write(ped: Ped, dist2 = 0): void {
    const rig = this.rigged[ped.instanceIndex];
    if (!rig) return;
    const { actor, root } = rig;
    root.visible = ped.active && dist2 < (ped.vehicle ? 44 ** 2 : 135 ** 2);
    if (!root.visible) return;
    actor.distance(dist2);
    // Keep roots interpolated at full speed. At long range the skin only
    // needs a few poses per second and falls outside the sun's shadow map.
    rig.cadence = dist2 < 22 ** 2 ? 0 : dist2 < 48 ** 2 ? 1 / 30 : dist2 < 80 ** 2 ? 1 / 16 : 1 / 9;
    const shaded = !ped.vehicle && dist2 < 39 ** 2;
    if (shaded !== rig.shaded) {
      actor.root.traverse(part => { part.castShadow = shaded; });
      rig.shaded = shaded;
    }
    if (ped.vehicle) {
      const v = ped.vehicle as typeof ped.vehicle & { archetype?: { id: string; dims: { width: number } } };
      const heading = v.heading ?? ped.heading;
      const isBike = (v.archetype?.dims.width ?? 2) < 1.1;
      const seatX = isBike ? 0 : ped.seat % 2 === 1 ? -0.38 : 0.38;
      const seatY = isBike ? 0.22 : 0.16;
      const seatZ = isBike ? -0.12 : ped.seat >= 2 ? -0.75 : 0.08;
      const sinH = Math.sin(heading);
      const cosH = Math.cos(heading);
      root.position.set(
        v.position.x + seatX * cosH + seatZ * sinH,
        v.position.y + seatY,
        v.position.z - seatX * sinH + seatZ * cosH,
      );
      root.rotation.set(0, heading, 0, 'YXZ');
      actor.fitSeat(v.archetype?.id);
      actor.hold(null);
      actor.play(ped.seat === 0 ? isBike ? 'ride' : 'drive' : 'sit');
      return;
    }
    root.position.copy(ped.position);
    if (ped.ragdolled) {
      root.quaternion.copy(ped.bodyQuat);
    } else {
      root.rotation.set(-ped.pose.fallen * (Math.PI / 2), ped.heading, 0, 'YXZ');
      root.position.y += ped.pose.fallen * 0.15;
    }
    actor.fitSeat();
    // Ambient civilians may defend themselves, but keep their hands free
    // for normal street activity. An actual shot always retains its muzzle.
    const drawn = ped.isCop || ped.typeId === 'guard' || ped.typeId === 'gang' || ped.typeId === 'dealer'
      || ped.state === 'fight' || ped.pose.aiming || actor.firing;
    actor.hold(drawn && ped.isAlive && !ped.ragdolled && !ped.pose.fallen && !ped.pose.handsUp && !ped.social ? ped.weaponId : null);
    actor.play(motionFor(ped), ped.pose.aiming, ped.pose.aiming ? ped.aimDirection : undefined, ped.velocity);
  }

  commit(dt = 0): void {
    for (const rig of this.rigged) {
      if (!rig?.root.visible) continue;
      rig.elapsed += dt;
      if (rig.actor.firing || rig.elapsed + 1e-6 >= rig.cadence) {
        rig.actor.update(rig.elapsed);
        rig.elapsed = 0;
      }
    }
  }

  dispose(): void {
    for (const rig of this.rigged) {
      if (!rig) continue;
      rig.actor.dispose();
      this.root.remove(rig.root);
    }
  }
}
