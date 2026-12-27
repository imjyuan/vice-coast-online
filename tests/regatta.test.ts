import { describe, expect, it } from 'vitest';
import { Journal } from '../src/systems/interiors/Journal';
import { afloat, deltaAngle, REGATTA_TIME, Regatta, ROUTE } from '../src/systems/interiors/Regatta';
import { BERTH, moorings } from '../src/world/city/Moorings';

describe('Port Mirador', () => {
  it('admits water on each side of the island and rejects piers, shore, berths and sailboat hulls', () => {
    expect(afloat(BERTH.x, BERTH.z, BERTH.heading)).toBe(true);
    for (const mark of ROUTE) expect(afloat(mark.x, mark.z, 0)).toBe(true);
    for (const [x,z] of [[297,23],[691,-440],[1101,282],[777,460]]) expect(afloat(x,z,0)).toBe(true);
    for (const [x,z] of [[809,60],[977,0],[959,-7],[947,315],[953,310],[963,594],[1257,-88]]) {
      expect(afloat(x,z,0)).toBe(false);
    }
    for (const [x,z,heading] of moorings) expect(afloat(x,z,heading)).toBe(false);
    expect(afloat(942.18, 220, 0)).toBe(true);
    expect(afloat(942.18, 220, -Math.PI / 2)).toBe(false);
  });

  it('keeps boats out of the air station without closing the adjacent channel', () => {
    expect(afloat(951, -234, 0)).toBe(false);
    expect(afloat(965.4, -229.62, Math.PI / 2)).toBe(false);
    expect(afloat(965.4, -222, Math.PI / 2)).toBe(true);
    expect(afloat(978, -234, 0)).toBe(true);
    const boat = new Regatta(false);
    Object.assign(boat, { x: 965.4, z: -220, speed: 21, heading: Math.PI });
    boat.update(.46, 1, 0);
    expect(boat.impact).toBeGreaterThan(0);
    expect(boat.z).toBeGreaterThan(-225.3);
  });

  it('keeps a forward or reversing launch from tunnelling through the pier during a long frame', () => {
    for (const dir of [1, -1]) {
      const boat = new Regatta(false);
      boat.x = 975;
      boat.z = dir > 0 ? -12 : -8.5;
      boat.speed = 21 * dir;
      boat.heading = dir === 1 ? 0 : Math.PI;
      boat.update(.46, dir, 0);
      expect(boat.z).toBeLessThan(-5);
      expect(boat.impact).toBeGreaterThan(0);
      boat.update(1.04, dir, 0);
      expect(boat.z).toBeLessThan(-5);
      expect(afloat(boat.x, boat.z, boat.heading)).toBe(true);
      expect(boat.passed).toBe(0);
    }
  });

  it('does not start a timer at the berth or award out-of-order marks', () => {
    const run = new Regatta(true);
    run.update(31, 0, 0);
    expect(run.elapsed).toBe(0);
    Object.assign(run, ROUTE[3]);
    run.update(.1, 1, 0);
    expect(run.passed).toBe(0);
    run.update(REGATTA_TIME, 0, 0);
    expect(run.expired).toBe(true);
    expect(run.finished).toBe(false);
    const previous = run.x;
    run.update(4.1, 1, 1);
    expect(run.x).toBe(previous);
  });

  for (const fps of [12, 30, 60, 144]) it('completes all nine marks under throttle and steering alone at ' + fps + ' Hz', () => {
    const run = new Regatta(true);
    let collisions = 0;
    for (let i = 0; i < fps * REGATTA_TIME && run.target; i++) {
      const {x,z} = run.target;
      const angle = deltaAngle(Math.atan2(x - run.x,z - run.z) - run.heading) - .151 * run.rudder;
      const throttle = Math.abs(angle) < .566 || run.speed < 10 ? 1 : 0;
      run.update(1 / fps, throttle, Math.abs(angle) < .025 ? 0 : Math.sign(angle),
        Math.abs(angle) > 1.14 && run.speed > 11);
      if (run.impact > 0) collisions++;
    }
    expect(collisions).toBe(0);
    expect(run.finished).toBe(true);
    expect(run.passed).toBe(9);
    expect(run.elapsed).toBeLessThan(50);
    expect(run.distance).toBeGreaterThan(680);
  });

  it('persists a best time and a daily stamp without restoring the voyage itself', () => {
    const j = new Journal();
    j.regatta = 4123;
    expect(j.firstToday('regatta:south', 2)).toBe(true);
    const saved = j.serialize();
    const next = new Journal();
    next.restore(saved, []);
    expect(next.regatta).toBe(4123);
    expect(next.firstToday('regatta:south', 2)).toBe(false);
    expect(next.firstToday('regatta:south', 3)).toBe(true);
    next.restore({ ...saved, regatta: -1 }, []);
    expect(next.regatta).toBe(0);
    next.restore({ ...saved, regatta: REGATTA_TIME * 100 + 1 }, []);
    expect(next.regatta).toBe(0);
  });
});
