import { Color, DoubleSide, DynamicDrawUsage, Group, InstancedMesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, type Vector3 } from 'three';
import type { CoastView } from '../../gfx/CoastView';
import { Config } from '../../core/Config';
import { fixture } from '../../gfx/Atelier';
import { moorings } from './Moorings';
import type { SpecialAreaOptions } from './SpecialAreas';

const sea = Config.world.waterLevel;

/** Alizé sloops share five draw calls, including the racing colours,
 * night navigation lights and a second, lighter rig for distant views. */
export class Sailboats {
  private readonly layers: InstancedMesh[] = [];
  private readonly coat = new MeshStandardMaterial({ vertexColors: true, roughness: .54, metalness: .052, side: DoubleSide });
  private readonly beacon = new MeshBasicMaterial({ vertexColors: true });
  private readonly clock = { value: 0 };
  private readonly position = new Object3D();
  private readonly colors = moorings.map(m => new Color(m[4]));

  constructor({ parent, physics, entities }: Pick<SpecialAreaOptions,'parent' | 'physics' | 'entities'>) {
    const fleet = new Group();
    fleet.name = 'Alizé';
    this.coat.onBeforeCompile = shader => {
      shader.uniforms.tideTime = this.clock;
      shader.vertexShader = 'uniform float tideTime;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
        #include <begin_vertex>
        float billow = smoothstep(2.93,4.36,position.y) * smoothstep(.12,2.5,abs(position.z - .65));
        float phase = tideTime * 1.743 + instanceMatrix[3].z * .39 - position.y * 1.082;
        transformed.x += billow * (.086 * sin(phase) + .038 * cos(phase * 3.42));
      `);
    };
    for (const name of ['Alize', 'AlizeStripe', 'AlizeDistant', 'AlizeDistantStripe', 'AlizeBeacon']) {
      const source = fixture(name);
      if (!source) return;
      const layer = new InstancedMesh(source.geometry, name.endsWith('Beacon') ? this.beacon : this.coat, moorings.length);
      layer.instanceMatrix.setUsage(DynamicDrawUsage);
      layer.name = name;
      layer.count = 0;
      layer.frustumCulled = false;
      fleet.add(layer);
      this.layers.push(layer);
    }
    for (const [x,z,yaw,k] of moorings) {
      for (const [along, width, length] of [[-.24,1.756,4.14],[-5.04,1.406,.79],[4.432,1.037,1.131],[5.97,.433,.593]]) {
        physics.addStaticCuboid({x:x + Math.sin(yaw) * along * k, y:sea, z:z + Math.cos(yaw) * along * k},
          {x:width * k, y:1.036 * k, z:length * k}, {rotationY:yaw, entity:entities.wood});
      }
    }
    parent.add(fleet);
  }

  update(eye: Vector3, time: number, night: number, cone?: CoastView) {
    if (this.layers.length !== 5) return;
    this.clock.value = time;
    const hull = this.position;
    const [close, cloth, distant, bands, lamps] = this.layers;
    for (const layer of this.layers) layer.count = 0;
    for (let j = 0; j < moorings.length; j++) {
      const [x,z,yaw,k] = moorings[j];
      const d2 = (eye.x - x) ** 2 + (eye.z - z) ** 2;
      if (d2 > 451 * 451 || (cone && !cone.includes(x-eye.x,z-eye.z,27))) continue;
      const near = d2 < 89 * 89;
      const phase = j * 2.49 + time * 1.695;
      hull.position.set(x, sea + .061 * Math.sin(phase) + .029 * Math.cos(phase * .64), z);
      hull.rotation.set(.012 * Math.sin(phase * .691), yaw + .019 * Math.sin(.213 * phase),
        .029 * Math.cos(phase * .9), 'YXZ');
      hull.scale.setScalar(k);
      hull.updateMatrix();
      const base = near ? close : distant, accent = near ? cloth : bands;
      base.setMatrixAt(base.count++, hull.matrix);
      accent.setColorAt(accent.count, this.colors[j]);
      accent.setMatrixAt(accent.count++, hull.matrix);
      if (night > .176) lamps.setMatrixAt(lamps.count++, hull.matrix);
    }
    for (const layer of this.layers) {
      layer.visible = layer.count > 0;
      if (!layer.visible) continue;
      layer.instanceMatrix.needsUpdate = true;
      if (layer.instanceColor) layer.instanceColor.needsUpdate = true;
    }
  }

  dispose() {
    this.layers[0]?.parent?.removeFromParent();
    this.coat.dispose();
    this.beacon.dispose();
    for (const layer of this.layers) layer.dispose();
  }
}
