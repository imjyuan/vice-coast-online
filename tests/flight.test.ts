import { describe, expect, it } from 'vitest';
import { Group, Vector3 } from 'three';
import { CEILING, FlightModel, ROTATE_SPEED, SEA, shortest, type Controls } from '../src/systems/flight/FlightModel';
import { APERTURE, GATES, throughGate, Tour } from '../src/systems/flight/Tour';
import { ROUNDS, stepArc } from '../src/systems/weapons/Launchers';
import { FLOATS, PAD } from '../src/world/city/AirStation';

const dt = 1 / 60;
const sand = () => PAD.y;
const sea = () => SEA;
function advance(r: FlightModel, seconds: number, input: Partial<Controls>, terrain = r.helicopter ? sand : sea) {
  const stick = { throttle: 0, steer: 0, lift: 0, ...input };
  for (let i = 0; i < Math.round(seconds / dt); i++) r.step(dt, stick, terrain);
}

describe('coastal flight', () => {
  it('keeps skids on the pad before liftoff and holds a stable hover without drift', () => {
    const r = new FlightModel('helicopter');
    expect(r.stopped).toBe(true);
    advance(r, 2, { throttle: 1 });
    expect(r.distance).toBe(0);
    advance(r, 3, { lift: 1 });
    expect(r.height).toBeGreaterThan(37);
    advance(r, 2, {});
    const y = r.y;
    advance(r, 3, {});
    expect(r.y).toBeCloseTo(y, 3);
    expect(r.x).toBe(PAD.x);
    expect(r.z).toBe(PAD.z);
    advance(r, 8, { lift: -1 });
    expect(r.stopped).toBe(true);
    expect(r.y).toBe(PAD.y);
  });

  it('banks into a turn, damps the bank and can reverse', () => {
    const r = new FlightModel('helicopter');
    advance(r, 2, { lift: 1 });
    advance(r, 1.5, { throttle: 1, steer: -1 });
    expect(r.heading).toBeLessThan(PAD.heading);
    expect(r.roll).toBeGreaterThan(.18);
    expect(r.speed).toBeGreaterThan(15);
    advance(r, 3, {});
    expect(r.roll).toBeCloseTo(0, 4);
    expect(r.speed).toBe(0);
    advance(r, 2, { throttle: -1 });
    expect(r.speed).toBe(-12);
  });

  it('respects the ceiling and hovers above the water even with descent held', () => {
    const r = new FlightModel('helicopter');
    advance(r, 28, { lift: 1 });
    expect(r.y).toBeCloseTo(CEILING);
    advance(r, 34, { lift: -1 }, sea);
    expect(r.stopped).toBe(false);
    expect(r.height).toBeGreaterThan(2.2);
    expect(r.height).toBeLessThan(5);
    expect(r.assist).toBeGreaterThan(0);
  });

  it('requires water speed to lift the floats, climbs automatically and glides to a full stop', () => {
    const r = new FlightModel('seaplane');
    advance(r, 4, { lift: 1 });
    expect(r.stopped).toBe(true);
    advance(r, 2, { throttle: 1 });
    expect(r.speed).toBeLessThan(ROTATE_SPEED);
    expect(r.height).toBe(0);
    advance(r, 2, { throttle: 1 });
    expect(r.height).toBeGreaterThan(5);
    expect(r.onSurface).toBe(false);
    advance(r, 3, {});
    expect(r.height).toBeGreaterThan(14);
    expect(r.x).toBeGreaterThan(FLOATS.x + 120);
    advance(r, 7, { throttle: -1, lift: -1 });
    expect(r.y).toBe(SEA);
    expect(r.speed).toBe(0);
    expect(r.stopped).toBe(true);
  });

  it('arrests a low approach before a steep ridge and clears it without jumping through a roof', () => {
    const r = new FlightModel('seaplane');
    const hill = (x: number) => x > 1100 && x < 1158 ? 72 : SEA;
    let crossed = false, assist = false;
    for (let i = 0; i < 60 * 18 && r.x < 1170; i++) {
      const y = r.y;
      r.step(dt, { throttle: 1, lift: 0, steer: 0 }, hill);
      expect(Math.abs(r.y - y)).toBeLessThan(.4);
      if (r.assist > 0) assist = true;
      if (hill(r.x) > 0) {
        expect(r.y).toBeGreaterThan(71);
        expect(r.onSurface).toBe(false);
        crossed = true;
      }
    }
    expect(assist && crossed).toBe(true);
  });

  it('brings both aircraft back from the outer approach before releasing the controls', () => {
    for (const kind of ['helicopter','seaplane'] as const) {
      const r = new FlightModel(kind);
      advance(r, 4, { throttle: 1, lift: 1 });
      let boundary = false;
      for (let i = 0; i < 60 * 45; i++) {
        advance(r, dt, { throttle: 1 });
        if (r.returning) boundary = true;
        if (boundary && !r.returning) break;
      }
      expect(boundary).toBe(true);
      expect(r.returning).toBe(false);
      expect(r.x).toBeLessThan(1332);
      expect(r.y).toBeGreaterThan(42);
      expect(Math.abs(shortest(r.heading + Math.PI/2))).toBeLessThan(.65);
    }
  });
});

describe('island circuit', () => {
  it('uses a swept circular aperture and only registers the active gate', () => {
    const gate = GATES[0];
    const pass = (y: number) => throughGate(0, { ...gate, x:gate.x-80, y }, { ...gate, x:gate.x+80, y });
    expect(pass(gate.y + APERTURE - .01)).toBe(true);
    expect(pass(gate.y + APERTURE + .01)).toBe(false);
    expect(throughGate(0,gate,gate)).toBe(false);
    const world = new Group(), tour = new Tour(world);
    expect(tour.update(1,gate)).toBe(false);
    tour.toggle(FLOATS);
    for (const [i, p] of GATES.entries()) {
      expect(tour.goal).toBe(p);
      expect(tour.update(.25, p)).toBe(true);
      expect(tour.passed).toBe(i+1);
    }
    expect(tour.elapsed).toBe(2.25);
    expect(tour.active).toBe(false);
    expect(tour.update(.5, gate)).toBe(false);
    tour.toggle(FLOATS);
    expect(tour.passed).toBe(0);
    tour.dispose();
    expect(world.children).toHaveLength(0);
  });
});

describe('launchers', () => {
  it('keeps the grenade preview and physics path equal for different step sizes', () => {
    for (const count of [24, 60, 134, 267]) {
      const { speed, gravity, fuse } = ROUNDS.grenade;
      const travel = new Vector3(), p = new Vector3(), v = new Vector3(0, .6, .8).multiplyScalar(speed);
      for (let i = 0; i < count; i++) {
        stepArc(v, gravity, fuse/count, travel);
        p.add(travel);
      }
      expect(p.y).toBeCloseTo(speed*.6*fuse - gravity*fuse*fuse/2, 8);
      expect(p.z).toBeCloseTo(speed*.8*fuse, 8);
      expect(v.y).toBeCloseTo(speed*.6 - gravity*fuse, 8);
    }
  });

  it('never bends a rocket away from the launch bearing', () => {
    const def = ROUNDS.rocket;
    const bearing = new Vector3(1,2,-3).normalize();
    const velocity = bearing.clone().multiplyScalar(def.speed);
    const travel = new Vector3();
    stepArc(velocity, def.gravity, def.fuse, travel);
    expect(travel.length()).toBeCloseTo(def.speed * def.fuse);
    expect(travel.normalize().dot(bearing)).toBeCloseTo(1, 10);
  });
});
