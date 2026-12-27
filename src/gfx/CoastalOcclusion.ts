import {
  DepthTexture, NearestFilter, RedFormat, ShaderMaterial, Vector2, Vector4, WebGLRenderTarget,
  type PerspectiveCamera, type WebGLRenderer,
} from 'three';
import type { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { FullScreenQuad, Pass } from 'three/examples/jsm/postprocessing/Pass.js';

const vertexShader = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0., 1.);
  }
`;
const common = `
  varying vec2 vUv;
  uniform sampler2D depthBuffer;
  uniform vec4 lens;
  uniform vec2 pixel;
  float rangeAt(vec2 uv) {
    return lens.w / (texture2D(depthBuffer, uv).x * 2. - 1. + lens.z);
  }
`;
const sample = common + `
  vec3 eyePoint(vec2 uv) {
    return vec3((uv * 2. - 1.) * lens.xy, -1.) * rangeAt(uv);
  }
  vec3 tangentAt(vec2 stepUV, vec3 p) {
    vec3 a = eyePoint(vUv + stepUV) - p, b = p - eyePoint(vUv - stepUV);
    return abs(a.z) < abs(b.z) ? a : b;
  }
  void main() {
    vec3 p = eyePoint(vUv);
    float dist = -p.z;
    if (dist > 92.) { gl_FragColor = vec4(0.); return; }
    vec3 px = tangentAt(vec2(pixel.x, 0.), p);
    vec3 py = tangentAt(vec2(0., pixel.y), p);
    vec3 normal = cross(px, py);
    normal *= inversesqrt(max(1e-17, dot(normal,normal)));
    // A bounded world-space radius for a seated portrait and a long city street.
    float radius = min(1.49, .199 + dist * .034);
    vec2 extent = radius * .5 / (dist * lens.xy);
    float noise = fract(52.982 * fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))));
    float angle = noise * 6.2831853;
    vec2 ray = vec2(cos(angle),sin(angle));
    float shade = 0.;
    for (int i=0; i<12; ++i) {
      float f = (float(i) + .46 + noise * .42) / 12.;
      vec2 uv = (floor((vUv + ray * extent * f) / pixel) + .5) * pixel;
      vec3 v = eyePoint(uv) - p;
      float r2 = dot(v, v);
      float fade = max(0., 1. - r2 / (radius * radius));
      float cosine = (dot(normal, v) - .001 - .00029 * dist) * inversesqrt(max(r2,1e-8));
      shade += fade * fade * max(0.,cosine - .085);
      ray = mat2(-.737369, .67549, -.67549, -.737369) * ray;
    }
    shade *= (1. - smoothstep(43.,92.,dist)) * .182;
    gl_FragColor = vec4(min(.679,shade),0.,0.,1.);
  }
`;
const resolve = common + `
  uniform sampler2D colour;
  uniform sampler2D occlusion;
  void main() {
    vec4 source = texture2D(colour, vUv);
    float dist = rangeAt(vUv);
    if (dist < 92.) {
      // Keep a character's dark outline off the background. Normalised offsets
      // avoid shimmer when switching DPR, resizing or using the photo lens.
      float sum = 0.;
      float count = 0.;
      float tolerance = .009 + dist * .008;
      for (int i=-1;i<=1;++i) for (int j=-1;j<=1;++j) {
        vec2 uv = vUv + vec2(float(i),float(j)) * pixel;
        float offset = (rangeAt(uv) - dist) / tolerance;
        float w = 1. / (1. + offset * offset + .21 * float(i*i + j*j));
        sum += texture2D(occlusion, uv).x * w;
        count += w;
      }
      float ao = sum / max(.001,count);
      source.rgb *= 1. - vec3(1.,.965,.89) * ao;
    }
    gl_FragColor = source;
  }
`;

/** Screen-space contact shading. Reuse the RenderPass depth instead of
 * submitting the city a second time for a normal buffer. High quality only. */
export class CoastalOcclusion extends Pass {
  private readonly buffer = new WebGLRenderTarget(1, 1, {
    depthBuffer: false, format: RedFormat, minFilter: NearestFilter, magFilter: NearestFilter,
  });
  private readonly lens = new Vector4();
  private readonly pixel = new Vector2();
  private readonly sample: ShaderMaterial;
  private readonly resolve: ShaderMaterial;
  private readonly quad: FullScreenQuad;

  constructor(private readonly camera: PerspectiveCamera, composer: EffectComposer) {
    super();
    for (const rt of [composer.readBuffer, composer.writeBuffer]) {
      rt.depthTexture = new DepthTexture(rt.width, rt.height);
    }
    const shader = (fragmentShader: string) => new ShaderMaterial({
      vertexShader, fragmentShader, depthTest: false, depthWrite: false, toneMapped: false,
      uniforms: {
        depthBuffer: { value: null }, colour: { value: null }, lens: { value: this.lens },
        pixel: { value: this.pixel }, occlusion: { value: this.buffer.texture },
      },
    });
    this.sample = shader(sample);
    this.resolve = shader(resolve);
    this.quad = new FullScreenQuad(this.sample);
  }

  override setSize(w: number, h: number): void {
    this.buffer.setSize(Math.max(1, Math.floor(w)), Math.max(1, Math.floor(h)));
  }

  override render(renderer: WebGLRenderer, write: WebGLRenderTarget, read: WebGLRenderTarget): void {
    const e = this.camera.projectionMatrix.elements;
    this.lens.set(1 / e[0], 1 / e[5], e[10], e[14]);
    this.pixel.set(1 / read.width, 1 / read.height);
    this.sample.uniforms.depthBuffer.value = this.resolve.uniforms.depthBuffer.value = read.depthTexture;
    this.resolve.uniforms.colour.value = read.texture;
    this.quad.material = this.sample;
    renderer.setRenderTarget(this.buffer);
    this.quad.render(renderer);
    this.quad.material = this.resolve;
    renderer.setRenderTarget(this.renderToScreen ? null : write);
    this.quad.render(renderer);
  }

  override dispose(): void {
    this.buffer.dispose();
    this.sample.dispose();
    this.resolve.dispose();
    this.quad.dispose();
  }
}
