import { Group, Scene, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { TracerBuffer } from '../../src/systems/particles/TracerBuffer';

const start = new Vector3(0, 1.3, 0);
const end = new Vector3(0, 1.3, 20);
const position = (pool: TracerBuffer, name: 'trailStart' | 'trailEnd', i = 0) =>
  new Vector3().fromBufferAttribute(pool.mesh.geometry.getAttribute(name), i);

describe('travelling bullet trails', () => {
  it('waits for the current animation sample, then detaches and ends at the actual hit', () => {
    const pool = new TracerBuffer(4, .2);
    const s = new Scene(), tip = new Group();
    s.add(tip);
    pool.add(start, end, 0xff9933, 1, tip);
    tip.position.set(.18, 1.51, .9);
    pool.update(.28, 1280, 720);
    const origin = position(pool, 'trailStart');
    expect(origin.distanceTo(tip.position)).toBeLessThan(.001);
    const first = position(pool, 'trailEnd');
    expect(first.z).toBeGreaterThan(origin.z);
    expect(first.z).toBeLessThan(end.z);
    tip.position.x += 17;
    pool.update(.03, 1280, 720);
    expect(position(pool, 'trailStart')).toEqual(origin);
    expect(position(pool, 'trailEnd').z).toBeGreaterThan(first.z);
    pool.update(.1, 1280, 720);
    expect(position(pool, 'trailEnd').distanceTo(end)).toBeLessThan(.001);
    expect(position(pool, 'trailStart').z).toBeGreaterThan(origin.z);
    pool.update(.075, 1280, 720);
    expect(pool.activeCount).toBe(0);
    expect(pool.mesh.visible).toBe(false);
    pool.dispose();
  });

  it('retains a finite fallback for a despawned actor and ignores empty segments', () => {
    const pool = new TracerBuffer(4, .2);
    const s = new Scene(), arm = new Group(), tip = new Group();
    arm.add(tip);
    arm.position.set(8, 2, 3);
    s.add(arm);
    pool.add(start, end, 0xffccaa, 1, tip);
    pool.add(start, start, 0xffffff);
    arm.removeFromParent();
    pool.update(.01, 960, 540);
    expect(position(pool, 'trailStart').distanceTo(start)).toBeLessThan(.001);
    expect(pool.activeCount).toBe(1);
    expect(pool.mesh.material.depthTest).toBe(true);
    expect(pool.mesh.material.depthWrite).toBe(false);
    pool.dispose();
  });

  it('uses every slot at saturation and clears the entire batch with no extra draw', () => {
    const pool = new TracerBuffer(3, .2);
    for (let i = 0; i < 6; i++) pool.add(start.clone().setX(i), end, 0xffff00, i === 5 ? .55 : 1);
    pool.update(.1, 390, 750);
    expect(pool.mesh.geometry.instanceCount).toBe(3);
    expect([0, 1, 2].map(i => position(pool, 'trailStart', i).x)).toEqual([3, 4, 5]);
    pool.update(.17, 1440, 900);
    expect(pool.activeCount).toBe(2);
    expect(pool.mesh.material.uniforms.viewport.value.toArray()).toEqual([1440, 900]);
    pool.clear();
    expect(pool.activeCount).toBe(0);
    expect(pool.mesh.geometry.instanceCount).toBe(0);
    expect(pool.mesh.visible).toBe(false);
    pool.dispose();
  });
});
