import type { Game } from '../../core/Game';
import type { V3 } from '../../core/entities';
import type { Place } from '../../world/Places';
import { BIRD_SPOT } from '../../world/city/SilverGulls';
import { BEACH_GATE, FLOAT_GATE } from '../../world/city/AirStation';
import { BOARD } from '../../world/city/Moorings';
import { LANDING } from '../../world/city/PierWheel';
import { FOUNTAIN } from '../../world/city/TideGardens';
import { metres } from './Journal';
import { COMMISSIONS } from './PhotoTour';
import { COURTS } from './SandVolley';

export type Destination = Pick<Place, 'id' | 'name' | 'door' | 'address'> & { arrival?: number; roofId?: string };

export const HELI_TRIP: Destination = {
  id: 'helipad', name: '北湾空港 · 直升机', door: BEACH_GATE, address: 'E  登机 · 空格垂直起飞 · 直升飞机', arrival: 2.1,
};
export const PLANE_TRIP: Destination = {
  id: 'plane', name: '北湾空港 · 水上飞机', door: FLOAT_GATE, address: '栈桥尽头 · E  驾驶飞行器 · W 滑跑起飞', arrival: 1.85,
};

export const HARBOUR_TRIP: Destination = {
  id: 'harbour', name: '南岸游艇码头', door: BOARD, address: 'E  驾驶快艇或参加九标赛', arrival: 2.34,
};

function nearest<T extends V3>(locations: readonly T[], from: V3): T | undefined {
  let best: T | undefined, distance = Infinity;
  for (const v of locations) {
    if (v.y > 6) continue;
    const d = metres(from, v);
    if (d < distance) { distance = d; best = v; }
  }
  return best;
}
function nearestHotel(game: Game, pos: V3): Place {
  const hotels = game.world.city.places.filter(p => p.roof);
  return hotels.sort((a, b) => metres(pos, a.door) - metres(pos, b.door))[0];
}

/** Discoverable activities are kept outside the address and stamp registry.
 * A scooter pin follows the actual unattended vehicle, even after a trip. */
export function outings(game: Game, pos: V3): Destination[] {
  const out: Destination[] = [];
  const add = (id: string, name: string, door: V3, address: string, arrival = 1.5) =>
    out.push({id, name, door, address, arrival});
  add('wheel', '日落摩天轮', LANDING, 'E  登车，C 切换视角', 2.3);
  add('fountain', '珍珠喷泉', { ...FOUNTAIN, z: FOUNTAIN.z - 4.95 }, 'E  点亮花园水舞');
  const court = nearest(COURTS, pos);
  if (court) add('volley', court.name, { x: court.x - 4.39, y: 0, z: court.z + 5.19 }, 'E  沙滩排球，三分制');
  out.push(HARBOUR_TRIP, HELI_TRIP, PLANE_TRIP);
  add('birdwatch','沙滩观鸥点',BIRD_SPOT,'K  看海鸥 · 4 取景 / G 惊飞 / X 拍摄',1.18);
  const scooter = nearest((game.vehicles?.all ?? []).filter(v => v.archetypeId === 'scooter' && v.isAlive
    && !v.state.wrecked && !v.state.occupants.length && !v.driver).map(v => v.position), pos);
  if (scooter) add('scooter', '棕榈踏板车', { x: scooter.x, y: scooter.y, z: scooter.z }, 'F  骑上最近的空车', 2.2);
  const hotel = nearestHotel(game, pos);
  if (hotel) out.push({id:'roof', name:'酒店观景露台', door:hotel.door, address:hotel.name + ' · 前台电梯', roofId:hotel.id});
  const actions = [
    ['scope', '海滨望远镜', 'E  看海，R 回望街区'],
    ['mail', '海湾邮筒', '寄明信片或领取回信'],
    ['cabana', '遮阳凉亭', '歇到傍晚六点'],
    ['cafeSet', '露天茶座', '冰茶和体力补给'],
    ['bench', '公园长椅', '坐下休息，K 留影'],
  ] as const;
  for (const [key, label, hint] of actions) {
    const spot = nearest(game.world.city.props.locations(key), pos);
    if (spot) add(key, label, spot, hint);
  }
  return out;
}

export function cameraStops(game: Game, pos: V3): Destination[] {
  return COMMISSIONS.map(c => {
    const roof = c.id === 'decks' && nearestHotel(game, pos);
    return {
      id: c.id, name: c.title, address: roof ? roof.name + ' · 前台上楼' : c.hint,
      door: roof ? roof.door : c.spot, arrival: roof ? 1.55 : c.radius * .73, roofId: roof ? roof.id : undefined,
    };
  });
}
