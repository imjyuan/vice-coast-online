import {
  BufferGeometry, Float32BufferAttribute, Mesh, ShaderMaterial, SRGBColorSpace, Texture, TextureLoader,
} from 'three';
import { assetUrl } from '../../gfx/assetUrl';
import { along, type Place } from '../Places';
import order from './doorIndex.json';

/** The street and interiors use separate physics spaces. Bake one small entrance
 * view per address, projected behind its frame, without simulating empty rooms. */
export class Thresholds {
  readonly mesh: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly map: Texture;
  private readonly night = { value: 0 };

  constructor(places: readonly Place[]) {
    const cols = Math.ceil(Math.sqrt(order.length));
    const rows = Math.ceil(order.length / cols);
    const xyz: number[] = [], tex: number[] = [], tangent: number[] = [], index: number[] = [];
    for (const p of places) {
      if (!p.interiorId) continue;
      const i = order.indexOf(p.interiorId);
      if (i < 0) continue;
      const scale = p.venue === 'watch' ? .78 : 1;
      const hut = p.venue === 'rescue';
      const front = hut ? 1.425 : .065 + .307 * scale;
      const half = hut ? 1.314 : 1.181 * scale;
      for (const [u, v] of [[0,0],[1,0],[1,1],[1,1],[0,1],[0,0]]) {
        const point = along(p, (2 * u - 1) * half, front - p.setback,
          hut ? 2.26 + 1.208 * v : (.07 + 2.409 * v) * scale);
        xyz.push(point.x, point.y, point.z);
        tex.push(u, v);
        tangent.push(Math.cos(p.doorHeading), -Math.sin(p.doorHeading));
        index.push(i % cols, Math.floor(i / cols));
      }
    }
    const geo = new BufferGeometry();
    geo.setAttribute('position', new Float32BufferAttribute(xyz, 3));
    geo.setAttribute('uv', new Float32BufferAttribute(tex, 2));
    geo.setAttribute('rightAxis', new Float32BufferAttribute(tangent, 2));
    geo.setAttribute('tile', new Float32BufferAttribute(index, 2));
    this.map = new TextureLoader().load(assetUrl('./models/atelier/windows.webp'), () => {
      this.mesh.visible = true;
    });
    this.map.colorSpace = SRGBColorSpace;
    const mat = new ShaderMaterial({
      uniforms: { atlas: { value: this.map }, night: this.night, grid: { value: [cols, rows] } },
      vertexShader: `
        attribute vec2 tile;
        attribute vec2 rightAxis;
        varying vec2 room;
        varying vec2 panel;
        varying vec3 eye;
        void main() {
          vec4 world = modelMatrix * vec4(position, 1.);
          vec3 offset = cameraPosition - world.xyz;
          eye = vec3(dot(offset.xz,rightAxis),offset.y,dot(offset.xz,vec2(-rightAxis.y,rightAxis.x)));
          room = tile;
          panel = uv;
          gl_Position = projectionMatrix * viewMatrix * world;
        }
      `,
      fragmentShader: `
        uniform sampler2D atlas;
        uniform vec2 grid;
        uniform float night;
        varying vec2 room;
        varying vec2 panel;
        varying vec3 eye;
        void main() {
          vec2 ray = clamp(eye.xy / max(.2,eye.z),vec2(-1.8),vec2(1.8));
          vec2 st = .5 + (panel-.5)*vec2(.39,.55) - ray*vec2(.255,.276);
          st.y += .064;
          vec2 texel = (room + clamp(vec2(st.x, 1.-st.y),.035,.965)) / grid;
          vec3 light = texture2D(atlas,vec2(texel.x,1.-texel.y)).rgb;
          vec2 rim = smoothstep(vec2(.0),vec2(.14),min(panel,1.-panel));
          float fresnel = 1.0 - clamp(eye.z / max(.01,length(eye)),0.,1.);
          vec3 tint = mix(vec3(.72,.805,.89),vec3(.696,.55,.44),night);
          vec3 pane = light*tint*(.56+.44*rim.x*rim.y);
          pane = mix(pane,vec3(.094,.233,.288)*(1.-.75*night),smoothstep(.11,.95,fresnel));
          pane += vec3(.013,.024,.029) * (1.-.93*night);
          pane *= 1.-smoothstep(73.,140.,length(eye));
          gl_FragColor = vec4(pane,1.);
          #include <colorspace_fragment>
        }
      `,
    });
    this.mesh = new Mesh(geo, mat);
    this.mesh.name = 'Window into each address';
    this.mesh.visible = false;
  }

  update(night: number) { this.night.value = night; }
  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.map.dispose();
  }
}
