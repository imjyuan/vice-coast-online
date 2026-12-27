import { DoubleSide, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, Vector3 } from 'three';
import { Config } from '../../core/Config';
import { fixture } from '../../gfx/Atelier';
import type { SpecialAreaOptions } from './SpecialAreas';
import { BOARD, YACHT, SLIP } from './Moorings';

const quarter = Math.PI * .5;

/** Walk straight from the sand onto a stepped timber jetty and onto the
 * day yacht. Its Blender pivot is at the waterline with +Z towards the bow. */
export class SouthHarbour {
  private readonly root = new Group();
  private readonly paint = new MeshStandardMaterial({ vertexColors: true, side: DoubleSide, roughness: .46, metalness: .061 });
  private readonly glass = new MeshStandardMaterial({ vertexColors: true, side: DoubleSide, roughness: .157, metalness: .236,
    transparent: true, opacity: .461, depthWrite: false });
  private readonly lights = new MeshBasicMaterial({ vertexColors: true });
  private readonly posts?: InstancedMesh;
  private readonly center = new Vector3(YACHT.x, 1, YACHT.z);

  constructor({ parent, physics, batches, entities }: Pick<SpecialAreaOptions, 'parent' | 'physics' | 'batches' | 'entities'>) {
    this.root.name = 'Port Mirador';
    parent.add(this.root);
    const { z, top, start, end, half } = SLIP;
    const { planks, flat, neon } = batches.at(start, z).layers;
    const solid = (x: number, y: number, z: number, w: number, h: number, d: number, angle = 0) => {
      physics.addStaticCuboid({ x, y, z }, { x: w * .5, y: h * .5, z: d * .5 }, {
        entity: entities.wood, rotation: {x: 0, y: Math.sin(angle * .5), z: 0, w: Math.cos(angle * .5)},
      });
    };
    const add = (name: string, x: number, y: number, z: number, angle = quarter, material: MeshStandardMaterial | MeshBasicMaterial = this.paint) => {
      const part = fixture(name);
      if (!part) return;
      const mesh = new Mesh(part.geometry, material);
      mesh.position.set(x, y, z);
      mesh.rotation.y = angle;
      mesh.name = name;
      mesh.castShadow = mesh.receiveShadow = material === this.paint;
      this.root.add(mesh);
    };
    for (let j = 0; j < 5; j++) {
      const h = (j + 1) * top / 6, x = start + (j - 4.5) * .75;
      planks.addBox(x, .5 * h, z, .75, h, 4.08, 0xe2c69a);
      flat.addBox(x - .338, h - .012, z, .073, .037, 4.08, 0xffecc0);
      solid(x, .5 * h, z, .75, h, 4.08);
    }
    const middle = (start + end) * .5, span = end - start;
    planks.addBox(middle, top - .201, z, span, .402, half * 2, 0xf6d1a5, { uvScale: 3.4 });
    solid(middle, top - .201, z, span, .402, half * 2);
    for (let j = 0; j < 7; j++) {
      const x = start + .136 + j * .57;
      flat.addBox(x, top + .004, z, .09, .008, half * 2, 0x7a4c36);
    }
    add('SailingClub', start + .45, top, z);
    const posts: Matrix4[] = [];
    for (const s of [-1, 1]) {
      const side = z + s * half;
      solid(start + .45, top + 1.55, z + s * 1.889, .404, 3.1, .356);
      neon.addBox(start + .45, top + 2.471, z + s * 2.44, .24, .204, .24, 0xffd17d);
      flat.addBox(middle, top - .188, side, span, .375, .146, 0x0c4e55);
      neon.addBox(middle, top - .114, side + s * .076, span, .037, .015, 0x65eccb);
      const gaps = s < 0 ? [948.67,950.84] : [BOARD.x - 2.56, BOARD.x + 2.56];
      for (const [a,b] of [[start + .73, gaps[0]], [gaps[1], end - .23]]) {
        const n = Math.ceil((b - a) / 3.53);
        for (let j = 0; j <= n; j++) {
          const x = a + j / n * (b - a);
          posts.push(new Matrix4().makeTranslation(x, top, side));
          neon.addBox(x, top + .914, side, .283, .07, .283, 0xffd389);
        }
        for (const y of [.38,.71]) flat.addBox((a + b) / 2, top + y, side, b - a, .047, .05, 0xfbdba7);
        solid((a + b) * .5, top + .5, side, b - a, 1, .193);
      }
    }
    const post = fixture('MooringPost');
    if (post) {
      const mesh = this.posts = new InstancedMesh(post.geometry, this.paint, posts.length);
      posts.forEach((m, i) => mesh.setMatrixAt(i, m));
      mesh.castShadow = mesh.receiveShadow = true;
      this.root.add(mesh);
    }
    // A little bridge across the fenders. The aft side rail has a matching gap.
    planks.addBox(949.75, top - .082, 312.764, 2.14, .164, 1.103, 0xf1cca6, {uvScale: 2.1});
    solid(949.75, top - .082, 312.764, 2.14, .164, 1.103);
    const { x: ax, z: az } = YACHT;
    const sea = Config.world.waterLevel;
    add('SunYacht', ax, sea, az);
    add('YachtGlass', ax, sea, az, quarter, this.glass);
    add('YachtLights', ax, sea, az, quarter, this.lights);
    solid(ax - 3.35, top - .723, az, 9.41, 1.467, 4.63);
    solid(ax - 7.49, top + .421, az, .981, .85, 3.78);
    for (const s of [-1,1]) {
      solid(ax - 1.65, top + .536, az + s * 1.679, 3.91, 1.076, .862);
      solid(ax - 1.52, top + .498, az + s * 2.308, 5.41, 1, .092);
      solid(ax - 7.26, top + .498, az + s * 2.157, 1.64, 1, .092);
      solid(ax + 1.832, top + .626, az + s * 2.218, 1.521, 1, .11, s * .11);
      solid(ax + 3.925, top + .876, az + s * 1.922, 2.865, 1, .111, s * .214);
      solid(ax + 6.634, top + 1.108, az + s * .906, 3.306, 1, .111, s * .553);
    }
    solid(ax - 5.38, top + .495, az - 2.311, 2.417, .99, .106);
    solid(ax + 1.56, top + .935, az, 1.372, 1.878, 2.828);
    solid(ax - 1.05, sea + 3.444, az, 5.99, .229, 4.48);
    // Gradual rise along the two side passages towards the sun deck.
    for (let j = 0; j < 8; j++) {
      const h = top + .098 * (j + 1);
      solid(ax + 1.74 + .853 * j, h - .753, az, .854, 1.506, [4.616,4.453,4.266,3.93,3.506,2.84,1.978,.977][j]);
    }
    solid(ax + 4.694, 1.344, az, 2.47, .593, 2.801);
  }

  update(eye: Vector3, night: number): void {
    this.root.visible = eye.distanceToSquared(this.center) < 480 ** 2;
    this.paint.emissive.setRGB(.025, .019, .015).multiplyScalar(night);
    this.lights.color.setScalar(.68 + night * 1.67);
  }

  dispose(): void {
    this.root.removeFromParent();
    this.paint.dispose();
    this.lights.dispose();
    this.glass.dispose();
    this.posts?.dispose();
  }
}
