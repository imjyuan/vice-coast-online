import { describe, expect, it } from 'vitest';
import { Group, InstancedMesh, Matrix4, Vector3 } from 'three';
import { Config } from '../src/core/Config';
import type { Physics } from '../src/physics/Physics';
import { makeWeatherTexture } from '../src/world/CoastalSky';
import { beachGeometry } from '../src/world/city/BeachResort';
import { BEACH_X, isOnLand } from '../src/world/city/Ground';
import { PierWheel } from '../src/world/city/PierWheel';
import type { StaticEntities } from '../src/world/city/StaticEntities';

describe('Vice Beach', () => {
  it('meets the boardwalk, covers the sand collider and closes the gap below the water', () => {
    const geometry = beachGeometry(BEACH_X);
    const shore = Config.world.island.x1;
    const center = (BEACH_X + shore) / 2;
    geometry.computeBoundingBox();
    const box = geometry.boundingBox!;
    expect(box.min.x + center).toBeCloseTo(BEACH_X);
    expect(box.max.x + center).toBeCloseTo(shore);
    expect(box.min.y).toBeLessThan(Config.world.waterLevel);
    expect(box.max.y).toBeCloseTo(0);
    expect(isOnLand(shore, 50)).toBe(true);
    expect(isOnLand(shore + 0.1, 50)).toBe(false);
    geometry.dispose();
  });

  it('keeps the cabins upright on a full turn and removes the pier collision bodies on disposal', () => {
    const bodies = new Set<object>();
    const physics = {
      addStaticCuboid: () => {
        const body = {};
        bodies.add(body);
        return body;
      },
      removeCollider: (body: object) => bodies.delete(body),
    } as unknown as Physics;
    const root = new Group();
    const wheel = new PierWheel(root, physics, {} as StaticEntities);
    expect(bodies.size).toBeGreaterThan(0);
    const cabins: InstancedMesh[] = [];
    root.traverse(obj => { if (obj instanceof InstancedMesh) cabins.push(obj); });
    expect(cabins.length).toBeGreaterThan(0);
    const matrix = new Matrix4();
    for (const elapsed of [0, 15, 29, 58, 87, 116]) {
      wheel.update(elapsed, .8);
      root.updateMatrixWorld(true);
      for (const mesh of cabins) {
        for (let i = 0; i < mesh.count; i++) {
          mesh.getMatrixAt(i, matrix);
          matrix.premultiply(mesh.matrixWorld);
          expect(new Vector3(0, 1, 0).transformDirection(matrix).y).toBeCloseTo(1);
          const p = new Vector3().setFromMatrixPosition(matrix);
          expect(Math.hypot(p.x - 961, p.y - 20)).toBeCloseTo(14);
        }
      }
    }
    wheel.dispose();
    expect(bodies.size).toBe(0);
    expect(root.children).toHaveLength(0);
  });

  it('generates the same cloud and ripple data independently of game simulation', () => {
    const first = makeWeatherTexture(), second = makeWeatherTexture();
    expect(Buffer.from(first.image.data!).equals(Buffer.from(second.image.data!))).toBe(true);
    first.dispose();
    second.dispose();
  });
});
