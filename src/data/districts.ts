/**
 * The six districts of Vice City, Leonida (SYSTEM_PROMPT §3). Rectangles are exact;
 * +X is east, +Z is south, origin at the map center. Districts without a z range in
 * the spec use the natural neighbours' bounds.
 */
export type DistrictId = 'viceBeach' | 'downtown' | 'littleHabana' | 'portGellhorn' | 'docks' | 'grassrivers';

export type BuildingStyle = 'artDeco' | 'highRise' | 'mixedUse' | 'suburban' | 'industrial' | 'swamp';

export interface Rect {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}

export interface DistrictDef {
  id: DistrictId;
  name: string;
  rect: Rect;
  style: BuildingStyle;
  /** Ground and lot slab colors (sRGB hex). */
  groundColor: number;
  lotColor: number;
  /** Facade colors picked per building. */
  palette: readonly number[];
  /** Floors [min, max] for regular buildings. */
  floors: readonly [number, number];
  /** Lot depth from the sidewalk and lot width range along the street. */
  lotDepth: number;
  lotWidth: readonly [number, number];
  /** Probability a lot stays empty (parking / yard). */
  emptyLotChance: number;
  /** Relative spawn densities for later systems (1 = downtown baseline). */
  pedDensity: number;
  trafficDensity: number;
  /** Ambient bed id (see src/systems/audio/sounds.ts). */
  ambient: string;
  /** Minimap fill color. */
  mapColor: number;
}

export const DISTRICTS: readonly DistrictDef[] = [
  {
    id: 'viceBeach',
    name: '罪恶海滩城区',
    rect: { x0: 500, z0: -420, x1: 940, z1: 420 },
    style: 'artDeco',
    groundColor: 0xb4afa2,
    lotColor: 0xcfc9bc,
    palette: [0xeae5dc, 0xd8d2c6, 0xc9c2b4, 0xf2efe9, 0x9fb3c4, 0xbfa992, 0xe4ddd0, 0x8da4b8],
    floors: [4, 10],
    lotDepth: 28,
    lotWidth: [20, 36],
    emptyLotChance: 0.1,
    pedDensity: 1.3,
    trafficDensity: 0.9,
    ambient: 'ambient.beach.loop',
    mapColor: 0xd8cfb4,
  },
];

const V = DISTRICTS[0];
export const DISTRICT_BY_ID: Record<DistrictId, DistrictDef> = {
  viceBeach: V,
  downtown: V,
  littleHabana: V,
  portGellhorn: V,
  docks: V,
  grassrivers: V,
};

export function rectContains(r: Rect, x: number, z: number): boolean {
  return x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1;
}

/** Squared distance from a point to a rectangle (0 when inside). */
export function rectDistanceSq(r: Rect, x: number, z: number): number {
  const dx = x < r.x0 ? r.x0 - x : x > r.x1 ? x - r.x1 : 0;
  const dz = z < r.z0 ? r.z0 - z : z > r.z1 ? z - r.z1 : 0;
  return dx * dx + dz * dz;
}
