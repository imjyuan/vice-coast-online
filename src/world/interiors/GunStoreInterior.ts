import { Group, Mesh, MeshStandardMaterial } from 'three';
import { BUYABLE_WEAPONS, type BuyableWeaponId } from '../../data/prices';
import type { StoreDef } from '../../data/shops';
import { WEAPONS } from '../../data/weapons';
import { GeometryBatch } from '../../gfx/GeometryBatch';
import { cloneWeaponModel } from '../../gfx/ModelAssets';
import { weaponLabel } from '../../ui/format';
import type { StoreInterior } from './ConvenienceInterior';
import { StoreKit, counter, entrance, storeOffset, type StoreLayout } from './StoreKit';

const ROOM = { w: 14, d: 10, h: 3.4 };

interface Display {
  id: BuyableWeaponId | 'armor';
  goods: Group;
  marker: Group;
  x: number;
  z: number;
}

/** One physical display per catalogue entry. The light and both pieces of
 * stock are switched as a unit so ammo can never be taken before its weapon. */
export class Armory {
  readonly displays: Display[] = [];
  unlocked = false;

  constructor(kit: StoreKit, root: Group) {
    const a = kit.art;
    const mat = a.own(new MeshStandardMaterial({ vertexColors: true, roughness: .63, metalness: .19 }));
    const create = (id: Display['id'], x: number, z: number, angle: number): Display => {
      const goods = new Group();
      const marker = new Group();
      goods.name = 'Stock-' + id;
      marker.name = 'Collect-' + id;
      goods.position.set(kit.ox + x, 0, z);
      goods.rotation.y = angle;
      marker.position.copy(goods.position);
      marker.rotation.copy(goods.rotation);
      root.add(goods, marker);
      const display = { id, goods, marker, x: kit.ox + x, z };
      this.displays.push(display);
      const light = kit.glow(0x48ffd6, 2);
      const box = (w: number, h: number, y: number, localX: number, rot = 0) => {
        const m = kit.box(marker, w, h, .038, light, localX - kit.ox, y, .23, { shadow: false });
        m.rotation.z = rot;
      };
      box(.75, .036, .74, 0);
      box(.21, .045, 2.19, -.082, -.62);
      box(.21, .045, 2.19, .082, .62);
      return display;
    };
    const left = BUYABLE_WEAPONS.length / 2;
    BUYABLE_WEAPONS.forEach((id, index) => {
      const side = index < left ? -1 : 1;
      const z = -3.26 + (index % left) * 1.99;
      const angle = -side * Math.PI / 2;
      const x = side * 6.61;
      const col = side < 0 ? 0xe8aa5a : 0x65d6ca;
      const item = create(id, x, z, angle);
      const gun = cloneWeaponModel(id, id === 'pistol' || id === 'revolver' ? 1.72 : 1.17);
      if (gun) {
        gun.position.set(0, 1.65, 0);
        gun.rotation.set(0, Math.PI / 2, 0);
        item.goods.add(gun);
      }
      // Recessed slat wall, brass number plates and a matching field case.
      a.wall(side * 6.886, 1.63, z, .145, 2.48, 1.94, 0x172b37);
      for (let j = 0; j < 11; j++) a.wall(side * 6.8, 1.17 + j * .109, z, .044, .087, 1.807, 0x364b56);
      a.wall(side * 6.6, .375, z, .72, .75, 1.93, 0x24323a, true);
      a.wall(side * 6.58, .75, z, .78, .054, 1.95, 0xa8774c);
      for (const dir of [-1, 1]) {
        a.wall(side * 6.74, 1.846, z + dir * .945, .22, 2.13, .049, 0xc38952);
        a.wall(side * 6.69, 1.51, z + dir * .174, .23, .053, .055, 0x141f2e);
      }
      a.wall(side * 6.58, 2.88, z, .756, .08, 1.95, 0x1d2d32);
      a.glow.addBox(side * 6.241, 2.805, z, .044, .042, 1.64, col);
      kit.sign(root, String(WEAPONS[id].slot).padStart(2,'0') + '   ' + weaponLabel(id),
        WEAPONS[id].name.toUpperCase(), side < 0 ? '#ffcb70' : '#73eedc', 1.55, .4, side * 6.772, 2.546, z, angle);
      const b = new GeometryBatch();
      b.addBox(0, .925, .04, .57, .282, .369, 0x364f49);
      b.addBox(0, 1.049, .04, .6, .065, .385, 0x679185);
      for (const j of [-1, 1]) {
        b.addBox(j * .204, .927, .232, .034, .25, .035, 0x172b37);
        b.addBox(j * .204, 1.015, .253, .055, .072, .024, col);
        b.addBox(j * .09, 1.092, .04, .036, .07, .042, 0x1c2935);
      }
      b.addBox(0, 1.131, .04, .214, .032, .048, 0x1c2935);
      b.addBox(0, .954, .232, .193, .083, .013, col);
      item.goods.add(new Mesh(a.own(b.build()), mat));
    });

    // Centre plinth, with a layered ballistic vest, straps and pockets.
    const stand = create('armor', -1.56, -1.92, 0);
    const vest = new GeometryBatch();
    for (const j of [-1, 1]) {
      vest.addBox(j * .177, 1.641, 0, .125, .315, .195, 0x16222e);
      vest.addBox(j * .177, 1.704, .098, .122, .062, .02, 0x718d91);
      vest.addBox(j * .243, 1.331, 0, .083, .294, .257, 0x263645);
      vest.addBox(j * .257, 1.311, .124, .08, .072, .031, 0x8ba7ac);
    }
    vest.addBox(0, 1.365, 0, .46, .527, .291, 0x142c3b);
    vest.addBox(0, 1.411, .145, .395, .39, .056, 0x36566a);
    for (let j = -1; j <= 1; j++) {
      vest.addBox(j * .138, 1.238, .201, .116, .181, .082, 0x1a3542);
      vest.addBox(j * .138, 1.291, .25, .124, .062, .025, 0x476071);
    }
    vest.addBox(0, 1.49, .175, .198, .056, .014, 0xffb963);
    stand.goods.add(new Mesh(a.own(vest.build()), mat));
    a.wall(-1.56, .543, -1.92, .875, 1.086, .71, 0x263743, true);
    a.wall(-1.56, 1.084, -1.92, .944, .056, .74, 0xc68f62);
    kit.sign(root, '防弹衣', '防护  100', '#75eccc', .73, .328, -1.56, .84, -1.552);
    this.reset(true);
  }

  reset(visible: boolean): void {
    this.unlocked = false;
    for (const d of this.displays) {
      d.goods.visible = visible;
      d.marker.visible = false;
    }
  }

  unlock(): void {
    this.unlocked = true;
    for (const d of this.displays) d.marker.visible = d.goods.visible;
  }

  get remaining(): number {
    let n = 0;
    for (const d of this.displays) if (d.goods.visible) n++;
    return n;
  }

  /** Use the same section numbers painted above the counter and racks. */
  get guide(): string {
    if (!this.unlocked) return '';
    let light = 0, heavy = 0, vest = 0;
    for (const [i, d] of this.displays.entries()) {
      if (!d.goods.visible) continue;
      if (d.id === 'armor') vest++;
      else if (i < BUYABLE_WEAPONS.length/2) light++;
      else heavy++;
    }
    const left = light + heavy + vest;
    if (!left) return '装备已拿齐    ·    回到门口按 E 离开';
    const sections = [light && '01 轻武器 ×' + light, heavy && '02 重武器 ×' + heavy, vest && '柜台防弹衣'];
    return '靠近拾取    ' + (this.displays.length - left) + '/' + this.displays.length + '    ·    ' + sections.filter(Boolean).join('   /   ');
  }
}

export function createGunStoreInterior(store: StoreDef, slot: number): StoreInterior {
  const ox = storeOffset(slot);
  const P = (x: number, y: number, z: number) => ({ x: x + ox, y, z });
  const layout: StoreLayout = {
    counter: P(0, 0, -1.2), clerk: { pos: P(0, 0, -3.86), heading: 0 },
    register: P(1.8, 1.1, -2.91), guards: [], bed: null, interactRadius: 2,
  };
  const result: StoreInterior = {
    layout, sceneRoot: null,
    definition: {
      id: store.id,
      ...entrance(ox, ROOM.d),
      build(ctx) {
        const kit = new StoreKit(ctx, ox);
        const root = new Group();
        ctx.root.add(root);
        result.sceneRoot = root;
        kit.room(root, { ...ROOM, floor: 0x4a3b2e, wall: 0x567078, ceiling: 0xf5e4c5, accent: 0x93603a });
        layout.register = counter(kit, root, 0, -2.91, 5, 0, 0x18404b);
        result.armory = new Armory(kit, root);
        const a = kit.art;
        for (let i = 0; i < 24; i++) a.wall(-2.425 + i * .21, .53, -2.501, .134, .953, .047, 0x8b5739);
        a.glow.addBox(0, 1.011, -2.457, 4.91, .029, .029, 0xffc776);
        for (const side of [-1,1]) {
          a.wall(4.235 * side, 1.46, -4.92, 2.42, 2.67, .12, 0x23404e);
          for (let i = 0; i < 14; i++) a.wall(4.235 * side + (i - 6.5) * .17, 1.5, -4.845, .056, 2.56, .067, 0x955b3c);
          kit.sign(root, side < 0 ? '01   轻武器' : '02   重武器', side < 0 ? '手枪  /  冲锋枪  /  霰弹枪  /  左轮' : '步枪  /  狙击枪  /  榴弹  /  火箭筒', '#ffc679', 2.21, .827, side * 4.235, 1.858, -4.76);
        }
        a.prop('ToolChest', 4.56, 4.357, Math.PI, 0, .825);
        a.prop('Desk', -4.013, -4.262, 0, 0, .782);
        a.prop('Pinboard', 4.57, 4.847, Math.PI, 1.43, .806);
        a.prop('RoundClock', -4.216, 4.884, Math.PI, 2.229);
        a.carpet(.066, 1.382, 4.816, 1.846);
        a.label(4.57, 2.789, 4.798, 2.16, '训练工单', Math.PI);
        kit.facilities.push({ x: 4.514, z: 3.15, action: 'dispatch', label: '按顺序完成训练工单' });
        kit.sign(root, '子 弹 谷 仓', 'B U L L E T   B A R N     /     V I C E   B E A C H', '#ffbd63', 5.2, 1.145, 0, 2.46, -4.89);
        kit.light(root, 0xffe4ba, 22, 14, -2.5, 3.2, -1);
        kit.light(root, 0xffecd4, 22, 14, 2.5, 3.2, 2);
        return {
          root,
          map: kit.floorMap(ROOM, layout),
          onEnter() { result.armory?.reset(!ctx.game.shops?.isStoreClosed(store.id)); },
          onExit() { result.armory?.reset(false); },
          dispose() { root.removeFromParent(); kit.dispose(); },
        };
      },
    },
  };
  return result;
}
