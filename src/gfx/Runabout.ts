import {
  BufferAttribute, BufferGeometry, type DataTexture, Points, PointsMaterial, DoubleSide, DynamicDrawUsage, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial,
} from 'three';
import { Config } from '../core/Config';
import { HELM } from '../world/city/Moorings';
import { fixture } from './Atelier';

/** The same two Blender layers are used at the berth, under a local
 * helmsman and on other clients. All geometry belongs to the shared GLB. */
export class Runabout {
  readonly root = new Group();
  private readonly varnish = new MeshStandardMaterial({
    vertexColors: true, side: DoubleSide, roughness: .314, metalness: .156,
  });
  private readonly glass = new MeshStandardMaterial({
    vertexColors: true, side: DoubleSide, roughness: .13, metalness: .29, transparent: true, opacity: .328, depthWrite: false,
  });

  constructor() {
    this.root.name = 'Mirador • runabout';
    for (const key of ['Runabout', 'LaunchGlass']) {
      const item = fixture(key);
      if (!item) continue;
      const piece = new Mesh(item.geometry, key === 'Runabout' ? this.varnish : this.glass);
      piece.name = key;
      piece.position.set(-HELM.x, -HELM.y, -HELM.z);
      piece.castShadow = piece.receiveShadow = key === 'Runabout';
      this.root.add(piece);
    }
  }

  dispose(): void {
    this.root.removeFromParent();
    this.glass.dispose();
    this.varnish.dispose();
  }
}

const SPRAY = 288;

/** Ballistic droplets underneath each chine. A point is driven by its
 * emission station on the history strip, so a hard turn never teleports
 * spray already airborne. The effect costs one draw call and no texture. */
class Spray {
  private readonly position = new BufferAttribute(new Float32Array(SPRAY * 3), 3).setUsage(DynamicDrawUsage);
  private readonly rgba = new BufferAttribute(new Float32Array(SPRAY * 4), 4).setUsage(DynamicDrawUsage);
  readonly mesh = new Points(new BufferGeometry(), new PointsMaterial({
    size: .137, vertexColors: true, transparent: true, depthWrite: false,
  }));

  constructor() {
    this.mesh.geometry.setAttribute('position', this.position);
    this.mesh.geometry.setAttribute('color', this.rgba);
    this.mesh.name = 'Planing spray';
    this.mesh.renderOrder = 3;
    this.mesh.frustumCulled = false;
    this.mesh.material.onBeforeCompile = shader => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `
        #include <color_fragment>
        vec2 local = gl_PointCoord - .5;
        diffuseColor.a *= 1. - smoothstep(.019, .25, dot(local, local));
      `);
    };
  }

  update(history: Station[], count: number, now: number, light: number) {
    const first = history[0];
    this.mesh.visible = count > 1 && first.speed > .12;
    if (!this.mesh.visible) return;
    let n = 0;
    for (let i = 0; i < SPRAY; i++) {
      const right = i % 2 ? -1 : 1;
      const seed = i * .618034;
      const k = (seed * 19.147) % 1;
      const lifespan = .183 + (seed % 1) * .308;
      const t = (now + i * .01764) % lifespan;
      let j = 0;
      while (j + 1 < count && history[j + 1].time > now - t) j++;
      if (j + 1 >= count) continue;
      const a = history[j], b = history[j + 1];
      const f = (now - t - a.time) / (b.time - a.time);
      const x = a.x + (b.x - a.x) * f, z = a.z + (b.z - a.z) * f;
      const s = a.s + (b.s - a.s) * f, c = a.c + (b.c - a.c) * f;
      const speed = Math.min(a.speed, 1.25);
      const side = right * (.884 + k * .179 + t * speed * (1.1 + k * 3.9));
      const along = 2.873 + 1.14 * ((seed * 9.413) % 1) + t * speed * (9.84 + 3.31 * k);
      const height = 4.905 * t * (lifespan - t) * Math.min(1, speed);
      this.position.setXYZ(n, x + c * side + s * along, Config.world.waterLevel + .079 + height,
        z - s * side + c * along);
      this.rgba.setXYZW(n++, .799 * light, .988 * light, light,
        .82 * Math.min(1, Math.max(0, speed - .115) * 2.85) * (1 - t / lifespan));
    }
    this.mesh.geometry.setDrawRange(0, n);
    this.position.needsUpdate = this.rgba.needsUpdate = true;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

type Station = { x: number; z: number; s: number; c: number; speed: number; time: number };

/** Advect two scales of sea noise past the propeller rather than pinning
 * bubbly detail to the stern. Reuse the world's seamless weather texture. */
function churn(material: MeshBasicMaterial, foamTime: { value: number }, noise: DataTexture) {
  material.onBeforeCompile = shader => {
    shader.uniforms.foamTime = foamTime;
    shader.uniforms.churn = { value: noise };
    shader.vertexShader = 'varying vec2 wakePos;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      wakePos = position.xz;
    `);
    shader.fragmentShader = 'varying vec2 wakePos; uniform sampler2D churn; uniform float foamTime;\n'
      + shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      vec2 advect = vec2(.031, -.019) * foamTime;
      vec3 foam = texture2D(churn, wakePos * .092 + advect).rgb;
      vec3 bead = texture2D(churn, wakePos.yx * .34 - advect + (foam.gb - .5) * .072).rgb;
      float pores = smoothstep(.31, .75, .53 * bead.r + .32 * bead.b + .31 * foam.r + .25 * (foam.b - .5));
      float veil = smoothstep(.12, .74, .77 * foam.r + .19 * foam.b);
      diffuseColor.a = min(.965, diffuseColor.a * (.034 + pores * (1.02 + 1.73 * veil)));
      diffuseColor.rgb *= mix(vec3(.46, .86, .957), vec3(1.19, 1.09, 1.05), pores);
    `);
  };
}

const N = 84;
const stripes = [-1.21, -1, -.864, -.56, -.28, 0, .28, .56, .864, 1, 1.21];
const alpha = [0, .824, .469, .099, .358, .917, .358, .099, .469, .824, 0];
const row = stripes.length;

/** A strip of foam stays where the stern has been. The ribbon curves as
 * the boat turns and fades behind the boat when the throttle is released. */
export class Wake {
  private readonly geometry = new BufferGeometry();
  private readonly position = new BufferAttribute(new Float32Array(N * row * 3), 3).setUsage(DynamicDrawUsage);
  private readonly color = new BufferAttribute(new Float32Array(N * row * 4), 4).setUsage(DynamicDrawUsage);
  private readonly trail = Array.from({ length: N }, () => ({ x: 0, z: 0, s: 0, c: 0, speed: 0, time: 0 }));
  private readonly foamTime = { value: 0 };
  private readonly spray = new Spray();
  private used = 0;
  private last = -10;
  private lastPower = -10;
  readonly mesh = new Mesh(this.geometry, new MeshBasicMaterial({
    transparent: true, side: DoubleSide, depthWrite: false, vertexColors: true, forceSinglePass: true,
  }));

  constructor() {
    const index = [];
    for (let j = 1; j < N; j++) {
      for (let k = 1; k < row; k++) {
        const i = j * row + k;
        index.push(i - row - 1, i - 1, i, i, i - row, i - row - 1);
      }
    }
    this.geometry.setAttribute('position', this.position);
    this.geometry.setAttribute('color', this.color);
    this.geometry.setIndex(index);
    this.mesh.frustumCulled = false;
    this.mesh.name = 'Propeller wake';
    this.mesh.add(this.spray.mesh);
    this.mesh.renderOrder = 2;
    this.mesh.visible = false;
  }

  connect(noise: DataTexture) {
    churn(this.mesh.material, this.foamTime, noise);
  }

  update(x: number, z: number, heading: number, velocity: number, time: number, night = 0): void {
    this.foamTime.value = time;
    if (velocity < .35 && (!this.used || time - this.lastPower > 2.5)) {
      this.clear();
      return;
    }
    if (velocity >= .35) this.lastPower = time;
    if (time - this.last >= .028) {
      this.used = Math.min(N, this.used + 1);
      this.trail.unshift(this.trail.pop()!);
      this.last = time;
    }
    const p = this.trail[0];
    p.s = Math.sin(heading);
    p.c = Math.cos(heading);
    p.x = x - p.s * 2.42;
    p.z = z - p.c * 2.42;
    p.speed = Math.max(0, velocity * .05);
    p.time = time;
    const light = 1 - .704 * night;
    this.spray.update(this.trail, this.used, time, light);
    for (let j = 0; j < this.used; j++) {
      const a = this.trail[j], age = time - a.time;
      const fade = Math.max(0, 1 - age * .442) ** 2 * Math.min(1, a.speed * 2.52);
      const spread = .883 + age * (1.43 + a.speed * 3.17);
      for (let k = 0; k < row; k++) {
        const foam = Math.sin(a.time * 39.86 + k * 7.23 + age * 7.46);
        const across = stripes[k] * spread * (1 + .046 * Math.sin(30.172 * a.time + k * .472)) + .159 * foam;
        const i = j * row + k;
        this.position.setXYZ(i, a.x + a.c * across, Config.world.waterLevel + .039 + .021 * foam, a.z - a.s * across);
        this.color.setXYZW(i, (.731 + .145 * foam) * light, .961 * light, light, fade * alpha[k] * (.933 + .279 * foam));
      }
    }
    this.mesh.visible = this.used > 1;
    this.geometry.setDrawRange(0, Math.max(0, this.used - 1) * (row - 1) * 6);
    this.position.needsUpdate = this.color.needsUpdate = true;
  }

  clear(): void {
    this.used = 0;
    this.last = -10;
    this.mesh.visible = false;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.spray.dispose();
    this.geometry.dispose();
    this.mesh.material.dispose();
  }
}
