import { MathUtils, Vector3 } from 'three';

export const COURTS = [
  { x: 909, y: 0, z: 66, rival: 'nika', name: '白沙球场' },
  { x: 907, y: 0, z: -139, rival: 'reef', name: '北湾球场' },
  { x: 909, y: 0, z: 197, rival: 'sol', name: '南湾球场' },
] as const;
export type Court = typeof COURTS[number];
export type Phase = 'serve' | 'rally' | 'point' | 'over';
export interface VolleyKeys { x: number; z: number; press: boolean; held: boolean }
export const BALL_RADIUS = .132;
const G = 9.81;
const NET = 2.286;
const clamp = MathUtils.clamp;

/** Court-local simulation. +Z belongs to the player. Flight uses exact
 * constant-gravity integration, including the time of crossing the net.
 * Aim for an in-bounds landing. The guide marks where to stand to pass. */
export class SandVolley {
  readonly home = new Vector3(0, 0, 6.68);
  readonly away = new Vector3(0, 0, -4.4);
  readonly ball = new Vector3(0, 1.17, 6.21);
  readonly velocity = new Vector3();
  readonly receive = new Vector3();
  readonly landing = new Vector3();
  phase: Phase = 'serve';
  serving = true;
  toHome = false;
  homeScore = 0;
  awayScore = 0;
  hits = 0;
  best = 0;
  age = 0;
  timeLeft = 0;
  homePass = 0;
  awayPass = 0;
  homeSpeed = 0;
  awaySpeed = 0;
  last = '';
  contacts = 0;
  private buffer = 0;
  private pick = 0;
  private delay = 0;
  private cpuSpeed = 0;

  constructor(readonly friendly: boolean, readonly seed: number) {}

  get won(): boolean { return this.homeScore >= 3; }
  get inRange(): boolean { return this.home.distanceToSquared(this.receive) < (this.friendly ? 2.03 : 1.56) ** 2; }
  get playable(): boolean {
    return this.phase === 'rally' && this.toHome && this.velocity.y < 0 && this.ball.y < 2.09
      && this.ball.y > .32 && this.ball.z > .2 && this.inRange;
  }

  private next(): number {
    // Reproducible per game day and venue, independent of the city RNG.
    const n = Math.sin((this.seed + ++this.pick * 83) * 12.9898) * 43758.5453;
    return n - Math.floor(n);
  }

  private flight(player: boolean, x: number, z: number, duration: number): void {
    this.phase = 'rally';
    this.toHome = !player;
    this.age = 0;
    this.contacts++;
    this.buffer = 0;
    this.hits++;
    this.best = Math.max(this.best, this.hits);
    if (player) this.homePass = .61;
    else this.awayPass = .61;
    this.landing.set(x, BALL_RADIUS, z);
    const start = this.ball;
    // Short drops from right at the net need a little more clearance.
    const ratio = clamp(start.z / (start.z - z), .045, .955);
    const base = MathUtils.lerp(start.y, BALL_RADIUS, ratio);
    const clearance = Math.max(0, NET + BALL_RADIUS + .13 - base);
    duration = Math.max(duration, Math.sqrt(2 * clearance / (G * ratio * (1 - ratio))));
    this.timeLeft = duration;
    this.velocity.subVectors(this.landing, start).divideScalar(duration);
    this.velocity.y += G * duration * .5;
    // Descending contact at about chest height. Feet stand half a metre
    // behind that point so the bump physically meets the dropping ball.
    const t = (this.velocity.y + Math.sqrt(Math.max(0, this.velocity.y ** 2 + 2 * G * (start.y - 1.22)))) / G;
    this.receive.copy(this.ball).addScaledVector(this.velocity, t);
    this.receive.y = 0;
    this.receive.z += player ? -.46 : .46;
  }

  private strike(keys: VolleyKeys): void {
    const serving = this.phase === 'serve';
    const sign = this.away.x >= 0 ? -1 : 1;
    const exact = !serving && this.home.distanceToSquared(this.receive) < 1.13;
    const side = keys.x || (this.friendly ? sign : 0);
    const x = side ? side * (serving ? 2.57 : exact ? 3.74 : 3.33) : this.home.x * .39;
    const depth = keys.z > 0 ? -2.87 : keys.z < 0 ? -7.35 : -5.76;
    this.delay = serving ? .13 : .29 + this.next() * .29;
    this.cpuSpeed = (this.friendly ? 2.62 : 3.78) + this.next() * .42;
    this.flight(true, x, depth, serving ? 1.79 : exact ? 1.47 : 1.65);
  }

  private cpuStrike(): void {
    const wide = this.friendly ? 2.19 : 3.44;
    const x = (this.next() * 2 - 1) * wide;
    const z = this.friendly ? 4.62 + this.next() * 1.82 : 2.96 + this.next() * 4.24;
    this.flight(false, x, z, this.friendly ? 2.05 : 1.62 + .23 * this.next());
  }

  private point(player: boolean, message: string): void {
    if (player) this.homeScore++; else this.awayScore++;
    this.last = message;
    this.phase = 'point';
    this.age = 0;
    this.serving = player;
    this.velocity.multiplyScalar(.243);
    this.velocity.y = Math.abs(this.velocity.y) * .34;
    this.ball.y = Math.max(BALL_RADIUS, this.ball.y);
    this.homeSpeed = this.awaySpeed = 0;
  }

  private reset(): void {
    this.phase = 'serve';
    this.hits = this.age = this.buffer = 0;
    this.home.set(0, 0, this.serving ? 6.68 : 4.41);
    this.away.set(0, 0, this.serving ? -4.41 : -6.68);
    this.velocity.set(0, 0, 0);
    this.ball.set(0, 1.17, this.serving ? 6.21 : -6.21);
  }

  update(dt: number, keys: VolleyKeys): void {
    if (this.phase === 'over') return;
    dt = clamp(dt, 0, .1);
    this.age += dt;
    this.homePass = Math.max(0, this.homePass - dt);
    this.awayPass = Math.max(0, this.awayPass - dt);
    if (this.phase === 'point') {
      this.ball.addScaledVector(this.velocity, dt);
      this.velocity.y -= G * dt;
      if (this.ball.y < BALL_RADIUS) {
        this.ball.y = BALL_RADIUS;
        this.velocity.y = Math.abs(this.velocity.y) * .28;
        this.velocity.x *= .65;
        this.velocity.z *= .65;
      }
      if (this.age > 1.34) {
        if (this.won || this.awayScore >= 3) this.phase = 'over';
        else this.reset();
      }
      return;
    }

    const input = Math.hypot(keys.x, keys.z);
    this.homeSpeed = input && (this.phase === 'rally' || !this.serving) ? 5.91 : 0;
    const step = this.homeSpeed * dt / (input || 1);
    this.home.x = clamp(this.home.x + keys.x * step, -4.32, 4.32);
    this.home.z = clamp(this.home.z + keys.z * step, .85, 8.33);
    if (this.phase === 'serve') {
      if (this.serving && keys.press) this.strike(keys);
      else if (!this.serving && this.age > 1.21) this.cpuStrike();
      return;
    }

    this.buffer = keys.press ? .29 : Math.max(0, this.buffer - dt);
    const previousZ = this.ball.z;
    this.ball.addScaledVector(this.velocity, dt);
    this.ball.y -= .5 * G * dt * dt;
    this.velocity.y -= G * dt;
    this.timeLeft -= dt;
    if (previousZ * this.ball.z < 0) {
      const ago = this.ball.z / this.velocity.z;
      const netY = this.ball.y - this.velocity.y * ago - .5 * G * ago * ago;
      if (netY < NET + BALL_RADIUS) {
        this.ball.z = Math.sign(previousZ) * BALL_RADIUS;
        this.velocity.z *= -.4;
        this.point(this.toHome, '触网');
        return;
      }
    }

    this.awaySpeed = 0;
    if (!this.toHome && this.age >= this.delay) {
      const d = this.away.distanceTo(this.receive);
      this.awaySpeed = d > .09 ? this.cpuSpeed : 0;
      if (d > 0) this.away.lerp(this.receive, Math.min(1, this.cpuSpeed * dt / d));
      if (this.velocity.y < 0 && this.ball.y <= 1.37 && this.ball.y >= .38 && this.ball.z < 0 && d < 1.12) {
        this.cpuStrike();
        return;
      }
    } else if (this.playable && (this.buffer > 0 || (keys.held && this.ball.y < 1.43))) {
      this.strike(keys);
      return;
    }
    if (this.ball.y <= BALL_RADIUS || this.timeLeft <= 0) {
      const inside = Math.abs(this.landing.x) <= 4 && Math.abs(this.landing.z) <= 8;
      const player = inside ? !this.toHome : this.toHome;
      this.ball.copy(this.landing);
      this.point(player, !inside ? '界外' : player ? '对方没接到' : '来球落地');
    }
  }
}
