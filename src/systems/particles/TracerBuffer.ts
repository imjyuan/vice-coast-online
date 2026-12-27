import {
  Color, DynamicDrawUsage, Float32BufferAttribute, InstancedBufferAttribute, InstancedBufferGeometry,
  Mesh, type Object3D, ShaderMaterial, Vector2, Vector3,
} from 'three';
import type { V3 } from '../../core/entities';

// Expand the two projected endpoints in pixels. A single mesh covers all
// shooters. Unlike GL lines, the core stays legible at distance and on HiDPI.
const vertexShader = /* glsl */ `
attribute vec3 trailStart;
attribute vec3 trailEnd;
attribute vec3 tint;
attribute vec2 style;
uniform vec2 viewport;
varying vec3 vPixel;
varying vec2 vSize;
varying vec3 vTint;

void main() {
  vec4 a = modelViewMatrix * vec4(trailStart, 1.);
  vec4 b = modelViewMatrix * vec4(trailEnd, 1.);
  // Clip in view space before division. Incoming shots can cross the camera.
  float nearZ = -projectionMatrix[3][2] / (projectionMatrix[2][2] - 1.) - .0001;
  if (a.z >= nearZ && b.z >= nearZ) {
    gl_Position = vec4(2., 2., 2., 1.);
    return;
  }
  if (a.z > nearZ) a = mix(a, b, (nearZ - a.z) / (b.z - a.z));
  if (b.z > nearZ) b = mix(b, a, (nearZ - b.z) / (a.z - b.z));
  a = projectionMatrix * a;
  b = projectionMatrix * b;
  vec2 delta = .5 * viewport * (b.xy / b.w - a.xy / a.w);
  float len = length(delta);
  // A broadside view can project a long shot across the entire display.
  // Trim just the tail in screen space, preserving perspective-correct depth.
  float cut = max(0., 1. - .44 * viewport.x / max(1., len));
  a = mix(a, b, cut * a.w / mix(b.w, a.w, cut));
  delta *= 1. - cut;
  len *= 1. - cut;
  vec2 dir = len > .001 ? delta / len : vec2(1., 0.);
  float radius = clamp(viewport.y / 780., .83, 2.4) * style.y;
  vec2 pad = vec2((position.x * 2. - 1.) * radius, position.y * radius);
  vec4 p = mix(a, b, position.x);
  p.xy += (dir * pad.x + vec2(-dir.y, dir.x) * pad.y) * 2. * p.w / viewport;
  gl_Position = p;
  // Keep offsets linear in screen space even with very different endpoint depths.
  vPixel = vec3((vec2(position.x * len, 0.) + pad) / radius, 1.) * p.w;
  vSize = vec2(len / radius, style.x);
  vTint = tint;
}`;

const fragmentShader = /* glsl */ `
varying vec3 vPixel;
varying vec2 vSize;
varying vec3 vTint;
void main() {
  vec2 p = vPixel.xy / vPixel.z;
  float u = clamp(p.x / max(vSize.x, .001), 0., 1.);
  float head = length(p - vec2(vSize.x, 0.));
  float d = length(vec2(p.x - clamp(p.x, 0., vSize.x), p.y));
  float r = d / mix(.5, 1., u);
  float core = 1. - smoothstep(.075, .255, r);
  float body = 1. - smoothstep(.32, .54, r);
  float point = 1. - smoothstep(.14, .59, head);
  float halo = exp(-4.3 * d * d);
  float strength = max(point, (.36 + .64 * sqrt(u)) * max(body, .34 * halo));
  float alpha = strength * vSize.y;
  if (alpha < .005) discard;
  // A darker thin rim separates the hot streak from pale sand and sky.
  vec3 rim = vTint.rgb * vec3(.53, .21, .11);
  vec3 colour = mix(rim, vTint.rgb * 3.1 + vec3(1., .65, .22), core);
  colour += vec3(4., 2.4, 1.05) * point;
  gl_FragColor = vec4(colour, alpha);
  #include <colorspace_fragment>
}`;

function attribute(n: number, width: number): InstancedBufferAttribute {
  return new InstancedBufferAttribute(new Float32Array(n * width), width).setUsage(DynamicDrawUsage);
}

/** A weapon may have been swapped, holstered or despawned in the same tick.
 * In that case keep the simulation origin supplied by the caller. */
export function resolveMuzzle(anchor: Object3D | undefined, out: Vector3): void {
  if (!anchor) return;
  for (let node: Object3D | null = anchor; node; node = node.parent) {
    if (!node.visible) return;
    if (node.type === 'Scene') {
      anchor.getWorldPosition(out);
      return;
    }
  }
}

class Trail {
  readonly from = new Vector3();
  readonly to = new Vector3();
  readonly tint = new Color();
  anchor?: Object3D;
  age = 0;
  life = 0;
  width = 0;
}

/** A short travelling streak, independent of hitscan damage. Resolve a pose
 * marker exactly once, after animation, so the trail never follows the hand. */
export class TracerBuffer {
  readonly mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private readonly pool: Trail[];
  private readonly start: InstancedBufferAttribute;
  private readonly end: InstancedBufferAttribute;
  private readonly tint: InstancedBufferAttribute;
  private readonly style: InstancedBufferAttribute;
  private readonly viewport = new Vector2(1280, 720);
  private readonly point = new Vector3();
  private count = 0;
  private recycle = 0;

  constructor(readonly capacity: number, private readonly defaultLife: number) {
    const geo = new InstancedBufferGeometry();
    geo.setAttribute('position', new Float32BufferAttribute([0,-1,0, 1,-1,0, 1,1,0, 0,1,0], 3));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    geo.setAttribute('trailStart', this.start = attribute(capacity, 3));
    geo.setAttribute('trailEnd', this.end = attribute(capacity, 3));
    geo.setAttribute('tint', this.tint = attribute(capacity, 3));
    geo.setAttribute('style', this.style = attribute(capacity, 2));
    geo.instanceCount = 0;
    this.pool = Array.from({ length: capacity }, () => new Trail());
    this.mesh = new Mesh(geo, new ShaderMaterial({
      uniforms: { viewport: { value: this.viewport } }, vertexShader, fragmentShader,
      transparent: true, depthTest: true, depthWrite: false, toneMapped: false,
    }));
    this.mesh.name = 'Shot trails';
    this.mesh.visible = false;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 11;
  }

  get activeCount(): number { return this.count; }

  add(from: V3, to: V3, color: number, scale = 1, anchor?: Object3D): void {
    const i = this.count < this.capacity ? this.count++ : this.recycle++ % this.capacity;
    const shot = this.pool[i];
    shot.from.copy(from);
    shot.to.copy(to);
    shot.anchor = anchor;
    shot.tint.setHex(color);
    shot.age = -1;
    shot.life = this.defaultLife * Math.min(1, .54 + .46 * scale);
    shot.width = 7.3 * scale;
  }

  update(dt: number, width: number, height: number): void {
    if (!this.count) return;
    this.viewport.set(Math.max(1, width), Math.max(1, height));
    for (let i = 0; i < this.count;) {
      const shot = this.pool[i];
      if (shot.age < 0) {
        // Show a first frame even when a slow frame contains many fixed steps.
        resolveMuzzle(shot.anchor, shot.from);
        shot.anchor = undefined;
        shot.age = 0;
      } else {
        shot.age += dt;
      }
      const t = shot.age / shot.life;
      const distance = shot.from.distanceTo(shot.to);
      if (t >= 1 || distance < .015) {
        this.pool[i] = this.pool[--this.count];
        this.pool[this.count] = shot;
        continue;
      }
      const first = Math.min(.28, 1.18 / distance);
      const head = first + (1 - first) * Math.min(1, t / .62) ** 1.92;
      const tail = Math.max(0, (t - .17) / .83) ** 1.54;
      const p = this.point.lerpVectors(shot.from, shot.to, tail);
      this.start.setXYZ(i, p.x, p.y, p.z);
      p.lerpVectors(shot.from, shot.to, head);
      this.end.setXYZ(i, p.x, p.y, p.z);
      this.tint.setXYZ(i, shot.tint.r, shot.tint.g, shot.tint.b);
      this.style.setXY(i, 1 - t ** 2.7, shot.width);
      i++;
    }
    this.start.needsUpdate = this.end.needsUpdate = this.tint.needsUpdate = this.style.needsUpdate = true;
    this.mesh.geometry.instanceCount = this.count;
    this.mesh.visible = this.count > 0;
  }

  clear(): void {
    for (let i = 0; i < this.count; i++) this.pool[i].anchor = undefined;
    this.count = this.recycle = this.mesh.geometry.instanceCount = 0;
    this.mesh.visible = false;
  }

  dispose(): void {
    this.clear();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
