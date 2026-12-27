import {
  AdditiveBlending,
  CanvasTexture,
  LinearFilter,
  NormalBlending,
  PointLight,
  type Scene,
  ShaderMaterial,
  Sprite,
  SpriteMaterial,
  type Texture,
} from 'three';
import type { V3 } from '../core/entities';

/**
 * Shared visual-effect building blocks: the particle sprite atlas, the point-sprite
 * shader, and the muzzle flash (sprite + one reusable point light).
 */

function makeCanvas(w: number, h: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas unavailable');
  return { canvas, ctx };
}

function softDisc(ctx: CanvasRenderingContext2D, x: number, y: number, size: number): void {
  const r = size / 2;
  const g = ctx.createRadialGradient(x + r, y + r, 0, x + r, y + r, r);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.85)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(x, y, size, size);
}

function toTexture(canvas: HTMLCanvasElement): Texture {
  const tex = new CanvasTexture(canvas);
  tex.minFilter = LinearFilter;
  tex.magFilter = LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

/** Two 64×64 tiles side by side: a soft radial disc (shape 0) and a hard square (shape 1). */
export function particleSpriteTexture(): Texture {
  const { canvas, ctx } = makeCanvas(128, 64);
  softDisc(ctx, 0, 0, 64);
  ctx.fillStyle = 'rgba(255,255,255,1)';
  ctx.fillRect(64 + 10, 10, 44, 44);
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.fillRect(64 + 14, 14, 36, 36);
  return toTexture(canvas);
}

/** A hot centre and small asymmetric rays. The surrounding transparent halo
 * lets the same spark read against the beach, neon interiors and night sky. */
export function flashTexture(): Texture {
  const { canvas, ctx } = makeCanvas(128, 128);
  const halo = ctx.createRadialGradient(64, 64, 3, 64, 64, 63);
  halo.addColorStop(0, '#ffffff');
  halo.addColorStop(.16, '#fffedaef');
  halo.addColorStop(.39, '#ffb24351');
  halo.addColorStop(.74, '#ff75190b');
  halo.addColorStop(1, '#ff610000');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, 128, 128);
  ctx.translate(64, 64);
  for (const r of [62, 44, 32, 57, 37, 54, 45]) {
    const ray = ctx.createLinearGradient(8, 0, r, 0);
    ray.addColorStop(0, '#ffffff');
    ray.addColorStop(.48, '#ffed8ad9');
    ray.addColorStop(1, '#ffad3200');
    ctx.fillStyle = ray;
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.lineTo(r, 0);
    ctx.lineTo(0, 8);
    ctx.fill();
    ctx.rotate(Math.PI * 2 / 7);
  }
  return toTexture(canvas);
}

const POINT_VERTEX = /* glsl */ `
attribute float size;
attribute float alpha;
attribute float shape;
attribute vec3 color;
uniform float uHeight;
varying vec4 vColor;
varying float vShape;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  // World-size points: pixels = size * (viewportHeight/2) / (tan(fov/2) * depth).
  gl_PointSize = size * uHeight * 0.5 * projectionMatrix[1][1] / max(0.05, -mv.z);
  vColor = vec4(color, alpha);
  vShape = shape;
}`;

const POINT_FRAGMENT = /* glsl */ `
uniform sampler2D uMap;
varying vec4 vColor;
varying float vShape;
void main() {
  vec2 uv = vec2((gl_PointCoord.x + min(1., vShape)) * 0.5, 1.0 - gl_PointCoord.y);
  float a = texture2D(uMap, uv).a;
  if (vShape > 1.5) {
    float r = length(gl_PointCoord - .5);
    a = smoothstep(.337, .425, r) * (1. - smoothstep(.425, .478, r));
  }
  a *= vColor.a;
  if (a < 0.004) discard;
  gl_FragColor = vec4(vColor.rgb, a);
  #include <colorspace_fragment>
}`;

/** Point-sprite material with per-particle size/color/alpha/shape attributes. */
export function particlePointMaterial(map: Texture, additive: boolean): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: { uMap: { value: map }, uHeight: { value: 1080 } },
    vertexShader: POINT_VERTEX,
    fragmentShader: POINT_FRAGMENT,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: additive ? AdditiveBlending : NormalBlending,
  });
}

export interface MuzzleFlashOptions {
  /** Seconds the flash stays lit. */
  duration: number;
  lightIntensity: number;
  lightDistance: number;
  spriteSize: number;
}

/** Simultaneous shooters have independent sprites but share a single light.
 * Constant light count avoids recompiling every material during a firefight. */
export class MuzzleFlash {
  private readonly texture = flashTexture();
  private readonly sprites: { sprite: Sprite; age: number; size: number }[] = [];
  private readonly light: PointLight;
  private next = 0;
  private age = Infinity;

  constructor(scene: Scene, private readonly opts: MuzzleFlashOptions) {
    for (let i = 0; i < 8; i++) {
      const material = new SpriteMaterial({
        map: this.texture, color: 0xffce72, transparent: true,
        depthWrite: false, depthTest: true, toneMapped: false,
      });
      material.color.multiplyScalar(3.15);
      const sprite = new Sprite(material);
      sprite.visible = false;
      sprite.renderOrder = 12;
      scene.add(sprite);
      this.sprites.push({ sprite, age: Infinity, size: 0 });
    }
    this.light = new PointLight(0xffbd63, 0, opts.lightDistance, 2);
    this.light.castShadow = false;
    scene.add(this.light);
  }

  flash(position: V3, direction: V3, scale = 1): void {
    const slot = this.sprites[this.next++ % this.sprites.length];
    const { sprite } = slot;
    sprite.position.copy(position).addScaledVector(direction, .044 * scale);
    sprite.material.rotation = Math.random() * Math.PI * 2;
    sprite.material.opacity = 1;
    slot.size = this.opts.spriteSize * (.87 + Math.random() * .28) * scale;
    sprite.scale.setScalar(slot.size);
    sprite.visible = true;
    slot.age = this.age = 0;
    this.light.position.copy(sprite.position);
    this.light.intensity = this.opts.lightIntensity;
  }

  update(dt: number): void {
    if (!this.active) return;
    this.age += dt;
    this.light.intensity = this.opts.lightIntensity * Math.max(0, 1 - this.age / this.opts.duration) ** 2;
    for (const slot of this.sprites) {
      if (!slot.sprite.visible) continue;
      slot.age += dt;
      const k = Math.max(0, 1 - slot.age / this.opts.duration);
      slot.sprite.visible = k > 0;
      slot.sprite.material.opacity = k;
      slot.sprite.scale.setScalar(slot.size * (.36 + .64 * k));
    }
  }

  get active(): boolean { return this.age < this.opts.duration; }

  dispose(scene: Scene): void {
    for (const { sprite } of this.sprites) {
      scene.remove(sprite);
      sprite.material.dispose();
    }
    this.texture.dispose();
    scene.remove(this.light);
    this.light.dispose();
  }
}
