import type { PerspectiveCamera } from 'three';
import { Vector3 } from 'three';
import type { V3 } from '../../core/entities';
import type { Place } from '../../world/Places';
import { onTerrace } from '../../world/city/HotelDecks';
import { FOUNTAIN } from '../../world/city/TideGardens';
import { BIRD_PERCH, BIRD_SPOT } from '../../world/city/SilverGulls';
import { BEACON } from '../../world/city/BeaconSite';
import { LANDING } from '../../world/city/PierWheel';

/** A commission is a camera location and a subject, both in street coordinates.
 * The final subject can be framed from any real hotel observation deck. */
export interface Commission {
  id: string;
  title: string;
  hint: string;
  spot: V3;
  target: V3;
  drone?: V3;
  radius: number;
  lens: number;
}
const shot = (id: string, title: string, hint: string, x: number, y: number, z: number,
  tx: number, ty: number, tz: number, radius: number, lens: number): Commission =>
  ({ id, title, hint, spot: { x, y, z }, target: { x: tx, y: ty, z: tz }, radius, lens });

export const COMMISSIONS: readonly Commission[] = [
  shot('wheel', '海上的彩轮', '在白沙滩拍下整座摩天轮', 922, 0, 42, LANDING.x, 15.6, LANDING.z - 6.75, 11, 35),
  shot('rescue', '守望白沙', '面朝四号救生站的楼梯', 924.4, 0, 28.9, 915, 2.46, 25, 4.23, 43),
  shot('portal', '栈桥的入口', '在木栈道拍下落日拱门', 875, .12, -.9, 889, 4, 0, 4.5, 43),
  shot('villa', '海洋大道', '从街对面拍下双层别墅', 874, .12, 50, 842, 4.29, 50, 5.35, 29),
  shot('pearl', '花园里的珍珠', '让喷泉和两侧的树入镜', FOUNTAIN.x, FOUNTAIN.y, FOUNTAIN.z - 13.4,
    FOUNTAIN.x, 2.64, FOUNTAIN.z, 5.52, 46),
  { id:'gulls', title:'白沙飞羽', hint:'退到潮线后观察银鸥', spot:BIRD_SPOT, target:BIRD_PERCH, radius:1.55, lens:21 },
  shot('north', '长桥尽头', '在北岸桥上拍下灯塔', BEACON.bridge+9, BEACON.y, BEACON.z,
    BEACON.x, BEACON.y+11.66, BEACON.z, 3.22, 36),
  shot('decks', '城市上空', '任一酒店前台乘电梯到露台', 0, 0, 0, 0, 0, 0, 0, 58),
];
export const FILM_BONUS = 500;
export const PHOTO_FEE = 90;

export function nearbyPhoto(pos: V3, places: readonly Place[]): Commission | undefined {
  if (pos.y > 8) {
    const roof = places.find(p => onTerrace(pos, p))?.roof;
    if (!roof) return;
    const { center, sign, hx } = roof;
    // From each terrace, launch a virtual camera clear of the parapet.
    // Look diagonally along the coast instead of straight into a nearby roof.
    const drone = { x: center.x + (hx + 3.7) * sign, y: Math.max(center.y + 27, 72), z: center.z };
    const target = { x: sign > 0 ? 888 : 474, y: 14, z: center.z + (center.z < 0 ? 142 : -142) };
    return { ...COMMISSIONS[COMMISSIONS.length - 1], spot: center, drone, target };
  }
  return COMMISSIONS.find(c => c.radius > 0 && Math.abs(pos.y - c.spot.y) < 1.68
    && (pos.x - c.spot.x) ** 2 + (pos.z - c.spot.z) ** 2 <= c.radius ** 2);
}

/** Test the actual projection matrix, including vertical aim and zoom.
 * An actor near the marker looking away from the subject cannot collect it. */
const projected = new Vector3();
export function framed(c: Commission, camera: PerspectiveCamera): boolean {
  projected.copy(c.target).project(camera);
  return projected.z >= -1 && projected.z <= 1 && Math.abs(projected.x) < .52 && Math.abs(projected.y) < .55
    && camera.fov >= c.lens * .51 && camera.fov <= c.lens * 1.76;
}

/** Only compact local camera thumbnails are ever stored. No DOM or remote
 * image sources can be restored from a save. */
export function validThumbnail(raw: unknown): raw is string {
  return typeof raw === 'string' && raw.length > 80 && raw.length <= 90000 &&
    /^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(raw);
}
