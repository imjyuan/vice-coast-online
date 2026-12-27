import { assetUrl } from '../../gfx/assetUrl';
import {
  CanvasTexture, DoubleSide, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry,
  PointLight, SRGBColorSpace, TextureLoader, type Texture, type Material, type BufferGeometry,
} from 'three';
import type { Collider } from '@dimforge/rapier3d-compat';
import { fixture } from '../../gfx/Atelier';
import { GeometryBatch } from '../../gfx/GeometryBatch';
import { CastActor } from '../../gfx/CastActor';
import { getLoadedModel, type CastKey } from '../../gfx/ModelAssets';
import { Groups } from '../../physics/Physics';
import type { InteriorBuildContext } from './Interiors';

const palettes = [
  [0xffebc9, 0x106563, 0x09454d, 0xef8a53, 0xffca74],
  [0xffe9cf, 0xc45145, 0x633537, 0x92cfb4, 0xffb765],
  [0xffefd7, 0x327ea1, 0x22334d, 0xec825a, 0xffce79],
  [0xf4e5bf, 0x597956, 0x1a4544, 0xe68266, 0xffce82],
  [0xffddd2, 0x9e4266, 0x40293e, 0x72dbbf, 0xffb85f],
] as const;
export const ROOM_X = -120;
export const H = 4.65;
export const PRINT_NAMES = ['晚风椰影', '白沙旅馆', '破浪时刻', '星光栈桥'];
let printAtlas: Texture | undefined;
function prints(): Texture {
  if (!printAtlas) {
    printAtlas = new TextureLoader().load(assetUrl('./models/atelier/prints.webp'));
    printAtlas.colorSpace = SRGBColorSpace;
    printAtlas.anisotropy = 4;
  }
  return printAtlas;
}
const css = (n: number) => '#' + n.toString(16).padStart(6, '0');

/** Runtime-only decor and colliders have exactly the lifetime of one visit.
 * The shared atlas, GLBs and cast geometry never belong to a visit. */
export class RoomArt {
  readonly group = new Group();
  readonly body = new GeometryBatch();
  readonly glow = new GeometryBatch();
  readonly palette: typeof palettes[number];
  readonly actors: CastActor[] = [];
  readonly guests: CastActor[] = [];
  readonly windows: Array<() => void> = [];
  readonly onDispose: (() => void)[] = [];
  readonly lamps: PointLight[] = [];
  readonly belts: { offset: { value: number }; athlete: boolean }[] = [];
  readonly owned = new Set<Material | BufferGeometry | Texture>();
  readonly footprints: { x: number; z: number; w: number; d: number }[] = [];
  private readonly solids: Collider[] = [];
  private readonly floorCanvases: { x: number; w: number; d: number; c: CanvasRenderingContext2D; map: Texture }[] = [];
  private readonly enamel: MeshStandardMaterial;
  private readonly printMaterial: MeshBasicMaterial;

  constructor(readonly ctx: InteriorBuildContext, readonly seed: number, scheme: number, readonly originX = ROOM_X) {
    this.palette = palettes[scheme % palettes.length];
    this.enamel = this.own(new MeshStandardMaterial({ vertexColors: true, roughness: .76, side: DoubleSide }));
    this.printMaterial = this.own(new MeshBasicMaterial({ map: prints(), toneMapped: false }));
    this.group.position.x = this.originX;
    ctx.root.add(this.group);
  }

  own<T extends Material | BufferGeometry | Texture>(o: T): T {
    this.owned.add(o);
    return o;
  }

  wall(x: number, y: number, z: number, w: number, h: number, d: number, c: number, solid = false): void {
    this.body.addBox(x, y, z, w, h, d, c);
    if (solid) this.solid(x, y, z, w, h, d);
  }

  solid(x: number, y: number, z: number, w: number, h: number, d: number): void {
    if (y - h / 2 < 1.5 && y + h / 2 > .08) this.footprints.push({ x, z, w, d });
    const center = this.ctx.toWorld({ x: x + this.originX, y, z });
    this.solids.push(this.ctx.physics.addStaticCuboid(center, { x: w / 2, y: h / 2, z: d / 2 }, { groups: Groups.STATIC }));
  }

  lamp(x: number, y: number, z: number, color: number, strength: number, reach = 9): void {
    const bulb = new PointLight(color, strength, reach, 1.6);
    bulb.position.set(x, y, z);
    this.group.add(bulb);
    this.lamps.push(bulb);
  }

  prop(name: string, x: number, z: number, yaw = 0, y = 0, scale = 1, collide = y < .12): Mesh | undefined {
    const deco = fixture(name);
    if (!deco) return;
    const obj = new Mesh(deco.geometry, this.enamel);
    obj.name = name;
    if (name === 'Treadmill' && z !== 0) {
      // The Blender tread bars sit 86 mm apart. Slide just that layer
      // through a single tooth pitch, keeping the base and rails rigid.
      const offset = { value: 0 };
      this.belts.push({ offset, athlete: z < 0 });
      const belt = this.own(this.enamel.clone());
      belt.onBeforeCompile = shader => {
        shader.uniforms.beltOffset = offset;
        shader.vertexShader = 'uniform float beltOffset;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
          #include <begin_vertex>
          if (abs(abs(position.x) - .4555) < .001 && abs(position.y - .261) < .007 && abs(position.z) < 1.026)
            transformed.z += beltOffset;
        `);
      };
      obj.material = belt;
    }
    obj.position.set(x, y, z);
    obj.rotation.y = yaw;
    obj.scale.setScalar(scale);
    obj.receiveShadow = true;
    obj.castShadow = y < 2.45;
    this.group.add(obj);
    if (collide) {
      const geo = obj.geometry;
      if (!geo.boundingBox) geo.computeBoundingBox();
      const { min, max } = geo.boundingBox!;
      const c = Math.cos(yaw), s = Math.sin(yaw);
      const dx = (max.x + min.x) * .5 * scale, dz = (max.z + min.z) * .5 * scale;
      const w = (max.x - min.x) * scale, d = (max.z - min.z) * scale;
      const sx = x + c * dx + s * dz, sz = z - s * dx + c * dz;
      const tall = max.y * scale;
      const factor = name.includes('Palm') ? .43 : .9;
      this.solid(sx, tall / 2, sz, Math.max(.17, (Math.abs(c) * w + Math.abs(s) * d) * factor),
        tall, Math.max(.17, (Math.abs(s) * w + Math.abs(c) * d) * factor));
      this.shadow(sx, sz, w, d, yaw);
    }
    return obj;
  }

  host(key: CastKey, x: number, z: number, yaw = 0): void {
    if (!getLoadedModel(key)) return;
    const actor = new CastActor(key, false, true);
    actor.root.position.set(x, .019, z);
    actor.root.rotation.y = yaw;
    this.group.add(actor.root);
    this.actors.push(actor);
    this.shadow(x, z, .58, .49, 0);
    this.solid(x, .8, z, .52, 1.6, .48);
  }

  guest(key: CastKey, x: number, z: number, yaw: number, pose: 'dance' | 'idle' | 'lounge' | 'run', lift = 0): void {
    if (!getLoadedModel(key)) return;
    const person = new CastActor(key, false, true);
    person.root.position.set(x, lift, z);
    person.root.rotation.y = yaw;
    person.play(pose);
    person.update(.11 + ((this.seed >> this.guests.length) & 7) * .105);
    this.guests.push(person);
    this.group.add(person.root);
    if (pose !== 'lounge' && pose !== 'run') {
      this.shadow(x, z, .78, .5, yaw);
      this.solid(x, .8, z, .47, 1.6, .47);
    }
  }

  plane(x: number, y: number, z: number, w: number, h: number, yaw: number, material: Material) {
    const plane = new Mesh(this.own(new PlaneGeometry(w, h)), material);
    plane.position.set(x, y, z);
    plane.rotation.y = yaw;
    this.group.add(plane);
    return plane;
  }

  print(x: number, y: number, z: number, w: number, id: number, yaw = 0, frame = true) {
    const h = w * 2 / 3;
    const s = Math.sin(yaw), c = Math.cos(yaw);
    if (frame) for (const [depth, margin, color] of [[.06, .24, this.palette[2]], [.04, .18, 0xd3a157], [.024, .13, 0xfff7dc]]) {
      this.wall(x - depth * s, y, z - depth * c, Math.abs(c) * (w + margin) + Math.abs(s) * depth,
        h + margin, Math.abs(s) * (w + margin) + Math.abs(c) * depth, color);
    }
    const plane = this.plane(x, y, z, w, h, yaw, this.printMaterial);
    const uv = plane.geometry.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, (id % 2) * .5 + .007 + uv.getX(i) * .486, id < 2 ? .507 + uv.getY(i) * .486 : .007 + uv.getY(i) * .486);
    }
    return plane;
  }

  label(x: number, y: number, z: number, w: number, title: string, yaw = 0, small = ''): void {
    const c = document.createElement('canvas');
    c.width = 768;
    c.height = small ? 192 : 126;
    const g = c.getContext('2d')!;
    const [, , dark, , brass] = this.palette;
    g.fillStyle = css(dark);
    g.fillRect(0, 0, c.width, c.height);
    g.strokeStyle = css(brass);
    g.lineWidth = 4;
    g.strokeRect(7, 7, c.width - 14, c.height - 14);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = 'bold 74px "Microsoft YaHei", sans-serif';
    g.fillStyle = '#fff1cc';
    g.fillText(title, c.width / 2, small ? 77 : 65, c.width - 92);
    if (small) {
      g.font = 'bold 31px "Microsoft YaHei", sans-serif';
      g.fillStyle = css(brass);
      g.fillText(small, c.width / 2, 143, c.width - 54);
    }
    const map = this.own(new CanvasTexture(c));
    map.colorSpace = SRGBColorSpace;
    this.plane(x, y, z, w, w * c.height / c.width, yaw, this.own(new MeshBasicMaterial({ map, toneMapped: false })));
  }

  floor(cx: number, w: number, d: number, oak: boolean): void {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1024;
    const g = canvas.getContext('2d')!;
    const size = 1024, [, accent, dark, , brass] = this.palette;
    const scale = size / w, row = size / Math.ceil(d / (oak ? .23 : .86));
    let n = this.seed;
    const next = () => (n = (Math.imul(n, 1664525) + 1013904223) >>> 0) / 4294967296;
    g.fillStyle = oak ? '#734735' : '#b49a84';
    g.fillRect(0, 0, size, size);
    const col = oak ? 2.44 * scale : size / Math.ceil(w / .86);
    for (let j = 0; j * row < size; j++) {
      const y = row * j;
      for (let i = 0; i < size / col + 1; i++) {
        const x = i * col - (oak ? (j % 4) * col * .25 : 0);
        g.fillStyle = oak ? ['#d9a471', '#d49b69', '#e0b482', '#cc905f', '#daac7d'][Math.floor(next() * 5)]
          : (i + j) % 2 ? '#ead8bd' : '#f0e4ca';
        g.fillRect(x, y, col - .7, row - .7);
        if (oak) {
          for (let k = 0; k < 7; k++) {
            g.fillStyle = k % 2 ? '#74391116' : '#fff9d327';
            g.fillRect(x + next() * col * .38, y + next() * row, col * next() * .62, .65);
          }
        } else {
          g.save();
          g.translate(x, y);
          g.rotate(Math.PI / 4);
          g.fillStyle = css(dark);
          g.fillRect(-4, -4, 8, 8);
          g.restore();
        }
      }
    }
    for (let i = 0; i < 42000; i++) {
      g.fillStyle = i % 2 ? '#603d2515' : '#fff9d14d';
      g.fillRect(size * next(), size * next(), 2 * next(), 1.7 * next());
    }
    for (const [margin, thick, color] of [[.31, .104, dark], [.456, .024, brass], [.51, .038, accent]]) {
      const m = margin * scale;
      g.lineWidth = thick * scale;
      g.strokeStyle = css(color);
      g.strokeRect(m, m, size - m * 2, size - m * 2);
    }
    for (let i = 0; i < 4; i++) {
      const grad = g.createLinearGradient(0, 0, 0, scale * 1.22);
      grad.addColorStop(0, '#25111ade');
      grad.addColorStop(.22, '#50281948');
      grad.addColorStop(1, '#59221900');
      g.fillStyle = grad;
      g.fillRect(0, 0, size, scale * 1.22);
      g.translate(size, 0);
      g.rotate(Math.PI / 2);
    }
    const map = this.own(new CanvasTexture(canvas));
    map.colorSpace = SRGBColorSpace;
    map.anisotropy = 8;
    const mat = this.own(new MeshStandardMaterial({ map, roughness: oak ? .82 : .75 }));
    const floor = this.plane(cx, 0, 0, w + .03, d + .03, 0, mat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.solid(cx, -.23, 0, w + .04, .46, d + .04);
    this.floorCanvases.push({ x: cx, w, d, c: g, map });
  }

  /** Inlaid borders and medallions share the floor UV and the furniture shadows. */
  carpet(x: number, z: number, w: number, d: number, round = false, secondary = false): void {
    const tile = this.floorCanvases.find(t => Math.abs(x - t.x) < t.w / 2);
    if (!tile) return;
    const g = tile.c, [plaster, accent, dark, coral, gold] = this.palette;
    g.save();
    g.translate((.5 + (x - tile.x) / tile.w) * 1024, (.5 + z / tile.d) * 1024);
    g.scale(1024 / tile.w, 1024 / tile.d);
    function band(m: number, color: number) {
      g.fillStyle = css(color);
      g.beginPath();
      if (round) g.ellipse(0, 0, w / 2 - m, d / 2 - m, 0, 0, Math.PI * 2);
      else g.roundRect(m - w / 2, m - d / 2, w - m * 2, d - m * 2, .077);
      g.fill();
    }
    band(0, dark); band(.061, gold); band(.085, secondary ? coral : accent);
    band(.19, plaster); band(.212, dark); band(.259, gold); band(.277, secondary ? accent : dark);
    g.globalAlpha = .66;
    g.save();
    g.scale(w, d);
    for (let i = 0; i < 16; i++) {
      const size = i % 2 ? .224 : .345;
      g.fillStyle = css(i % 2 ? coral : gold);
      g.beginPath(); g.moveTo(0, .057); g.lineTo(.033, .136);
      g.lineTo(0, size); g.lineTo(-.033, .136); g.closePath(); g.fill();
      g.rotate(Math.PI / 8);
    }
    g.restore();
    g.fillStyle = css(gold);
    g.beginPath(); g.arc(0, 0, .13, 0, Math.PI * 2); g.fill();
    g.globalAlpha = .093;
    g.lineWidth = .011;
    g.strokeStyle = '#ffedbc';
    for (let j = -d * .5; j < d * .5; j += .043) {
      const reach = w / 2 * (round ? Math.sqrt(Math.max(0, 1 - 4 * (j / d) ** 2)) : 1);
      g.beginPath(); g.moveTo(-reach, j); g.lineTo(reach, j); g.stroke();
    }
    g.restore();
    tile.map.needsUpdate = true;
  }

  /** Static contact falloff is baked into the floor instead of one transparent draw per prop. */
  shadow(x: number, z: number, w: number, d: number, angle: number): void {
    for (const floor of this.floorCanvases) {
      const { x: cx, c: g } = floor;
      if (Math.abs(x - cx) > floor.w * .5 + 1) continue;
      g.save();
      g.translate((.5 + (x - cx) / floor.w) * 1024, (.5 + z / floor.d) * 1024);
      g.scale(1024 / floor.w, 1024 / floor.d);
      g.rotate(-angle);
      g.scale(w * .765 + .28, d * .765 + .28);
      const grad = g.createRadialGradient(0, 0, 0, 0, 0, 1);
      grad.addColorStop(0, '#28151b99');
      grad.addColorStop(.52, '#48211c61');
      grad.addColorStop(1, '#62322700');
      g.fillStyle = grad;
      g.fillRect(-1, -1, 2, 2);
      g.restore();
      floor.map.needsUpdate = true;
    }
  }

  finish(): void {
    const solid = new Mesh(this.own(this.body.build()), this.enamel);
    solid.receiveShadow = true;
    this.group.add(solid);
    const stripe = new Mesh(this.own(this.glow.build()), this.own(new MeshBasicMaterial({ vertexColors: true, toneMapped: false })));
    this.group.add(stripe);
  }

  dispose(): void {
    for (const dispose of this.onDispose) dispose();
    for (const actor of this.actors) actor.dispose();
    for (const guest of this.guests) guest.dispose();
    for (const lamp of this.lamps) lamp.dispose();
    for (const collider of this.solids) this.ctx.physics.removeCollider(collider);
    for (const asset of this.owned) asset.dispose();
    this.group.removeFromParent();
    this.group.clear();
  }
}
