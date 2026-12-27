import { describe, expect, it } from 'vitest';
import { BEACON, LIGHT_LIFT, LIGHT_MARKS, LIGHT_TOP, atLight, landingAtLight, lightLevel } from '../src/world/city/BeaconSite';
import { afloat } from '../src/systems/interiors/Regatta';
import { bearingError } from '../src/systems/interiors/BeaconWatch';

describe('North light', () => {
  it('restores both windings independently at the same horizontal coordinates', () => {
    for (let n = 0; n <= BEACON.steps; n++) {
      const angle = Math.PI - 4 * Math.PI * n / BEACON.steps;
      const h = BEACON.deck * n / BEACON.steps;
      const p = landingAtLight(2.6 * Math.sin(angle), h + .06, 2.6 * Math.cos(angle));
      expect(lightLevel(p), 'step ' + n).toBeCloseTo(BEACON.y + h);
    }
  });
  it('does not pull swimmers, the approach or the sealed shaft onto the gallery', () => {
    expect(lightLevel(LIGHT_LIFT.above)).toBeCloseTo(LIGHT_TOP);
    expect(lightLevel(LIGHT_LIFT.console)).toBeCloseTo(LIGHT_TOP);
    expect(lightLevel(LIGHT_LIFT.below)).toBeCloseTo(BEACON.y);
    expect(lightLevel(landingAtLight(0, 0, 0))).toBeNull();
    expect(lightLevel(landingAtLight(-12, 0, 0))).toBeNull();
    expect(lightLevel(landingAtLight(-3, -1.7, 0))).toBeNull();
    expect(atLight(landingAtLight(2.5, 40, 0))).toBe(false);
  });
  it('keeps hulls out of the reef, bridge and marks, with a channel past the reef', () => {
    expect(afloat(BEACON.x, BEACON.z, 0)).toBe(false);
    expect(afloat((BEACON.x+BEACON.bridge)/2, BEACON.z, Math.PI/2)).toBe(false);
    expect(afloat(BEACON.x + 28, BEACON.z, 0)).toBe(true);
    for (const p of LIGHT_MARKS) expect(afloat(p.x, p.z, p.bearing)).toBe(false);
  });
  it('aligns the actual buoys and takes the shortest bearing across north', () => {
    for (const [i, p] of LIGHT_MARKS.entries()) {
      const a = Math.atan2(p.x-BEACON.x, p.z-BEACON.z);
      expect(bearingError(i, a + 4*Math.PI)).toBeCloseTo(0);
      expect(bearingError(i, a - .2)).toBeCloseTo(.2);
      expect(bearingError(i, a + .2)).toBeCloseTo(-.2);
    }
  });
});
