import {
  BufferGeometry, CanvasTexture, DoubleSide, Float32BufferAttribute, Group, InstancedMesh,
  Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, SRGBColorSpace, Vector3,
} from 'three';
import { Thresholds } from './Thresholds';
import type { CoastView } from '../../gfx/CoastView';
import type { V3 } from '../../core/entities';
import { fixture } from '../../gfx/Atelier';
import { along, type Place } from '../Places';

interface Placement {
  place: Place;
  matrix: Matrix4;
  leaf: number;
  range: number;
}
interface Batch { mesh: InstancedMesh; all: Placement[]; near: Placement[] }

const WINDOWS: Partial<Record<Place['venue'], readonly string[]>> = {
  cafe: ['DisplayPastry', 'DisplayRoast'],
  arcade: ['DisplayPlay', 'DisplaySpectrum'],
  books: ['DisplayBookshop', 'DisplayLobby'],
  apartment: ['DisplayLobby', 'DisplayCeramic'],
  hotel: ['DisplayLobby', 'BellCart'],
  office: ['DisplayBookshop', 'DisplayLobby'],
  gallery: ['DisplaySpectrum', 'DisplayCeramic'],
  florist: ['DisplayBouquet', 'DisplayCeramic'],
  records: ['DisplayVinyl', 'DisplaySpectrum'],
  surf: ['DisplaySwell', 'DisplaySummer'],
  fashion: ['DisplayAtelier', 'DisplaySummer'],
  post: ['DisplayParcel', 'DisplayBookshop'],
  gym: ['DisplayGym', 'DisplaySummer'],
};

function finish(p: Place): number {
  switch (p.venue) {
    case 'cafe': case 'arcade': case 'florist': case 'pier': return 1;
    case 'club': case 'fashion': case 'records': return 2;
    case 'clinic': case 'station': case 'watch': case 'custody': return 3;
    case 'surf': case 'books': case 'gallery': return 4;
    default: return p.seed % 5;
  }
}

/** A single sign atlas and per-fixture instance buffers, independent of the building count.
 * The full set of transforms is retained, but only doors on nearby blocks are submitted.
 */
export class Storefronts {
  private readonly root = new Group();
  private readonly thresholds: Thresholds;
  private readonly batches = new Map<string, Batch>();
  private revision = -1;
  private readonly anchor = new Vector3(Infinity, 0, Infinity);
  private readonly temp = new Matrix4();
  private readonly enamel: MeshStandardMaterial;
  private readonly showcases = new MeshStandardMaterial({ vertexColors: true, roughness: .64, side: DoubleSide });
  private readonly brackets = new MeshBasicMaterial({ vertexColors: true, side: DoubleSide });
  private readonly signs: Mesh<BufferGeometry, MeshBasicMaterial>;
  private readonly mirrored?: BufferGeometry;
  private readonly openings = new Map<Place, number>();

  constructor(parent: Group, places: readonly Place[]) {
    this.root.name = 'Gulf promenades';
    parent.add(this.root);
    this.thresholds = new Thresholds(places);
    this.root.add(this.thresholds.mesh);
    this.enamel = new MeshStandardMaterial({ vertexColors: true, roughness: .72, side: DoubleSide });
    this.enamel.emissive.setHex(0x392b21);
    // Fade the light in behind the goods, using painted colours as an
    // emission mask. No extra point lights or per-shop materials.
    this.showcases.emissive.set(0xffecd6);
    this.showcases.onBeforeCompile = shader => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\n totalEmissiveRadiance *= diffuseColor.rgb;',
      );
    };
    const door = fixture('ShopDoor');
    if (door) {
      const mirror = this.mirrored = door.geometry.clone().scale(-1, 1, 1);
      const index = mirror.index;
      if (index) for (let j = 0; j < index.count; j += 3) {
        const a = index.getX(j);
        index.setX(j, index.getX(j + 2));
        index.setX(j + 2, a);
      }
    }
    const add = (name: string, place: Place, x: number, y: number, z: number, scale = 1, angle = 0, leaf: -1 | 0 | 1 = 0, wide = 1) => {
      const key = name + (leaf < 0 ? '_left' : '');
      let batch = this.batches.get(key);
      if (!batch) {
        const geometries = leaf < 0 ? this.mirrored : fixture(name)?.geometry;
        if (!geometries) return;
        const material = name.startsWith('Blade') ? this.brackets :
          name.startsWith('Display') || name === 'BellCart' ? this.showcases : this.enamel;
        const mesh = new InstancedMesh(geometries, material, places.length * 6);
        mesh.name = key;
        mesh.count = 0;
        mesh.frustumCulled = false;
        mesh.receiveShadow = true;
        this.root.add(mesh);
        batch = { mesh, all: [], near: [] };
        this.batches.set(key, batch);
      }
      const pos = along(place, x, z - place.setback, y);
      const matrix = new Matrix4().makeRotationY(place.doorHeading + angle);
      matrix.scale(new Vector3(scale * wide, scale, scale)).setPosition(pos.x, pos.y, pos.z);
      const range = name.startsWith('Display') || name.includes('Palm') ? 54 : name.startsWith('Loggia') ? 86 : 114;
      batch.all.push({ place, matrix, leaf, range: range * range });
    };
    const atlas = document.createElement('canvas');
    const cols = 6, rows = Math.ceil(places.length / cols);
    const w = 480, h = 80;
    atlas.width = w * cols;
    atlas.height = h * rows;
    const ctx = atlas.getContext('2d')!;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 48px "Microsoft YaHei", sans-serif';
    const vertices: number[] = [], uv: number[] = [];
    for (const [i, p] of places.entries()) {
      if (p.venue === 'beacon') continue; // The brass star and entrance arch are integral to the tower.
      const hut = p.venue === 'rescue', villa = p.venue === 'villa';
      const scale = p.venue === 'watch' ? .78 : 1;
      if (!hut && !villa) {
        add('Portal' + finish(p), p, 0, 0, .065, scale);
        for (const s of [-1, 1] as const) add('ShopDoor', p, s * .592 * scale, 0, .065 + .359 * scale, scale, 0, s);
        if (p.source === 'block' || p.source === 'bay') {
          const goods = WINDOWS[p.venue] ?? ['DisplayCeramic'];
          const badge = 'Blade' + p.venue[0].toUpperCase() + p.venue.slice(1);
          add(badge, p, p.seed & 16 ? -2.118 : 2.118, .093, .008);
          const family = (p.seed >>> 5) % 3;
          const bay = p.seed & 4 ? 'ArcadeBay' : 'CityBay';
          const available = p.frontage / 2 - 2.536;
          const number = Math.max(0, Math.min(4, Math.floor(available / 3.148)));
          const pitch = Math.min(3.966, available / Math.max(1, number));
          const floors = Math.floor(p.height / 3.2);
          for (const s of [-1, 1]) for (let i = 0; i < number; i++) {
            const dx = s * (2.408 + pitch * (i + .5));
            const wide = (pitch - .082) / 3.35;
            add(bay, p, dx, .01, .064, 1, 0, 0, wide);
            if (i < 2 || i % 2) {
              const item = goods[(i + (s > 0 ? 1 : 0)) % goods.length];
              add(item, p, dx, .01, .07, 1, 0, 0, wide);
            }
            if (p.venue === 'cafe' || p.venue === 'florist' || ((p.seed & 1) && i % 2 === 0)) {
              add('Sunblind' + family, p, dx, 2.908, .219, 1, 0, 0, wide);
            }
            if (floors >= 2 && (i === 0 || i === number - 1 || family === 1)) {
              add('Loggia' + family, p, dx, 3.414, .131, 1, 0, 0, wide);
              if (floors >= 4 && (i % 2 === family % 2)) add('Loggia' + family, p, dx, 9.706, .109, 1, 0, 0, wide);
            }
          }
          if (number > 0) {
            if (p.venue !== 'post') add(p.seed % 3 === 1 ? 'SandwichBoard' : 'LowPalm', p, -2.198, 0, .706, 1, .25);
            add(p.venue === 'surf' ? 'Longboard1' : 'PalmPot', p, 2.175, 0, .617, .83, -.17);
          }
        }
      }
      const ax = i % cols, ay = Math.floor(i / cols);
      ctx.fillStyle = ['#0b3742', '#672831', '#4f2849', '#16345b', '#214d40'][finish(p)];
      ctx.fillRect(ax * w, ay * h, w, h);
      ctx.strokeStyle = '#efb575';
      ctx.lineWidth = 2;
      ctx.strokeRect(ax * w + 9, ay * h + 8, w - 18, h - 16);
      ctx.fillStyle = '#ffdf98';
      ctx.fillText('✦', ax * w + 38, ay * h + 39);
      ctx.fillText('✦', (ax + 1) * w - 38, ay * h + 39);
      ctx.fillStyle = '#fff4d6';
      ctx.fillText(p.name, (ax + .5) * w, ay * h + 40, w - 144);
      const canopy = finish(p) === 1 || finish(p) === 4;
      const z = hut ? 2.06 : villa ? .158 : .065 + (canopy ? 1.345 : .479) * scale;
      const y = hut ? 2.055 : villa ? 3.498 : 2.74 * scale;
      const halfWidth = hut ? 1.29 : 1.614 * scale;
      const halfHeight = hut ? .202 : .212 * scale;
      for (const [a, b] of [[0, 0], [1, 0], [1, 1], [1, 1], [0, 1], [0, 0]]) {
        const v = along(p, (2 * a - 1) * halfWidth, z - p.setback, y + (2 * b - 1) * halfHeight);
        vertices.push(v.x, v.y, v.z);
        uv.push((ax + .009 + a * .982) / cols, 1 - (ay + .06 + (1 - b) * .88) / rows);
      }
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3));
    geometry.setAttribute('uv', new Float32BufferAttribute(uv, 2));
    const map = new CanvasTexture(atlas);
    map.colorSpace = SRGBColorSpace;
    map.anisotropy = 4;
    this.signs = new Mesh(geometry, new MeshBasicMaterial({ map, toneMapped: false }));
    this.signs.name = 'Enamel street names';
    this.root.add(this.signs);
  }

  update(pos: V3, player: V3, night: number, dt: number, cone?: CoastView): void {
    this.thresholds.update(night);
    this.showcases.emissiveIntensity = .093 + .52 * night;
    this.brackets.color.setScalar(.946 + night * .732);
    this.enamel.emissiveIntensity = .05 + night * .88;
    const shift = this.revision !== (cone?.revision ?? 0) || (pos.x - this.anchor.x) ** 2 + (pos.z - this.anchor.z) ** 2 > 64;
    this.revision = cone?.revision ?? 0;
    if (shift) this.anchor.set(pos.x, 0, pos.z);
    for (const batch of this.batches.values()) {
      const { all, near, mesh } = batch;
      if (shift) {
        near.length = 0;
        for (const entry of all) {
          const d = entry.place.door;
          const dx=d.x-pos.x, dz=d.z-pos.z;
          if (dx*dx+dz*dz < entry.range && (!cone || cone.includes(dx,dz,21))) near.push(entry);
        }
        mesh.count = near.length;
        mesh.visible = near.length > 0;
      }
      if (!shift && !all[0]?.leaf) continue;
      if (near.length > mesh.instanceMatrix.count) throw new Error('Street fixture capacity exceeded');
      let dirty = shift;
      for (let i = 0; i < near.length; i++) {
        const { place, leaf, matrix } = near[i];
        if (!leaf) { mesh.setMatrixAt(i, matrix); continue; }
        const d = place.door;
        const dist = (d.x - player.x) ** 2 + (d.z - player.z) ** 2;
        const prev = this.openings.get(place) ?? 0;
        const open = dist < 2.7 ** 2 && Math.abs(d.y - player.y) < 2.5;
        const next = leaf < 0 ? Math.min(1, Math.max(0, prev + (open ? 3 : -2) * dt)) : prev;
        if (leaf < 0) this.openings.set(place, next);
        if (!shift && (leaf < 0 ? next === prev : dist > 100 && next === 0)) continue;
        this.temp.copy(matrix);
        const travel = .839 * leaf * next * next * (3 - 2 * next);
        this.temp.elements[12] += matrix.elements[0] * travel;
        this.temp.elements[14] += matrix.elements[2] * travel;
        mesh.setMatrixAt(i, this.temp);
        dirty = true;
      }
      if (dirty) mesh.instanceMatrix.needsUpdate = true;
    }
  }

  dispose(): void {
    this.root.removeFromParent();
    for (const { mesh } of this.batches.values()) mesh.dispose();
    this.thresholds.dispose();
    this.enamel.dispose();
    this.showcases.dispose();
    this.brackets.dispose();
    this.mirrored?.dispose();
    this.signs.material.map?.dispose();
    this.signs.material.dispose();
    this.signs.geometry.dispose();
  }
}
