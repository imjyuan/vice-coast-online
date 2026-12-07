/**
 * Vice City's road network as axis-aligned lines — focused on the Beach + adjacent Urban District.
 */
export type RoadKind = 'street' | 'avenue' | 'highway' | 'dirt' | 'bridge';
export type RoadSurface = 'asphalt' | 'dirt' | 'bridge';

export interface RoadKindDef {
  width: number;
  lanesPerDirection: 1 | 2;
  speedLimit: number;
  isHighway: boolean;
  sidewalks: boolean;
  parking: boolean;
  surface: RoadSurface;
}

export const ROAD_KINDS: Record<RoadKind, RoadKindDef> = {
  street: { width: 12, lanesPerDirection: 1, speedLimit: 14, isHighway: false, sidewalks: true, parking: true, surface: 'asphalt' },
  avenue: { width: 20, lanesPerDirection: 2, speedLimit: 18, isHighway: false, sidewalks: true, parking: true, surface: 'asphalt' },
  highway: { width: 20, lanesPerDirection: 2, speedLimit: 28, isHighway: true, sidewalks: false, parking: false, surface: 'asphalt' },
  dirt: { width: 8, lanesPerDirection: 1, speedLimit: 10, isHighway: false, sidewalks: false, parking: false, surface: 'dirt' },
  bridge: { width: 20, lanesPerDirection: 2, speedLimit: 22, isHighway: false, sidewalks: true, parking: false, surface: 'bridge' },
};

export interface RoadLineDef {
  /** 'x' runs east–west at constant z; 'z' runs north–south at constant x. */
  axis: 'x' | 'z';
  at: number;
  from: number;
  to: number;
  kind: RoadKind;
  /** Elevation keyframes along the line; a node is inserted at each. Missing = flat at y 0. */
  profile?: { at: number; y: number }[];
  name?: string;
}

/** Focused two-part map: Beach (east of x=870) + adjacent Urban District (x=560..860, z=-400..400). */
export const ROAD_LINES: RoadLineDef[] = [
  { axis: 'z', at: 560, from: -400, to: 400, kind: 'street', name: '海湾路' },
  { axis: 'z', at: 660, from: -400, to: 400, kind: 'avenue', name: '华盛顿大道' },
  { axis: 'z', at: 760, from: -400, to: 400, kind: 'street', name: '柯林斯大道' },
  { axis: 'z', at: 860, from: -400, to: 400, kind: 'street', name: '滨海大道' },
  ...[-400, -300, -200, -100, 0, 100, 200, 300, 400].map<RoadLineDef>((z) => ({
    axis: 'x',
    at: z,
    from: 560,
    to: 860,
    kind: 'street',
  })),
];

/** Half width of the road of a given kind. */
export function roadHalfWidth(kind: RoadKind): number {
  return ROAD_KINDS[kind].width / 2;
}
