import { MathUtils } from 'three';
import { Config } from '../../core/Config';
import { FLOATS, JETTY } from '../../world/city/AirStation';
import { BEACON, LIGHT_MARKS } from '../../world/city/BeaconSite';
import { BERTH, moorings, SLIP, YACHT } from '../../world/city/Moorings';

export const ROUTE = [
  { x: 1016, z: 319 }, { x: 1098, z: 272 }, { x: 1124, z: 136 },
  { x: 1105, z: 36 }, { x: 1046, z: -3 }, { x: 968, z: 46 },
  { x: 969, z: 172 }, { x: 1002, z: 248 }, { x: 1004, z: 309 },
] as const;
export const REGATTA_TIME = 75;
export const REGATTA_BONUS = 320;
export const MARK_RADIUS = 13.25;
const land = Config.world.island;
const barriers = [
  [land.x0, land.x1, land.z0, land.z1],
  [934, 985.2, -4.98, 4.98],
  [BEACON.bridge, BEACON.x-12, BEACON.z-2.36, BEACON.z+2.36],
  [954, 969, -13.67, -3.3],
  [JETTY.start, JETTY.end, JETTY.z - JETTY.half, JETTY.z + JETTY.half],
  // The seaplane is always moored when the local player is at the helm.
  [FLOATS.x - 3.36, FLOATS.x + 3.36, FLOATS.z - 1.48, FLOATS.z + 1.48],
  [SLIP.start, SLIP.end, SLIP.z - SLIP.half - .3, SLIP.z + SLIP.half + .3],
  [YACHT.x - 9.1, YACHT.x + 8.34, YACHT.z - 2.65, YACHT.z + 2.65],
];
const vessels = moorings.map(([x,z,heading,scale]) => ({
  x, z, sin: Math.sin(heading), cos: Math.cos(heading), beam: 1.93 * scale, length: 6.84 * scale,
}));

/** Three overlapping sections follow the keel. Turning beside a pier can
 * touch with the bow even when the boat's centre is still in open water. */
const hull = [[-1.98, 1.18], [0, 1.17], [1.93, 1.04]];
export function afloat(x: number, z: number, heading: number): boolean {
  const sin = Math.sin(heading), cos = Math.cos(heading);
  for (const [distance, r] of hull) {
    const px = x + sin * distance, pz = z + cos * distance;
    if (px < 239 || px > 1220 || Math.abs(pz) > 567) return false;
    if ((px-BEACON.x)**2 + (pz-BEACON.z)**2 < (15.9+r)**2) return false;
    for (const [x0, x1, z0, z1] of barriers) {
      if (px < x0 - r || px > x1 + r || pz < z0 - r || pz > z1 + r) continue;
      const dx = px - MathUtils.clamp(px, x0, x1), dz = pz - MathUtils.clamp(pz, z0, z1);
      if (dx * dx + dz * dz < r * r) return false;
    }
    for (const mark of LIGHT_MARKS) if ((px-mark.x)**2 + (pz-mark.z)**2 < (.73+r)**2) return false;
    for (const v of vessels) {
      const dx = px - v.x, dz = pz - v.z;
      if (Math.abs(dx) > 12 || Math.abs(dz) > 12) continue;
      const u = (dx * v.cos - dz * v.sin) / (r + v.beam);
      const t = (dx * v.sin + dz * v.cos) / (r + v.length);
      if (u * u + t * t < 1.06) return false;
    }
  }
  return true;
}

export function deltaAngle(angle: number): number {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}

/** Fixed small integration steps ensure the narrow piers and buoys cannot be
 * skipped by a long animation frame. The race clock starts at first throttle. */
export class Regatta {
  x: number = BERTH.x;
  z: number = BERTH.z;
  heading: number = BERTH.heading;
  speed = 0;
  rudder = 0;
  elapsed = 0;
  distance = 0;
  passed = 0;
  impact = 0;
  started = false;
  get target() { return this.timed ? ROUTE[this.passed] : undefined; }
  get finished() { return this.timed && this.passed === ROUTE.length; }
  get expired() { return this.timed && !this.finished && this.elapsed >= REGATTA_TIME; }

  constructor(readonly timed: boolean) {}

  update(dt: number, throttle: number, steer: number, brake = false): void {
    if (throttle !== 0) this.started = true;
    if (!this.started || dt <= 0 || !Number.isFinite(dt)) return;
    const steps = Math.ceil(dt * 100);
    const h = dt / steps;
    for (let i = 0; i < steps && !this.finished && !this.expired; i++) {
      this.elapsed += h;
      this.impact = Math.max(0, this.impact - h);
      const drag = .15 + .012 * Math.abs(this.speed);
      const push = throttle > 0 ? 8.96 : throttle < 0 ? this.speed > 0 ? -10 : -3.33 : 0;
      this.speed = brake ? MathUtils.damp(this.speed, 0, 4.09, h)
        : MathUtils.clamp(this.speed + h * (push - this.speed * drag), -5.25, 22);
      this.rudder = MathUtils.damp(this.rudder, steer, 8.1, h);
      const turn = this.rudder * (.48 + .97 * Math.min(1, Math.abs(this.speed) * .15)) * (this.speed < -.5 ? -1 : 1);
      const heading = deltaAngle(this.heading + turn * h);
      if (afloat(this.x, this.z, heading)) this.heading = heading;
      const dx = Math.sin(this.heading) * this.speed * h, dz = Math.cos(this.heading) * this.speed * h;
      if (afloat(this.x + dx, this.z + dz, this.heading)) {
        this.x += dx;
        this.z += dz;
        this.distance += Math.abs(this.speed) * h;
      } else {
        this.speed = -Math.sign(this.speed) * MathUtils.clamp(Math.abs(this.speed) * .29, 1.97, 4.35);
        this.impact = .83;
      }
      const next = this.target;
      if (next && (next.x - this.x) ** 2 + (next.z - this.z) ** 2 <= MARK_RADIUS ** 2 && this.elapsed <= REGATTA_TIME) {
        this.passed++;
      }
    }
  }
}
