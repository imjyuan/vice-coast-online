import { Group } from 'three';
import type { StoreDef } from '../../data/shops';
import type { StoreInterior } from './ConvenienceInterior';
import { StoreKit, entrance, storeOffset, type StoreLayout } from './StoreKit';

const ROOM = { w: 11, d: 9, h: 4.13 };

/** Safehouse apartment: bed (save point), wardrobe, couch + TV, kitchenette. */
export function createSafehouseInterior(store: StoreDef, slot: number): StoreInterior {
  const ox = storeOffset(slot);
  const P = (x: number, y: number, z: number) => ({ x: x + ox, y, z });

  const layout: StoreLayout = {
    counter: P(3.2, 0, -1.5),
    clerk: null,
    register: P(3.2, 1.2, -3),
    guards: [],
    bed: P(-3.1, 0, -1.2),
    interactRadius: 1.8,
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
          floor: 0x7a5a3e,
          wall: 0xe9dfd0,
          ceiling: 0xf7f3ec,
          accent: 0x176761,
        }, true, true);
        const a = kit.art;
        a.carpet(2.64, .52, 4.65, 3.48, true);
        a.carpet(-3.38, -1.63, 3.81, 3.69, false, true);
        a.prop('HotelBed', -3.91, -2.895);
        a.prop('Apparel', -.905, -3.89);
        a.prop('Kitchen', 2.151, -3.97);
        a.prop('Fridge', 4.71, -3.78);
        a.prop('BellSconce', -3.907, -4.39, 0, 2.386);
        a.prop('ShellSofa', 1.49, .49, Math.PI / 2);
        a.prop('CoffeeTable', 3.393, .49, Math.PI / 2);
        a.prop('Console', 5.023, .49, -Math.PI / 2);
        a.prop('Gramophone', 4.987, 1.014, -Math.PI / 2, 1.012, .713);
        a.prop('ShadeLamp', 5.01, -.033, -Math.PI / 2, 1.005);
        a.prop('LowPalm', 4.589, 3.346);
        a.prop('PalmPot', -4.754, 3.447);
        a.prop('Desk', -2.88, 3.79, Math.PI);
        a.prop('CaneChair', -2.659, 2.748);
        a.print(5.421, 2.481, .46, 2.421, 3, -Math.PI / 2);
        a.print(-2.83, 2.137, 4.389, 1.841, 0, Math.PI);
        a.label(-3.89, 3.111, -4.325, 2.506, '海滨安全屋', 0, '按 E 保存进度');
        a.label(-.91, 2.435, -4.341, 1.67, '衣橱');
        kit.facilities.push(
          { x: -.916, z: -2.771, action: 'wardrobe', label: '打开衣橱' },
          { x: 2.588, z: 1.645, action: 'seat', label: '坐下休息', seat: { x: 1.49, z: .49, heading: Math.PI / 2 } },
          { x: -3.829, z: 2.396, action: 'read', label: '翻看海岸札记' },
          { x: 2.7, z: -2.819, action: 'tea', label: '准备早餐' },
        );
        kit.light(root, 0xffe8c8, 14, 11, -2.5, 2.7, -1.5);
        kit.light(root, 0xffe8c8, 14, 11, 2.5, 2.7, 1);

        return {
          root,
          map: kit.floorMap(ROOM, layout),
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
