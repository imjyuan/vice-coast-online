import { PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { CoastView } from '../src/gfx/CoastView';
import { SilverGull, BIRD_PERCH } from '../src/world/city/SilverGulls';

describe('Coastal camera bounds', () => {
  it('keeps all four corner rays at zoom, wide ratios and steep pitches', () => {
    const cam=new PerspectiveCamera(60,1,.1,600);
    const cone=new CoastView();
    for (const f of [15,42,60,87]) for (const ratio of [.47,1.77,2.8]) {
      cam.aspect=ratio;
      cam.fov=f;
      cam.updateProjectionMatrix();
      for (const pitch of [-1.55,-1.02,-.38,.16,.92,1.45]) for (const yaw of [-2.4,0,.021,1.1,2.88]) {
        cam.rotation.set(pitch,yaw,0,'YXZ');
        cone.set(cam);
        for (const x of [-1,0,1]) for (const y of [-1,0,1]) {
          const p=new Vector3(x,y,1).unproject(cam);
          expect(cone.includes(p.x,p.z,.0001)).toBe(true);
        }
      }
    }
  });
  it('omits distant trees behind the viewer but keeps close shadow casters', () => {
    const cone=new CoastView();
    const cam=new PerspectiveCamera(60,1.77,.1,100);
    cone.set(cam);
    expect(cone.includes(0,80,20)).toBe(false);
    expect(cone.includes(0,10,20)).toBe(true);
    expect(cone.includes(40,-40,0)).toBe(true);
    const rev=cone.revision;
    cam.rotation.y=.005;
    cone.set(cam);
    expect(cone.revision).toBe(rev);
    cam.rotation.y=Math.PI;
    cone.set(cam);
    expect(cone.includes(0,80,20)).toBe(true);
  });
});

describe('Shore birds', () => {
  it('starts in the same place, clears the landing and settles on the next safe lap', () => {
    const b=new SilverGull(BIRD_PERCH,0);
    b.update(0,0,false);
    const start=b.pos.clone();
    b.scare(.2);
    b.update(.1,.1,false);
    expect(b.pos).toEqual(start);
    let max=0;
    for (let k=1;k<=632;k++) {
      b.update(k/60,1/60,true);
      max=Math.max(max,b.pos.y);
    }
    expect(max).toBeGreaterThan(4);
    expect(b.airborne).toBe(true);
    for (let k=633;k<=1256;k++) b.update(k/60,1/60,false);
    expect(b.airborne).toBe(false);
    expect(b.pos).toEqual(start);
  });
  it('does not jump up or land on the player if the approach is interrupted', () => {
    const b=new SilverGull(BIRD_PERCH,2);
    b.scare(0);
    let highestDelta=0;
    for (let k=0;k<750;k++) {
      const y=b.pos.y;
      b.update(k/60,1/60,k>595);
      highestDelta=Math.max(highestDelta,Math.abs(b.pos.y-y));
    }
    expect(highestDelta).toBeLessThan(.16);
    expect(b.airborne).toBe(true);
  });
});
