import { BackSide, BoxGeometry, HalfFloatType, UnsignedByteType, Mesh, PerspectiveCamera, ShaderMaterial, WebGLRenderTarget } from 'three';
import { Config } from '../../core/Config';
import type { Place } from '../Places';
import type { RoomArt } from './RoomArt';

/** A single off-screen exposure from this address and floor. Re-expose as
 * daylight changes. None of the other floors owns a render target. */
export function highWindow(a: RoomArt, p: Place, level: number, side: number, x: number, width: number) {
  const g = a.ctx.game;
  const high = g.graphicsQuality === 'high', low = g.graphicsQuality === 'performance';
  const w = low ? 512 : high ? 1280 : 896;
  const hdr = !low && (g.renderer.extensions.has('EXT_color_buffer_float') || g.renderer.extensions.has('EXT_color_buffer_half_float'));
  const target = new WebGLRenderTarget(w, Math.round(w * .625), { type: hdr ? HalfFloatType : UnsignedByteType });
  const cam = new PerspectiveCamera(99,1.6,.13,Config.render.far);
  const heading = p.source === 'bay' ? -Math.PI / 2 : p.doorHeading;
  const dx = Math.sin(heading), dz = Math.cos(heading);
  const center = p.roof?.center;
  const y = p.door.y + (level-1) * Config.world.floorHeight + 1.68;
  if (p.source === 'bay' && center && p.roof) cam.position.set(center.x-p.roof.hx-1.84,y,center.z);
  else cam.position.set(p.door.x+dx*1.44,y,p.door.z+dz*1.44);
  cam.lookAt(cam.position.x+dx,y,cam.position.z+dz);
  const material = a.own(new ShaderMaterial({
    side:BackSide,
    uniforms: { view: {value:target.texture}, signX: {value:side} },
    vertexShader: `
      varying vec3 ray;
      void main() {
        vec4 at = modelMatrix * vec4(position,1.);
        ray = at.xyz-cameraPosition;
        gl_Position = projectionMatrix * viewMatrix * at;
      }`,
    fragmentShader: `
      varying vec3 ray;
      uniform sampler2D view;
      uniform float signX;
      void main() {
        vec2 uv = vec2(signX * ray.z,ray.y) / max(.001, ray.x*signX) * vec2(.267,.427);
        // Compress grazing rays at the very edge of the pane.
        vec2 q = abs(uv);
        uv = sign(uv) * (min(q,vec2(.373)) + .124*(1.-exp(-max(q-.373,vec2(0.))*8.06)));
        gl_FragColor = vec4(texture2D(view,uv+vec2(.5,.46)).rgb,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  const pane = new Mesh(a.own(new BoxGeometry(4.6,12,width+11)),material);
  pane.position.set(x+side*2.64,2.3,0);
  pane.name = 'Outlook ' + p.id + ' ' + level + 'F';
  a.group.add(pane);
  a.onDispose.push(() => target.dispose());
  let visible = true, lastHour = -20, elevation = -20;
  pane.onBeforeRender = () => { visible = true; };
  a.windows.push(() => {
    const { world, renderer, time } = g;
    const sky = world.dayNight, city = world.city;
    if (!visible || Math.abs(time.hour-lastHour) < .48 && Math.abs(sky.sunElevation-elevation) < .067) return;
    lastHour = time.hour;
    elevation = sky.sunElevation;
    visible = false;
    const snapshot = renderer.getRenderTarget();
    const land = g.worldRoot.visible, inside = g.interiorRoot.visible, actors = g.actorsRoot.visible;
    const reflections = city.water.reflection.enabled;
    const eye = cam.position;
    try {
      g.interiorRoot.visible = false;
      g.actorsRoot.visible = false;
      g.worldRoot.visible = true;
      sky.update(0,eye,true);
      city.fronts.update(eye,eye,world.night01,0);
      city.props.updateView(eye);
      city.villa.update(eye,world.night01);
      city.gardens.update(eye,time.elapsed,world.night01);
      city.harbour.update(eye,world.night01);
      city.beacon.update(eye,time.elapsed,world.night01);
      city.fleet.update(eye,time.realElapsed,world.night01);
      city.gulls.submit(eye,time.elapsed,world.night01);
      city.water.reflection.enabled = high;
      city.water.update(time.realElapsed,sky.horizonColor,sky.sunDirection,sky.sun.color,world.night01);
      renderer.setRenderTarget(target);
      renderer.render(g.scene,cam);
    } finally {
      renderer.setRenderTarget(snapshot);
      city.water.reflection.enabled = reflections;
      g.worldRoot.visible = land;
      g.interiorRoot.visible = inside;
      g.actorsRoot.visible = actors;
      sky.update(0,g.player.position);
    }
  });
}
