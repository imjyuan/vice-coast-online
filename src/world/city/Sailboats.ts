import { Vector3 } from 'three';
import { Config } from '../../core/Config';
import type { ChunkBatches } from './ChunkBatches';

const moorings = [
  // Easting, northing, heading, length multiplier, racing stripe.
  [1028, -95, 0.25, 1.22, 0x1a7799],
  [1024, -25, -0.38, 0.96, 0xf26455],
  [1008, 68, 0.35, 1.36, 0x137e81],
  [1082, 145, -0.22, 1, 0xfdac32],
  [1035, 225, 0.12, 1.1, 0xff785a],
  [1065, -185, 0.4, 1.3, 0x137e81],
] as const;

/** Build tapered hulls and two curved sails directly into existing offshore batches. */
export function buildSailboats(batches: ChunkBatches): void {
  for (const [x, z, yaw, scale, stripe] of moorings) {
    const batch = batches.layer(x, z, 'flat');
    const s = Math.sin(yaw), c = Math.cos(yaw);
    const point = (u: number, v: number, w: number) =>
      new Vector3(x + scale * (c * u + s * w), Config.world.waterLevel + scale * v, z + scale * (c * w - s * u));
    function box(y: number, along: number, width: number, height: number, depth: number, color: number): void {
      const p = point(0, y, along);
      batch.addBox(p.x, p.y, p.z, width * scale, height * scale, depth * scale, color, { rotationY: yaw });
    }

    // Each station describes a cross section from the stern to the raised bow.
    const stations = [[-5.8, 1.28, 0], [-3, 1.84, 0], [0, 1.9, 0], [3, 1.53, 0.12], [5.3, 0.79, 0.35], [6.9, 0.04, 0.62]];
    const levels = [[-0.65, 0.52], [0.55, 0.92], [0.85, 0.97], [1.16, 1]];
    const hull = (i: number, j: number, side: number) => {
      const [w, half, lift] = stations[i];
      const [h, factor] = levels[j];
      return point(side * half * factor, h + lift, w);
    };
    for (let i = 1; i < stations.length; i++) {
      for (let j = 1; j < levels.length; j++) {
        const color = j === 2 ? stripe : 0xfff7e4;
        batch.addQuadCorners([hull(i - 1, j - 1, 1), hull(i - 1, j, 1), hull(i, j, 1), hull(i, j - 1, 1)], color);
        batch.addQuadCorners([hull(i, j - 1, -1), hull(i, j, -1), hull(i - 1, j, -1), hull(i - 1, j - 1, -1)], color);
      }
      batch.addQuadCorners([hull(i, 3, -1), hull(i, 3, 1), hull(i - 1, 3, 1), hull(i - 1, 3, -1)], 0xdeaa79);
    }
    batch.addQuadCorners([hull(0, 0, 1), hull(0, 0, -1), hull(0, 3, -1), hull(0, 3, 1)], 0xe4e4d5);
    box(1.48, -0.45, 2.62, 0.65, 5.7, 0xfaf6ed);
    box(2.01, -0.38, 2.17, 0.56, 4.3, 0x14354a);
    box(2.34, -0.38, 2.44, 0.15, 4.6, 0xfffcf3);
    box(8.2, 0.65, 0.13, 12, 0.13, 0xc3c6c6);
    box(3.1, -2.15, 0.11, 0.11, 5.78, 0xb5b9c6);
    // Five cloth gores curve away from the centerline. Reversed faces keep both sides lit.
    for (const jib of [true, false]) {
      const tip = point(0, jib ? 12.6 : 14, jib ? 0.82 : 0.53);
      const foot = (i: number) => {
        const t = i / 5;
        return point(Math.sin(t * Math.PI) * (jib ? -0.9 : 1.25),
          jib ? 2.8 - t * 0.91 : 3.18, jib ? 1.05 + t * 5.36 : 0.53 - t * 5.49);
      };
      for (let i = 0; i < 5; i++) {
        const color = i === 4 || (!jib && i === 2) ? stripe : i % 2 ? 0xf3e7d2 : 0xfffefa;
        batch.addTriangle(foot(i), foot(i + 1), tip, color);
        batch.addTriangle(foot(i + 1), foot(i), tip, color);
      }
    }
    const light = point(0, 14.28, 0.65);
    batches.layer(x, z, 'neon').addBox(light.x, light.y, light.z, 0.22, 0.2, 0.22, 0xffda92);
  }
}
