import {
  CircleGeometry, Color, CylinderGeometry, DoubleSide, MathUtils, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, SRGBColorSpace, TextureLoader,
} from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import type { Spot } from './AddressInterior';
import { H, type RoomArt } from './RoomArt';
import type { Plan } from './RoomShell';

/** All furnishing sets have the same usable footprint in the common floor plan. */
export const FURNITURE = ['青瓷与胡桃木', '赤陶与黄铜', '暮蓝与白橡木'] as const;
export interface Decor { set: number; photo?: string }
export interface Griddle {
  readonly cakeY: number;
  readonly turn: number;
  readonly toss: number;
  readonly browning: number;
  readonly served: boolean;
}

const TAU = Math.PI * 2;
const half = Math.PI * .5;
const loader = new TextureLoader();

export interface Residence {
  decorate(set: number): void;
  hang(photo: string | undefined): void;
  inBath(): boolean;
  running(): boolean;
  tap(): void;
  update(dt: number, x: number, z: number, pan: Griddle | undefined): void;
}

type Point = (action: Spot['action'], label: string, x: number, z: number,
  ax: number, ay: number, az: number, index?: number) => void;

/** The wardrobe stays on the bedroom side of a new tiled washroom. Two sliding
 * leaves disappear into the pockets in the walls, leaving a 2.48 m passage.
 * The proximity envelope is wider than the sprint stopping distance. */
function washroom(a: RoomArt, plan: Plan, point: Point) {
  const { x, z, wing, side: s } = plan;
  const [plaster, accent, edge, , brass] = a.palette;
  const at = (d: number) => s * (x + d);
  const boundary = 2.26;
  const center = 4.54, span = 1.24;
  const left = center - span, right = center + span;
  for (const [lo, hi] of [[0, left], [right, wing]]) {
    const w = hi - lo, u = at((lo + hi) / 2);
    a.solid(u, H / 2, boundary, w, H, .324);
    for (const face of [-1, 1]) {
      a.wall(u, H / 2, boundary + face * .144, w, H, .103, face > 0 ? 0xb8dfd3 : plaster);
      a.wall(u, .092, boundary + face * .203, w, .184, .04, edge);
      a.wall(u, 3.108, boundary + face * .203, w, .127, .04, brass);
    }
  }
  a.wall(at(center), (H + 3.04) * .5, boundary, span * 2, H - 3.04, .374, accent);
  a.wall(at(center), 3.094, boundary, 2.648, .15, .444, edge);
  const doors = [-1, 1].map(t => a.prop('PocketDoor', at(center) + t * .619, boundary,
    t < 0 ? Math.PI : 0, 0, 1, false));
  const wardrobe = at(1.752);
  a.prop('BukRail', wardrobe, boundary - .676, Math.PI, 0, .922);
  point('wardrobe', '打开衣柜换装', wardrobe, boundary - 1.889, wardrobe, 1.77, boundary - 1.25);
  a.prop('PalmPot', at(6.837), boundary - .881, 0, 0, .807);
  const depth = z - boundary;
  const tiles = Math.floor(depth / .493);
  for (let i = 0; i < 16; i++) {
    const u = at((i + .5) * wing / 16);
    for (let j = 0; j < tiles; j++) {
      a.wall(u, .019, boundary + depth * (j + .5) / tiles, wing / 16 - .012, .026, depth / tiles - .012,
        (i + j) % 2 ? 0xcae0d4 : 0xf4ecd8);
    }
    a.wall(u, 1.405, z - .132, wing / 16 - .008, 2.81, .093, i % 3 ? 0x9bcfbe : 0x83bba6);
  }
  a.wall(at(wing / 2), 2.819, z - .142, wing, .066, .106, brass);
  const tub = at(2.082), back = z - 1.132;
  a.prop('SoakingTub', tub, back, Math.PI);
  point('tap', '打开浴缸龙头', tub, back - 1.459, tub, 1.482, back + .273);
  a.prop('BathRack', at(.628), z - .714, Math.PI);
  a.prop('Vanity', at(4.499), z - .638, Math.PI);
  // Keep the painted glass visible in the distance and on lower presets.
  // The nested camera only renders for a resident approaching this mirror.
  const glass = new Reflector(a.own(new CircleGeometry(.482, 48)), {
    color: 0xb9c0c3, textureWidth: 768, textureHeight: 432, multisample: 0, clipBias: .002,
  });
  glass.name = 'Vanity reflection';
  glass.rotation.y = Math.PI;
  glass.position.set(at(4.499), 1.912, z - .438);
  glass.visible = false;
  a.group.add(glass);
  a.onDispose.push(() => glass.dispose());
  point('groom', '洗漱整理', at(4.499), z - 1.748, at(4.499) + s * .526, 1.381, z - 1.063);
  a.prop('Porcelain', at(6.125), z - .671, Math.PI);
  a.prop('Laundry', at(6.986), boundary + 1.103, -s * half);
  a.prop('PaperGlobe', at(center), boundary + depth / 2, 0, H - 1.12);
  a.prop('LowPalm', at(7.211), z - .63, 0, 0, .81);
  a.lamp(at(3.731), 3.231, boundary + depth / 2, 0xffe9c9, 14, 7.9);

  const water = a.own(new MeshStandardMaterial({ color: 0x51cdc8, roughness: .21, transparent: true,
    opacity: .783, side: DoubleSide, depthWrite: false }));
  const surface = new Mesh(a.own(new CircleGeometry(1, 36)), water);
  surface.name = 'Bath water';
  surface.rotation.x = -half;
  const flow = new Mesh(a.own(new CylinderGeometry(.018, .028, 1, 9)), water);
  flow.name = 'Brass tap';
  flow.position.set(tub, .8, back + .204);
  const foam = a.own(new MeshBasicMaterial({ color: 0xf3fff5, transparent: true, opacity: .69, depthWrite: false }));
  const rippleGeo = a.own(new CircleGeometry(1, 18));
  const ripples = [0,1,2,3].map(i => {
    const ripple = new Mesh(rippleGeo, foam);
    ripple.rotation.x = -half;
    ripple.position.set(tub + Math.cos(4.272 * i) * .063, .4, flow.position.z + .055 * Math.sin(4.272 * i));
    return ripple;
  });
  a.group.add(surface, flow, ...ripples);
  let opened = 0, fill = 0, seconds = 0, running = false, inside = false;
  const tap = () => { running = !running; };
  function update(dt: number, px: number, pz: number) {
    inside = pz > boundary - .324 && px * s > x;
    glass.visible = a.ctx.game.graphicsQuality === 'high' && inside;
    // The follow camera can still be in the bedroom when the resident
    // reaches the sink. Keep its sightline clear until both are outside.
    const view = a.ctx.game.viewCamera.position;
    const cameraInBath = view.z - a.ctx.origin.z >= boundary && (view.x - a.ctx.origin.x - a.originX) * s > x;
    const near = inside || cameraInBath || (Math.abs(px - at(center)) < 2.97 && Math.abs(pz - boundary) < 2.886);
    opened = MathUtils.damp(opened, near ? 1 : 0, near ? 13 : 4, dt);
    doors.forEach((d, i) => { if (d) d.position.x = at(center) + (i ? 1 : -1) * (.619 + opened * 1.243); });
    seconds += dt;
    fill = MathUtils.clamp(fill + dt * (running ? .235 : -.108), 0, 1);
    if (fill >= 1) running = false;
    const h = .227 + fill * .446;
    surface.visible = fill > 0;
    surface.position.set(tub, h, back);
    const r = .764 + fill * .217 + .002 * Math.sin(4.8 * seconds);
    surface.scale.set(r, .533 * r, 1);
    flow.visible = running;
    flow.scale.y = 1.067 - h;
    flow.position.y = (h + 1.067) / 2;
    ripples.forEach((b, i) => {
      b.visible = running;
      b.position.y = h + .011 + .013 * Math.sin(seconds * 6.117 + i);
      b.scale.setScalar(.055 + .016 * Math.sin(seconds * 7.32 + i));
    });
  }
  return { running: () => running, inBath: () => inside, tap, update };
}

function gallery(a: RoomArt, x: number, z: number, variant: number) {
  const w = 2.426, h = w * 9 / 16;
  for (const [offset, pad, color] of [[-.051, .31, a.palette[2]], [-.029, .253, 0xe0ac65], [-.016, .185, 0xfff5dc]]) {
    a.wall(x, 2.136, z + offset, w + pad, h + pad, .028, color);
  }
  // Crop the existing postcard print vertically to match a camera exposure.
  const art = a.print(x, 2.136, z, w, variant, 0, false);
  art.scale.y = 27 / 32;
  const photo = a.own(new MeshBasicMaterial({ toneMapped: false }));
  const plane = a.plane(x, 2.136, z + .005, w, h, 0, photo);
  plane.name = 'Home photograph';
  plane.visible = false;
  let revision = 0;
  a.onDispose.push(() => { revision++; photo.map?.dispose(); });
  return (src: string | undefined) => {
    const version = ++revision;
    art.visible = true;
    plane.visible = false;
    photo.map?.dispose();
    photo.map = null;
    if (!src) return;
    // Only local camera thumbnails validated by Journal can reach this point.
    const texture = loader.load(src, image => {
      if (version !== revision) { image.dispose(); return; }
      image.colorSpace = SRGBColorSpace;
      photo.map = image;
      photo.needsUpdate = true;
      art.visible = false;
      plane.visible = true;
    }, undefined, () => texture.dispose());
  };
}

/** An apartment has its own finish and photograph. No geometry, materials or
 * collision bodies are rebuilt when the resident swaps the living room set. */
export function apartment(a: RoomArt, plan: Plan, point: Point, decor: Decor, photo?: string): Residence {
  const { x, z, side: s } = plan;
  const wash = washroom(a, plan, point);
  const cookX = -s * 1.315;
  const cookZ = -z + .676;
  a.prop('PalmGalley', cookX, cookZ);
  a.prop('Fridge', -s * 4.362, -z + .764);
  a.prop('PalmPot', -s * (x - .871), -z + 1.131);
  point('tea', '取出面包和热茶', -s * 4.362, -z + 2.019, -s * 4.362, 2.097, -z + 1.274);
  const px = cookX + .261, pz = cookZ + .21;
  const base = 1.104;
  const pan = a.prop('CopperPan', px, pz, 0, base);
  const cake = a.prop('GriddleCake', px, pz, 0, base + .045);
  if (cake) {
    cake.material = a.own((cake.material as MeshStandardMaterial).clone());
    cake.visible = false;
  }
  const toasty = new Color(0x733724);
  point('cook', '烤一份莓果松饼', px, pz + 1.24, px, base + .435, pz);
  a.prop('RoundClock', cookX, -z + .168, 0, 3.44, .784);
  const dx = -s * (x - 2.231), dz = .776;
  a.prop('CafeTable', dx, dz);
  for (const t of [-1,1]) a.prop('CaneChair', dx, dz + t * 1.067, t < 0 ? 0 : Math.PI);
  a.prop('Gramophone', -s * (x - 1.081), -2.408, .924 * s);
  a.prop('LowPalm', dx + .751 * s, -2.737);
  const snack = a.prop('BerryStack', dx + .081, dz - .292, 0, .792);
  if (snack) snack.visible = false;
  // Small decorative objects on the console sit well behind both prompts.
  const cx = s * (x - 3.211), cz = -1.116;
  a.prop('CabinetRadio', cx, -z + .572);
  const hang = gallery(a, cx, -z + .189, (a.seed >>> 6) % 4);
  hang(photo);
  point('framing', '选择客厅相框里的照片', cx, -z + 1.633, cx, 1.246, -z + .951);
  a.prop('PatioPalm', s * (x - 1.023), -z + 1.297, 0, 0, .842);
  for (const t of [-1,1]) a.prop('BellSconce', cx + t * 1.573, -z + .168, 0, 2.449, .79);
  a.carpet(cx, cz - 1.431, 4.54, 4.259, false, true);
  const suite = FURNITURE.map((_, i) => [a.prop('DayRoom' + i, cx, cz, Math.PI, 0, 1, !i),
    a.prop('TeaTable' + i, cx, cz - 1.803, Math.PI, 0, 1, !i)]);
  const decorate = (set: number) => suite.forEach((pieces, i) => {
    for (const piece of pieces) if (piece) piece.visible = i === set;
  });
  decorate(decor.set);
  point('seat', '坐在沙发上', cx - s * 1.174, cz - 1.075, cx, 1.231, cz, Math.PI);
  point('furniture', '挑选沙发和茶几', cx, cz + 1.324, cx + s * 1.181, 1.266, cz + .498);
  a.prop('LowPalm', cx + 1.967 * s, cz, 0, 0, .894);
  a.prop('Bookshelf', s * (x - .684), -3.344, -s * half, 0, 1.024);
  a.prop('WallFan', -s * (x - .233), -z + 2.716, s * half, 2.761);
  a.print(-s * (x - .221), 2.251, z - 2.081, 2.526, a.seed % 4, s * half);
  let serving = 0, finished = false;
  return {
    tap: wash.tap, running: wash.running, inBath: wash.inBath, hang, decorate,
    update(dt, x, z, run) {
      wash.update(dt, x, z);
      if (pan) {
        const t = run?.toss ?? 0;
        pan.rotation.x = -.139 * Math.sin(TAU * t);
        pan.position.y = base + .029 * Math.sin(Math.PI * t);
      }
      if (cake) {
        cake.visible = !!run;
        if (run) {
          cake.position.y = base + .045 + run.cakeY;
          cake.rotation.x = Math.PI * run.turn;
          (cake.material as MeshStandardMaterial).color.set(0xffffff).lerp(toasty, run.browning);
        }
      }
      if (run) finished = run.served;
      if (snack) {
        if (finished && !run) { serving = 120; finished = false; }
        serving -= dt;
        snack.visible = serving > 0;
      }
    },
  };
}
