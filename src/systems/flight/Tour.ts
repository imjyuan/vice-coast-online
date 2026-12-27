import { DoubleSide, Group, Mesh, MeshBasicMaterial, RingGeometry, Vector3 } from 'three';
import type { V3 } from '../../core/entities';
import { FLOATS } from '../../world/city/AirStation';

export const GATES: readonly V3[] = [
  { x: 1128, y: 33, z: -232 },
  { x: 1242, y: 58, z: 10 },
  { x: 1145, y: 78, z: 354 },
  { x: 761, y: 105, z: 543 },
  { x: 353, y: 128, z: 263 },
  { x: 318, y: 132, z: -176 },
  { x: 600, y: 101, z: -536 },
  { x: 970, y: 65, z: -446 },
  { x: 1130, y: 45, z: -236 },
];
export const APERTURE = 23;
export const FLIGHT_BONUS = 1750;

/** Plane crossing on the swept path. A pass beside or above the ring does
 * not count, even on a slow device or a very high-speed approach. */
export function throughGate(i: number, a: V3, b: V3): boolean {
  const gate = GATES[i], prev = GATES[i-1] ?? FLOATS;
  const dx = gate.x - prev.x, dz = gate.z - prev.z;
  const first = (a.x - gate.x) * dx + (a.z - gate.z) * dz;
  const last = (b.x - gate.x) * dx + (b.z - gate.z) * dz;
  if (first * last > 0 || first === last) return false;
  const t = first / (first-last);
  return Math.hypot(a.x + (b.x-a.x)*t - gate.x, a.y + (b.y-a.y)*t - gate.y, a.z + (b.z-a.z)*t - gate.z) <= APERTURE;
}

export class Tour {
  private readonly gate = new Group();
  private readonly rim = new Mesh(new RingGeometry(APERTURE, APERTURE + 2.17, 96),
    new MeshBasicMaterial({ color: 0x10384b, side: DoubleSide }));
  private readonly signal = new Mesh(new RingGeometry(APERTURE + .35, APERTURE + 1.81, 96),
    new MeshBasicMaterial({ color: 0xffbd44, toneMapped: false, side: DoubleSide }));
  private readonly dash = new Mesh(new RingGeometry(APERTURE + 2.36, APERTURE + 3.28, 16, 1, 0, .39),
    new MeshBasicMaterial({ color: 0x75ffda, toneMapped: false, side: DoubleSide }));
  private readonly pieces = new Group();
  private readonly last = new Vector3();
  active = false;
  passed = 0;
  elapsed = 0;
  get goal() { return this.active ? GATES[this.passed] : undefined; }

  constructor(parent: Group) {
    this.gate.name = 'Island air circuit';
    this.gate.visible = false;
    this.gate.add(this.rim, this.signal, this.pieces);
    this.signal.position.z = -.061;
    const reverse = this.signal.clone();
    reverse.position.z = .061;
    this.gate.add(reverse);
    for (let i = 0; i < 10; i++) {
      const part = this.dash.clone();
      part.rotation.z = i * Math.PI * .2;
      this.pieces.add(part);
    }
    parent.add(this.gate);
  }

  toggle(at: V3): void {
    this.active = this.gate.visible = !this.active;
    this.passed = this.elapsed = 0;
    this.last.copy(at);
    this.place();
  }

  private place(): void {
    const target = this.goal;
    if (!target) return;
    const previous = GATES[this.passed - 1] ?? FLOATS;
    this.gate.position.copy(target);
    this.gate.rotation.y = Math.atan2(target.x - previous.x, target.z - previous.z);
    this.signal.material.color.setHex(this.passed + 1 === GATES.length ? 0x34f5b3 : 0xffbd44);
  }

  update(dt: number, at: V3): boolean {
    if (!this.active) return false;
    this.elapsed += dt;
    this.pieces.rotation.z += dt * .24;
    const crossed = throughGate(this.passed, this.last, at);
    this.last.copy(at);
    if (!crossed) return false;
    this.passed++;
    if (this.passed === GATES.length) this.active = this.gate.visible = false;
    else this.place();
    return true;
  }

  dispose(): void {
    this.gate.removeFromParent();
    for (const m of [this.rim, this.signal, this.dash]) {
      m.geometry.dispose();
      m.material.dispose();
    }
  }
}
