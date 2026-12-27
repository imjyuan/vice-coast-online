import { DynamicDrawUsage, InstancedBufferAttribute, InstancedMesh, Matrix4, PlaneGeometry, ShaderMaterial } from 'three';
import { Config } from '../core/Config';
import type { Game } from '../core/Game';
import { BEACH_X } from './city/Ground';
import { coastX, DRY_EDGE, swashFront } from './city/Shore';

const MAX = 96;
const { z0, z1 } = Config.world.island;

const vertexShader = /* glsl */ `
  attribute vec4 stamp;
  varying vec2 p;
  varying vec4 v;
  void main() {
    p = uv * 2. - 1.;
    v = stamp;
    gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position,1.);
  }
`;
const fragmentShader = /* glsl */ `
  varying vec2 p;
  varying vec4 v;
  uniform float now, night;
  void main() {
    float t = clamp((now - v.x) / v.y, 0., 1.);
    float alpha = 1. - smoothstep(.48,1.,t);
    vec3 color;
    if (v.z != 0.) {
      // Asymmetric toe box, instep, split heel and a raked tread.
      vec2 q = vec2(p.x * v.z, p.y);
      float toe = length((q - vec2(.043,.391)) * vec2(1.364,2.04));
      float heel = length((q - vec2(-.041,-.573)) * vec2(1.75,3.39));
      float waist = length((q - vec2(-.209,-.117)) * vec2(2.66,3.68));
      float d = min(min(toe, heel), waist);
      float grain = fract(51.97 * fract(dot(q + v.x,vec2(42.323,27.271))));
      d += .125 * (grain - .5);
      float tread = smoothstep(.04,.47,sin(37. * (q.y + .168 * abs(q.x))));
      float rim = smoothstep(.81,1.14,d);
      color = mix(vec3(.113,.052,.029),vec3(.989,.775,.508),rim) * (1. - .78 * night);
      alpha *= (.65 - .14 * tread) * (.63 + grain * .347) * (1. - smoothstep(1.09,1.352,d));
      alpha *= 1. - smoothstep(0.,.28,now - v.w);
    } else {
      float r = length(p);
      float front = .106 + .808 * t * (1.56 - .56 * t);
      float w = .012 + .018 * sin(19. * p.x + v.x * 3.) * cos(23. * p.y - t * 7.);
      float d = r + w - front;
      float glint = 1. - smoothstep(.003,.039,abs(d));
      float tail = 1. - smoothstep(.002,.029,abs(d + .089));
      float dark = 1. - smoothstep(.0,.062,abs(d + .04));
      float foam = max(glint,.49 * tail);
      alpha *= (.292 + .26 * cos(13. * p.y + 21. * p.x + now * 4.3)) *
        max(foam, dark * .33) * smoothstep(0.,.06,t) * (1. - .54 * t);
      color = mix(vec3(.007,.095,.116),vec3(.856,1.,.999),foam) * (1. - night * .68);
    }
    gl_FragColor = vec4(color,alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/** A fixed-size ring of stamps. The position is baked once, so neither the
 * camera nor an animation transition can make planted footsteps slide. */
export class ShoreTracks {
  private readonly stamps = new InstancedBufferAttribute(new Float32Array(MAX * 4), 4);
  private readonly mesh: InstancedMesh<PlaneGeometry, ShaderMaterial>;
  private readonly m = new Matrix4();
  private readonly edge = new Float32Array(MAX);
  private cursor = 0;
  private valid = false;
  private lastX = 0;
  private lastZ = 0;
  private travelled = 0;
  private side = 1;
  private lastStep = 0;

  constructor(private readonly game: Game) {
    const sand = new PlaneGeometry(1, 1);
    sand.setAttribute('stamp', this.stamps.setUsage(DynamicDrawUsage));
    const surface = new ShaderMaterial({
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetUnits: -2, polygonOffsetFactor: -1,
      vertexShader, fragmentShader, uniforms: { now: { value: 0 }, night: { value: 0 } },
    });
    this.mesh = new InstancedMesh(sand, surface, MAX);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.name = 'Footprints and wake';
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.renderOrder = 3;
    this.game.worldRoot.add(this.mesh);
  }

  private step(now: number): void {
    const { player, physics } = this.game;
    const p = player.position, actor = player.entity;
    const travelling = this.valid ? Math.hypot(p.x - this.lastX, p.z - this.lastZ) : 0;
    this.lastX = p.x;
    this.lastZ = p.z;
    this.valid = !this.game.state.interior && actor.isAlive && !actor.mounted && !actor.chair && !actor.boarding
      && actor.sport !== 'drive' && !actor.submerged && (actor.grounded || actor.swimming);
    const onBeach = p.x > BEACH_X + .19 && p.z > z0 + .23 && p.z < z1 - .23 && p.y < .21;
    if (!this.valid || travelling > 1.65 || (!onBeach && !actor.swimming)) {
      this.travelled = 0;
      return;
    }
    const swam = actor.swimming;
    const speed = Math.hypot(actor.velocity.x, actor.velocity.z);
    this.travelled += travelling;
    const stride = swam ? .64 : Math.min(.969, .464 + speed * .089);
    if (this.travelled < stride || now - this.lastStep < .119) return;
    this.travelled = Math.min(this.travelled - stride, .16);
    this.lastStep = now;
    this.side *= -1;
    const yaw = actor.heading + .108 * this.side;
    const s = Math.sin(yaw), c = Math.cos(yaw);
    const x = p.x + c * this.side * .112, z = p.z - s * this.side * .112;
    const shore = onBeach ? coastX(z) - x : -10;
    const wave = swam || shore < .077 || (shore < 3 && swashFront(z,now) > shore + .05);
    const swimmingLevel = swam ? this.game.world.waterLevelAt(x,z) : null;
    const level = swimmingLevel ?? Config.world.waterLevel;
    const floating = swam || shore < .077;
    const w = swam ? 2.46 : wave ? 1.27 : .175;
    const h = swam ? 2.23 : wave ? 1.27 : .337;
    let y = level, dx = 0, dz = 0;
    if (!floating) {
      const read = (a: number, b: number) => physics.groundHeightAt(a, b, .34, 1.036) ?? 0;
      y = read(x,z);
      if (y > .021 || Math.abs(y - p.y) > .216) return;
      if (x > DRY_EDGE - .15) {
        dx = (read(x + .083,z) - read(x - .083,z)) / .166;
        dz = (read(x,z + .083) - read(x,z - .083)) / .166;
      }
    }
    const j = this.cursor;
    this.cursor = (j + 1) % MAX;
    this.edge[j] = shore;
    this.m.set(
      -c * w, s * h, 0, x,
      (-dx * c + dz * s) * w, (dx * s + dz * c) * h, 1, y + (wave ? .012 : .004),
      s * w, c * h, 0, z,
      0, 0, 0, 1,
    );
    this.mesh.setMatrixAt(j, this.m);
    this.stamps.setXYZW(j, now, swam ? 1.431 : wave ? .935 : 15.4, wave ? 0 : this.side, now + 16);
    this.mesh.count = Math.max(this.mesh.count,j + 1);
    this.stamps.needsUpdate = true;
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  update(night: number): void {
    const now = this.game.time.realElapsed;
    this.step(now);
    if (!this.mesh.count) return;
    this.mesh.material.uniforms.now.value = now;
    this.mesh.material.uniforms.night.value = night;
    const xyz = this.mesh.instanceMatrix.array;
    let visible = false, live = false;
    const pos = this.game.viewCamera.position;
    for (let j = 0; j < this.mesh.count; j++) {
      if (this.stamps.getX(j) + this.stamps.getY(j) < now || this.stamps.getW(j) + .28 < now) continue;
      const i = j * 16, x = xyz[i + 12], z = xyz[i + 14];
      if (this.stamps.getZ(j) && this.edge[j] < 3 && this.stamps.getW(j) > now && this.edge[j] < swashFront(z,now)) {
        this.stamps.setW(j,now);
        this.stamps.needsUpdate = true;
      }
      live = true;
      if ((pos.x - x) ** 2 + (pos.z - z) ** 2 < 1900) visible = true;
    }
    this.mesh.visible = visible && !this.game.state.interior;
    if (!live) this.cursor = this.mesh.count = 0;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.material.dispose();
    this.mesh.geometry.dispose();
    this.mesh.dispose();
  }
}
