import { Color, type MeshStandardMaterial, Matrix4, type DataTexture, Vector2, DoubleSide, Group, Mesh, PlaneGeometry, ShaderMaterial, UniformsLib, UniformsUtils, Vector3 } from 'three';
import { SeaMirror } from './SeaMirror';
import { Config } from '../core/Config';
import type { V3 } from '../core/entities';
import type { Events } from '../core/Events';
import type { Rect } from '../data/districts';
import { Groups, type Physics } from '../physics/Physics';
import { waveProfile } from './city/Shore';
import { isOnLand } from './city/Ground';
import type { StaticEntities } from './city/StaticEntities';

const W = Config.world;

/** Swamp pools in Grassrivers (shallow, murky). */
export const SWAMP_POOLS: Rect[] = [
  { x0: -990, z0: -820, x1: -880, z1: -690 },
  { x0: -980, z0: -540, x1: -840, z1: -420 },
  { x0: -990, z0: -120, x1: -920, z1: 40 },
  { x0: -880, z0: -60, x1: -815, z1: 120 },
  { x0: -985, z0: 380, x1: -860, z1: 520 },
  { x0: -960, z0: 640, x1: -830, z1: 840 },
];

/** Sensor volumes covering every water region (world-space rects). */
const WATER_VOLUMES: Rect[] = [
  { x0: 350, z0: -1300, x1: 500, z1: 1300 },
  { x0: 500, z0: 650, x1: 1300, z1: 1300 },
  { x0: 500, z0: -1300, x1: 1300, z1: -650 },
  { x0: 940, z0: -650, x1: 1300, z1: 650 },
  { x0: -1300, z0: -1300, x1: 350, z1: -900 },
  { x0: -1300, z0: 900, x1: 350, z1: 1300 },
  { x0: -1300, z0: -1300, x1: -1000, z1: 1300 },
];

const vertexShader = /* glsl */ `
  #include <fog_pars_vertex>
  uniform mat4 uSeaProjection;
  varying vec4 vSeaUv;
  varying vec3 vWorldPos;
  void main() {
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    vWorldPos = worldPosition.xyz;
    vSeaUv = uSeaProjection * vec4(position, 1.);
    vec4 mvPosition = viewMatrix * worldPosition;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;

const fragmentShader = /* glsl */ `
  #include <fog_pars_fragment>
  uniform float uTime;
  uniform vec3 uDeep;
  uniform vec3 uShallow;
  uniform vec3 uSky;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform float uOpacity;
  varying vec3 vWorldPos;

  uniform sampler2D uNoise;
  uniform sampler2D uSeaImage;
  uniform float uSeaMix;
  varying vec4 vSeaUv;
  uniform float uNight;
  uniform float uBeach;
  uniform float uCoast;
  uniform vec2 uEnds;
  ${waveProfile}

  void main() {
    vec2 p = vWorldPos.xz;
    vec3 viewDir = normalize(cameraPosition - vWorldPos);
    float line = uCoast + duneOffset(p.y);
    float dx = max(p.x - line, 0.);
    float beach = uBeach * step(line - .03, p.x) * smoothstep(uEnds.x - 3., uEnds.x + 2., p.y)
                  * (1. - smoothstep(uEnds.y - 2., uEnds.y + 3., p.y));
    float shallow = beach * exp(-dx * .042);
    float time = uTime * .021;
    vec3 swell = texture2D(uNoise, p * vec2(.014,.009) + vec2(time, time * .17)).rgb;
    vec3 ripple = texture2D(uNoise, p.yx * vec2(.045,.063) + vec2(-time, time * 1.25)).rbg;
    float wave = .7 * swell.r + .3 * ripple.r;
    vec2 slope = (swell.gb - .5) * .53 + (ripple.gb - .5) * .39;
    // A pixel looking along the sea can cover several metres. Remove
    // short ripples before they alias into hard horizontal horizon stripes.
    float footprint = length(fwidth(p));
    float detail = 1. - smoothstep(.58, 4.5, footprint);
    slope.x += detail * .055 * sin(p.x * .93 + p.y * .14 + uTime * 1.5);
    slope *= .324 + .676 * detail;
    vec3 n = normalize(vec3(slope.x, 1., slope.y));
    float facing = clamp(dot(n, viewDir), 0., 1.);
    float fresnel = .035 + .68 * pow(1. - facing, 4.);
    float light = 1. - .86 * uNight;
    vec3 base = mix(uDeep, uShallow, .16 + .42 * wave);
    vec3 lagoon = mix(vec3(.018,.52,.54), vec3(.25,.82,.64), wave);
    base = mix(base, lagoon, shallow * .92) * light;
    vec3 reflected = reflect(-viewDir, n);
    vec3 sky = mix(uSky, vec3(.06,.32,.62) * light, smoothstep(0.,.52,reflected.y));
    vec3 color = mix(base, sky, fresnel);
    if (uSeaMix > 0. && vSeaUv.w > .01) {
      vec2 uv = vSeaUv.xy / vSeaUv.w;
      float edge = min(min(uv.x, uv.y), min(1. - uv.x, 1. - uv.y));
      float mask = uSeaMix * smoothstep(.004, .066, edge);
      vec2 ripples = slope.xy * vec2(.045,.139) + .0024 * (ripple.gb - .5);
      vec3 mirror = texture2D(uSeaImage, uv + ripples).rgb;
      vec3 ghost = texture2D(uSeaImage, uv + ripples * .47).rgb;
      vec3 image = mix(mirror, ghost, .276);
      float reflectedLight = clamp(dot(image, vec3(.217,.719,.064)), .0, 1.);
      float strength = .114 + .529 * pow(1. - facing, 1.74) + .35 * uNight * reflectedLight;
      // Boost narrow pin lights from the pier and retain the shallow turquoise band.
      color = mix(color, image * vec3(.851,.966,1.034), mask * strength * (1. - .36 * shallow));
      color += mask * uNight * max(image - .25, vec3(0.)) * .376;
    }
    // Broken lines of surf roll towards the sand, including little pockets between crests.
    if (shallow > .05) {
      float phase = dx * .863 + 1.514 * uTime + .148 * p.y + .52 * sin(p.y * .343)
        + smoothstep(.0, 7., dx) * (duneOffset(p.y) * .69 + (swell.r - .5) * 3.6);
      float foam = smoothstep(.68,1.,sin(phase)) * exp(-dx * .097);
      float swash = 1. - smoothstep(.051,1.13 + 1.413 * wave,dx);
      float froth = texture2D(uNoise, p * .179 + vec2(time * .7, -.3 * time)).g;
      float lace = smoothstep(.27,.712,.47 * ripple.r + .53 * froth + .265 * sin(phase));
      color = mix(color, vec3(.86,1.,.99) * (.16 + .84 * light),
        clamp((foam * .76 * detail + .62 * swash) * (.209 + .791 * lace) * (.765 + .235 * froth) * beach,0.,1.));
    }
    float highlight = max(0., dot(n, normalize(viewDir + uSunDir)));
    color += uSunColor * (2.3 * pow(highlight, 245.) + .22 * pow(highlight, 38.));
    gl_FragColor = vec4(color, uOpacity);
    #include <fog_fragment>
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/**
 * Ocean/bay/swamp water: animated shader planes, sensor trigger volumes that emit
 * `water:entered` / `water:exited` for registered entities, and `isInWater(pos)`.
 */
export class Water {
  readonly group = new Group();
  readonly reflection: SeaMirror;
  private readonly ocean: ShaderMaterial;
  private readonly swamp: ShaderMaterial;
  private readonly materials: ShaderMaterial[];

  constructor(
    physics: Physics,
    private readonly events: Events,
    entities: StaticEntities,
    parent: Group,
    noise: DataTexture,
  ) {
    this.group.name = 'water';
    this.ocean = this.makeMaterial(new Color(0x09426b), new Color(0x1da8c4), 0.93);
    this.swamp = this.makeMaterial(new Color(0x2f4a2a), new Color(0x5a7a3a), 0.9);
    this.materials = [this.ocean, this.swamp];
    this.ocean.uniforms.uBeach.value = 1;
    for (const material of this.materials) {
      material.uniforms.uNoise = { value: noise };
      material.forceSinglePass = true;
    }

    const size = W.size * 2.6;
    const oceanMesh = new Mesh(new PlaneGeometry(size, size, 1, 1), this.ocean);
    oceanMesh.rotation.x = -Math.PI / 2;
    oceanMesh.position.y = W.waterLevel;
    oceanMesh.name = 'ocean';
    // This transparent sheet spans the whole world. Its centre may be behind
    // the eye. Sort it before glass, ripples and foam even looking offshore.
    this.group.renderOrder = -4;
    oceanMesh.renderOrder = -4;
    oceanMesh.matrixAutoUpdate = false;
    oceanMesh.updateMatrix();
    this.group.add(oceanMesh);
    this.reflection = new SeaMirror(oceanMesh, this.group);

    for (const pool of SWAMP_POOLS) {
      const mesh = new Mesh(new PlaneGeometry(pool.x1 - pool.x0, pool.z1 - pool.z0, 1, 1), this.swamp);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set((pool.x0 + pool.x1) / 2, 0.06, (pool.z0 + pool.z1) / 2);
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      this.group.add(mesh);
    }
    parent.add(this.group);

    for (const r of [...WATER_VOLUMES, ...SWAMP_POOLS]) {
      const isPool = SWAMP_POOLS.includes(r);
      physics.addStaticCuboid(
        { x: (r.x0 + r.x1) / 2, y: isPool ? -0.3 : -1.5, z: (r.z0 + r.z1) / 2 },
        { x: (r.x1 - r.x0) / 2, y: isPool ? 0.7 : 2.2, z: (r.z1 - r.z0) / 2 },
        { entity: entities.water, groups: Groups.TRIGGER, sensor: true },
      );
    }
    this.events.on('physics:contactStarted', (e) => {
      if (e.a === entities.water && e.b) this.events.emit('water:entered', { entity: e.b });
      else if (e.b === entities.water && e.a) this.events.emit('water:entered', { entity: e.a });
    });
    this.events.on('physics:contactEnded', (e) => {
      if (e.a === entities.water && e.b) this.events.emit('water:exited', { entity: e.b });
      else if (e.b === entities.water && e.a) this.events.emit('water:exited', { entity: e.a });
    });
  }

  private makeMaterial(deep: Color, shallow: Color, opacity: number): ShaderMaterial {
    return new ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: UniformsUtils.merge([
        UniformsLib.fog,
        {
          uTime: { value: 0 },
          uSeaMix: { value: 0 },
          uSeaImage: { value: null },
          uSeaProjection: { value: new Matrix4() },
          uDeep: { value: deep },
          uShallow: { value: shallow },
          uSky: { value: new Color(0.6, 0.7, 0.9) },
          uSunDir: { value: new Vector3(0, 1, 0) },
          uSunColor: { value: new Color(1, 0.9, 0.7) },
          uOpacity: { value: opacity },
          uBeach: { value: 0 },
          uNight: { value: 0 },
          uCoast: { value: W.island.x1 },
          uEnds: { value: new Vector2(W.island.z0, W.island.z1) },
        },
      ]),
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      fog: true,
    });
  }

  /** Match the leading edge of the breaker to the wet sand. The material
   * retains diffuse and shadow lighting and the leading foam travels back
   * with the water instead of leaving a permanent white line at the shore. */
  coatSand(sand: MeshStandardMaterial): void {
    const sea = this.ocean.uniforms;
    sand.onBeforeCompile = shader => {
      for (const key of ['uTime', 'uNoise', 'uCoast', 'uNight']) shader.uniforms[key] = sea[key];
      shader.vertexShader = 'varying vec2 sandPoint;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
        #include <begin_vertex>
        sandPoint = (modelMatrix * vec4(position, 1.)).xz;
      `);
      shader.fragmentShader = `
        varying vec2 sandPoint;
        uniform float uTime, uCoast, uNight;
        uniform sampler2D uNoise;
        ${waveProfile}
      ` + shader.fragmentShader.replace('#include <color_fragment>', `
        #include <color_fragment>
        float tide = 0.;
        if (sandPoint.x > uCoast - 7.) {
          float dist = uCoast + duneOffset(sandPoint.y) - sandPoint.x;
          vec3 grain = texture2D(uNoise, sandPoint.yx * .213 + vec2(.0, -.052) * uTime).rgb;
          vec3 lace = texture2D(uNoise, sandPoint * .431 + vec2(.08, .019) * uTime).rgb;
          float front = swashFront(sandPoint.y, uTime) + (grain.r - .5) * .72;
          float edge = dist - max(.08,front);
          tide = 1. - smoothstep(-.06,.146,edge + .121 * (grain.g - .5));
          float shine = 1. - smoothstep(0.,2.98 + .53 * grain.r,dist);
          float bubbles = smoothstep(.313,.69,.51 * grain.g + .39 * lace.b + .18 * grain.r);
          float foam = max(1. - smoothstep(.07,.54,abs(edge + .165)),
            .525 * (1. - smoothstep(.035,.53,dist)));
          diffuseColor.rgb *= 1. - shine * .167;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.154,.427,.379), tide * shine * .736);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.926,1.,.967), tide * (.16 + .84 * bubbles) * (.26 + .74 * foam));
        }
      `).replace('#include <roughnessmap_fragment>', `
        #include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, .328, tide);
      `);
    };
  }

  /** Water surface Y at (x, z), or null if on dry land. */
  waterLevelAt(x: number, z: number): number | null {
    for (const p of SWAMP_POOLS) if (x >= p.x0 && x <= p.x1 && z >= p.z0 && z <= p.z1) return 0.06;
    if (!isOnLand(x, z)) return W.waterLevel;
    return null;
  }

  /** True for any point below the water surface that is not on land (or inside a swamp pool). */
  isInWater(pos: V3): boolean {
    if (pos.y > W.waterLevel + 0.5) return false;
    if (!isOnLand(pos.x, pos.z)) return true;
    for (const p of SWAMP_POOLS) if (pos.x >= p.x0 && pos.x <= p.x1 && pos.z >= p.z0 && pos.z <= p.z1) return true;
    return false;
  }

  update(time: number, skyColor: Color, sunDir: Vector3, sunColor: Color, night01: number): void {
    for (const m of this.materials) {
      const u = m.uniforms;
      u.uTime.value = time;
      u.uNight.value = night01;
      (u.uSky.value as Color).copy(skyColor).multiplyScalar(1 - 0.6 * night01);
      (u.uSunDir.value as Vector3).copy(sunDir);
      (u.uSunColor.value as Color).copy(sunColor).multiplyScalar(1 - 0.7 * night01);
    }
  }

  dispose(): void {
    this.reflection.dispose();
    this.group.parent?.remove(this.group);
    this.group.traverse((o) => {
      const m = o as Mesh;
      if (m.isMesh) m.geometry.dispose();
    });
    for (const m of this.materials) m.dispose();
  }
}
