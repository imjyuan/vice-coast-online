import type { V3 } from '../core/entities';
import type { BlipKind } from '../core/GameState';
import type { DistrictId } from './districts';

export type LandmarkStyle =
  | 'apartment'
  | 'hospital'
  | 'police'
  | 'prison'
  | 'casino'
  | 'gunstore'
  | 'store'
  | 'gasStation'
  | 'diner'
  | 'jewelry'
  | 'bank'
  | 'respray'
  | 'chopShop'
  | 'marina'
  | 'club';

export interface LandmarkDef {
  id: string;
  name: string;
  kind: BlipKind;
  district: DistrictId;
  style: LandmarkStyle;
  /** Building center at ground level. */
  position: V3;
  /** Footprint (x extent, z extent) and height. */
  footprint: { w: number; d: number; h: number };
  /** Door marker on the sidewalk in front of the entrance. */
  door: V3;
  /** Heading (radians, rig convention: 0 faces +Z) the player faces when stepping out. */
  doorHeading: number;
  /** Interior registered with `game.interiors`, or null for exterior-only landmarks. */
  interiorId: string | null;
}

type Quadrant = 'NE' | 'NW' | 'SE' | 'SW';
type Face = 'N' | 'S' | 'E' | 'W';

const SIDEWALK = 4;
const DOOR_OFF_WALL = 1.4;
const DOOR_FROM_CORNER = 1.8;
const HEADING: Record<Face, number> = { W: -Math.PI / 2, E: Math.PI / 2, N: Math.PI, S: 0 };

/**
 * Places a building flush against both sidewalks of a street corner so its door
 * marker is within 15 m of the intersection node (GPS/spawn friendliness).
 */
function corner(
  node: [number, number],
  quadrant: Quadrant,
  w: number,
  d: number,
  h: number,
  doorFace: Face,
  halfNS = 6,
  halfEW = 6,
): Pick<LandmarkDef, 'position' | 'footprint' | 'door' | 'doorHeading'> {
  const sx = quadrant[1] === 'E' ? 1 : -1;
  const sz = quadrant[0] === 'S' ? 1 : -1;
  const xInner = node[0] + sx * (halfNS + SIDEWALK);
  const zInner = node[1] + sz * (halfEW + SIDEWALK);
  const position = { x: xInner + (sx * w) / 2, y: 0, z: zInner + (sz * d) / 2 };
  let door: V3;
  switch (doorFace) {
    case 'W':
      door = { x: xInner - DOOR_OFF_WALL, y: 0, z: zInner + sz * DOOR_FROM_CORNER };
      break;
    case 'E':
      door = { x: xInner + DOOR_OFF_WALL, y: 0, z: zInner + sz * DOOR_FROM_CORNER };
      break;
    case 'N':
      door = { x: xInner + sx * DOOR_FROM_CORNER, y: 0, z: zInner - DOOR_OFF_WALL };
      break;
    case 'S':
      door = { x: xInner + sx * DOOR_FROM_CORNER, y: 0, z: zInner + DOOR_OFF_WALL };
      break;
  }
  return { position, footprint: { w, d, h }, door, doorHeading: HEADING[doorFace] };
}

export const LANDMARKS: readonly LandmarkDef[] = [
  {
    id: 'safehouse',
    name: '海滨安全屋',
    kind: 'safehouse',
    district: 'viceBeach',
    style: 'apartment',
    interiorId: 'safehouse',
    ...corner([760, 100], 'NE', 24, 18, 10.4, 'S'),
  },
  {
    id: 'hospital',
    name: '医院 (买药)',
    kind: 'hospital',
    district: 'viceBeach',
    style: 'hospital',
    interiorId: null,
    ...corner([660, 100], 'SE', 36, 28, 15, 'W', 10, 6),
  },
  {
    id: 'police_downtown',
    name: '海滩警局 (VCPD)',
    kind: 'police',
    district: 'viceBeach',
    style: 'police',
    interiorId: null,
    ...corner([660, -100], 'SW', 32, 26, 12, 'E', 10, 6),
  },
  {
    id: 'police_gellhorn',
    name: '北城区警署',
    kind: 'police',
    district: 'viceBeach',
    style: 'police',
    interiorId: null,
    ...corner([560, -300], 'SE', 28, 22, 9, 'W'),
  },
  {
    id: 'prison',
    name: '海岸拘留中心',
    kind: 'prison',
    district: 'viceBeach',
    style: 'prison',
    interiorId: null,
    ...corner([560, -400], 'SE', 34, 28, 8, 'W'),
  },
  {
    id: 'casino',
    name: '棕榈湾赌场酒店',
    kind: 'casino',
    district: 'viceBeach',
    style: 'casino',
    interiorId: 'casino',
    ...corner([760, -100], 'SW', 34, 28, 18, 'E'),
  },
  {
    id: 'gunstore',
    name: '武器店 (买枪/抢店)',
    kind: 'gunstore',
    district: 'viceBeach',
    style: 'gunstore',
    interiorId: 'gunstore',
    ...corner([760, 200], 'NW', 18, 16, 6.4, 'E'),
  },
  {
    id: 'store_habana',
    name: '24/7 便利店 (西区)',
    kind: 'store',
    district: 'viceBeach',
    style: 'store',
    interiorId: 'store_habana',
    ...corner([560, 100], 'NE', 16, 14, 5.2, 'S'),
  },
  {
    id: 'store_gellhorn',
    name: '24/7 便利店 (北区)',
    kind: 'store',
    district: 'viceBeach',
    style: 'store',
    interiorId: 'store_gellhorn',
    ...corner([660, -300], 'NE', 16, 14, 5.2, 'S', 10, 6),
  },
  {
    id: 'store_downtown',
    name: '24/7 便利店 (中区)',
    kind: 'store',
    district: 'viceBeach',
    style: 'store',
    interiorId: 'store_downtown',
    ...corner([660, 0], 'NE', 16, 14, 5.2, 'S', 10, 6),
  },
  {
    id: 'store_beach',
    name: '24/7 便利店 (海滩)',
    kind: 'store',
    district: 'viceBeach',
    style: 'store',
    interiorId: 'store_beach',
    ...corner([760, -200], 'SE', 18, 15, 5.4, 'W'),
  },
  {
    id: 'gas_station',
    name: '海湾加油站',
    kind: 'gas',
    district: 'viceBeach',
    style: 'gasStation',
    interiorId: 'gas_station',
    ...corner([660, 200], 'SW', 22, 18, 5, 'E', 10, 6),
  },
  {
    id: 'waffle_hut',
    name: '华夫饼海岸餐厅',
    kind: 'food',
    district: 'viceBeach',
    style: 'diner',
    interiorId: 'waffle_hut',
    ...corner([760, 300], 'NW', 18, 16, 5.2, 'E'),
  },
  {
    id: 'jewelry',
    name: '海洋珠宝行',
    kind: 'jewelry',
    district: 'viceBeach',
    style: 'jewelry',
    interiorId: 'jewelry',
    ...corner([660, -200], 'SE', 22, 18, 8, 'W', 10, 6),
  },
  {
    id: 'bank',
    name: '莱昂尼达信托银行',
    kind: 'bank',
    district: 'viceBeach',
    style: 'bank',
    interiorId: 'bank',
    ...corner([660, 300], 'NW', 26, 22, 12, 'E', 10, 6),
  },
  {
    id: 'respray',
    name: '海滩喷漆改车行',
    kind: 'respray',
    district: 'viceBeach',
    style: 'respray',
    interiorId: null,
    ...corner([560, 200], 'NE', 18, 16, 6, 'S'),
  },
  {
    id: 'chop_shop',
    name: '海湾拆车回收厂',
    kind: 'chopshop',
    district: 'viceBeach',
    style: 'chopShop',
    interiorId: null,
    ...corner([560, 300], 'SE', 22, 18, 6.5, 'W'),
  },
  {
    id: 'marina',
    name: '罪恶海滩游艇码头',
    kind: 'marina',
    district: 'viceBeach',
    style: 'marina',
    interiorId: null,
    ...corner([860, 300], 'SW', 24, 18, 6, 'E'),
  },
  {
    id: 'mud_club',
    name: '海岸沙滩俱乐部',
    kind: 'club',
    district: 'viceBeach',
    style: 'club',
    interiorId: null,
    ...corner([860, -300], 'SW', 24, 18, 7, 'E'),
  },
];

export const LANDMARK_BY_ID: Record<string, LandmarkDef> = Object.fromEntries(LANDMARKS.map((l) => [l.id, l]));
