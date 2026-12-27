import { DoubleSide, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import { fixture } from '../../gfx/Atelier';

const side = Math.PI / 2;
/** A walk-in building with no world transition. Floor slabs, glazing and
 * furniture use exactly the same local coordinates as the structural colliders. */
export class MarinaVilla {
  readonly root = new Group();
  private readonly inside = new Group();
  private readonly paint = new MeshStandardMaterial({ vertexColors: true, side: DoubleSide, roughness: .746 });
  private readonly glass = new MeshStandardMaterial({ vertexColors: true, side: DoubleSide, roughness: .18, metalness: .22,
    transparent: true, opacity: .39, depthWrite: false });
  private readonly batches: InstancedMesh[] = [];

  constructor(parent: Group) {
    this.root.position.set(834, .05, 50);
    this.root.name = 'Casa Marina';
    parent.add(this.root);
    this.root.add(this.inside);
    const house = fixture('CasaMarina'), windows = fixture('CasaGlazing');
    if (house) {
      const frame = new Mesh(house.geometry, this.paint);
      frame.name = 'Casa Marina • structure';
      frame.castShadow = frame.receiveShadow = true;
      this.root.add(frame);
    }
    if (windows) this.root.add(new Mesh(windows.geometry, this.glass));
    const build = new Map<string, Matrix4[]>();
    const add = (name: string, x: number, y: number, z: number, angle = 0, scale = 1, long = 1) => {
      const list = build.get(name) ?? [];
      list.push(new Matrix4().makeRotationY(angle).scale(new Vector3(scale * long, scale, scale)).setPosition(x, y, z));
      build.set(name, list);
    };
    for (const j of [0, 4]) {
      const base = j + .05;
      const x = j ? 2 : 1;
      const z = j ? 5 : 5.7;
      add('ShellSofa', x, base + .036, z, Math.PI, 1, 1.08);
      add('CoffeeTable', x, base + .051, z - 1.366, Math.PI);
      add('LoungeSeat', x + 2.385, base, z - 2.367, -.876);
      add('LoungeSeat', x + 2.375, base, z - .167, -2.078);
      add('PalmPot', 8.408, base, 7.407);
      add('PalmPot', 8.408, base, -7.407);
      add('PalmPot', -8.436, base, 7.56);
      add('LowPalm', -8.501, base, -3.878);
      for (const x of [-5.56, 1.12, 6.23]) {
        for (const z of [-2.225, 4.642]) add('PaperGlobe', x, j + 2.556, z, 0, 1.19);
      }
      for (const z of [-.739, .739, -6.67, 6.67]) add('BellSconce', -9.411, base + 1.702, z, side);
    }
    add('ServiceBar', -5.515, .05, 4.494, side, 1.183, 1.215);
    add('Espresso', -5.404, 1.245, 5.867, side);
    add('Cellar', -8.978, .05, 4.553, side, 1.113);
    for (const z of [3.149, 4.318, 5.447]) add('BistroStool', -4.422, .05, z, -side);
    add('Console', -7.487, .05, -1.741, side, 1.07, 1.413);
    add('Decks', -7.447, 1.111, -1.741, side);
    for (const z of [-3.253, -.212]) add('Speaker', -7.539, .05, z, side);
    add('DiscRack', -9.357, .876, -1.335, side, .679);
    add('HotelBed', -5.434, 4.05, -1.811, side);
    add('Apparel', -8.928, 4.05, .19, side);
    add('VanityMirror', -8.849, 4.05, 2.636, side);
    add('Console', -1.61, 4.05, 6.908, Math.PI);
    add('Gramophone', -1.61, 5.048, 6.908, Math.PI);
    add('StudioSafe', -7.9, 4.05, 5.8, Math.PI / 2);
    for (const z of [-5.534, 5.534]) {
      add('LoungeSeat', 11.481, 4.05, z, side);
      add('LowPalm', 11.591, 4.05, z * 1.263);
      add('CafeTable', 11.625, 4.05, z * .68, side, .82);
    }
    for (const [name, matrices] of build) {
      const geo = fixture(name)?.geometry;
      if (!geo) continue;
      const mesh = new InstancedMesh(geo, this.paint, matrices.length);
      mesh.name = 'Casa Marina • ' + name;
      mesh.castShadow = mesh.receiveShadow = true;
      matrices.forEach((m, index) => mesh.setMatrixAt(index, m));
      this.inside.add(mesh);
      this.batches.push(mesh);
    }
  }

  update(cam: Vector3, night: number): void {
    const d = cam.distanceToSquared(this.root.position);
    this.root.visible = d < 400 ** 2;
    this.inside.visible = d < 88 ** 2;
    this.paint.emissive.setRGB(.028, .012, .007).multiplyScalar(night);
  }

  dispose(): void {
    this.root.removeFromParent();
    this.paint.dispose();
    this.glass.dispose();
    for (const batch of this.batches) batch.dispose();
  }
}
