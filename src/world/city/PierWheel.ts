import {
  BoxGeometry, Color, CylinderGeometry, DoubleSide, DynamicDrawUsage, Group, InstancedMesh, Matrix4, Mesh,
  MeshBasicMaterial, MeshStandardMaterial, Sphere, TorusGeometry, Vector3,
} from 'three';
import type { Collider } from '@dimforge/rapier3d-compat';
import { fixture } from '../../gfx/Atelier';
import { Config } from '../../core/Config';
import { GeometryBatch } from '../../gfx/GeometryBatch';
import type { Physics } from '../../physics/Physics';
import type { StaticEntities } from './StaticEntities';

const X = 961, Y = 20, Z = -12;
const RADIUS = 14;
const COUNT = 16;
const STEP = Math.PI * 2 / COUNT;
const IVORY = 0xffefd1, CORAL = 0xef624b, TEAL = 0x087e84;
const GOLD = 0xffba55, MINT = 0x38ffdc;
const PAINT = [0xff593f, 0x17bbc0, 0xffac33, 0xf2608b];

export const LANDING = { x: X, y: 1.55, z: Z + 6.75 };
/** Timed wheel with a gravity-level seat for each open cabin. */
export class PierWheel {
  private readonly root = new Group();
  private readonly rotor = new Group();
  private readonly cabins: InstancedMesh;
  private readonly trim: InstancedMesh;
  private readonly steel = new MeshStandardMaterial({ vertexColors: true, metalness: 0.18, roughness: 0.49 });
  private readonly glass = new MeshStandardMaterial({ vertexColors: true, metalness: .09, roughness: .49, side: DoubleSide });
  private readonly reusable = new Set<Mesh['geometry']>();
  private phase = 0;
  private speed = Math.PI / 58;
  private last = 0;
  private passenger = -1;
  private start = 0;
  private readonly lamps = new MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  private readonly matrix = new Matrix4();
  private readonly colliders: Collider[] = [];

  constructor(parent: Group, private readonly physics: Physics, entities: StaticEntities) {
    this.root.name = 'pierWheel';
    this.root.position.set(X, 0, Z);
    this.rotor.position.y = Y;
    this.root.add(this.rotor);
    parent.add(this.root);

    const frame = new GeometryBatch(), fixedLights = new GeometryBatch();
    const wheel = new GeometryBatch(), lights = new GeometryBatch();


    // Build beams in the XY plane. The static support struts use the same transforms for Rapier.
    const unit = new BoxGeometry();
    const transform = new Matrix4();
    const size = new Vector3();
    const beam = (batch: GeometryBatch, x1: number, y1: number, x2: number, y2: number, z: number,
      width: number, depth: number, color: number, solid = false): void => {
      const angle = Math.atan2(y1 - y2, x2 - x1);
      const length = Math.hypot(x2 - x1, y2 - y1);
      const x = (x1 + x2) / 2, y = (y1 + y2) / 2;
      transform.makeRotationZ(-angle).scale(size.set(length, width, depth)).setPosition(x, y, z);
      batch.addGeometry(unit, transform, color);
      if (solid) {
        this.colliders.push(physics.addStaticCuboid({ x: X + x, y, z: Z + z },
          { x: length / 2, y: width / 2, z: depth / 2 },
          { entity: entities.metalProp, rotation: { x: 0, y: 0, z: -Math.sin(angle / 2), w: Math.cos(angle / 2) } }));
      }
    };
    const ring = (batch: GeometryBatch, radius: number, thickness: number, z: number, color: number, y = 0): void => {
      const shape = new TorusGeometry(radius, thickness, 5, radius > 3 ? 64 : 28);
      batch.addGeometry(shape, transform.makeTranslation(0, y, z), color);
      shape.dispose();
    };
    const axle = (batch: GeometryBatch, y: number, z: number, radius: number, depth: number, color: number): void => {
      const shape = new CylinderGeometry(radius, radius, depth, 24);
      batch.addGeometry(shape, transform.makeRotationX(Math.PI / 2).setPosition(0, y, z), color);
      shape.dispose();
    };

    // Deck spans z = -20 ... -4.5. The existing pier's rail is outside this footprint.
    const box = (x: number, y: number, z: number, w: number, h: number, d: number, color: number, wood = false): void => {
      frame.addBox(x, y, z, w, h, d, color);
      this.colliders.push(physics.addStaticCuboid({ x: X + x, y, z: Z + z },
        { x: w / 2, y: h / 2, z: d / 2 }, { entity: wood ? entities.wood : entities.metalProp }));
    };
    box(0, 1.35, -0.25, 20, 0.4, 15.5, 0xc39465, true);
    const bed = Config.world.seabedDepth;
    for (const x of [-8.8, -3, 3, 8.8]) {
      for (const z of [-7.25, -0.25, 6.75]) {
        box(x, (bed + 1.15) / 2, z, 0.64, 1.15 - bed, 0.64, 0x74503d, true);
        frame.addBox(x, 0.69, z, 0.72, 0.18, 0.72, TEAL);
      }
    }
    for (const side of [-1, 1]) {
      frame.addBox(0, 1.28, -0.25 + side * 7.75, 20, 0.23, 0.08, TEAL);
      fixedLights.addBox(0, 1.45, -0.25 + side * 7.75, 20, 0.09, 0.08, GOLD);
      for (const foot of [-6.8, 6.8]) {
        const z = side * 3;
        box(foot, 1.94, z, 2.1, 0.78, 1.88, TEAL);
        frame.addBox(foot, 2.23, z, 2.15, 0.13, 1.93, IVORY);
        beam(frame, foot, 2.12, 0, Y, z, 0.86, 0.77, IVORY, true);
        beam(frame, foot, 2.12, 0, Y, z + side * 0.39, 0.55, 0.055, CORAL);
        beam(fixedLights, foot, 2.12, 0, Y, z + side * 0.43, 0.115, 0.05, GOLD);
      }
      frame.addBox(0, 8.75, side * 3, 8.65, 0.43, 0.57, TEAL);
      // Sun and wave medallion over the stationary bearing on either side.
      axle(frame, Y, side * 3.48, 1.83, 0.44, TEAL);
      ring(fixedLights, 1.55, 0.09, side * 3.74, MINT, Y);
      for (let i = 0; i < 8; i++) {
        const h = (i - 2) * 0.19;
        fixedLights.addBox(0, Y + h, side * 3.74, 2 * Math.sqrt(1.26 - h * h), 0.155, 0.06, i < 3 ? CORAL : GOLD);
      }
      fixedLights.addBox(0, Y - 0.77, side * 3.74, 1.9, 0.13, 0.06, MINT);
    }
    axle(frame, Y, 0, 0.6, 6.5, TEAL);

    // Two parallel trusses straddle the cabin path. The only pieces spanning
    // this space at the rim are the pins from which each cabin hangs.
    axle(wheel, 0, 0, 1.3, 3.6, CORAL);
    for (const side of [-1, 1]) {
      const z = side * 1.64;
      ring(wheel, RADIUS, 0.2, z, CORAL);
      ring(wheel, RADIUS - 1.42, 0.14, z, IVORY);
      ring(wheel, 4, 0.12, z, TEAL);
      ring(lights, RADIUS, 0.082, z + side * 0.2, GOLD);
      ring(lights, RADIUS - 1.42, 0.066, z + side * 0.14, MINT);
      for (let i = 0; i < COUNT; i++) {
        const a = STEP * i, c = Math.cos(a), s = Math.sin(a);
        const x = RADIUS * c, y = RADIUS * s;
        beam(wheel, c, s, x, y, z, 0.165, 0.21, IVORY);
        beam(lights, c * 2.3, s * 2.3, c * 12.5, s * 12.5, z + side * 0.115, 0.075, 0.05, i % 2 ? CORAL : GOLD);
        for (const dir of [-1, 1]) {
          const b = a + STEP * dir / 2;
          beam(wheel, x, y, 12.58 * Math.cos(b), 12.58 * Math.sin(b), z, 0.11, 0.12, TEAL);
        }
        lights.addBox(x, y, z + side * 0.23, 0.31, 0.31, 0.19, 0xffecc2);
        if (side === 1) wheel.addBox(x, y, 0, 0.19, 0.19, 3.46, TEAL);
      }
    }
    unit.dispose();

    const gate = fixture('WheelLanding');
    if (gate) {
      const machine = new Mesh(gate.geometry, this.glass);
      machine.castShadow = machine.receiveShadow = true;
      machine.position.set(0, LANDING.y, 6.75);
      this.reusable.add(gate.geometry);
      this.root.add(machine);
    }
    for (const s of [-1, 1]) {
      this.colliders.push(physics.addStaticCuboid({ x: X + s * 1.844, y: 2.184, z: LANDING.z - .94 },
        { x: .285, y: .631, z: 1.22 }, { entity: entities.metalProp }));
      // Perimeter railings line the deck but keep the boarding lane open.
      const fence = (x: number, z: number, w: number, d: number) => {
        for (const h of [1.91, 2.46]) frame.addBox(x, h, z, w, .092, d, h < 2 ? IVORY : TEAL);
        this.colliders.push(physics.addStaticCuboid({ x: X + x, y: 2, z: Z + z },
          { x: w / 2, y: .5, z: d / 2 }, { entity: entities.metalProp }));
      };
      fence(s * 9.76, -.25, .12, 15.24);
      for (let j = 0; j <= 8; j++) {
        frame.addBox(s * 9.76, 2, -7.87 + j * 1.88, .135, 1.071, .11, IVORY);
        frame.addBox(s * 1.204 * j, 2, -7.856, .135, 1.071, .11, IVORY);
      }
      if (s === 1) fence(0, -7.856, 19.53, .12);
    }
    const add = (group: Group, batch: GeometryBatch, luminous: boolean): void => {
      const mesh = new Mesh(batch.build(), luminous ? this.lamps : this.steel);
      mesh.castShadow = mesh.receiveShadow = !luminous;
      group.add(mesh);
    };
    add(this.root, frame, false);
    add(this.root, fixedLights, true);
    add(this.rotor, wheel, false);
    add(this.rotor, lights, true);
    const shell = fixture('SunCabin'), bands = fixture('CabinBands');
    if (shell) this.reusable.add(shell.geometry);
    if (bands) this.reusable.add(bands.geometry);
    // Physics-only builds can run without a GLTF loader.
    const seat = shell?.geometry ?? new CylinderGeometry(1.03, .84, .45, 12).translate(0, -2.44, 0);
    const cover = bands?.geometry ?? new CylinderGeometry(.54, 1.12, .34, 12).translate(0, -.49, 0);
    this.cabins = new InstancedMesh(seat, this.glass, COUNT);
    this.trim = new InstancedMesh(cover, this.lamps, COUNT);
    for (let i = 0; i < COUNT; i++) this.trim.setColorAt(i, new Color(PAINT[i % PAINT.length]));
    for (const mesh of [this.cabins, this.trim]) {
      mesh.position.y = Y;
      mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      mesh.boundingSphere = new Sphere(new Vector3(), RADIUS + 3);
      this.root.add(mesh);
    }
    this.cabins.castShadow = true;
    this.update(0, 0);
  }

  board(): void {
    this.passenger = Math.round((-Math.PI / 2 - this.phase) / STEP);
    this.passenger = ((this.passenger % COUNT) + COUNT) % COUNT;
    this.start = this.phase;
  }

  disembark(): void { this.passenger = -1; }
  get progress(): number { return Math.min(1, (this.phase - this.start) / (Math.PI * 2)); }

  seat(out: { x: number; y: number; z: number }): void {
    const a = this.phase + this.passenger * STEP;
    out.x = X + RADIUS * Math.cos(a);
    out.y = Y + RADIUS * Math.sin(a) - 2.272;
    out.z = Z - .241;
  }

  update(elapsed: number, night01: number): void {
    const dt = Math.max(0, elapsed - this.last);
    this.last = elapsed;
    this.speed += (Math.PI / (this.passenger < 0 ? 58 : 24) - this.speed) * (1 - Math.exp(-1.8 * dt));
    const phase = this.phase += this.speed * dt;
    this.rotor.rotation.z = phase;
    this.lamps.color.setScalar(0.74 + 1.18 * night01);
    // World-aligned translations keep each cabin upright as its pin orbits the axle.
    for (let i = 0; i < COUNT; i++) {
      const a = phase + i * STEP;
      this.matrix.makeTranslation(RADIUS * Math.cos(a), RADIUS * Math.sin(a), 0);
      this.cabins.setMatrixAt(i, this.matrix);
      this.trim.setMatrixAt(i, this.matrix);
    }
    this.cabins.instanceMatrix.needsUpdate = this.trim.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.root.removeFromParent();
    this.root.traverse((object) => {
      if (object instanceof Mesh && !this.reusable.has(object.geometry)) object.geometry.dispose();
      if (object instanceof InstancedMesh) object.dispose();
    });
    this.steel.dispose();
    this.glass.dispose();
    this.lamps.dispose();
    for (const collider of this.colliders) this.physics.removeCollider(collider);
    this.colliders.length = 0;
  }
}
