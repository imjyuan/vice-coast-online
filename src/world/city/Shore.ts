import { Config } from '../../core/Config';

/** Distances along the east coast. Profiles at 1.25 m intervals meet
 * the boardwalk, dry beach, wading area and seabed without a vertical lip. */
const W = Config.world;
export const SHORE_STEP = 1.25;
export const DRY_EDGE = W.island.x1 - 6;
export const SHORE_ROWS = Math.round((W.island.z1 - W.island.z0) / SHORE_STEP);
export const SUBMERGED = W.island.x1 + 13;
export const SAND_COLUMNS = 8;
export const WADE_COLUMNS = 7;

// One reference section by the path to Casa Marina at z = 50.
export function duneOffset(z: number): number {
  const v = z - 50;
  return 1.226 * Math.sin(.058 * v) + .849 * Math.sin(.121 * v)
    + .389 * Math.sin(.329 * v) + .172 * Math.sin(.618 * v);
}
/** The CPU only needs the sustained wash, without the flecks of surface foam. */
export function swashFront(z: number, time: number): number {
  return 1.31 + .93 * Math.sin(time * 1.514 + z * .148 + .52 * Math.sin(z * .343))
    + .33 * Math.sin(time * 2.13 + z * .679) + .15 * Math.sin(z * 1.73 + time);
}
export const waveProfile = /* glsl */ `
  float duneOffset(float z) {
    float v = z - 50.;
    return 1.226 * sin(.058 * v) + .849 * sin(.121 * v) + .389 * sin(.329 * v) + .172 * sin(.618 * v);
  }
  float swashFront(float z, float time) {
    return 1.31 + .93 * sin(time * 1.514 + z * .148 + .52 * sin(z * .343))
      + .33 * sin(time * 2.13 + z * .679) + .15 * sin(z * 1.73 + time);
  }
`;

export function coastX(z: number) {
  const left = Math.floor(z / SHORE_STEP) * SHORE_STEP;
  const f = (z - left) / SHORE_STEP;
  return W.island.x1 + duneOffset(left) * (1 - f) + duneOffset(left + SHORE_STEP) * f;
}

export function beachSection(z: number): Array<[number, number]> {
  const x = coastX(z), h = W.waterLevel;
  return [[DRY_EDGE, 0], [DRY_EDGE + (x - DRY_EDGE) * .422, h * .244],
    [DRY_EDGE + (x - DRY_EDGE) * .73, h * .623], [x, h],
    [x + 1.726, h - .277], [x + 4.151, h - .951], [x + 6.629, h - 1.824],
    [SUBMERGED, W.seabedDepth]];
}

export function intertidalTriangles(): { positions: Float32Array; triangles: Uint32Array } {
  const stride = WADE_COLUMNS + 1;
  const positions = new Float32Array((SHORE_ROWS + 1) * stride * 3);
  const triangles = new Uint32Array(SHORE_ROWS * WADE_COLUMNS * 6);
  let cursor = 0;
  for (let j = 0; j <= SHORE_ROWS; j++) {
    const z = W.island.z0 + j * SHORE_STEP;
    for (const [k, [x, y]] of beachSection(z).entries()) {
      const n = j * stride + k;
      positions.set([x, y, z], n * 3);
      if (j > 0 && k > 0) {
        // Keep the diagonal identical to Three's PlaneGeometry.
        triangles.set([n - stride - 1, n - 1, n - stride, n - 1, n, n - stride], cursor);
        cursor += 6;
      }
    }
  }
  return { positions, triangles };
}
