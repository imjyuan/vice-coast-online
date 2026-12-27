import { DisplayCar } from '../../gfx/MotorWorks';
import type { CastKey } from '../../gfx/ModelAssets';
import type { Place, Venue } from '../Places';
import type { RoomArt } from './RoomArt';
import type { Plan } from './RoomShell';

const HALF = Math.PI / 2;
const guests: CastKey[] = ['luz', 'reef', 'axel', 'ines', 'nika', 'theo', 'sol', 'omar'];
const medallions = new Set<Venue>(['hotel', 'gallery', 'books', 'cafe', 'florist', 'fashion', 'office', 'records']);
const signs: Partial<Record<Venue, [string, string]>> = {
  cafe: ['今 日 烘 焙', '草莓可可  ·  海盐牛角包  ·  奶油泡芙'],
  florist: ['本 周 花 市', '雏菊   /   向日葵   /   珊瑚玫瑰'],
  arcade: ['海 风 弹 球', '集齐五块砖，刷新你的最佳战绩'],
  workshop: ['底 盘 检 修', '工单  07    /    轮胎动平衡'],
  gallery: ['海 岸 四 季', '四幅限量版画    /    可盖章留念'],
  station: ['接 待 大 厅', '巡逻电台    /    案卷查询'],
  post: ['城 际 快 件', '当日寄出    /    到店签收'],
};

export function carpets(a: RoomArt, p: Place, { x, z, side, wing }: Plan): void {
  if (medallions.has(p.venue)) {
    const circle = ['gallery', 'florist', 'hotel', 'fashion'].includes(p.venue) || (p.seed & 8) > 0;
    const size = p.venue === 'hotel' ? 5.69 : 4.16;
    a.carpet(0, .6, circle ? size : 3.14, circle ? size : z * .866, circle);
  }
  if (wing && !['gym', 'clinic'].includes(p.venue)) {
    a.carpet(side * (x + wing / 2), p.venue === 'hotel' || p.venue === 'apartment' ? 1.44 - z / 2 : 1.2,
      5.414, 4.7, false, true);
  }
}

/** Freestanding raised vehicle. Scale uniformly around the full-resolution wheelbase. */
export function serviceBay(a: RoomArt, x: number): void {
  a.prop('GarageLift', x, 0, HALF);
  const car = new DisplayCar('sports');
  car.paint.color.setHex(0xc33134);
  car.root.position.set(x, .327, 0);
  a.group.add(car.root);
  a.onDispose.push(() => car.dispose());
}

/** Unique silhouettes along the back wall, practical displays and customers. */
export function exhibits(a: RoomArt, p: Place, plan: Plan, bar: number, center: number, clerk?: CastKey) {
  if (p.venue === 'apartment') return;
  const { x, z, side: s, wing } = plan;
  const left = -s * (x - 1.97);
  const right = s * (x - 1.11);
  const signed = signs[p.venue];
  const back = -z + .14;
  const patron = (index: number) => {
    const n = ((p.seed >>> 4) + index) % guests.length;
    return guests[n] === clerk ? guests[(n + 2) % guests.length] : guests[n];
  };
  for (const t of [-1, 1]) {
    const xp = t * 2.768;
    a.prop('BellSconce', xp, back, 0, 2.54, 1.15);
    for (let i = 0; i < 3; i++) {
      const px = t * (2.612 + .124 * i);
      a.wall(px, 1.789, -z + .048, .047, 3.578, .077, a.palette[i === 1 ? 4 : 2]);
    }
    const dz = -z + 2.556;
    a.prop(t === -s ? 'WallFan' : 'BellSconce', t * (x - .224), dz, -t * HALF, 2.58, 1.02);
    if (p.venue !== 'club' && p.venue !== 'gallery' && p.venue !== 'clinic') {
      a.print(t * (x - .292), 2.269, z - 1.943, 2.449, t > 0 ? 1 : p.seed % 4, -t * HALF);
    }
  }
  if (signed) a.label(0, 1.812, -z + .13, 3.32, signed[0], 0, signed[1]);
  switch (p.venue) {
    case 'cafe':
      a.prop('Patisserie', center - 2.914, bar);
      a.prop('Patisserie', center + 2.914, bar);
      a.guest(patron(0), left, -1.868, 0, 'lounge', .049);
      a.guest(patron(4), right - s * 1.123, .48, 0, 'lounge', .049);
      a.prop('RoundClock', s * (x - .24), 0, -s * HALF, 2.617, 1.27);
      a.prop('PalmDivider', s * (x - .643), .11, -s * HALF);
      break;
    case 'hotel':
      a.prop('KeyCabinet', 0, back, 0, .969);
      a.prop('HotelTrolley', s * (x - 3.22), -z + 2.817, -.278 * s);
      a.prop('RoundClock', s * (x - .265), -z + 1.817, -s * HALF, 2.683);
      a.guest(patron(0), left, -1.868, 0, 'lounge', .048);
      break;
    case 'records':
      a.prop('DiscRack', 0, back, 0, .092);
      a.prop('Gramophone', -s * (x - 3.284), bar - .468, .35 * s);
      a.prop('DiscRack', s * (x - .168), 2.96, -s * HALF, .882);
      a.guest(patron(2), -s * (x - 3.259), 2.12, -s * HALF, 'idle');
      break;
    case 'clinic':
      for (const t of [-1, 1]) a.prop('MedicalBeacon', t * (x - 2.113), back, 0, 3.157);
      a.label(0, 1.88, back, 3.313, '门 诊 挂 号', 0, '问询    /    取药    /    外伤治疗');
      a.prop('RoundClock', 0, back, 0, 4.006, .613);
      a.guest(patron(1), left, -1.51, s * HALF, 'lounge', -.027);
      a.prop('LowPalm', -s * (x - 3.93), bar + .191);
      for (const t of [-1, 1]) a.prop('Infusion', s * (x + wing / 2) + t * 2.729, -z + 2.239);
      a.prop('MedicalBeacon', s * (x + wing / 2), back, 0, 2.638, 1.43);
      break;
    case 'books':
      a.prop('Bookshelf', 0, -z + .563, 0, 0, .93);
      a.guest(patron(3), left - 1.136 * s, 1.725, s * HALF, 'lounge', .045);
      a.prop('TubeStand', s * (x - 1.131), -z + 2.361);
      a.prop('LowPalm', -s * (x - 1.643), bar);
      a.lamp(left, 2.122, 1.061, 0xffce81, 4.36, 3.54);
      break;
    case 'florist':
      for (const t of [-1, 1]) {
        a.prop('PalmDivider', center + 2.891 * t, bar - .338, -.441 * t, 0, .769);
        a.prop('LowPalm', t * 2.323, 2.847);
      }
      break;
    case 'club':
      for (const t of [-1, 1]) {
        a.guest(patron(t + 3), 1.65 * t, 1.08 + .987 * t, -.87 * t, 'dance');
        a.prop('DiscRack', 3.922 * t, back, 0, 1.395, .913);
      }
      a.prop('Gramophone', s * (x + wing / 2 - 2.767), -z + 2.84, .29);
      break;
    case 'arcade':
      a.guest(patron(0), left + s * 1.185, 1.488, -s * HALF, 'idle');
      a.prop('LowPalm', center - 2.349, bar);
      break;
    case 'post':
      a.prop('Mailbox', center + 2.568, bar + .273);
      a.prop('HotelTrolley', -s * (x - 3.424), bar - .182, .181);
      break;
    case 'gym':
      a.prop('SportsRack', 0, -z + .665);
      a.guest(clerk === 'nika' ? 'kai' : 'nika', left + s * .109, -1.876, -s * HALF, 'run', .279);
      for (let t = -1; t <= 1; ++t) {
        const mx = s * (x - 2.974) + t * 1.373;
        a.wall(mx, .015, .698, 1.022, .018, 2.616, t === 0 ? 0x48787b : 0x4c6384);
        a.wall(mx, .028, 1.819, .882, .009, .069, 0xfad497);
      }
      a.prop('SportsRack', s * (x + wing - .71), -.281, -s * HALF);
      a.prop('RoundClock', center, back, 0, 2.036, .707);
      break;
    case 'fashion':
      for (const t of [-1, 1]) a.prop('TailorsForm', center + 2.48 * t, bar + .103, -.346 * t);
      a.prop('VanityMirror', s * (x + wing - .551), 1.213, -s * HALF);
      break;
    case 'marina':
      a.prop('Tube', -1.283, -z + .258);
      a.prop('Tube', 1.283, -z + .258);
      a.prop('Longboard0', right, -z + 4.889, -.685 * s);
      break;
    case 'office':
      a.prop('RoundClock', 0, back, 0, 3.994, .613);
      a.prop('Pinboard', 0, back, 0, 1.156);
      a.guest(patron(1), left, bar - .948, 0, 'lounge', .045);
      a.lamp(left + s * .46, 3.183, .498, 0xa9edff, 9.2, 4.8);
      break;
    case 'custody': case 'station':
      a.prop('RoundClock', 0, back, 0, 3.994, .613);
      if (!signed) a.prop('Pinboard', 0, back, 0, 1.176);
      a.guest(patron(5), left, -1.62, s * HALF, 'lounge', -.027);
      break;
    case 'gallery':
      a.guest(patron(1), right - s * .617, -z + 2.87, -s * HALF, 'lounge', -.027);
      break;
    case 'surf':
      a.prop('Longboard2', center - 2.405, bar, .406);
      a.prop('PalmPot', center + 2.405, bar);
      a.print(0, 1.634, back, 2.403, 2);
      break;
  }
}
