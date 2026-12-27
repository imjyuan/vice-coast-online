import { MathUtils } from 'three';
import { Config } from '../../core/Config';
import { FLOATS, PAD } from '../../world/city/AirStation';

export type FlightKind = 'helicopter' | 'seaplane';
export type Elevation = (x: number, z: number) => number;
export interface Controls { throttle: number; steer: number; lift: number }
export interface Parking { x: number; y: number; z: number; heading: number }
export const SEA = Config.world.waterLevel;
export const CEILING = 226;
export const ROTATE_SPEED = 19;
export const shortest = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = MathUtils.clamp, damp = MathUtils.damp;
const approach = (a: number, b: number, step: number) => a + clamp(b-a, -step, step);

/** Metres / seconds throughout. The player drives pitch via vertical speed,
 * yaw via a damped rudder and roll follows the actual lateral acceleration.
 * A forward terrain probe limits closing speed until a ridge is cleared. */
export class FlightModel {
  x: number;
  y: number;
  z: number;
  heading: number;
  speed = 0;
  climb = 0;
  roll = 0;
  pitch = 0;
  rudder = 0;
  power = 0;
  distance = 0;
  ground: number;
  onSurface = true;
  assist = 0;
  returning = false;
  elapsed = 0;
  private departed = false;
  private obstacle = SEA;
  private probeTime = 0;

  constructor(readonly kind: FlightKind, parked: Parking = kind === 'helicopter' ? PAD : FLOATS) {
    this.x = parked.x;
    this.y = this.ground = parked.y;
    this.z = parked.z;
    this.heading = parked.heading;
  }

  get helicopter(): boolean { return this.kind === 'helicopter'; }
  get height(): number { return Math.max(0, this.y - this.ground); }
  get stopped(): boolean { return this.onSurface && Math.abs(this.speed) < 1.4; }
  get speed01(): number { return Math.min(1, Math.abs(this.speed) / (this.helicopter ? 39 : 63)); }

  step(dt: number, input: Controls, sample: Elevation): void {
    if (dt <= 0) return;
    const heli = this.helicopter;
    this.elapsed += dt;
    this.assist = Math.max(0, this.assist - dt);
    const away = Math.max(Math.abs(this.x - 737) / 700, Math.abs(this.z) / 844);
    // Turn away from the outer water boundary well before the rendered sea ends.
    if (away > 1) this.returning = true;
    else if (away < .85) this.returning = false;
    const headingHome = shortest(Math.atan2(PAD.x - this.x, PAD.z - this.z) - this.heading);
    const steer = this.returning ? clamp(headingHome * 1.58, -1, 1) : input.steer;
    const throttle = this.returning ? (Math.abs(headingHome) > .79 ? 0 : 1) : input.throttle;
    const lift = this.returning ? (this.y < 49 ? 1 : 0) : input.lift;

    this.rudder = damp(this.rudder, steer, heli ? 5.9 : 3.35, dt);
    const turnRate = heli ? 1.48 - .66 * this.speed01 :
      this.onSurface ? .78 * clamp(Math.abs(this.speed) / 5, .36, 1) : 1.03 - .47 * this.speed01;
    const turn = this.rudder * turnRate;
    this.heading = shortest(this.heading + turn * dt);
    const s = Math.sin(this.heading), c = Math.cos(this.heading);
    let requested = 0;
    if (heli) {
      const moving = !this.onSurface && this.height > .32;
      const desired = moving ? throttle * (throttle < 0 ? 12 : 39) : 0;
      this.speed = approach(this.speed, desired, dt * (throttle === 0 || !moving ? 14.4 : 10.8));
      this.power = approach(this.power, 1, 1.78 * dt);
      if (this.power > .54) requested = lift * (lift >= 0 ? 15 : 10);
    } else {
      // Water drag, an assisted take-off run and a shallow glide on approach.
      if (this.onSurface) {
        this.speed = approach(this.speed, throttle > 0 ? 27 : 0, (throttle < 0 ? 13.3 : throttle ? 8.3 : 4.9) * dt);
        if (this.speed >= ROTATE_SPEED && (lift > 0 || (throttle > 0 && lift === 0 && this.speed > 22))) {
          requested = 6.5;
          this.departed = true;
        }
      } else {
        this.speed = approach(this.speed, throttle > 0 ? 63 : throttle < 0 ? 14 : 32,
          (throttle > 0 ? 9.5 : throttle < 0 ? 12.5 : 2.9) * dt);
        const authority = clamp((this.speed - 13) / 20, .2, 1);
        requested = lift * (lift >= 0 ? 16.4 * authority : 12.4);
        if (this.departed && lift === 0) requested = 6.7;
        if (lift < 0 || throttle < 0 || this.y > 14) this.departed = false;
        if (this.speed < ROTATE_SPEED && lift <= 0) requested = Math.min(requested, -3.9);
      }
      this.power = approach(this.power, .32 + .49 * this.speed01 + .19 * Math.max(0, throttle), dt * 1.42);
    }

    const moving = Math.abs(this.speed) > .06;
    const sign = this.speed < 0 ? -1 : 1;
    this.probeTime -= dt;
    if (this.probeTime <= 0) {
      this.probeTime = .075;
      const ahead = this.speed * (heli ? 1.72 : 2.16);
      this.obstacle = SEA;
      if (moving && !this.onSurface) {
        for (const f of [.23, .52, .81, 1]) {
          this.obstacle = Math.max(this.obstacle, sample(this.x + s * ahead * f, this.z + c * ahead * f));
        }
      }
    }

    // Sample the next footprint across the wing tips as well as the nose.
    const move = this.speed * dt;
    const nx = this.x + move * s, nz = this.z + move * c;
    const width = heli ? 3.82 : 6.17;
    let base = Math.max(SEA, sample(nx, nz));
    const edge = (side: number, forward: number) => sample(nx + c * side + s * forward, nz - s * side + c * forward);
    const nose = edge(0, sign * (heli ? 4.67 : 4.26));
    const left = edge(-width, 0), right = edge(width, 0);
    const rotor = Math.max(left, right, nose, edge(0, -sign * (heli ? 6.2 : 4.8)));
    const sea = base <= SEA + .012;
    // Floats may taxi alongside the jetty. Keep the wing at least a metre above it.
    const clear = Math.max(base, nose - .18, left - 1.5, right - 1.5, rotor - 1.72);
    const threat = Math.max(clear, this.obstacle);
    let allowed = true;
    if (clear > this.y + .31) {
      allowed = false;
      this.speed = approach(this.speed, 0, dt * 58);
      if (!this.onSurface) requested = Math.max(requested, 14);
      this.assist = .56;
      base = this.ground;
    }
    if (!this.onSurface && (moving || !heli) && threat > .46 && this.y < threat + 7) {
      requested = Math.max(requested, clamp((threat + 7 - this.y) * 1.93, 1, 17));
      this.assist = .38;
    }
    if (allowed) {
      this.x = nx;
      this.z = nz;
      this.distance += Math.abs(move);
    }
    this.ground = base;
    const landable = heli ? !sea && rotor <= base + 1.02 : sea;
    const floor = base + (landable ? 0 : heli ? 2.3 : 6);
    if (!landable && this.y < floor + 1.4 && !this.onSurface) {
      requested = Math.max(requested, (floor + 1.4 - this.y) * 1.33);
      this.assist = .44;
    }
    if (requested < 0) requested = Math.max(requested, -Math.max(1.16, (this.y - floor) * 1.48));
    if (requested > 0) requested = Math.min(requested, (CEILING - this.y) * 2.3);
    this.climb = damp(this.climb, requested, heli ? 4.7 : 3.36, dt);
    this.y = Math.min(CEILING, this.y + this.climb * dt);
    if (this.y <= base + .034 && this.climb <= 0 && landable) {
      this.y = base;
      this.climb = 0;
      this.onSurface = true;
      this.departed = false;
    } else if (this.y > base + .04 || this.climb > .12) {
      this.onSurface = false;
    }
    const trim = heli ? .092 * this.climb / 15 - .218 * this.speed / 39 :
      Math.atan2(this.climb, Math.max(21, this.speed)) + .034;
    const bank = -Math.atan(turn * this.speed / (heli ? 48 : 39));
    this.pitch = damp(this.pitch, this.onSurface ? 0 : clamp(trim, -.365, .426), 3.63, dt);
    this.roll = damp(this.roll, this.onSurface ? 0 : clamp(bank, -.684, .684) * clamp(this.height / 6, 0, 1), 4.56, dt);
  }
}
