import { highWindow } from './HighWindow';
import type { Floor } from './Floors';
import { windowView } from './WindowView';
import { H, RoomArt } from './RoomArt';
import type { Place } from '../Places';

export interface Plan {
  x: number;
  z: number;
  wing: number;
  side: number;
  compact: boolean;
}

/** Half extents in metres. A side suite shares a wide walk-through opening with the hall. */
export function planFor(p: Place): Plan {
  if (p.venue === 'rescue' || p.venue === 'watch') return { x: 3.45, z: 4, wing: 0, side: 1, compact: true };
  if (p.venue === 'pier') return { x: 4.61, z: 4.31, wing: 0, side: -1, compact: true };
  const wing = ['hotel', 'apartment', 'clinic', 'gallery', 'station', 'gym', 'office', 'club', 'fashion', 'books'].includes(p.venue);
  return { x: 6.65 + ((p.seed >> 9) & 3) * .38, z: 6.36 + ((p.seed >> 4) & 3) * .42,
    wing: wing ? 7.8 : 0, side: p.seed & 2 ? 1 : -1, compact: false };
}

export function vista(a: RoomArt, p: Place, x: number, z: number, width: number, s: number, level = 1): void {
  const [plaster, accent, dark, , brass] = a.palette;
  if (level > 1) highWindow(a,p,level,s,x,width);
  else windowView(a, p, x, z, width, s);
  for (const h of [.88, 3.74]) a.wall(x - s * .115, h, z, .56, .16, width + .47, plaster);
  for (let j = -2; j <= 2; j++) {
    a.wall(x, 2.3, z + j * width / 4, .25, 2.91, .103, dark);
    a.wall(x - s * .126, 2.31, z + j * width / 4, .021, 2.71, .035, brass);
  }
  for (const h of [1.22, 3.1]) a.wall(x, h, z, .156, .071, width, dark);
  for (const e of [-1, 1]) {
    a.wall(x - s * .22, 2.32, z + e * (width / 2 + .125), .16, .29, .124, brass);
    for (let j = 0; j < 6; j++) {
      a.wall(x - s * (.18 + (j % 2) * .08), 2.345, z + e * (width / 2 - .2 + .129 * j),
        .199, 3.064, .133, j % 2 ? accent : dark);
    }
  }
  for (let j = 0; j < 5; j++) a.wall(x - s * .16, 3.742 - j * .101, z, .15, .054, width, brass);
}

export function shell(a: RoomArt, p: Place, plan: Plan, floor?: Floor): void {
  const { x, z, wing, side, compact } = plan;
  const [wall, accent, dark, bright, brass] = a.palette;
  const width = x * 2 + wing, cx = side * wing * .5;
  const timber = floor ? !!(floor.seed & 8) : ['apartment', 'books', 'records', 'watch', 'pier', 'cafe'].includes(p.venue);
  a.floor(0, x * 2, z * 2, timber);
  if (wing) a.floor(side * (x + wing * .5), wing, z * 2, !timber);
  a.wall(cx, H + .125, 0, width + .6, .25, z * 2 + .6, 0xfff3dd, true);
  const back = ['records', 'club', 'arcade'].includes(p.venue) ? dark : accent;
  for (const s of [-1, 1]) {
    a.wall(cx, H / 2, s * (z + .151), width + .6, H, .3, s === -1 ? back : wall, true);
    a.wall(cx, .56, z * s, width, 1.12, .124, s === -1 ? dark : accent);
    for (const [y, h, color] of [[.13, .26, dark], [1.11, .083, brass], [H - .316, .22, dark], [H - .06, .21, accent]]) {
      a.wall(cx, y, z * s, width + .02, h, .321, color);
    }
    a.glow.addBox(cx, H - .179, z * s, width, .044, .324, 0xffd891);
    const edge = s * (x + (s === side ? wing : 0));
    a.solid(edge + s * .15, H / 2, 0, .3, H, z * 2);
    if (s === -side) {
      const w = compact ? 3.47 : floor ? 8.28 : 5.98, length = z - w / 2;
      a.wall(edge + .15 * s, .425, 0, .3, .85, z * 2, accent);
      a.wall(edge + .15 * s, 4.195, 0, .3, .96, z * 2, wall);
      for (const k of [-1, 1]) a.wall(edge + .15 * s, 2.32, k * (z - length / 2), .3, 2.94, length, wall);
      vista(a, p, edge, 0, w, s, floor?.number);
    } else {
      a.wall(edge + s * .15, H / 2, 0, .3, H, z * 2, wall);
      a.wall(edge, .58, 0, .12, 1.16, z * 2, accent);
      a.wall(edge, 1.161, 0, .213, .082, z * 2, brass);
    }
    a.wall(edge, .122, 0, .28, .244, z * 2, dark);
    a.wall(edge, H - .195, 0, .32, .39, z * 2, accent);
    a.glow.addBox(edge, H - .244, 0, .327, .044, z * 2, 0xffd791);
    if (wing) {
      const half = 1.83, length = z - half, tx = side * x;
      a.wall(tx, 2.34, s * (z - length / 2), .39, 4.68, length, wall, true);
      a.wall(tx, .53, s * (z - length / 2), .44, 1.06, length, accent);
      a.wall(tx, 1.061, s * (z - length / 2), .48, .073, length, brass);
      a.wall(tx, 2.31, s * half, .576, H, .242, dark);
      a.wall(tx, 2.31, s * (half - .123), .522, H, .043, brass);
      a.wall(tx, 3.93, 0, .51, 1.48, 3.74, dark);
      a.wall(tx, 3.21, 0, .56, .063, 3.68, brass);
    }
  }
  const light = p.seed % 2 ? 'Pendant' : 'PaperGlobe';
  for (const sx of compact ? [0] : [-.54, 0, .54]) {
    a.wall(sx * x, H - .071, 0, .23, .144, 2 * z, dark);
    for (const k of [-1, 1]) a.prop(light, sx * x, k * z * .49, 0, H - 1.03);
  }
  if (wing) {
    a.prop('PaperGlobe', side * (x + wing / 2), 0, 0, H - 1.07, 1.12);
    a.lamp(side * (x + wing / 2), 3.52, 0, 0xffdcaf, 19, 11);
  }
  const disco = p.venue === 'club' || p.venue === 'arcade';
  a.lamp(0, 3.48, -z * .46, disco ? 0xff589b : 0xffd4a1, compact ? 9 : 26, 12);
  a.lamp(-side * x * .52, 3.22, z * .35, disco ? 0x6bdfff : 0xffedde, compact ? 6 : 16, 10);
  a.lamp(side * x * .52, 2.62, z * .14, bright, compact ? 3 : 9, 9);
  // Brass-framed twin doors on the inside. Raised above the skirting for a clean threshold.
  a.wall(0, 1.434, z - .106, 2.79, 2.868, .211, dark);
  for (const s of [-1, 1]) a.prop('ShopDoor', s * .595, z - .252, Math.PI, .028, 1, false);
  for (const s of [-1, 0, 1]) a.wall(s * 1.226, 1.32, z - .335, .05, 2.62, .049, brass);
  a.label(0, 2.909, z - .257, 2.79, '出口   EXIT', Math.PI);
  a.wall(0, .011, z - .97, 2.957, .021, 1.42, accent);
  for (const s of [-1, 1]) a.wall(0, .026, z - .97 + s * .544, 2.778, .014, .044, brass);
  if (floor && floor.type !== 'cinema') a.label(0,3.838,-z+.178,3.881, floor.number + 'F   ' + floor.name);
  else if (!floor && p.venue !== 'apartment') a.label(0, compact ? 3.19 : 3.096, -z + .217, compact ? 3.73 : 4.38, p.name, 0, p.address);
}
