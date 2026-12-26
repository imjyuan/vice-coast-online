import {
  AdditiveBlending,
  BufferGeometry,
  Float32BufferAttribute,
  InstancedMesh,
  Matrix4,
  ShaderMaterial,
} from 'three';
import { Config } from '../../core/Config';

const W = Config.world;
const ARM = 1.7;
const BULB_Y = 6.72;
export const LAMP = { arm: ARM, bulbY: BULB_Y };

interface Post {
  x: number;
  y: number;
  z: number;
  rotY: number;
}

/** One instance per roadside lamp. Local +X runs along the arm toward the street. */
export function createStreetLighting(posts: readonly Post[]) {
  // The two freestanding prison lights are on a lot, not over this kerb profile.
  const lamps = posts.filter((p) => Math.abs(p.y - W.sidewalkHeight) < 0.001);
  if (!lamps.length) return null;

  // RoadMeshes places a pole 60 cm inside the back of the sidewalk. Clip the
  // light there, and split at the curb so each half sits on its own surface.
  const back = -0.6;
  const curb = W.sidewalkWidth + back;
  const street = curb + 7.2;
  const reach = 8.5;
  const walkY = 0.005;
  const roadY = walkY + W.roadSurfaceY - W.sidewalkHeight;
  const bulb = [ARM, BULB_Y - 0.04, 0];
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute([
    back, walkY, reach, curb, walkY, reach, curb, walkY, -reach, back, walkY, -reach,
    curb, roadY, reach, street, roadY, reach, street, roadY, -reach, curb, roadY, -reach,
    ...bulb, ...bulb, ...bulb, ...bulb,
  ], 3));
  geometry.setAttribute('uv', new Float32BufferAttribute([
    -1, -1, 0, -1, 0, 1, -1, 1,
    0, -1, 1, -1, 1, 1, 0, 1,
    -1, -1, 1, -1, 1, 1, -1, 1,
  ], 2));
  geometry.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7, 8, 9, 10, 8, 10, 11]);

  const material = new ShaderMaterial({
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
    depthTest: true,
    // Both source surfaces already use a polygon offset. Match their slope bias.
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -4,
    uniforms: { night: { value: 0 } },
    vertexShader: `
      varying vec2 radial;
      varying float halo;
      varying float fade;
      void main() {
        vec4 eye = modelViewMatrix * instanceMatrix * vec4(position, 1.);
        radial = uv;
        halo = step(4., position.y);
        // Only the bulb quad faces the camera. Its center remains depth-tested.
        eye.xy += halo * uv * 1.35;
        fade = 1. - smoothstep(110., 230., -eye.z);
        gl_Position = projectionMatrix * eye;
      }`,
    fragmentShader: `
      uniform float night;
      varying vec2 radial;
      varying float halo;
      varying float fade;
      void main() {
        float r2 = dot(radial, radial);
        float edge = max(0., 1. - r2);
        // Less reflected light on dark asphalt than on the pale walkway.
        float power = mix(.19, .086, smoothstep(-.03, .06, radial.x));
        power = mix(power, .82 / (1. + 30. * r2), halo);
        gl_FragColor = vec4(1., .54, .195, power * edge * edge * fade * night);
      }`,
  });
  const mesh = new InstancedMesh(geometry, material, lamps.length);
  mesh.name = 'props:streetLighting';
  mesh.visible = false;
  const transform = new Matrix4();
  lamps.forEach(({ x, y, z, rotY }, i) => mesh.setMatrixAt(i, transform.makeRotationY(rotY).setPosition(x, y, z)));
  mesh.computeBoundingSphere();
  return mesh;
}
