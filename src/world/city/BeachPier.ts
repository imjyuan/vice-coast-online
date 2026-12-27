import { BoxGeometry, Matrix4, Vector3 } from 'three';
import type { Random } from '../../core/Random';
import { solidBox, type BuildContext } from '../../gfx/BuildingBuilder';
import type { GeometryBatch } from '../../gfx/GeometryBatch';
import { BEACH_X } from './Ground';

const CREAM = 0xffeed1;
const TEAL = 0x12787d;
const CORAL = 0xf15d53;

/** A sunset roundel, inlaid in the entrance to the pier and repeated on its pavilion. */
function sunset(flat: GeometryBatch, lights: GeometryBatch, x: number, y: number): void {
  flat.addBox(x, y, 0, 0.22, 1.82, 2.4, TEAL);
  // Circular sun cut into horizontal bands with a pair of wave lines below.
  for (let i = 0; i < 6; i++) {
    const h = i * 0.16 - 0.27;
    lights.addBox(x - 0.12, y + h, 0, 0.04, 0.135, 2 * Math.sqrt(0.64 - (h + 0.13) ** 2), i < 2 ? 0xff7145 : 0xffc051);
  }
  for (const h of [-0.52, -0.72]) lights.addBox(x - 0.12, y + h, 0, 0.04, 0.085, 1.83, 0x68f8f0);
}

export function buildBeachPier(ctx: BuildContext, rng: Random, seabed: number): void {
  const { batches, physics, entities } = ctx;
  const planks = batches.layer(930, 0, 'planks');
  const flat = batches.layer(930, 0, 'flat');
  const lights = batches.layer(930, 0, 'neon');
  const shore = BEACH_X, start = shore + 8, end = 985;
  const base = 0.12, top = 1.55;
  const span = end - start;
  const center = (start + end) / 2;
  planks.addBox(center, top - 0.15, 0, span, 0.3, 9, 0xefdbb9, { uvScale: 3 });
  physics.addStaticCuboid({ x: center, y: top - 0.15, z: 0 }, { x: span / 2, y: 0.15, z: 4.5 }, { entity: entities.wood });

  // Rotate around +Z so the walkable surface rises towards the sea (+X).
  // Offset by half the thickness along the normal, matching both landings.
  const slope = Math.atan2(top - base, start - shore);
  const run = Math.hypot(start - shore, top - base);
  const rotation = { x: 0, y: 0, z: Math.sin(slope / 2), w: Math.cos(slope / 2) };
  const onSlope = (offset: number, z: number): Vector3 =>
    new Vector3((shore + start) / 2 - offset * Math.sin(slope), (base + top) / 2 + offset * Math.cos(slope), z);
  function slopeBox(batch: GeometryBatch, offset: number, z: number, h: number, w: number, color: number): void {
    const shape = new BoxGeometry(run, h, w);
    const uv = shape.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * run / 3, uv.getY(i) * w / 3);
    batch.addGeometry(shape, new Matrix4().makeRotationZ(slope).setPosition(onSlope(offset, z)), color);
    shape.dispose();
  }
  slopeBox(planks, -0.15, 0, 0.3, 9, 0xefdbb9);
  physics.addStaticCuboid(onSlope(-0.15, 0), { x: run / 2, y: 0.15, z: 4.5 }, { entity: entities.wood, rotation });

  for (const s of [-1, 1]) {
    const z = s * 4.3;
    // Keep one simple collider per run of open railings.
    physics.addStaticCuboid(onSlope(0.55, z), { x: run / 2, y: 0.55, z: 0.08 }, { entity: entities.wood, rotation });
    const rails = s < 0 ? [[start, 958.5], [963.5, end]] : [[start, end]];
    for (const [a, b] of rails) physics.addStaticCuboid({ x: (a + b) / 2, y: top + .55, z },
      { x: (b - a) / 2, y: .55, z: .08 }, { entity: entities.wood });
    for (const h of [0.34, 0.68, 1.04]) {
      const tint = h < 1 ? CREAM : TEAL;
      slopeBox(flat, h, z, 0.11, 0.15, tint);
      for (const [a, b] of rails) flat.addBox((a + b) / 2, top + h, z, b - a, 0.11, 0.15, tint);
    }
    for (let i = 0; i < 2; i++) {
      flat.addBox(shore + i * 4, base + (top - base) * i / 2 + 0.5, z, 0.2, 1.18, 0.2, CREAM);
    }
    for (let x = start; x <= end; x += 3) {
      if (s < 0 && x > 958.5 && x < 963.5) continue;
      flat.addBox(x, top + 0.54, z, 0.2, 1.16, 0.2, CREAM);
      if ((x - start) % 12 === 0) {
        flat.addBox(x, top + 1.35, z, 0.15, 0.55, 0.15, TEAL);
        lights.addBox(x, top + 1.72, z, 0.26, 0.34, 0.26, 0xffd08a);
        flat.addBox(x, top + 1.91, z, 0.36, 0.08, 0.36, TEAL);
      }
    }
    for (let x = start + 2; x <= end; x += 8) {
      const h = top - 0.25 - seabed;
      flat.addBox(x, seabed + h / 2, s * 3.73, 0.56, h, 0.56, 0x684936);
      flat.addBox(x, top - 0.6, s * 3.73, 0.68, 0.18, 0.68, 0x433b35);
    }
    // The portal's uprights are directly over the railings, leaving the deck open.
    flat.addBox(start + 3, top + 2.8, z, 0.45, 5.6, 0.35, CREAM);
    lights.addBox(start + 2.76, top + 2.65, z, 0.05, 4.85, 0.12, 0xff8d65);
  }
  flat.addBox(start + 3, top + 5.5, 0, 0.52, 0.86, 9.68, TEAL);
  for (const h of [5.2, 5.5, 5.8]) {
    lights.addBox(start + 2.72, top + h, 0, 0.08, 0.09, 9.42, h === 5.5 ? 0x68f8f0 : 0xffbf76);
  }
  sunset(flat, lights, start + 2.56, top + 5.6);

  // End-of-pier pavilion. Horizontal trim draws a continuous line around the building.
  const cx = end - 8;
  solidBox(ctx, 'flat', cx, top, 0, 10, 4, 8, 0x65bfb5, rng);
  flat.addBox(cx, top + 1.95, 0, 10.07, 1.62, 8.08, 0x204a59);
  for (const s of [-1, 1]) {
    for (let i = -4; i <= 4; i += 2) flat.addBox(cx + i, top + 1.96, s * 4.06, 0.13, 1.64, 0.12, CREAM);
    for (let i = -3; i <= 3; i += 2) flat.addBox(cx + s * 5.07, top + 1.96, i, 0.13, 1.64, 0.13, CREAM);
  }
  for (const h of [1.07, 2.83]) flat.addBox(cx, top + h, 0, 10.36, 0.15, 8.36, CREAM);
  flat.addBox(cx, top + 3.85, 0, 11.12, 0.34, 9.1, CREAM);
  flat.addBox(cx, top + 4.14, 0, 11.18, 0.25, 9.18, CORAL);
  lights.addBox(cx, top + 3.7, 0, 11.17, 0.09, 9.15, 0xffc47f);
  flat.addGableRoof(cx, top + 4.25, 0, 11.12, 9.1, 1.68, TEAL);
  sunset(flat, lights, cx - 5.72, top + 4.04);
}
