import {
  CanvasTexture, Color, HemisphereLight, MathUtils, Sprite, SpriteMaterial, SRGBColorSpace,
} from 'three';
import type { Floor } from './Floors';
import type { Feature } from './Exhibits';
import { liftBay, upperPlan, upstairs } from './UpperRooms';
import type { Place, Venue } from '../Places';
import type { CastKey } from '../../gfx/ModelAssets';
import type { InteriorBuildContext, InteriorDefinition, InteriorHandle } from './Interiors';
import { PRINT_NAMES, ROOM_X, RoomArt } from './RoomArt';
import { apartment, type Residence } from './Apartment';
import { carpets, exhibits, serviceBay } from './Display';
import { planFor, shell, type Plan } from './RoomShell';

export type Action = 'coffee' | 'print' | 'package' | 'healing' | 'medkit' | 'arcade' | 'radio'
  | 'rest' | 'light' | 'exercise' | 'repair' | 'wardrobe' | 'talk' | 'read' | 'bouquet' | 'surf'
  | 'lift' | 'signal' | 'dance' | 'dispatch' | 'tea' | 'chart' | 'seat' | 'inspect'
  | 'treadmill' | 'ledger' | 'survey' | 'mail' | 'locker'
  | 'floors' | 'feed' | 'cue' | 'projector'
  | 'tap' | 'groom' | 'cook' | 'framing' | 'furniture';
export interface Spot {
  action: Action;
  label: string;
  /** Standing position, in room metres, with no furniture footprint under it. */
  x: number;
  z: number;
  /** Anchor for the small marker above the physical prop. */
  ax: number;
  ay: number;
  az: number;
  index: number;
}
export interface Visit {
  readonly place: Place;
  readonly floor?: Floor;
  readonly feature?: Feature;
  readonly spots: readonly Spot[];
  readonly home?: Residence;
  readonly plan: Plan;
  lights: boolean;
  talking: number;
  nearest(x: number, z: number): Spot | undefined;
}
export interface Host {
  enter(visit: Visit): void;
  leave(): void;
  lighting(id: string): boolean;
  chestOpen(): boolean;
}
const HALF = Math.PI / 2;
const workers: CastKey[] = ['sol', 'ines', 'theo', 'omar', 'nika', 'luz', 'reef', 'axel', 'ben'];
const accent: Partial<Record<Venue, number>> = {
  station: 2, custody: 2, clinic: 0, rescue: 1, pier: 0, surf: 2, club: 4, gallery: 3, workshop: 1, florist: 3, fashion: 4, books: 1,
};
const picture = (p: Place) => p.venue === 'surf' || p.venue === 'rescue' ? 2
  : p.venue === 'hotel' ? 1 : p.venue === 'pier' || p.venue === 'club' ? 3
    : p.venue === 'apartment' ? 0 : (p.seed >>> 6) % 4;
const interiorsWithStaff = new Set<Venue>(['cafe', 'clinic', 'custody', 'hotel', 'office', 'post', 'station',
  'records', 'books', 'surf', 'florist', 'fashion', 'marina', 'club', 'workshop', 'gym', 'arcade', 'gallery']);

/** Place props, service points and prompts together. No screen-space hit testing. */
function furnish(a: RoomArt, p: Place, plan: Plan) {
  let home: Residence | undefined;
  const { x, z, wing, side: s, compact } = plan;
  const act: Spot[] = [];
  function point(action: Action, label: string, x: number, z: number, ax: number, ay: number, az: number, index = 0) {
    act.push({ action, label, x, z, ax, ay, az, index });
  }
  function pair(px: number, pz: number, scale = 1) {
    a.prop('CafeTable', px, pz, 0, 0, scale);
    for (const t of [-1, 1]) a.prop('CaneChair', px, pz + t * scale, t < 0 ? 0 : Math.PI, 0, scale);
  }
  function lounge(px: number, pz: number, angle: number) {
    a.prop('ShellSofa', px, pz, angle);
    const ux = Math.sin(angle), uz = Math.cos(angle);
    a.prop('CoffeeTable', px + ux * 1.76, pz + uz * 1.76, angle);
    a.prop('LowPalm', px - uz * 1.88, pz + ux * 1.88);
    point('seat', '坐下歇一会儿', px + ux * 1.09 + uz * 1.11, pz + uz * 1.09 - ux * 1.11, px, 1.24, pz, angle);
  }
  function desk(px: number, pz: number) {
    a.prop('Desk', px, pz);
    a.prop('Terminal', px, pz, 0, .806);
    a.prop('TablePlant', px + .798, pz, 0, .806);
  }
  function art(px: number, pz: number, size: number, index: number, rot = 0) {
    a.print(px, 1.951, pz, size, index, rot);
    point('print', '收集《' + PRINT_NAMES[index] + '》', px + Math.sin(rot) * 1.19, pz + Math.cos(rot) * 1.19,
      px + Math.sin(rot) * .17, 1.47, pz + Math.cos(rot) * .17, index);
  }
  function sleep(px: number, pz: number) {
    a.prop('HotelBed', px, pz);
    for (const t of [-1, 1]) {
      a.prop('LoungeSeat', px + 2.126 * t, pz - .21, -.39 * t);
      a.prop('Pendant', px + t * 1.82, pz + .012, 0, 2.56, 1.4);
    }
    a.print(px, 2.84, pz - 1.344, 2.211, 0);
    point('rest', '休息 3 小时并存档', px, pz + 2.051, px, 1.28, pz + .72);
  }
  function equipment(name: string, px: number, pz: number, angle: number, action: Action, label: string, height = 2.14) {
    a.prop(name, px, pz, angle);
    const vx = Math.sin(angle), vz = Math.cos(angle);
    // Rotated arcade cabinets need extra room in front of the axis-aligned collider.
    const clearance = angle ? 1.52 : 1.27;
    point(action, label, px + vx * clearance, pz + vz * clearance, px + vx * .46, height, pz + vz * .46);
  }

  if (compact) {
    const booth = p.venue === 'pier';
    a.prop('Console', 0, -z + .498);
    a.prop(booth ? 'Espresso' : 'Terminal', 0, -z + .48, 0, .995);
    point(booth ? 'coffee' : 'signal', booth ? '制作一杯海盐拿铁' : '校准值班电台', 0, -z + 1.56, 0, 1.978, -z + .694);
    if (booth) {
      equipment('Arcade', x - .819, -z + 1.211, -.371, 'arcade', '挑战栈桥街机');
      pair(-x + 1.13, .36, .901);
      equipment('CoastSafe', -x + 1.194, -z + .792, 0, 'locker', '检查旧船长的铜锁箱', 1.284);
      a.prop('PalmPot', x - .69, z - .718);
    } else {
      a.prop('Lockers', -s * (x - 1.25), -z + .49, 0, 0, .79);
      a.prop('Tube', s * (x - .99), -z + .29);
      a.prop('Binoculars', -s * (x - .73), .286, s * HALF);
      point('chart', '查看沿海地图', -s * (x - 1.58), .286, -s * (x - .735), 2.08, .286);
      a.prop('LowPalm', s * (x - .705), z - .744);
    }
    art(s * (x - .15), booth ? 2.634 : 0, 2.19, picture(p), -s * HALF);
    return { spots: act, home, feature:undefined };
  }

  const center = s * (((p.seed >>> 11) % 5 - 2) * .32);
  const bar = -z + 3.064;
  carpets(a, p, plan);
  const staff = interiorsWithStaff.has(p.venue);
  let clerk: CastKey | undefined;
  if (staff) {
    const frontDesk = ['hotel', 'clinic', 'station', 'office', 'custody', 'gallery', 'marina'].includes(p.venue);
    a.prop(frontDesk ? 'Reception' : 'ServiceBar', center, bar);
    clerk = p.venue === 'station' || p.venue === 'custody' ? 'vega' : workers[(p.seed >>> 10) % workers.length];
    a.host(clerk, center - .78, bar - 1.058);
    point('talk', '和店员聊聊', center - 1.007, bar + 1.14, center - .78, 2.067, bar - .976);
    const tool = (name: string, action: Action, text: string) => {
      if (name) a.prop(name, center + .882, bar, 0, 1.013);
      point(action, text, center + 1.043, bar + 1.14, center + .995, name ? 2.038 : 1.55, bar + .296);
    };
    switch (p.venue) {
      case 'cafe': tool('Espresso', 'coffee', '练习手冲 · 把握萃取时间'); break;
      case 'clinic': tool('', 'medkit', '在药房买药'); break;
      case 'club': case 'records': tool('Decks', 'radio', '切换唱机与舞池灯光'); break;
      case 'station': case 'custody': tool('', 'dispatch', '接收巡逻电报'); break;
      case 'florist': tool('TablePlant', 'bouquet', '按订单搭配花束'); break;
      case 'books': tool('Terminal', 'read', '翻阅沿海札记'); break;
      case 'fashion': tool('Terminal', 'wardrobe', '试穿海滨配色'); break;
      case 'surf': tool('Terminal', 'surf', '选择一块冲浪板'); break;
      case 'workshop': tool('Terminal', 'repair', '排查发动机故障'); break;
      case 'gym': tool('Terminal', 'exercise', '节奏训练'); break;
      case 'marina': tool('', 'chart', '标记沿岸景点'); break;
      case 'arcade': tool('Terminal', 'arcade', '连击挑战'); break;
      case 'gallery': tool('', 'inspect', '查看明信片收藏'); break;
      case 'hotel': tool('', 'lift', '搭乘电梯前往观景露台'); break;
      default: tool(frontDesk ? '' : 'Terminal', 'package', '查看派送委托'); break;
    }
    if (!frontDesk) a.prop('TablePlant', center - 1.41, bar, 0, 1.016);
  }
  const rearShelf: Partial<Record<Venue, string>> = {
    clinic: 'Pharmacy', station: 'Lockers', custody: 'Lockers', post: 'CourierShelf', gym: 'Lockers',
    club: 'Cellar', cafe: 'TeaCanisters', records: 'RecordBin', books: 'ArchiveStack', workshop: 'ToolChest',
    florist: 'FlowerStand', fashion: 'Apparel', surf: 'GiftShelf', office: 'Lockers', arcade: 'GiftShelf',
    marina: 'Lockers', hotel: 'Bookshelf',
  };
  for (const t of [-1, 1]) {
    const shelf = rearShelf[p.venue];
    if (shelf === 'ArchiveStack') {
      const cx = t * (x - 2.198);
      a.prop(shelf, cx, -z + .56, 0, 0, .954);
      if (t === -s) a.prop('LibraryLadder', cx + .49 * t, -z + 1.016, 0, 0, .954);
    } else if (shelf) a.prop(shelf, t * (x - 2.02), -z + .76);
    else if (p.venue === 'gallery') a.print(t * (x - 2.144), 2.079, -z + .155, 2.731, t > 0 ? 1 : 2);
    if (p.venue !== 'books') a.prop('PalmPot', t * (x - .652), -z + .716, 0, 0, .868);
  }

  // Street-facing half. A clear two-metre centre lane links the door to every counter.
  const left = -s * (x - 1.97), right = s * (x - 1.11);
  switch (p.venue) {
    case 'apartment': {
      const journal = a.ctx.game.interiors!.life.journal;
      const decor = journal.home(p);
      home = apartment(a, plan, point, decor, decor.photo ? journal.photos.get(decor.photo) : undefined);
      break;
    }
    case 'books':
      a.prop('ReadingTable', left, .979, s * HALF);
      for (const t of [-1, 1]) a.prop('CaneChair', left - 1.136 * s, .979 + .746 * t, s * HALF);
      point('ledger', '翻开旧航海日志', left + 1.295 * s, .979, left + .25 * s, 1.568, .981);
      a.prop('BookIsland', right - s * 1.246, bar + .96, .17 * s, 0, .895);
      point('read', '翻阅沿海札记', right - s * 1.246, bar + 2.434, right - s * 1.246, 1.911, bar + 1.117);
      break;
    case 'office': {
      const tx = left + s * .534;
      a.prop('ScaleCity', tx, .461, s * HALF);
      point('survey', '查看旧港建筑沙盘', tx + s * 1.791, .461, tx + .581 * s, 2.163, .461);
      a.prop('DrawingDesk', right - s * 1.227, bar, -.322 * s);
      a.prop('TubeStand', right + .294 * s, bar + 1.311);
      desk(left, bar);
      a.prop('CaneChair', left, bar - .948);
      break;
    }
    case 'cafe': case 'hotel':
      pair(left, -.868);
      pair(left, 2.184);
      if (p.venue === 'cafe') {
        pair(right - s * 1.123, -1.92);
        pair(right - s * 1.123, 1.48);
      } else a.prop('LoungeSeat', right - s * .51, -z + 2.57, -.71 * s);
      break;
    case 'clinic':
      for (const j of [-1, 1]) a.prop('ArcadeBench', left, j * 1.5, s * HALF);
      a.prop('Pharmacy', right, -z + 2.876, -s * HALF);
      break;
    case 'gallery':
      for (const j of [0, 1]) {
        const x1 = left, z1 = -1.067 + j * 3.85;
        a.prop('Easel', x1, z1);
        a.print(x1, 1.497, z1 + .166, 1.53, j * 3, 0, false);
        point('print', '收集《' + PRINT_NAMES[j * 3] + '》', x1, z1 + 1.225, x1, 2.354, z1, j * 3);
      }
      a.prop('ArcadeBench', right - s * .617, -z + 2.869, -s * HALF);
      break;
    case 'station': case 'custody': case 'post': case 'marina':
      a.prop('Pinboard', right + s * .788, -z + 3.134, -s * HALF, 1.309);
      a.prop('ArcadeBench', left, -1.615, s * HALF);
      a.prop('ArcadeBench', left, 1.615, s * HALF);
      if (p.venue === 'post') point('mail', '查看海湾邮筒', center + 2.568, bar + 1.375, center + 2.568, 1.907, bar + .345);
      if (p.venue === 'marina') {
        a.prop('Tube', left + s, -z + .552);
        a.prop('Binoculars', right - s * .586, -.76);
      }
      break;
    case 'gym':
      for (const t of [-1, 0, 1]) a.prop('Treadmill', left, t * 1.876, s * HALF);
      point('treadmill', '上跑步机 · 变速跑挑战', left + s * 1.816, 1.876, left + .109 * s, 1.793, 1.876, -s * HALF);
      a.prop('HeavyBag', right - .221 * s, -z + 3.244, -s * HALF);
      a.prop('Dumbbells', right, z - 3.398, -s * HALF);
      break;
    case 'surf': case 'arcade': case 'records': case 'workshop': case 'florist': case 'fashion': {
      const feature = {
        surf: 'Longboard', arcade: 'Arcade', records: 'RecordBin',
        workshop: 'TyreStack', florist: 'FlowerStand', fashion: 'Apparel',
      }[p.venue];
      if (p.venue === 'workshop') serviceBay(a, left);
      else for (const i of [-1, 0, 1]) {
        const spacing = feature === 'Longboard' ? .88 : feature === 'Arcade' ? 1.489 : 2.437;
        a.prop(feature === 'Longboard' ? feature + (i + 1) : feature, left, spacing * i, s * HALF);
      }
      const second = { surf: 'Tube', arcade: 'Arcade', records: 'Speaker',
        workshop: 'ToolChest', florist: 'FlowerStand', fashion: 'Apparel' }[p.venue];
      a.prop(second, right, -z + 2.875, -s * HALF);
      if (!wing) a.prop(second, right, -z + 5.834, -s * HALF);
      if (p.venue === 'arcade') point('arcade', '投币游玩 · 海风弹球', left + s * 1.369, 0, left + s * .758, 1.93, 0);
      if (p.venue === 'workshop') point('repair', '配平轮胎', left + s * 2.31, 0, left + s * 1.33, 2.76, 0);
      break;
    }
    case 'club':
      for (const t of [-1, 1]) {
        a.prop('Speaker', t * 2.71, bar);
        a.prop('Speaker', t * 2.71, bar, 0, 1.678);
      }
      for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) {
        a.glow.addBox(i * .892, .019, 1.21 + j * .892, .865, .015, .865,
          [0x924793, 0x436a96, 0x295988, 0xb53c71][(i + 2 + (j + 2) * 3) % 4]);
      }
      point('dance', '挑战舞池节奏', 0, 1.21, 0, .51, 1.21);
      break;
  }

  exhibits(a, p, plan, bar, center, clerk);

  // Every main venue offers a route to another street, and a place to stamp a card.
  const pickup = -s * (x - 2.308);
  a.prop('Console', pickup, z - .555, Math.PI);
  a.prop('Parcel', pickup, z - .52, Math.PI, .998);
  a.prop('ShadeLamp', pickup - s * .642, z - .551, 0, .997);
  if (p.venue !== 'apartment') a.label(pickup, 2.131, z - .129, 2.521, '代收寄   POST', Math.PI);
  else a.label(pickup, 1.926, z - .169, 1.771, p.name, Math.PI);
  point('package', '查看派送委托', pickup, z - 1.707, pickup, 1.724, z - .595);
  art(s * (x - 2.799), z - .174, 2.742, picture(p), Math.PI);
  a.prop('PalmPot', s * (x - .964), z - .939);
  a.prop('LowPalm', -s * (x - .726), z - .822);
  const sw = s * 2.273;
  a.wall(sw, 1.44, z - .12, .324, .48, .11, a.palette[2]);
  a.glow.addBox(sw, 1.442, z - .181, .168, .271, .058, 0xffcf7c);
  point('light', '切换室内灯光', sw, z - 1.134, sw, 1.77, z - .242);

  if (wing) {
    const wx = s * (x + wing / 2);
    const wingNames: Partial<Record<Venue, string>> = { apartment: '卧房', hotel: '海景客房', clinic: '诊疗室', station: '档案室', gallery: '小展厅',
      gym: '训练室', books: '阅读间', office: '会客厅', club: '休息室', fashion: '试衣间' };
    if (p.venue !== 'apartment') a.label(s * (x - .268), 3.741, 0, 3.164, wingNames[p.venue] ?? '休息室', -s * HALF);
    if (p.venue === 'apartment' || p.venue === 'hotel') {
      sleep(wx, -z + 1.611);
      if (p.venue === 'hotel') {
        a.prop('Apparel', wx, z - .786, Math.PI);
        point('wardrobe', '更换服装配色', wx, z - 1.826, wx, 2.331, z - .904);
        pair(wx + s * 2.093, 1.612, .948);
      }
    } else if (p.venue === 'clinic') {
      for (const t of [-1, 1]) {
        a.prop('ClinicBed', wx + t * 1.56, -z + 2.084);
        point('healing', '接受治疗 · $25', wx + t * 1.56, -z + 4.022, wx + t * 1.56, 1.412, -z + 2.44);
      }
      a.prop('Pharmacy', wx, z - .799, Math.PI);
      a.prop('PalmPot', wx + s * 3.044, -z + 1.242);
    } else if (p.venue === 'gallery') {
      for (const i of [-1, 1]) art(wx, i * (z - .162), 3.817, i < 0 ? 1 : 2, i < 0 ? 0 : Math.PI);
      a.prop('ArcadeBench', wx, .161);
    } else if (p.venue === 'gym') {
      equipment('Dumbbells', wx, -z + 1.177, 0, 'exercise', '力量训练', 1.671);
      a.prop('WeightBench', wx, z - 2.097, Math.PI);
      point('exercise', '卧推节奏训练', wx, z - 3.93, wx, 1.93, z - 1.92);
    } else if (p.venue === 'fashion') {
      equipment('Apparel', wx, -z + 1.149, 0, 'wardrobe', '更换服装配色');
      lounge(wx, z - 1.352, Math.PI);
    } else {
      lounge(wx, z - 1.284, Math.PI);
      for (const t of [-1, 1]) {
        if (p.venue === 'books') a.prop('ArchiveStack', wx + t * 1.755, -z + .651, 0, 0, .937);
        else a.prop('Bookshelf', wx + t * 1.389, -z + .781);
      }
      if (p.venue === 'office') a.prop('DrawingDesk', wx + s * 2.719, -2.646, -s * HALF, 0, .872);
      point('read', '翻阅沿海札记', wx + 1.39, -z + 1.938, wx + 1.39, 2.666, -z + .889);
      a.prop('LoungeSeat', wx + s * 2.734, -.341, -.663 * s);
    }
    a.print(wx + s * (wing * .5 - .165), 2.154, -1.882, 2.252, (picture(p) + 1) % 4, -s * HALF);
  }
  liftBay(a,p,plan,act);
  return { spots: act, home, feature:undefined };
}

function visitRoom(ctx: InteriorBuildContext, p: Place, plan: Plan, host: Host, floor?: Floor): InteriorHandle {
  const a = new RoomArt(ctx, floor?.seed ?? p.seed, floor ? (floor.seed >>> 14) % 5 : accent[p.venue] ?? (p.seed >>> 14) % 5);
  try {
    shell(a, p, plan, floor);
    const { spots, home, feature } = floor ? upstairs(a,p,plan,floor) : furnish(a, p, plan);
    const lid = p.venue === 'pier' ? a.prop('ChartLid', -plan.x + 1.194, -plan.z + .307, 0, .781) : undefined;
    if (lid && host.chestOpen()) lid.rotation.x = -1.499;
    a.finish();
    const ambient = new HemisphereLight(0xffefdb, 0xffc690, .82);
    a.group.add(ambient);
    const initial = a.lamps.map(l => l.intensity);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 96;
    const g = canvas.getContext('2d')!;
    g.translate(48, 48);
    g.rotate(Math.PI * .25);
    g.fillStyle = '#102e39';
    g.strokeStyle = '#fff4d6';
    g.lineWidth = 4;
    g.fillRect(-29, -29, 58, 58);
    g.strokeRect(-29, -29, 58, 58);
    g.fillStyle = 'white';
    g.fillRect(-12, -12, 24, 24);
    const map = a.own(new CanvasTexture(canvas));
    map.colorSpace = SRGBColorSpace;
    const pins = spots.map(spot => {
      const material = a.own(new SpriteMaterial({ map, transparent: true, toneMapped: false, depthWrite: false }));
      const pin = new Sprite(material);
      pin.name = 'Use ' + spot.action;
      pin.position.set(spot.ax, spot.ay, spot.az);
      pin.scale.setScalar(.208);
      a.group.add(pin);
      return pin;
    });
    const visit: Visit = {
      place: p, spots, home, plan, floor, feature, lights: host.lighting(floor?.id ?? p.id), talking: 0,
      nearest(x, z) {
        let closest: Spot | undefined, best = 1.57 ** 2;
        for (const s of spots) {
          const d = (x - s.x) ** 2 + (z - s.z) ** 2;
          if (d < best) { closest = s; best = d; }
        }
        return closest;
      },
    };
    const selected = new Color(0xffd177), normal = new Color(0xb8fcdf);
    const clock = ctx.game.time;
    let dim = visit.lights ? 1 : .24;
    let welcome = 2.57;
    return {
      root: ctx.root,
      map: { ox: ROOM_X, oz: 0, width: plan.x * 2 + plan.wing, depth: plan.z * 2,
        cx: plan.side * plan.wing / 2, obstacles: a.footprints, points: spots },
      onEnter() { host.enter(visit); },
      onExit() { host.leave(); },
      update(dt) {
        if (lid && host.chestOpen()) lid.rotation.x = MathUtils.damp(lid.rotation.x, -1.499, 3.57, dt);
        const pos = ctx.game.player.position;
        const x = pos.x - ctx.origin.x - ROOM_X, z = pos.z - ctx.origin.z;
        for (const capture of a.windows) capture();
        feature?.update(dt,clock.elapsed);
        const kitchen = ctx.game.interiors?.life.kitchen;
        home?.update(dt, x, z, kitchen?.run);
        const nearest = visit.nearest(x, z);
        visit.talking = Math.max(0, visit.talking - dt);
        welcome -= dt;
        for (const guest of a.guests) guest.update(dt);
        for (const { offset, athlete } of a.belts) {
          const speed = athlete ? 3.17 : (ctx.game.interiors?.life.treadmill.run?.speed ?? 0) / 3.6;
          offset.value = (offset.value + speed * dt) % .086;
        }
        for (const actor of a.actors) {
          const dx = x - actor.root.position.x, dz = z - actor.root.position.z;
          const target = MathUtils.clamp(Math.atan2(dx, dz), -1.031, 1.031);
          actor.root.rotation.y = MathUtils.damp(actor.root.rotation.y, target, 4, dt);
          actor.play(visit.talking > 0 ? 'talk' : welcome > 0 && welcome < 2.09 ? 'welcome' : p.venue === 'club' ? 'dance' : 'idle');
          actor.update(dt);
        }
        for (const [i, pin] of pins.entries()) {
          const s = spots[i];
          const dist = Math.hypot(x - s.x, z - s.z);
          pin.visible = dist < 10 && !kitchen?.active && !ctx.game.interiors?.life.treadmill.active && !ctx.game.interiors?.life.billiards.run;
          if (!pin.visible) continue;
          pin.position.y = s.ay + .029 * Math.sin(clock.elapsed * 2.44 + i);
          pin.material.color.copy(nearest === s ? selected : normal);
          pin.material.opacity = nearest === s ? 1 : MathUtils.clamp(1.22 - dist * .109, .24, .826);
          pin.scale.setScalar(nearest === s ? .19 : Math.min(.293, .125 + dist * .024));
        }
        dim = MathUtils.damp(dim, visit.lights ? 1 : .13, 6, dt);
        ambient.intensity = .12 + dim * (.42 + ctx.game.world.night01 * .29);
        for (const [i, lamp] of a.lamps.entries()) {
          const pulse = p.venue === 'club' || floor?.type === 'dance' ? 1 + Math.sin(clock.elapsed * 5 + i * 2.11) * .31 : 1;
          lamp.intensity = initial[i] * dim * pulse * (.43 + ctx.game.world.night01 * .14);
        }
      },
      dispose() { a.dispose(); },
    };
  } catch (error) {
    a.dispose();
    throw error;
  }
}

export function addressInterior(place: Place, host: Host, floor?: Floor): InteriorDefinition {
  const plan = floor ? upperPlan(floor) : planFor(place);
  return {
    id: floor?.id ?? place.id, streetId: floor ? place.id : undefined, transient: true,
    spawnPoint: { x: ROOM_X, y: .046, z: plan.z - (plan.compact ? 2.71 : 3.35) },
    spawnHeading: Math.PI,
    exitTrigger: { x: ROOM_X, y: 0, z: plan.z - .61 },
    build: ctx => visitRoom(ctx, place, plan, host, floor),
  };
}
