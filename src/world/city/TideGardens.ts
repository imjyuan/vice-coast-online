import type { Collider } from '@dimforge/rapier3d-compat';
import {
  AdditiveBlending, BufferGeometry, CircleGeometry, Color, DoubleSide, Float32BufferAttribute, Group,
  Mesh, MeshStandardMaterial, Points, ShaderMaterial, type Vector3,
} from 'three';
import { Config } from '../../core/Config';
import { fixture } from '../../gfx/Atelier';
import type { Physics } from '../../physics/Physics';
import type { StaticEntities } from './StaticEntities';
import type { SpecialAreaOptions } from './SpecialAreas';

export const FOUNTAIN = { x: 807, y: Config.world.lotSurfaceY, z: 50 };
export const LIGHT_SHOWS = ['珊瑚日落', '薄荷海浪', '紫藤星夜'] as const;
const colors = [0xff7059, 0x2be3c4, 0xb077ff];

/** The lawn is flush with the plaza. Leave room for the safehouse on the
 * southwest corner and uninterrupted walking axes to and around the villa. */
export function plantGarden({ props, batches, physics, entities }: SpecialAreaOptions): void {
  const { x: cx, z: cz, y } = FOUNTAIN;
  const lawns = [
    [783, 22], [783, 39], [783, 59],
    [806, 21], [806, 79],
    [832, 22], [832, 79],
  ];
  for (const [i, [x, z]] of lawns.entries()) {
    props.add('parterre', x, y, z);
    const mirror = i % 2 ? -1 : 1;
    for (const s of [-1, 1]) {
      const dx = x + s * 6.89, dz = z - s * 4.82;
      if (i === 1 && s < 0) props.add('palm', dx, y + .02, dz, 1.465, .894);
      else props.add(s * mirror > 0 ? 'flame' : 'lilac', dx, y + .027, dz, i * 2.39, .91 + .077 * (i % 4));
      props.add('hibiscus', x - s * 3.67, y + .032, z + s * 5.66, 0, .957);
      for (const k of [-1, 1]) {
        props.add('dune', dx + k * .87, y + .049, dz + k * s * .47, 1.7 * i + s * k, 1.04);
      }
    }
    if (i !== 1) {
      const s = z < 50 ? 1 : -1;
      props.add('palm', x + 1.82, y + .043, z - 3.632 * s, 2.65 * i, 1.08);
      props.add('palm', x + 4.64, y + .043, z + 1.394 * s, 1.14 * i, .831);
    }
  }
  const paving = batches.layer(cx, cz, 'flat');
  for (const sign of [-1, 1]) {
    const z = 50 + sign * 15.1;
    props.add('arbour', 831.7, y, z);
    for (const dx of [-4.4, 0, 4.4]) {
      for (const dz of [-1.95, 1.95]) {
        physics.addStaticCuboid({ x: 831.7 + dx, y: y + 1.635, z: z + dz },
          { x: .277, y: 1.635, z: .277 }, { entity: entities.building });
      }
    }
    physics.addStaticCuboid({ x: 831.7, y: y + 3.422, z }, { x: 5.247, y: .245, z: 2.435 }, {entity: entities.wood});
    for (const end of [-1, 1]) {
      props.add('bench', 831.7 + end * 2.19, y, z + 1.77 * sign, sign > 0 ? Math.PI : 0);
      props.add('planter', 831.7 + end * 2.19, y, z - 1.91 * sign);
      const dx = end * 8.75, dz = sign * 8.78;
      props.add('bench', cx + dx, y, cz + dz, Math.atan2(-dx,-dz));
      props.add('promenadeLamp', cx + dx + end * 1.61, y, cz + dz - sign * 1.23);
      props.add('palm', cx + dx, y, cz + dz + sign * 3.26, .5 + sign * end, .993);
      props.add('hibiscus', cx + dx + 2.4 * end, y, cz + dz + sign * 2.45, Math.atan2(end,sign));
    }
    props.add('promenadeLamp', 841.7, y, z);
    props.add('planter', 847.518, y, 50 + sign * 3.394);
    props.add('palm', 843.69, y, 50 + sign * 19.1, .6 - sign, .944);
    for (const [off, size, color] of [[2.626, .217, 0x789489], [2.969, .106, 0xc2804c]]) {
      const a = 50 + sign * off, b = cx + sign * off;
      for (const [start, end] of [[770, 796.72],[817.28,823.99],[846.9,850]]) {
        paving.addQuad(start, a - size, end, a + size, y + .011, color);
      }
      for (const [start, end] of [[28,39.73],[60.27,71.98]]) {
        paving.addQuad(b - size, start, b + size, end, y + .011, color);
      }
    }
  }
}

const uniforms = () => ({
  t: {value:0}, night: {value:0}, energy: {value:0}, tint: {value:new Color(colors[1])},
});
const glslOut = `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
`;

/** One point batch for all the droplets. Each follows a ballistic arc from one
 * of the twelve brass nozzles and fades out as it falls back into the basin. */
function spray(data: ReturnType<typeof uniforms>) {
  const vertices = [];
  for (let arm=0; arm<12; arm++) {
    for (let i=0; i<208; i++) vertices.push(arm * Math.PI / 6, i / 208, (i * .6180339 + arm * .223) % 1);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3));
  const m = new ShaderMaterial({
    uniforms: data, transparent: true, depthWrite: false, blending: AdditiveBlending,
    vertexShader: `
      uniform float t, energy;
      varying float lightness;
      void main() {
        float a = position.x;
        float f = fract(position.y + t * .72);
        float spread = (.007 + f * f * .16) * (position.z - .5);
        float wave = sin(t * 2.8 - a * 3. + f * 1.2);
        float height = .93 + .16 * wave + energy * (2.74 + 1.745 * wave);
        float r = 3.27 - f * (1.38 + energy * .33 * sin(t + a)) + spread;
        a += spread + f * energy * sin(t*.62 + a) * .13;
        float y = .589 - .154 * f + height * (4. * f * (1.-f)) + spread;
        vec4 p = modelViewMatrix * vec4(r * sin(a), y, r * cos(a), 1.);
        gl_Position = projectionMatrix * p;
        gl_PointSize = clamp((.46 + position.z) * 56. / max(.5, -p.z), 1.35, 17.);
        lightness = (.41 + position.z * .5) * smoothstep(0.,.035,f) * (1. - smoothstep(.965,1.,f));
      }
    `,
    fragmentShader: `
      uniform float energy, night;
      uniform vec3 tint;
      varying float lightness;
      void main() {
        float feather = 1. - smoothstep(.1,.5,length(gl_PointCoord - .5));
        vec3 c = mix(vec3(.32,.836,1.), tint * 1.8, .13 + .33 * night + .53 * energy);
        gl_FragColor = vec4(c, feather * lightness);
        ${glslOut}
      }
    `,
  });
  const points = new Points(geometry,m);
  points.frustumCulled = false;
  return points;
}

function pool(data: ReturnType<typeof uniforms>) {
  const surface = new Mesh(new CircleGeometry(3.643,72),new ShaderMaterial({
    uniforms:data,
    vertexShader:`
      varying vec2 xy;
      void main(){
        xy = position.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }
    `,
    fragmentShader:`
      uniform float t, energy, night;
      uniform vec3 tint;
      varying vec2 xy;
      void main() {
        float radius = length(xy);
        float a = atan(xy.y,xy.x);
        float glint = .5 + .5 * cos(23.*radius + 2.*t + sin(a * 12. - t)*2.4);
        float silk = .5 + .5 * sin(16.*xy.x + t + sin(16.*xy.y - t * .6));
        float glow = pow(.5+.5*cos(a*12.),10.) * (1.-smoothstep(0.,1.2,abs(radius - 3.26)));
        vec3 c = mix(vec3(.024,.394,.428),vec3(.208,.81,.695), glint*.41 + silk*.36);
        c = mix(c,tint * (.58 + glint*.41),.35*night + .49*energy);
        c += tint * glow * (.67 + 1.78*energy) + vec3(.14) * pow(glint,9.);
        gl_FragColor = vec4(c,1.);
        ${glslOut}
      }
    `,
  }));
  surface.rotation.x = -Math.PI/2;
  surface.position.y = .451;
  return surface;
}

export class TideGardens {
  readonly root = new Group();
  private readonly data = uniforms();
  private readonly streams = spray(this.data);
  private readonly water = pool(this.data);
  private readonly stone = new MeshStandardMaterial({vertexColors:true, roughness:.61, side:DoubleSide});
  private readonly colliders: Collider[];
  private start = -100;
  private show = 1;

  constructor(parent: Group, private readonly physics: Physics, entities: StaticEntities) {
    const {x,y,z} = FOUNTAIN;
    this.root.position.set(x,y,z);
    this.root.name = 'Tide Gardens · pearl fountain';
    parent.add(this.root);
    for (const part of ['TideFountain','CompassMosaic']) {
      const geo = fixture(part)?.geometry;
      if (!geo) continue;
      const obj = new Mesh(geo,this.stone);
      obj.castShadow = part === 'TideFountain';
      obj.receiveShadow = true;
      this.root.add(obj);
    }
    this.root.add(this.water,this.streams);
    this.colliders = [
      physics.addStaticCylinder({x,y:y+.307,z}, .307, 4.107, {entity:entities.building}),
      physics.addStaticCylinder({x,y:y+2.5,z}, 2.5, 1.578, {entity:entities.metalProp}),
    ];
  }

  play(index: number, seconds: number): void {
    this.show = index;
    this.start = seconds;
  }

  update(view: Vector3, t: number, night: number): void {
    const d = view.distanceToSquared(this.root.position);
    if (!(this.root.visible = d < 327 ** 2)) return;
    this.streams.visible = d < 105 ** 2;
    const elapsed = t - this.start;
    const intensity = Math.min(1, Math.max(0, Math.min(elapsed, 24 - elapsed) * .58));
    this.data.t.value = t;
    this.data.night.value = night;
    this.data.energy.value = intensity;
    const tint = this.data.tint.value.setHex(colors[this.show]);
    if (intensity) tint.offsetHSL(.075 * Math.sin(t * .77), 0, .04 * intensity);
    this.stone.emissive.copy(tint).multiplyScalar(night * .052 + intensity * .124);
  }

  dispose(): void {
    this.root.removeFromParent();
    for (const m of [this.water,this.streams]) { m.material.dispose(); m.geometry.dispose(); }
    this.stone.dispose();
    for (const collider of this.colliders) this.physics.removeCollider(collider);
  }
}
