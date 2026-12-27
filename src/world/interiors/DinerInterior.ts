import { Group } from 'three';
import type { StoreDef } from '../../data/shops';
import type { StoreInterior } from './ConvenienceInterior';
import { StoreKit, counter, entrance, storeOffset, type StoreLayout } from './StoreKit';

const ROOM = { w: 14, d: 10, h: 3.2 };

/** Waffle Hut: counter with stools along the west wall, booths along the east wall, checkerboard floor. */
export function createDinerInterior(store: StoreDef, slot: number): StoreInterior {
  const ox = storeOffset(slot);
  const P = (x: number, y: number, z: number) => ({ x: x + ox, y, z });

  const layout: StoreLayout = {
    counter: P(-2.5, 0, -0.5),
    clerk: { pos: P(-5.4, 0, -0.5), heading: Math.PI / 2 },
    register: P(-4.4, 1.1, -3.4),
    guards: [],
    bed: null,
    interactRadius: 1.9,
  };

  const result: StoreInterior = {
    layout,
    sceneRoot: null,
    definition: {
      id: store.id,
      ...entrance(ox, ROOM.d),
      build(ctx) {
        const kit = new StoreKit(ctx, ox);
        const root = new Group();
        ctx.root.add(root);
        result.sceneRoot = root;
        kit.room(root, {
          w: ROOM.w,
          d: ROOM.d,
          h: ROOM.h,
          floor: 0xe8e2d2,
          wall: 0xf6d97a,
          ceiling: 0xffffff,
          accent: 0xd94f3d,
        });

        const a = kit.art;
        // The long counter keeps the exact register, clerk and service anchors.
        layout.register = counter(kit, root, -4.4, -.5, 6, Math.PI / 2, 0xd94f3d);
        for (let i = 0; i < 5; i++) {
          const z = -2.697 + i * 1.122;
          if (i !== 2) a.prop('BistroStool', -3.249, z, -Math.PI / 2, 0, .894);
        }
        a.prop('Kitchen', -6.481, -1.813, Math.PI / 2);
        a.prop('Espresso', -6.452, -1.827, Math.PI / 2, 1.01, .757);
        a.prop('Patisserie', -6.193, 1.684, Math.PI / 2);
        for (const [n, z] of [-3.106, 0, 3.106].entries()) {
          a.prop('CafeTable', 5.182, z);
          a.prop('LoungeSeat', 5.182, z - 1.033, 0, 0, .941);
          a.prop('LoungeSeat', 5.182, z + 1.033, Math.PI, 0, .941);
          a.print(6.867, 1.936, z, 2.086, [3, 2, 0][n], -Math.PI / 2);
          if (n !== 1) a.guest(n === 0 ? 'ines' : 'omar', 5.182, z - .885, 0, 'lounge', -.033);
        }
        a.prop('ServiceBar', 1.697, -3.72, 0, 0, .847);
        a.prop('Espresso', 1.967, -3.73, 0, .854, .926);
        a.prop('TeaCanisters', .978, -3.691, 0, .859, .681);
        a.prop('LowPalm', 3.63, -3.819);
        a.prop('LowPalm', -5.931, 3.723);
        a.prop('RoundClock', -4.969, -4.847, 0, 2.182);
        a.carpet(1.85, .459, 3.566, 3.514, true);
        kit.facilities.push({ x: 1.791, z: -2.451, action: 'coffee', label: '试做一杯手冲咖啡' },
          { x: 4.046, z: -1.113, action: 'seat', label: '在卡座坐下', seat: { x: 5.182, z: -1.033, heading: 0 } });
        kit.sign(root, 'WAFFLE HUT', 'OPEN 24 HOURS  •  BREAKFAST ALL DAY', '#ffd166', 4.6, 1.2, 0, 2.5, -4.9);
        kit.light(root, 0xfff0d0, 20, 13, -3, 3, -1);
        kit.light(root, 0xfff0d0, 20, 13, 4, 3, 1);

        return {
          root,
          map: kit.floorMap(ROOM, layout),
          update(dt) { for (const person of a.guests) person.update(dt); },
          dispose() {
            root.removeFromParent();
            kit.dispose();
          },
        };
      },
    },
  };

  return result;
}
