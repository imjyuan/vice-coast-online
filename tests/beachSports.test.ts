import { describe, expect, it } from 'vitest';
import { Intervals } from '../src/systems/interiors/Intervals';
import { BALL_RADIUS, COURTS, SandVolley } from '../src/systems/interiors/SandVolley';

const still = { x: 0, z: 0, held: false, press: false };

function match(seed: number, dt: number, play: boolean) {
  const m = new SandVolley(false, seed);
  for (let t = 0; t < 120 && m.phase !== 'over'; t += dt) {
    const serve = m.phase === 'serve' && m.serving;
    const catchBall = play && m.toHome && m.phase === 'rally';
    const strike = serve || catchBall && m.timeLeft < .27;
    const dx = m.receive.x - m.home.x, dz = m.receive.z - m.home.z;
    const x = strike ? (m.away.x > 0 ? -1 : 1) : catchBall && Math.abs(dx) > .142 ? Math.sign(dx) : 0;
    const z = catchBall && !strike && Math.abs(dz) > .15 ? Math.sign(dz) : 0;
    m.update(dt, { x, z, press: serve, held: catchBall });
  }
  return m;
}

describe('sand volleyball', () => {
  for (const court of COURTS) {
    it(court.name + ' supports a complete rally, a win and a conceded match', () => {
      const victory = match(court.z + 13, 1/60, true);
      expect(victory.phase).toBe('over');
      expect(victory.homeScore).toBe(3);
      expect(victory.contacts).toBeGreaterThan(3);
      expect(victory.best).toBeGreaterThanOrEqual(3);
      expect(victory.won).toBe(true);
      const loss = match(court.z + 13, 1/13, false);
      expect(loss.phase).toBe('over');
      expect([loss.homeScore, loss.awayScore]).toEqual([0, 3]);
      loss.update(.45, { ...still, press: true });
      expect(loss.awayScore).toBe(3);
    });
  }

  it('requires a serve press, checks clearance on the actual net plane and detects a low return at low frame rates', () => {
    const m = new SandVolley(true, 42);
    m.update(.1, { ...still, held: true });
    expect(m.phase).toBe('serve');
    m.update(.1, { ...still, press: true });
    expect(m.phase).toBe('rally');
    const t = -m.ball.z / m.velocity.z;
    const y = m.ball.y + m.velocity.y * t - .5 * 9.81 * t * t;
    expect(y).toBeGreaterThan(2.286 + BALL_RADIUS);
    m.ball.set(1.3, 1.81, .2);
    m.velocity.set(0, -.01, -6.2);
    m.update(.09, still);
    expect(m.phase).toBe('point');
    expect(m.last).toBe('触网');
    expect(m.awayScore).toBe(1);
    expect(m.ball.z).toBeGreaterThan(0);
  });

  it('keeps the player on the near court and accepts a buffered return only within reach', () => {
    const m = new SandVolley(false, 3);
    m.phase = 'rally';
    m.toHome = true;
    m.timeLeft = 2;
    m.receive.copy(m.home);
    m.ball.set(0, 2.19, 5.51);
    m.velocity.set(0, -2, 2);
    m.update(.034, { ...still, press: true });
    expect(m.contacts).toBe(0);
    m.update(.1, still);
    expect(m.contacts).toBe(1);
    expect(m.toHome).toBe(false);
    m.home.set(4.29, 0, .861);
    m.update(.1, { ...still, x: 1, z: -1 });
    expect(m.home.x).toBeLessThanOrEqual(4.32);
    expect(m.home.z).toBeGreaterThanOrEqual(.85);
    expect(m.inRange).toBe(false);
  });
});

describe('indoor tempo run', () => {
  for (const hz of [10, 30, 90]) {
    it('tracks all five speed intervals at ' + hz + ' Hz', () => {
      const race = new Intervals();
      const targets = new Set<number>();
      for (let i = 0; i < 20 * hz && !race.done; i++) {
        targets.add(race.goal);
        const error = race.goal - race.speed;
        race.step(1 / hz, Math.abs(error) > .46 ? Math.sign(error) : 0);
      }
      expect([...targets]).toEqual(Intervals.goals);
      expect(race.passed).toBe(true);
      expect(race.score).toBe(100);
      const distance = race.distance;
      expect(distance).toBeGreaterThan(54);
      race.step(100, -1);
      expect(race.distance).toBe(distance);
    });
  }

  it('cannot pass while standing idle or simply holding either key', () => {
    for (const key of [-1,0,1]) {
      const run = new Intervals();
      run.step(28, key);
      expect(run.done).toBe(true);
      expect(run.passed).toBe(false);
      expect(run.speed).toBeGreaterThanOrEqual(Intervals.min);
      expect(run.speed).toBeLessThanOrEqual(Intervals.max);
    }
  });
});
