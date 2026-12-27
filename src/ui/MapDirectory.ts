import type { V3 } from '../core/entities';
import type { FloorTarget } from '../core/peers';
import { directory, type FloorType } from '../world/interiors/Floors';
import { VENUES, type Place, type Venue } from '../world/Places';
import type { Destination } from '../systems/interiors/Destinations';

export interface MapPlace {
  destination: Destination;
  venue?: Venue;
  text: string;
  levels: { text: string; floor: FloorTarget }[];
}
export interface MapResult {
  destination: Destination;
  venue?: Venue;
  detail: string;
  floor?: FloorTarget;
  distance: number;
  visited: boolean;
}

const activity: Record<FloorType, string> = {
  suite: '住宿 休息 睡觉 套间', billiards: '台球 桌球 撞球 球桌 billiards pool',
  reef: '水族馆 喂鱼 投食 鱼缸 海洋馆 aquarium', gallery: '画廊 看画 绘画',
  lounge: '喝茶 茶馆', garden: '花房 植物园 绿植', library: '图书馆 读书 阅读',
  dance: '舞厅 跳舞 音乐', games: '街机 电子游戏 弹球', gym: '健身 训练 练拳',
  studio: '换装 衣柜 衣服 服装', board: '滑板 冲浪 板店', cinema: '影院 电影 照片 放映室 cinema',
  atelier: '模型 设计 建模 工作室', cafe: '喝咖啡 饮料 饮品 coffee',
};
const street: Partial<Record<Venue, string>> = {
  apartment: '做饭 烹饪 厨房 松饼 睡觉 早餐 装饰 住宅 洗澡 家',
  hotel: '住店 住宿 休息 旅馆', gym: '跑步机 锻炼', arcade: '街机 弹球', clinic: '买药 治疗 补血',
  records: '音乐 黑胶', books: '阅读 看书', fashion: '服装 换装 衣服',
  post: '寄信 送货 快递 包裹 派送', villa: '住宅 睡觉 海边', florist: '花店 花束',
  beacon: '螺旋楼梯 观景台 透镜 长桥 灯光 灯塔 信号 北岸 lighthouse', rescue: '电台 末班船', pier: '摩天轮 末班船 铜锁箱 街机', gallery: '展览 明信片',
};
const keywords: Record<string,string> = {
  gunstore: '武器店 子弹谷仓枪械店 枪店 买枪 火箭炮 火箭筒 RPG 榴弹发射器 左轮手枪 弹药 补弹 装备 防弹衣 护甲',
  helipad: '北湾机场 停机坪 红鹭 直升飞机 直升机 飞行器 飞行 穿环',
  plane: '北湾机场 水上飞机 水飞机 飞机 海燕 飞行器 飞行 穿环',
};
const normalize = (s: string) => s.normalize('NFKC').trim().toLowerCase();

/** Built from the live address registry when M opens. One hit per address,
 * including the specific elevator stop if an activity matched upstairs. */
export function mapDirectory(places: readonly Place[], trips: readonly Destination[]): MapPlace[] {
  const entries: MapPlace[] = places.map(p => {
    const levels = directory(p).map(f => ({
      text: normalize(f.name + ' ' + activity[f.type]),
      floor: { address: p.id, stop: f.number + 'F', name: f.name },
    }));
    if (p.roof) levels.push({text: '天台 屋顶 露台 观景露台 航拍 rf',
      floor: { address:p.id, stop:'RF', name:'观景露台' }});
    return {
      destination:p, venue:p.venue, levels,
      text: normalize([p.name,p.address,p.address.replace(/\s+/g,''),VENUES[p.venue],street[p.venue] ?? '',keywords[p.id] ?? ''].join(' ')),
    };
  });
  for (const t of trips) {
    if (t.id === 'roof') continue;
    entries.push({ destination:t, text:normalize([t.name, t.address, keywords[t.id] ?? ''].join(' ')), levels:[] });
  }
  return entries;
}

export type MapFilter = 'near' | 'new' | 'trips';
export function searchMap(entries: MapPlace[], from: V3, visited: ReadonlySet<string>, query: string, filter: MapFilter): MapResult[] {
  const terms = normalize(query).split(/\s+/).filter(Boolean);
  const hits: MapResult[] = [];
  for (const {destination:p, venue, text, levels} of entries) {
    const done = visited.has(p.id);
    if (filter === 'new' && (done || !venue)) continue;
    if (filter === 'trips' && venue) continue;
    if (filter === 'near' && !terms.length && !venue) continue;
    // Chinese input commonly omits the space between a shop and an
    // activity. Strip a matched prefix only if the whole term did not match.
    const rest = terms.filter(t => !text.includes(t)).map(t => {
      if (!venue) return t;
      for (const prefix of [normalize(p.name), VENUES[venue]]) {
        if (t.startsWith(prefix)) return t.slice(prefix.length);
      }
      return t;
    });
    const floor = rest.length ? levels.find(l => rest.every(t => {
      const number = /^(\d{1,2})(?:f|层|楼)$/.exec(t);
      return number ? l.floor.stop === Number(number[1]) + 'F' : l.text.includes(t);
    }))?.floor : undefined;
    if (rest.length && !floor) continue;
    const distance = Math.hypot(p.door.x - from.x, p.door.z - from.z);
    const detail = floor ? floor.stop + '  ' + floor.name : p.address;
    hits.push({ destination:p, venue, detail, floor, distance, visited:done });
  }
  return hits.sort((a,b) => a.distance - b.distance);
}
