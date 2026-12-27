import { describe, expect, it } from 'vitest';
import { Group, InstancedMesh, Matrix4, Vector3 } from 'three';
import { Config } from '../src/core/Config';
import type { Physics } from '../src/physics/Physics';
import { makeWeatherTexture } from '../src/world/CoastalSky';
import { beachGeometry } from '../src/world/city/BeachResort';
import { coastX, DRY_EDGE, intertidalTriangles, SHORE_ROWS, SAND_COLUMNS, SUBMERGED, WADE_COLUMNS } from '../src/world/city/Shore';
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
    expect(box.max.x + center).toBeCloseTo(SUBMERGED);
    expect(box.min.y).toBeCloseTo(Config.world.seabedDepth);
    expect(box.min.y).toBeLessThan(Config.world.waterLevel);
    expect(box.max.y).toBeCloseTo(0);
    expect(isOnLand(shore, 50)).toBe(true);
    expect(isOnLand(shore + 0.1, 50)).toBe(false);
    geometry.dispose();
  });

  it('uses exactly the same samples and diagonals for visible sand and collision across the full coast', () => {
    const { positions, triangles } = intertidalTriangles();
    const mesh = beachGeometry(BEACH_X);
    const p = mesh.getAttribute('position');
    const renderStride = SAND_COLUMNS + WADE_COLUMNS + 1;
    const center = (Config.world.island.x1 + BEACH_X) * .5;
    expect(p.count).toBe(renderStride * (SHORE_ROWS + 1));
    expect(triangles.length).toBe(SHORE_ROWS * WADE_COLUMNS * 6);
    const renderIndex = (i: number) => i + (Math.floor(i / (WADE_COLUMNS + 1)) + 1) * SAND_COLUMNS;
    let maxDeviation = 0, mismatches = 0, maxRise = 0;
    for (let i = 0; i < positions.length / 3; i++) {
      const j = renderIndex(i);
      maxDeviation = Math.max(maxDeviation, Math.abs(positions[i*3] - (p.getX(j) + center)),
        Math.abs(positions[i*3+1] - p.getY(j)), Math.abs(positions[i*3+2] - p.getZ(j)));
      if (i % (WADE_COLUMNS + 1)) {
        const run = positions[i*3] - positions[i*3-3];
        const drop = positions[i*3-2] - positions[i*3+1];
        if (run <= 0 || drop <= 0) mismatches++;
        maxRise = Math.max(maxRise, drop / run);
      }
    }
    for (let i = 0; i < triangles.length; i++) {
      const row = Math.floor(i / (WADE_COLUMNS * 6));
      const j = i + SAND_COLUMNS * 6 * (row + 1);
      if (mesh.index!.getX(j) !== renderIndex(triangles[i])) mismatches++;
    }
    expect(maxDeviation).toBeLessThan(.00004);
    expect(mismatches).toBe(0);
    expect(maxRise).toBeLessThan(.4);
    mesh.dispose();
  });

  it('allows wading at every tide line, including opposite ends of the island', () => {
    const { z0, z1 } = Config.world.island;
    for (let z = z0; z <= z1; z += .625) {
      const surf = coastX(z);
      expect(isOnLand(surf - .001, z)).toBe(true);
      expect(isOnLand(surf + .001, z)).toBe(false);
    }
    expect(isOnLand(DRY_EDGE, z1 + .03)).toBe(false);
    expect(isOnLand(DRY_EDGE, z0 - .03)).toBe(false);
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
