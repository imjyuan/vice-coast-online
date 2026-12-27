import { LIGHT_ID, LIGHT_DOOR } from './city/BeaconSite';
import { Config } from '../core/Config';
import type { V3 } from '../core/entities';
import type { LandmarkDef } from '../data/landmarks';
import { FACING_NORMAL, type BuildingRecord } from '../gfx/BuildingBuilder';

export const RESCUE_STATIONS = [-350, -200, -50, 25, 100, 250] as const;
const LOT = Config.world.lotSurfaceY;
export const VENUES = {
  apartment: '公寓', hotel: '酒店', cafe: '咖啡馆', gallery: '画廊', books: '书店',
  records: '唱片行', surf: '冲浪社', fashion: '裁缝店', florist: '花房', office: '事务所',
  gym: '健身房', arcade: '游戏厅', post: '邮局', clinic: '医院', station: '警署',
  custody: '接待处', workshop: '修车间', marina: '游艇会', club: '舞厅',
  watch: '瞭望台', rescue: '救生站', pier: '栈桥小屋', original: '地标', villa: '别墅', beacon: '灯塔',
} as const;
export type Venue = keyof typeof VENUES;
export interface Place {
  id: string;
  name: string;
  address: string;
  venue: Venue;
  /** Null is reserved for walk-through architecture in the street scene. */
  interiorId: string | null;
  door: V3;
  doorHeading: number;
  /** Distance along local +Z from the wall to the trigger. */
  setback: number;
  frontage: number;
  height: number;
  seed: number;
  /** Open-air hotel terrace. Unlike the lobby, this is physically on the street mesh. */
  roof?: { center: V3; hx: number; hz: number; sign: number };
  source: 'block' | 'bay' | 'landmark' | 'outpost' | 'villa';
}
const TRADES = ['cafe', 'gallery', 'books', 'records', 'surf', 'fashion', 'florist', 'office',
  'gym', 'arcade', 'post', 'apartment', 'apartment', 'hotel'] as const;
const NAMES = ['海盐', '金帆', '椰影', '夜航', '初晴', '风铃', '浪尖', '蓝湾', '琥珀',
  '珊瑚', '候鸟', '望潮', '船长', '星砂', '小岛', '落日', '白鹭', '沙丘', '雨燕', '灯塔',
  '银滩', '月桂', '松石', '绿洲', '霞光', '拾贝', '棕榈', '晚霞', '遥帆', '南十字', '云岬', '泊岸'];
const LANDMARK_VENUES: Partial<Record<LandmarkDef['style'], Venue>> = {
  hospital: 'clinic', police: 'station', prison: 'custody', respray: 'workshop', chopShop: 'workshop',
  marina: 'marina', club: 'club',
};
function hash(id: string): number {
  let n = 2166136261;
  for (let i = 0; i < id.length; i++) n = Math.imul(n ^ id.charCodeAt(i), 16777619);
  return n >>> 0;
}
export function lotIdentity(b: BuildingRecord, isBay: boolean) {
  const id = (isBay ? 'bay_' : 'house_') + Math.round(b.x) + '_' + Math.round(b.z) + b.facing;
  const seed = hash(id);
  const venue: Venue = isBay ? 'hotel' : TRADES[seed % TRADES.length];
  return { id, seed, venue };
}
export function along(place: Place, side: number, outward: number, height = 0): V3 {
  const s = Math.sin(place.doorHeading), c = Math.cos(place.doorHeading);
  return { x: place.door.x + c * side + s * outward, y: place.door.y + height, z: place.door.z - s * side + c * outward };
}

/** Secondary address book. The mission/traffic landmark set stays small and unchanged. */
export function createPlaces(blocks: readonly BuildingRecord[], bay: readonly BuildingRecord[], landmarks: readonly LandmarkDef[]): Place[] {
  const places: Place[] = [];
  const used = new Set<string>();
  function add(entry: Omit<Place, 'interiorId' | 'seed' | 'address'>, address: string) {
    places.push({ ...entry, address, interiorId: entry.venue === 'villa' || entry.venue === 'beacon' ? null : entry.id, seed: hash(entry.id) });
  }
  for (const l of landmarks) {
    const door = { ...l.door, y: LOT };
    let heading = l.doorHeading;
    if (l.style === 'hospital') door.z += 7; // keep the walk-up pharmacy at the original corner
    if (l.style === 'prison') {
      door.x = l.position.x;
      door.z = l.position.z + l.footprint.d * 0.025 + 1.4;
      heading = 0;
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const side = (sx < 0 ? '西' : '东') + (sz < 0 ? '北' : '南');
        add({ id: 'watch_' + sx + '_' + sz, venue: 'watch', name: side + '角瞭望台', source: 'outpost',
          door: { x: l.position.x + sx * l.footprint.w * .5, y: LOT, z: l.position.z + sz * (l.footprint.d * .5 + 3) },
          doorHeading: sz < 0 ? Math.PI : 0, setback: 1.5, frontage: 3, height: 13.6 }, '海岸拘留中心');
      }
    }
    add({ id: l.id, name: l.style === 'hospital' ? '海湾医院' : l.name.replace(/\s*\(.*\)/, ''),
      source: 'landmark', door, doorHeading: heading, height: l.footprint.h,
      venue: LANDMARK_VENUES[l.style] ?? 'original', setback: 1.4, frontage: 3.6 }, l.name);
  }
  function lot(b: BuildingRecord, isBay: boolean) {
    const n = FACING_NORMAL[b.facing], heading = Math.atan2(n.x, n.z);
    const door = { x: b.x + n.x * (b.w / 2 + 1.62), z: b.z + n.z * (b.d / 2 + 1.62), y: LOT };
    const { id, seed, venue } = lotIdentity(b, isBay);
    const street = isBay ? '海湾西路' : b.x < 660 ? '帆船区' : b.x < 760 ? '中央区' : '海洋大道';
    let idx = (seed >>> 8) % NAMES.length;
    const num = 1 + Math.round((door.z + 421) * 4 + door.x % 100);
    let name = NAMES[idx] + VENUES[venue];
    for (let i = 0; used.has(name) && i < NAMES.length; i++) {
      idx = (idx + 1) % NAMES.length;
      name = NAMES[idx] + VENUES[venue];
    }
    if (used.has(name)) name += ' ' + num;
    used.add(name);
    const roof = venue === 'hotel' ? {
      center: { x: b.x, z: b.z, y: LOT + b.h + .217 }, hx: b.w / 2, hz: b.d / 2, sign: isBay ? -1 : 1,
    } : undefined;
    add({ id, name, source: isBay ? 'bay' : 'block', door, doorHeading: heading, venue, roof,
      setback: 1.62, frontage: n.x ? b.d : b.w, height: b.h }, street + ' ' + num + ' 号');
  }
  for (const b of blocks) lot(b, false);
  for (const b of bay) lot(b, true);
  for (const [i, z] of RESCUE_STATIONS.entries()) {
    add({ id: 'rescue_' + z, venue: 'rescue', name: '海滩 ' + (i + 1) + ' 号救生站', source: 'outpost',
      door: { x: 918.17, y: 0, z }, doorHeading: Math.PI / 2, setback: 2.27, frontage: 2.1, height: 5.3 }, '白沙滩');
  }
  add({ id: 'pier_pavilion', venue: 'pier', name: '日落栈桥小屋', source: 'outpost',
    door: { x: 970.42, y: 1.55, z: 0 }, doorHeading: -Math.PI / 2, setback: 1.58, frontage: 8, height: 4 }, '摩天轮东侧');
  add({ id: 'ocean_villa', venue: 'villa', name: '海景别墅', source: 'villa',
    door: { x: 845.1, y: .05, z: 50 }, doorHeading: Math.PI / 2, setback: 1.1, frontage: 16, height: 8 }, '海洋大道广场');
  add({ id:LIGHT_ID, venue:'beacon', name:'北岬灯塔', source:'outpost',
    door:{ ...LIGHT_DOOR }, doorHeading:-Math.PI/2, setback:.8, frontage:9.6, height:26.1 }, '北岸长桥 · 步行登塔');
  return places;
}
