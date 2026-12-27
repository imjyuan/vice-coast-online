import { Config } from '../../core/Config';
import type { Place } from '../Places';

export const FLOOR_NAMES = {
  suite: '海风套房', billiards: '落袋俱乐部', reef: '珊瑚水族室', gallery: '旅行画室', lounge: '海盐茶室',
  garden: '棕榈温室', library: '观景书房', dance: '留声舞池', games: '霓虹游戏廊', gym: '拳击训练室',
  studio: '高定试衣间', board: '长板工房', cinema: '日落放映厅', atelier: '建筑工作室', cafe: '晨光咖啡室',
} as const;
export type FloorType = keyof typeof FLOOR_NAMES;
export interface Floor {
  id: string;
  number: number;
  seed: number;
  type: FloorType;
  name: string;
}

/** Storeys follow the massing of the 129 city lots and 16 west-coast
 * buildings. The hotel roof is a physical terrace above the final storey. */
export function storeys(p: Place): number {
  if (p.source !== 'block' && p.source !== 'bay') return 1;
  return Math.max(1, Math.min(themes.length + 1, Math.round(p.height / Config.world.floorHeight)));
}

export function roomId(p: Place, n: number): string {
  return n === 1 ? p.id : p.id + '_f' + n;
}

const themes = Object.keys(FLOOR_NAMES) as FloorType[];

/** No neighbouring floors repeat, even in a sixteen-storey hotel. All towers
 * have at least one activity floor and a furnished residential suite. */
export function directory(p: Place): Floor[] {
  const count = storeys(p) - 1;
  if (!count) return [];
  let seed = p.seed;
  const rand = () => seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  const mix = (list: FloorType[]) => {
    for (let i = list.length-1; i > 0; i--) {
      const j = rand() % (i+1);
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  };
  const start: FloorType[] = ['billiards','reef','cinema'];
  const rest = mix(themes.filter(t => t !== 'suite' && !start.includes(t)));
  const list = [...mix(start),...rest].slice(0, count-1);
  if (p.venue === 'hotel' || p.venue === 'apartment') list.unshift('suite');
  else list.push('suite');
  return list.map((type,i) => ({
    id:roomId(p,i+2), number:i+2, seed:rand(), type, name:FLOOR_NAMES[type],
  }));
}
