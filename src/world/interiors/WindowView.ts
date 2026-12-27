import {
  BackSide, BoxGeometry, LinearFilter, Mesh, ShaderMaterial, SRGBColorSpace, TextureLoader, type Texture,
} from 'three';
import { assetUrl } from '../../gfx/assetUrl';
import type { Place } from '../Places';
import type { RoomArt } from './RoomArt';

export type Outlook = 'boardwalk' | 'gulf' | 'wharf' | 'regatta' | 'jetty' | 'pearl' | 'boulevard' | 'city';

/** Sample the neighbourhood the door actually belongs to. */
export function outlook(p: Place): Outlook {
  const { x, z } = p.door;
  if (p.venue === 'pier') return 'boardwalk';
  if (p.source === 'bay' || x < 610) return 'gulf';
  if (p.venue === 'marina' || (z > 223 && x > 756)) return 'wharf';
  if (p.venue === 'rescue') return Math.abs(z) < 103 ? 'jetty' : 'regatta';
  if (x > 715 && z > -25 && z < 137) return 'pearl';
  if (x > 765) return p.venue === 'hotel' ? (z < -110 ? 'regatta' : 'jetty') : 'boulevard';
  return 'city';
}

// A visit owns its texture. The decoded image and GPU allocation can both be
// reclaimed at checkout. No images are requested for rooms never rendered.
const loader = new TextureLoader();

export function windowView(a: RoomArt, p: Place, x: number, z: number, width: number, side: number): void {
  const scene = outlook(p);
  let image: Texture | undefined;
  const wet = scene === 'boardwalk' || scene === 'jetty' || scene === 'regatta' || scene === 'gulf';
  const uniforms = {
    panorama: { value: null as Texture | null },
    side: { value: side },
    elevation: { value: 1 },
    seconds: { value: 0 },
    wet: { value: Number(wet) },
    offset: { value: ((p.seed % 43) - 21) * .0066 },
    loaded: { value: 0 },
  };
  const surface = a.own(new ShaderMaterial({
    side: BackSide, uniforms,
    vertexShader: `
      varying vec3 ray;
      varying vec3 local;
      void main() {
        local = position;
        vec4 at = modelMatrix * vec4(position, 1.);
        ray = at.xyz - cameraPosition;
        gl_Position = projectionMatrix * viewMatrix * at;
      }`,
    fragmentShader: `
      uniform sampler2D panorama;
      uniform float side, elevation, seconds, offset, wet, loaded;
      varying vec3 ray;
      varying vec3 local;
      const float PI = 3.14159265;
      vec3 sampleView(vec2 uv, float layer) {
        vec3 color = texture2D(panorama, vec2(uv.x, (uv.y + layer) / 3.)).rgb;
        // The capture already went through filmic compression. Recover some
        // highlight range before the game's output pass applies it again.
        return color / (1.32 - color * .88);
      }
      void main() {
        vec3 dir = normalize(ray);
        // Finite depth offsets against the frame as the player walks past.
        vec3 eye = local - ray;
        dir = normalize(dir + vec3(0., eye.y + .64, eye.z) * .015);
        float yaw = atan(side * dir.z, max(.001, side * dir.x)) + offset;
        float pitch = asin(clamp(dir.y, -.99999, .99999));
        vec2 uv = vec2(.5 + yaw / PI, .5 + pitch / PI + .1 * sin(2. * pitch));
        // Small wave shimmer below the horizon, confined to open water.
        float sea = wet * smoothstep(.006, .035, -pitch) * (1. - smoothstep(.06,.121,-pitch))
          * (1. - smoothstep(.33, .59, abs(yaw)));
        uv.y += .00084 * sea * sin(uv.x * 141. + uv.y * 512. + seconds * 2.3);
        uv = clamp(uv, .001, .999);
        float day = smoothstep(.059, .37, elevation);
        float night = 1. - smoothstep(-.21, .057, elevation);
        vec3 view = mix(vec3(.025, .047, .108), vec3(.53, .81, .92), smoothstep(-.17, .29, elevation));
        if (loaded > 0.) {
          vec3 albedo = sampleView(uv, 1.) * (1. - day - night);
          albedo += sampleView(uv, 2.) * day;
          albedo += sampleView(uv, 0.) * night;
          view = mix(view, albedo, loaded);
        }
        gl_FragColor = vec4(view, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  // The back faces close off the aperture even when pressed against the sill.
  const sky = new Mesh(a.own(new BoxGeometry(4.6, 12, width + 11)), surface);
  sky.position.set(x + side * 2.64, 2.3, z);
  sky.name = 'Window • ' + scene;
  sky.onBeforeRender = () => {
    if (!image) {
      image = a.own(loader.load(assetUrl('./models/atelier/view-' + scene + '.webp')));
      image.generateMipmaps = false;
      image.minFilter = LinearFilter;
      image.colorSpace = SRGBColorSpace;
    }
    const { time, world } = a.ctx.game;
    uniforms.seconds.value = time.elapsed;
    uniforms.elevation.value = world.dayNight.sunElevation;
    if (image.image) {
      uniforms.panorama.value = image;
      uniforms.loaded.value = Math.min(1, uniforms.loaded.value + time.realDt * 8);
    }
  };
  a.group.add(sky);
  // The actual sill garden and terrace rails move against the distant view.
  const [, accent, trim, , metal] = a.palette;
  const ledge = x + 1.97 * side;
  a.wall(x + side, -.11, z, 2.15, .22, width + 2, trim);
  a.wall(ledge, .21, z, .24, .42, width + 2, accent);
  a.wall(ledge, 1.07, z, .117, .098, width + 2, metal);
  for (let i = -7; i <= 7; i++) {
    a.wall(ledge, .73, z + i * (width + 1.9) / 14, .045, .66, .045, trim);
  }
  const half = width / 2;
  for (const s of [-1, 1]) {
    const pot = (s === 1) === !!(p.seed & 4) ? 'PatioPalm' : 'PalmPot';
    const plant = a.prop(pot, x + 1.37 * side, z + s * (half - .22), .7 * s, 0, width > 5 ? 1.08 : .81, false);
    if (plant) plant.castShadow = false;
  }
  if (p.venue === 'florist' || !wet && p.seed % 3 === 0) {
    a.wall(x + .751 * side, .676, z, .726, .45, width - .34, trim);
    const flowers = a.prop('HibiscusBorder', x + .751 * side, z, side * Math.PI * .5, .788, (width - .54) / 5.6, false);
    if (flowers) flowers.castShadow = false;
  }
}
