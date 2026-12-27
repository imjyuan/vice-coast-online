import { Group } from 'three';
import type { StoreDef } from '../../data/shops';
import type { Armory } from './GunStoreInterior';
import type { InteriorDefinition } from './Interiors';
import { StoreKit, counter, entrance, storeOffset, type StoreLayout } from './StoreKit';

export interface StoreInterior {
  definition: InteriorDefinition;
  layout: StoreLayout;
  armory?: Armory;
  /** Scene group of the built interior (set on first build); shop peds hang their proxy rigs here. */
  sceneRoot: Group | null;
}

const ROOM = { w: 12, d: 9, h: 3.2 };

/**
 * 24/7 convenience stores and the gas station share one floor plan: two shelf
 * aisles, fridges on the east wall, a counter with the register at the back.
 */
export function createConvenienceInterior(store: StoreDef, slot: number): StoreInterior {
  const ox = storeOffset(slot);
  const gas = store.kind === 'gas';
  const P = (x: number, y: number, z: number) => ({ x: x + ox, y, z });

  const layout: StoreLayout = {
    counter: P(-1, 0, -1.6),
    clerk: { pos: P(-1, 0, -3.5), heading: 0 },
    register: P(0.3, 1.1, -2.6),
    guards: [],
    bed: null,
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
          floor: gas ? 0x6d6b66 : 0xd9d6cf,
          wall: gas ? 0xc9c3b3 : 0xf0efe8,
          ceiling: 0xffffff,
          accent: gas ? 0xe0342b : 0x2fb1a6,
        });

        const a = kit.art;
        layout.register = counter(kit, root, -1, -2.6, 4, 0, gas ? 0x5c3c2a : 0x2a4a5e);
        for (const x of [-2.32, 1.731]) for (const z of [.186, 2.25]) a.prop('MarketRack', x, z, Math.PI / 2);
        for (const z of [-3.246, -1.743, -.242, 1.259]) a.prop('Cooler', 5.573, z, -Math.PI / 2, 0, 1);
        a.prop('Patisserie', 2.527, -2.643);
        a.prop('CashPoint', -5.363, .584, Math.PI / 2);
        a.prop('Arcade', -4.684, 3.592, Math.PI);
        a.prop('RoundClock', -5.812, -2.735, Math.PI / 2, 1.925);
        a.prop(gas ? 'TyreStack' : 'FlowerStand', 4.608, 3.22, Math.PI, 0, .81);
        a.prop('PalmPot', -4.976, -3.307, 0, 0, .82);
        a.print(2.665, 2.21, -4.342, 2.14, gas ? 2 : slot % 4);
        a.label(-5.792, 2.215, .584, 1.296, '自助银行', Math.PI / 2);
        kit.facilities.push(
          { x: -4.133, z: .65, action: 'bank', label: '使用自助银行' },
          { x: -4.645, z: 2.237, action: 'arcade', label: '挑战打砖块' },
        );
        kit.sign(
          root,
          gas ? 'XERO' : '24/7',
          gas ? 'GAS  •  SNACKS  •  ICE' : 'ALWAYS OPEN',
          gas ? '#ff5a4a' : '#63f5b2',
          3.4,
          1.1,
          -1,
          2.4,
          -4.4,
        );
        kit.light(root, 0xfff4e0, 18, 12, -2, 3, -1);
        kit.light(root, 0xfff4e0, 18, 12, 2.5, 3, 2);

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
