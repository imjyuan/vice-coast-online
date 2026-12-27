// Produce half-sphere views from the game's own geometry. Each WebP contains
// day, dusk and night at exactly the same point, including the same wave phase.
import { writeFileSync } from 'node:fs';
import { strict as assert } from 'node:assert';
import { withGame } from './game-preview.mjs';

// x, height, z, horizontal look vector
const cameras = {
  jetty: [909, 7.2, 43, 67, -43],
  regatta: [905, 5.8, -134, 98, 54],
  boulevard: [857, 8.3, 149, -13, -87],
  pearl: [806, 5.7, 26, 2, 24],
  wharf: [937, 6.5, 326, 22, -13],
  city: [710, 13.2, -100, 135, 7],
  gulf: [467, 13.2, -32, 24, 105],
  boardwalk: [969, 6.8, 9, -112, 28],
};
const size = 1376;
await withGame(async (page, errors) => {
  await page.evaluate(size => {
    const g = window.__game;
    g.debug.run('companion.dismiss');
    g.time.clockScale = 0;
    const w = 1920, h = 1152;
    const atlas = document.createElement('canvas');
    atlas.width = w;
    atlas.height = h * 3;
    const out = atlas.getContext('2d', { alpha: false });
    const frame = document.createElement('canvas');
    frame.width = frame.height = size;
    const read = frame.getContext('2d', { willReadFrequently: true, alpha: false });
    const indices = new Uint32Array(w * h);
    // A cylindrical projection with extra resolution near the horizon.
    // Invert v = pitch/pi + .1 sin(2 pitch) by monotonic bisection.
    for (let row = 0; row < h; row++) {
      const v = .5 - (row + .5) / h;
      let lo = -Math.PI / 2, hi = -lo;
      for (let i = 0; i < 22; i++) {
        const a = (lo + hi) / 2;
        if (a / Math.PI + .1 * Math.sin(2 * a) < v) lo = a;
        else hi = a;
      }
      const y = Math.tan((lo + hi) / 2);
      for (let col = 0; col < w; col++) {
        const yaw = ((col + .5) / w - .5) * Math.PI;
        const x = Math.sin(yaw), z = Math.cos(yaw);
        let face, u, t;
        if (Math.abs(y) > Math.max(z, Math.abs(x))) {
          face = y > 0 ? 3 : 4;
          u = x / Math.abs(y);
          t = -z / y;
        } else if (Math.abs(x) > z) {
          face = x > 0 ? 1 : 2;
          u = -z / x;
          t = y / Math.abs(x);
        } else {
          face = 0;
          u = x / z;
          t = y / z;
        }
        const px = Math.min(size - 1, Math.floor((.5 + .5 * u) * size));
        const py = Math.min(size - 1, Math.floor((.5 - .5 * t) * size));
        indices[row * w + col] = (face * size + py) * size + px;
      }
    }
    const cube = new Uint32Array(5 * size * size);
    const pano = out.createImageData(w, h);
    const pixels = new Uint32Array(pano.data.buffer);
    window.bakePanorama = ([x, y, z, dx, dz]) => {
      const view = g.viewCamera;
      const cam = view.clone();
      const saved = view.position.clone();
      const forward = saved.clone().set(dx, 0, dz).normalize();
      const right = saved.clone().set(-forward.z, 0, forward.x);
      const up = saved.clone().set(0, 1, 0);
      const faces = [forward, right, right.clone().negate(), up, up.clone().negate()];
      cam.position.set(x, y, z);
      cam.fov = 90;
      cam.aspect = 1;
      cam.updateProjectionMatrix();
      view.position.copy(cam.position);
      g.actorsRoot.visible = false;
      const hidden = [];
      g.worldRoot.traverseVisible(o => {
        if (o.isSprite || o.isSkinnedMesh || o.name.startsWith('vehicles:') || o.name.startsWith('cast-')) {
          hidden.push(o);
          o.visible = false;
        }
      });
      for (const [row, hour] of [15.2, 18.76, 22.25].entries()) {
        g.time.setHour(hour);
        g.world.update(0);
        g.world.prepareView(0,true);
        const sun = g.world.dayNight.sun;
        sun.position.sub(sun.target.position).add(cam.position);
        sun.target.position.copy(cam.position);
        for (const [i, direction] of faces.entries()) {
          cam.up.copy(i === 4 ? forward : up);
          if (i === 3) cam.up.copy(forward).negate();
          cam.lookAt(cam.position.clone().add(direction));
          g.renderer.render(g.scene, cam);
          read.drawImage(g.renderer.domElement, 0, 0, size, size);
          cube.set(new Uint32Array(read.getImageData(0, 0, size, size).data.buffer), i * size * size);
        }
        for (let k = 0; k < pixels.length; k++) pixels[k] = cube[indices[k]];
        out.putImageData(pano, 0, row * h);
      }
      g.actorsRoot.visible = true;
      for (const o of hidden) o.visible = true;
      view.position.copy(saved);
      return atlas.toDataURL('image/webp', .861).split(',')[1];
    };
  }, size);
  for (const [id, camera] of Object.entries(cameras)) {
    if (process.argv.length > 2 && !process.argv.slice(2).includes(id)) continue;
    const data = Buffer.from(await page.evaluate(c => window.bakePanorama(c), camera), 'base64');
    assert.deepEqual(errors, []);
    assert.equal(data.toString('ascii', 8, 12), 'WEBP');
    assert(data.length > 25000, 'Missing panorama ' + id);
    writeFileSync('public/models/atelier/view-' + id + '.webp', data);
    console.log(id, data.length);
  }
}, { width: size, height: size });
