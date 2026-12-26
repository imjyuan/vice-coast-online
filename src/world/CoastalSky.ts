import {
  BackSide, BoxGeometry, Color, DataTexture, LinearFilter, LinearMipmapLinearFilter, Mesh,
  RepeatWrapping, RGBAFormat, ShaderMaterial, Vector3,
} from 'three';
import { Random } from '../core/Random';

/** Periodic value noise. Precompute the octaves once instead of evaluating them per pixel. */
export function makeWeatherTexture(): DataTexture {
  const size = 256;
  const data = new Uint8Array(size * size * 4);
  const rng = Random.fromString('coastal-wind');
  const field = new Float32Array(size * size);
  const ease = (x: number) => x * x * (3 - 2 * x);
  let amplitude = 0.48;
  for (let grid = 8; grid <= 256; grid *= 2) {
    const lattice = Float32Array.from({ length: grid * grid }, () => rng.next());
    const at = (i: number, j: number) => lattice[(j % grid) * grid + (i % grid)];
    for (let y = 0; y < size; y++) {
      const v = y * grid / size, j = Math.floor(v), b = ease(v - j);
      for (let x = 0; x < size; x++) {
        const u = x * grid / size, i = Math.floor(u), a = ease(u - i);
        const lo = at(i, j) * (1 - a) + at(i + 1, j) * a;
        const hi = at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a;
        field[y * size + x] += (lo * (1 - b) + hi * b) * amplitude;
      }
    }
    amplitude *= 0.53;
  }
  for (let i = 0; i < field.length; i++) {
    const x = i % size, y = i - x;
    const slopeX = field[y + (x + 1) % size] - field[y + (x + size - 1) % size];
    const slopeY = field[(i + size) % field.length] - field[(i + field.length - size) % field.length];
    data[4 * i] = Math.min(255, field[i] * 255);
    data[4 * i + 1] = Math.min(255, Math.max(0, 128 + slopeX * 1000));
    data[4 * i + 2] = Math.min(255, Math.max(0, 128 + slopeY * 1000));
    data[4 * i + 3] = 255;
  }
  const texture = new DataTexture(data, size, size, RGBAFormat);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = texture.needsUpdate = true;
  return texture;
}

const vertexShader = /* glsl */ `
  varying vec3 vRay;
  void main() {
    vRay = position;
    vec4 clip = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.);
    gl_Position = clip.xyww;
  }
`;

const fragmentShader = /* glsl */ `
  uniform sampler2D uNoise;
  uniform vec3 uHorizon;
  uniform vec3 uLight;
  uniform float uElevation;
  uniform float uTime;
  varying vec3 vRay;

  float hash(vec3 p) {
    p = fract(p * vec3(.1031,.11369,.13787));
    p += dot(p, p.yzx + 19.19);
    return fract((p.x + p.y) * p.z);
  }
  void main() {
    vec3 ray = normalize(vRay);
    float h = max(0., ray.y);
    float day = smoothstep(.04, .36, uElevation);
    float night = 1. - smoothstep(-.21, -.025, uElevation);
    float dusk = 1. - day - night;
    vec3 top = vec3(.019,.19,.52) * day + vec3(.062,.047,.235) * dusk + vec3(.003,.006,.031) * night;
    vec3 mid = vec3(.14,.55,.94) * day + vec3(.53,.17,.39) * dusk + vec3(.014,.026,.093) * night;
    vec3 sky = mix(uHorizon, mid, smoothstep(0., .31, h));
    sky = mix(sky, top, smoothstep(.16, .72, h));
    float alignment = max(dot(ray, uLight), 0.);
    float moon = 1. - step(0., uElevation);
    float visible = smoothstep(0., .046, abs(uElevation));
    vec3 glow = mix(vec3(1.8,.60,.15), vec3(.19,.3,.62), moon);
    sky += glow * (pow(alignment, 14.) * .36 + pow(alignment, 210.) * .72) * visible;
    float disc = 1. - smoothstep(.017, .019, length(ray - uLight));
    sky += mix(vec3(5.,3.2,1.4), vec3(1.4,1.7,2.), moon) * disc * visible;

    if (night > .01) {
      vec3 cell = ray * 190.;
      float id = hash(floor(cell));
      float star = (1. - smoothstep(.025, .215, length(fract(cell) - .5))) * step(.962, id);
      sky += star * (.69 + .22 * sin(uTime * 1.5 + id * 391.)) * night * smoothstep(.03,.26,h);
    }

    // Sample a drifting cloud layer on a curved dome, fading to haze at grazing angles.
    vec2 uv = ray.xz * .125 / (.13 + h) + vec2(uTime * .0011, 0.);
    float cloud = .74 * texture2D(uNoise, uv).r
                + .26 * texture2D(uNoise, uv * 3.1 + vec2(.27, uTime * .00065)).r;
    float cover = smoothstep(.515,.661,cloud) * smoothstep(.018,.16,h);
    vec3 light = vec3(1.18,1.31,1.42) * day + vec3(1.38,.49,.31) * dusk + vec3(.05,.078,.15) * night;
    vec3 base = vec3(.55,.73,.93) * day + vec3(.40,.13,.27) * dusk + vec3(.018,.026,.06) * night;
    vec3 tint = mix(light, base, smoothstep(.56,.72,cloud));
    gl_FragColor = vec4(mix(sky, tint + .21 * sky, cover * .86), 1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export class CoastalSky extends Mesh<BoxGeometry, ShaderMaterial> {
  constructor(noise: DataTexture) {
    super(new BoxGeometry(), new ShaderMaterial({
      vertexShader, fragmentShader, depthWrite: false, side: BackSide,
      uniforms: {
        uNoise: { value: noise }, uHorizon: { value: new Color() }, uLight: { value: new Vector3() },
        uElevation: { value: 0 }, uTime: { value: 0 },
      },
    }));
    this.frustumCulled = false;
    this.name = 'sky';
    // Draw at far depth after solid geometry so hidden sky pixels are rejected.
    this.renderOrder = 10;
  }

  setWeather(horizon: Color, light: Vector3, elevation: number, seconds: number): void {
    const u = this.material.uniforms;
    u.uHorizon.value.copy(horizon);
    u.uLight.value.copy(light);
    u.uElevation.value = elevation;
    u.uTime.value = seconds;
  }
}
