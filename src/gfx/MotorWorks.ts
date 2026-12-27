import {
  BoxGeometry, BufferGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial,
} from 'three';
import type { VehicleArchetypeId } from '../core/peers';
import { fixture } from './Atelier';
import { carLayout } from './CarBuilder';

type Part = 'Paint' | 'Glass' | 'Trim';
export const BODY_PARTS: readonly Part[] = ['Paint', 'Glass', 'Trim'];

export function coachwork(id: VehicleArchetypeId, part: Part): BufferGeometry | undefined {
  return fixture(id[0].toUpperCase() + id.slice(1) + part)?.geometry;
}

export function enamel(part: Part) {
  if (part === 'Glass') return new MeshStandardMaterial({ vertexColors: true, roughness: .173, metalness: .21,
    transparent: true, opacity: .44, side: DoubleSide, depthWrite: false });
  const paint = part === 'Paint';
  return new MeshStandardMaterial({ vertexColors: true, side: DoubleSide,
    roughness: paint ? .303 : .511, metalness: paint ? .256 : .124 });
}

/** Standalone copy for the workshop and network vehicles. It shares the exact
 * geometry and axle layout used in moving traffic without owning the GLB. */
export class DisplayCar {
  readonly root = new Group();
  readonly paint = enamel('Paint');
  private readonly trim = enamel('Trim');
  private readonly glass = enamel('Glass');
  private readonly bulb = new BoxGeometry();
  private readonly headlight = new MeshBasicMaterial({ color: 0xfff1c7 });
  private readonly taillight = new MeshBasicMaterial({ color: 0xda311e });
  private readonly top = new MeshBasicMaterial();
  private readonly wheels: Mesh[] = [];

  constructor(readonly id: VehicleArchetypeId) {
    for (const part of BODY_PARTS) {
      const geo = coachwork(id, part);
      if (!geo) continue;
      const panel = new Mesh(geo, part === 'Glass' ? this.glass : part === 'Paint' ? this.paint : this.trim);
      panel.castShadow = part !== 'Glass';
      panel.receiveShadow = true;
      this.root.add(panel);
    }
    const wheel = fixture('RoadWheel');
    for (const p of carLayout(id).parts) {
      let obj: Mesh;
      if (p.kind === 'wheel' && wheel) {
        obj = new Mesh(wheel.geometry, this.trim);
        obj.rotation.order = 'YXZ';
        this.wheels.push(obj);
      } else if (p.kind === 'headlight' || p.kind === 'taillight' || p.kind === 'lightbar' || p.kind === 'taxiSign') {
        this.top.color.setHex(p.kind === 'taxiSign' ? 0xffc249 : 0x4777d5);
        obj = new Mesh(this.bulb, p.kind === 'headlight' ? this.headlight : p.kind === 'taillight' ? this.taillight : this.top);
      } else continue;
      obj.position.copy(p.offset);
      obj.scale.copy(p.size);
      this.root.add(obj);
    }
  }

  roll(delta: number, steer = 0): void {
    for (const tyre of this.wheels) {
      tyre.rotation.x += delta;
      if (tyre.position.z > 0) tyre.rotation.y = -steer;
    }
  }

  dispose(): void {
    this.root.removeFromParent();
    this.bulb.dispose();
    for (const m of [this.headlight, this.taillight, this.top, this.glass, this.trim, this.paint]) m.dispose();
  }
}
