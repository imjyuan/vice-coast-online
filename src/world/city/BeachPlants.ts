import { Color, Matrix4, OctahedronGeometry, Vector3, type BufferGeometry } from 'three';
import { GeometryBatch } from '../../gfx/GeometryBatch';

// The city uses one instanced mesh for every palm, with a single-sided material.
// Curl the crown away from the trunk only above the player's collision height.
export function buildCoconutPalm(): BufferGeometry {
  const batch = new GeometryBatch();
  const trunk = (t: number, i: number, r: number): Vector3 => {
    const angle = (i * Math.PI) / 3;
    return new Vector3(0.63 * t * t + r * Math.cos(angle), 7.26 * t, r * Math.sin(angle));
  };
  const rings = [0.36, 0.25, 0.23, 0.22, 0.21, 0.20, 0.19, 0.18, 0.17, 0.17, 0.2];
  for (let i = 0; i < 10; i++) {
    const t = i / 10;
    const tint = i % 2 ? 0xa07954 : 0xb48f65;
    for (let j = 0; j < 6; j++) {
      batch.addQuadCorners([
        trunk(t, j, rings[i]), trunk(t + 0.1, j, rings[i + 1]),
        trunk(t + 0.1, j + 1, rings[i + 1]), trunk(t, j + 1, rings[i]),
      ], tint);
    }
  }
  const nut = new OctahedronGeometry(0.21);
  for (let i = 0; i < 4; i++) {
    batch.addGeometry(nut, new Matrix4().makeTranslation(0.63 + 0.26 * Math.cos(i * 1.57), 7, 0.26 * Math.sin(i * 1.57)), 0x91702a);
  }
  nut.dispose();

  // Lower leaves droop, upper leaves reach up. Each side of a frond is cut
  // into overlapping leaflets swept towards its tip, with a folded midrib.
  const colors = [0x206846, 0x238151, 0x439942, 0x79ac37];
  for (let i = 0; i < 12; i++) {
    const a = i * 2.39996; // golden angle
    const u = i / 11;
    const reach = 3.23 - 1.28 * u * u + 0.15 * Math.cos(i * 3);
    const tipY = -1.8 + 3.42 * u;
    const leaf = (t: number, width = 0): Vector3 => {
      const x = t * reach;
      const y = 7.22 + tipY * t + 3.4 * t * (1 - t) - 0.56 * Math.abs(width);
      const z = width + 0.28 * t * t * Math.sin(i);
      return new Vector3(0.63 + x * Math.cos(a) - z * Math.sin(a), y, x * Math.sin(a) + z * Math.cos(a));
    };
    const color = new Color(colors[Math.floor(i / 3)]);
    for (const side of [-1, 1]) {
      const shade = color.clone().multiplyScalar(side > 0 ? 1 : 0.8);
      for (let j = 0; j < 5; j++) {
        const t = 0.16 * j;
        const width = side * (0.16 + 0.37 * Math.sin((t + 0.1) * Math.PI));
        const p = leaf(t), q = leaf(t + 0.16);
        const left = leaf(t + 0.14, width * 0.82), right = leaf(t + 0.27, width);
        batch.addQuadCorners([p, left, right, q], shade);
        batch.addQuadCorners([p, q, right, left], shade);
      }
      const base = leaf(0.8), tip = leaf(1.08), edge = leaf(0.94, side * 0.23);
      batch.addTriangle(base, edge, tip, shade);
      batch.addTriangle(base, tip, edge, shade);
    }
  }
  return batch.build();
}

/** Three rosettes per planter, with folded leaves and small flower clusters. */
export function addPlanter(batch: GeometryBatch, x: number, z: number): void {
  batch.addBox(x, 0.27, z, 1.44, 0.46, 4.2, 0xefe1c9);
  batch.addBox(x, 0.49, z, 1.56, 0.13, 4.32, 0xfff1db);
  batch.addBox(x, 0.55, z, 1.29, 0.05, 4.03, 0x634936);
  const blossom = new OctahedronGeometry(0.19);
  for (const offset of [-1.25, 0, 1.25]) {
    const base = new Vector3(x, 0.57, z + offset);
    for (let i = 0; i < 11; i++) {
      const a = i * 2.4 + offset;
      const reach = 0.8 - (i % 3) * 0.18;
      const h = 0.39 + (i % 3) * 0.21;
      const tip = new Vector3(x + Math.cos(a) * reach, 0.57 + h, base.z + Math.sin(a) * reach);
      const mid = base.clone().lerp(tip, 0.52);
      mid.y += 0.15;
      const wing = new Vector3(-Math.sin(a) * 0.22, 0, Math.cos(a) * 0.22);
      const p = mid.clone().add(wing), q = mid.clone().sub(wing);
      batch.addQuadCorners([base, p, tip, q], i % 2 ? 0x279451 : 0x4eaf57);
      batch.addQuadCorners([base, q, tip, p], 0x206340);
      if (i % 3 === 1) {
        blossom.rotateY(0.79);
        batch.addGeometry(blossom, new Matrix4().makeTranslation(mid.x, mid.y + 0.18, mid.z), i % 2 ? 0xf24a72 : 0xff9591);
      }
    }
  }
  blossom.dispose();
}
