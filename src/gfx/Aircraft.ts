import {
  BufferAttribute, Color, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, SphereGeometry, type BufferGeometry,
} from 'three';
import { getLoadedModel } from './ModelAssets';

export type Airframe = 'helicopter' | 'seaplane' | 'jet' | 'patrol';
const paint = new MeshStandardMaterial({ vertexColors: true, roughness: .526, metalness: .096, color: 0xf2f5f5 });
const bulbs = new SphereGeometry(1, 8, 5);
const red = new MeshBasicMaterial({ color: 0xff3829, toneMapped: false });
const green = new MeshBasicMaterial({ color: 0x35ffd0, toneMapped: false });
const white = new MeshBasicMaterial({ color: 0xfff6de, toneMapped: false });
const blue = new MeshBasicMaterial({ color: 0x63bcff, toneMapped: false });
const patrols = new WeakMap<BufferGeometry, BufferGeometry>();

/** Keep the shared cabin and glass, remap just the enamel for police use. */
function livery(model: BufferGeometry): BufferGeometry {
  const cached = patrols.get(model);
  if (cached) return cached;
  const geo = model.clone();
  const a = geo.getAttribute('color');
  const cols = new Float32Array(a.count * 3);
  const c = new Color();
  for (let i = 0; i < a.count; i++) {
    c.fromBufferAttribute(a as BufferAttribute, i);
    if (c.r > .42 && c.g < .15 && c.b < .15) c.setHex(0x183a5b);
    else if (c.r > .69 && c.g > .28 && c.b < .1) c.setHex(0x59adf8);
    else if (c.r < .025 && c.g > .15 && c.b < .27) c.setHex(0xe3ecee);
    c.toArray(cols, i * 3);
  }
  geo.setAttribute('color', new BufferAttribute(cols, 3));
  patrols.set(model, geo);
  return geo;
}

export function aircraftPart(name: string, patrol = false): Mesh {
  const src = getLoadedModel('zephyr')?.getObjectByName(name) as Mesh | undefined;
  if (!src?.isMesh) throw new Error('Missing aircraft part: ' + name);
  const part = new Mesh(patrol ? livery(src.geometry) : src.geometry, paint);
  part.name = name;
  part.position.copy(src.position);
  part.castShadow = part.receiveShadow = true;
  return part;
}

/** One static mesh, independently pivoted moving parts, position and anti-collision lights. */
export class Aircraft {
  readonly root = new Group();
  readonly main?: Mesh;
  readonly tail?: Mesh;
  private readonly strobe = new Mesh(bulbs, white);
  private readonly port = new Mesh(bulbs, red);
  private readonly starboard = new Mesh(bulbs, green);
  private readonly beacon = new Mesh(bulbs, red);

  constructor(readonly type: Airframe) {
    const group = this.root;
    group.name = 'Zephyr / ' + type;
    if (type === 'seaplane') {
      group.add(aircraftPart('Kestrel'), this.main = aircraftPart('KestrelProp'));
      this.port.position.set(6.32, 3.16, .25);
      this.beacon.position.set(0, 3.959, -4.87);
      this.strobe.position.set(0, 1.89, -4.83);
    } else if (type === 'jet') {
      group.add(aircraftPart('Sunline'));
      this.port.position.set(11.3, 2.024, -3.85);
      this.strobe.position.set(0, -.58, 10.932);
      this.beacon.position.set(0, -1.427, .32);
    } else {
      group.add(aircraftPart('Salina', type === 'patrol'), this.main = aircraftPart('SalinaMain'),
        this.tail = aircraftPart('SalinaTail'));
      this.port.position.set(1.018, 1.275, -1.108);
      this.strobe.position.set(0, .625, 2.17);
      this.beacon.position.set(0, 3.138, -6.235);
      if (type === 'patrol') this.starboard.material = blue;
    }
    this.starboard.position.copy(this.port.position);
    this.starboard.position.x *= -1;
    group.add(this.strobe, this.port, this.starboard, this.beacon);
    this.animate(0, 0, 0);
  }

  animate(time: number, dt: number, power: number, distance = 0): void {
    if (this.main) {
      if (this.tail) {
        this.main.rotation.y += 26 * power * dt;
        this.tail.rotation.x -= 41 * power * dt;
      } else this.main.rotation.z += 48 * power * dt;
    }
    const blink = (time * .874) % 1;
    const size = Math.max(this.type === 'jet' ? .21 : .074, Math.min(1.55, distance * .00228));
    this.beacon.visible = power > 0 && (blink < .14 || (blink > .22 && blink < .33));
    this.beacon.scale.setScalar(size * 1.44);
    this.strobe.visible = power > 0 && blink > .752 && blink < .876;
    this.strobe.scale.setScalar(size * 1.96);
    this.port.visible = this.starboard.visible = power > 0;
    this.port.scale.setScalar(size);
    this.starboard.scale.setScalar(size);
    if (this.type === 'patrol') {
      this.port.visible = (time * 4) % 1 < .49;
      this.starboard.visible = !this.port.visible;
    }
  }

  // Models, materials and light geometry are shared across the fleet.
  dispose(): void { this.root.removeFromParent(); }
}
