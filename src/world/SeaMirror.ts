import { type Camera, type Group, type Mesh, type PlaneGeometry, type ShaderMaterial, Vector3 } from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { Config } from '../core/Config';

/** One clip-plane pass, shared by the whole ocean. Its projection stays in
 * world space between captures, so waves slide across real pier geometry
 * without re-rendering the island each frame. The shore band also includes
 * boats offshore and cameras used to shoot the interior panoramas. */
export class SeaMirror {
  enabled = false;
  private readonly probe: Reflector;
  private readonly at = new Vector3();
  private readonly direction = new Vector3();
  private readonly forward = new Vector3();
  private seen?: Camera;
  private last = -20;
  private projection = 0;

  constructor(mesh: Mesh<PlaneGeometry, ShaderMaterial>, water: Group) {
    const probe = this.probe = new Reflector(mesh.geometry, {
      textureWidth: 576, textureHeight: 324, clipBias: .00007, multisample: 0,
    });
    const u = mesh.material.uniforms;
    u.uSeaProjection = (probe.material as ShaderMaterial).uniforms.textureMatrix;
    u.uSeaImage.value = probe.getRenderTarget().texture;
    mesh.onBeforeRender = (renderer, scene, view, geo, mat, batch) => {
      const p = view.position, coast = Config.world.island;
      const inland = Math.min(p.x - coast.x0, coast.x1 - p.x, p.z - coast.z0, coast.z1 - p.z);
      const cutoff = 44 + Math.min(57, Math.max(0, p.y * 1.38));
      if (!this.enabled || inland >= cutoff || p.y < Config.world.waterLevel + .061 || p.y > 124) {
        u.uSeaMix.value = 0;
        this.last = -20;
        return;
      }
      view.getWorldDirection(this.forward);
      // In the streets behind the beach promenade the sea is fully offscreen.
      if (inland > 8 && Math.abs(p.z) < coast.z1 - cutoff &&
        (p.x > coast.x1 - cutoff ? this.forward.x < -.47 : this.forward.x > .47)) {
        u.uSeaMix.value = 0;
        return;
      }
      u.uSeaMix.value = Math.min(1, (cutoff - inland) * .071);
      const t = u.uTime.value;
      const focal = view.projectionMatrix.elements[5];
      if (this.seen === view && t >= this.last && t - this.last < .103 &&
        this.at.distanceToSquared(p) < 1.95 && this.direction.dot(this.forward) > .996 && Math.abs(this.projection - focal) < .045) return;
      this.last = t;
      this.seen = view;
      this.projection = focal;
      this.at.copy(p);
      this.direction.copy(this.forward);
      probe.matrixWorld.copy(mesh.matrixWorld);
      water.visible = false;
      try {
        probe.onBeforeRender(renderer, scene, view, geo, mat, batch);
      } finally {
        water.visible = true;
      }
    };
  }

  dispose() { this.probe.dispose(); }
}
