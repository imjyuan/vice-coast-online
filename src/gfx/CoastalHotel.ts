import { Config } from '../core/Config';
import { Random } from '../core/Random';
import type { BuildContext, BuildingRecord } from './BuildingBuilder';
import { NO_BOTTOM, SIDES_ONLY } from './GeometryBatch';
import { StreetFacade } from './StreetFacade';

const BASE = Config.world.lotSurfaceY;
const FLOOR = Config.world.floorHeight;
const IVORY = 0xfff4da;
// Stucco, enamel and neon. Keep each building in one family, even after dark.
const PALETTES = [
  [0xafe0d7, 0x26898c, 0x55ffe5],
  [0xf5c1b1, 0xca5c5a, 0xff739a],
  [0xffe5b7, 0xd68650, 0xffc663],
  [0xffede2, 0x347697, 0x53e5ff],
  [0xd6cde6, 0x795b87, 0xff82d7],
] as const;

/** East wall is one metre inside the lot, alongside Ocean Drive's west sidewalk. */
export function isOceanfront(lot: BuildingRecord): boolean {
  return lot.x + lot.w / 2 > 848;
}

/** The lot owns one unchanged collider. Everything here joins existing material batches. */
export function buildCoastalHotel(ctx: BuildContext, lot: BuildingRecord): void {
  const { x, z, w, d, h, facing } = lot;
  const rng = Random.fromString(`hotel:${x}:${z}`);
  const [wall, enamel, neon] = rng.pick(PALETTES);
  const style = rng.pick(['liner', 'spire', 'terrace'] as const);
  const flat = ctx.batches.layer(x, z, 'flat');
  const floors = Math.round(h / FLOOR);
  const front = new StreetFacade(ctx, x, z, w, d, facing);

  // Fit complete window bays between corners. The shared window atlas has a 4 × 4 grid.
  const surface = ctx.batches.layer(x, z, style === 'spire' ? 'glass' : 'deco');
  for (const side of ['N', 'E', 'S', 'W'] as const) {
    const face = new StreetFacade(ctx, x, z, w, d, side);
    const half = face.width / 2;
    const u = rng.int(0, 3) / 4;
    const v = rng.int(0, 3) / 4;
    const u1 = u + Math.round(face.width / FLOOR) / 4;
    const v1 = v + floors / 4;
    surface.addQuadCorners(
      [face.point(half, 0), face.point(-half, 0), face.point(-half, h), face.point(half, h)],
      style === 'spire' ? 0xf2ffff : wall,
      [[u, v], [u1, v], [u1, v1], [u, v1]],
    );
    // Corner lots have a second frontage on Ocean Drive.
    if (side === 'E' && side !== facing && isOceanfront(lot)) {
      face.display(0, face.width - 2, enamel);
      face.canopy(FLOOR, face.width - 0.8, 1.6, enamel, neon);
      for (let i = 2; i < floors; i += 2) {
        face.trim(i * FLOOR, face.width - 1, 0.21, 0.85, IVORY);
        face.trim(i * FLOOR + 0.37, face.width - 1.24, 0.54, 0.12, enamel, 0, 0.61);
      }
      face.trim(h, face.width - 0.4, 0.14, 0.075, neon, 0, 0.33, 'neon');
    }
  }

  flat.addBox(x, BASE + 0.22, z, w + 0.12, 0.44, d + 0.12, enamel, { faces: NO_BOTTOM });
  flat.addBox(x, BASE + h, z, w + 0.65, 0.36, d + 0.65, IVORY, { topColor: 0xc2bdad });
  flat.addBox(x, BASE + h - 0.4, z, w + 0.22, 0.2, d + 0.22, enamel);
  // A setback roof lantern gives the skyline depth without drawing windows on the roof.
  const crown = style === 'spire' ? 4.2 : 2.2;
  const cw = w * (style === 'liner' ? 0.67 : 0.46);
  const cd = d * 0.5;
  ctx.batches.layer(x, z, 'glass').addBox(x, BASE + h + crown / 2, z, cw, crown, cd, 0xc2edf2, { faces: SIDES_ONLY, uvScale: crown * 4 });
  flat.addBox(x, BASE + h + crown, z, cw + 1, 0.33, cd + 1, IVORY);
  if (style === 'spire') {
    flat.addBox(x, BASE + h + crown + 0.9, z, cw * 0.65, 1.8, cd * 0.65, enamel, { faces: NO_BOTTOM });
    ctx.batches.layer(x, z, 'neon').addBox(x, BASE + h + crown + 1.55, z, cw * 0.65 + 0.1, 0.14, cd * 0.65 + 0.1, neon, { faces: SIDES_ONLY });
  }

  const span = front.width;
  front.trim(1.52, span, 3.04, 0.04, wall);
  const bayWidth = (span - 5.1) / 2;
  for (const s of [-1, 1]) {
    front.display(s * (2 + bayWidth / 2), bayWidth, enamel);
    front.trim(1.36, 1.32, 2.72, 0.15, 0x244456, s * 0.72);
    front.trim(1.28, 0.07, 0.72, 0.06, IVORY, s * 0.23, 0.15);
  }
  front.canopy(FLOOR, style === 'liner' ? span - 1 : Math.min(span - 1, 9), 1.85, enamel, neon);

  if (style === 'terrace') {
    // Broad, rounded balcony decks with aqua balustrades and a contrasting handrail.
    for (let i = 2; i < floors; i += 2) {
      const y = i * FLOOR;
      front.canopy(y, span * 0.88, 1.35, IVORY);
      front.trim(y + 0.52, span * 0.88 - 2.2, 0.8, 0.1, 0x4d969f, 0, 1.18);
      front.trim(y + 0.95, span * 0.88 - 2.12, 0.085, 0.16, IVORY, 0, 1.15);
    }
    front.trim(h, span - 0.6, 0.14, 0.075, neon, 0, 0.33, 'neon');
  } else {
    const axis = style === 'spire' ? 0 : span * 0.27;
    const top = h + (style === 'spire' ? 4 : 2.6);
    const start = FLOOR + 0.12;
    // Fluted, stair-stepped fin. The lower edge meets the top of the entrance slab.
    for (const i of [-1, 0, 1]) {
      const end = top - Math.abs(i) * 1.18;
      front.trim((start + end) / 2, 0.8, end - start, i ? 0.5 : 0.75, i ? IVORY : enamel, axis + i * 0.8);
    }
    front.trim((start + top) / 2, 0.16, top - start - 0.8, 0.08, neon, axis, 0.75, 'neon');
    if (style === 'liner') {
      for (let i = 2; i < floors; i++) {
        front.trim(i * FLOOR, span - 0.4, 0.15, 0.36, IVORY);
      }
    } else {
      for (const s of [-1, 1]) front.trim(h / 2, 0.58, h, 0.28, IVORY, s * (span / 2 - 0.35));
    }
  }
}
