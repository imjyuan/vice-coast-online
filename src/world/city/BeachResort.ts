import { BufferAttribute, MathUtils, PlaneGeometry, Vector3 } from 'three';
import { Config } from '../../core/Config';
import type { GeometryBatch } from '../../gfx/GeometryBatch';

/** Dark, cooler bands of wet sand follow a gently irregular tide line. */
export function beachGeometry(west: number): PlaneGeometry {
  const { x1, z0, z1 } = Config.world.island;
  const width = x1 - west;
  const columns = 32;
  const geo = new PlaneGeometry(width, z1 - z0, columns + 1, 140).rotateX(-Math.PI / 2);
  const uv = geo.getAttribute('uv');
  const pos = geo.getAttribute('position');
  const normal = geo.getAttribute('normal');
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const z = pos.getZ(i);
    // Fold the last column down to the waterline to close the visible gap
    // below the shore when looking inland while swimming.
    const column = i % (columns + 2);
    const x = width * Math.min(column / columns, 1);
    const y = column > columns ? Config.world.waterLevel - 0.35 : 0;
    pos.setXYZ(i, x - width / 2, y, z);
    if (column > columns) normal.setXYZ(i, 1, 0, 0);
    const variation = 0.98 + 0.045 * Math.cos(z * 0.17 + x * 0.47) * Math.sin(z * 0.39 - x * 0.36);
    const tide = width - x + 0.84 * Math.sin(z * 0.18) + 0.47 * Math.cos(z * 0.43);
    const wet = 1 - MathUtils.smoothstep(tide, 0, 7);
    colors[i * 3] = variation * (1 - wet * 0.46);
    colors[i * 3 + 1] = variation * (1 - wet * 0.42);
    colors[i * 3 + 2] = variation * (1 - wet * 0.29);
    uv.setXY(i, (x - y) / 7, z / 7);
  }
  geo.setAttribute('color', new BufferAttribute(colors, 3));
  return geo;
}

/** Cotton canvas, pleated side curtains, a raised deck and ocean-facing loungers. */
export function addCabana(batch: GeometryBatch, x: number, z: number, accent: number): void {
  const ivory = 0xfff5dc;
  const fabric = (a: Vector3, b: Vector3, c: Vector3, d: Vector3, tint: number): void => {
    batch.addQuadCorners([a, b, c, d], tint);
    batch.addQuadCorners([d, c, b, a], tint);
  };
  batch.addBox(x, 0.125, z, 4.45, 0.25, 3.86, 0xb07a51, { topColor: 0xd89b70 });
  for (const s of [-1, 1]) {
    const edge = x + s * 2.47;
    for (let j = 0; j < 9; j++) {
      const a = z - 2.16 + 0.48 * j;
      const b = a + 0.48;
      const color = j % 2 ? ivory : accent;
      fabric(new Vector3(x, 3.34, a), new Vector3(x, 3.34, b), new Vector3(edge, 2.78, b), new Vector3(edge, 2.78, a), color);
      fabric(new Vector3(edge, 2.78, a), new Vector3(edge, 2.78, b), new Vector3(edge, 2.53, b), new Vector3(edge, 2.53, a), color);
    }
    const px = x + s * 2.1;
    batch.addBox(px, 2.79, z, 0.15, 0.16, 3.86, 0xdba478);
    for (const dir of [-1, 1]) {
      const pz = z + dir * 1.78;
      batch.addBox(px, 1.54, pz, 0.14, 2.68, 0.14, 0xe8bc88);
      const point = (y: number, w: number): Vector3 => new Vector3(px - s * w, y, pz + dir * 0.12);
      fabric(point(2.86, -0.1), point(3.04, 0.79), point(1.25, 0.14), point(1.25, -0.08), ivory);
      fabric(point(1.25, -0.08), point(1.25, 0.14), point(0.28, 0.48), point(0.28, -0.12), ivory);
      batch.addBox(px, 1.25, pz + dir * 0.05, 0.33, 0.11, 0.23, accent);
    }
    const bedZ = z + s * 0.83;
    batch.addBox(x, 0.4, bedZ, 2.53, 0.31, 1.13, ivory);
    batch.addBox(x - 0.91, 0.65, bedZ, 0.53, 0.22, 0.92, accent);
    batch.addBox(x + 0.86, 0.57, bedZ, 0.41, 0.035, 1.15, accent);
  }
}

/** The red/yellow pennant is aligned with the existing east-facing cabin model. */
export function addRescueFlag(batch: GeometryBatch, x: number, z: number): void {
  const mast = z + 0.93;
  batch.addBox(x, 5.85, mast, 0.075, 3.26, 0.075, 0xfff4db);
  const point = (step: number, h: number): Vector3 =>
    new Vector3(x + Math.sin(step * 1.8) * 0.18, h - 0.036 * step, mast + step * 0.44);
  for (let j = 0; j < 4; j++) {
    for (const [y, tint] of [[6.42, 0xffb915], [6.87, 0xf0403d]]) {
      const a = point(j, y), b = point(j + 1, y), c = point(j + 1, y + 0.45), d = point(j, y + 0.45);
      batch.addQuadCorners([a, b, c, d], tint);
      batch.addQuadCorners([d, c, b, a], tint);
    }
  }
  batch.addBox(x - 1.23, 2.9, z, 0.09, 0.65, 0.65, 0xfff4db);
  batch.addBox(x - 1.29, 2.9, z, 0.04, 0.47, 0.15, 0xe63e37);
  batch.addBox(x - 1.29, 2.9, z, 0.05, 0.15, 0.47, 0xe63e37);
}
