// Bake a shallow view through every real portal from the active production
// level. No second scene is simulated by the player, even on a crowded block.
// Run after npm run build, then rebuild to include the atlas and address index.
import { withGame } from './game-preview.mjs';
import { writeFileSync } from 'node:fs';
import { strict as assert } from 'node:assert';

await withGame(async (p, errors) => {
  const ids = await p.evaluate(() => {
    const g = window.__game, f = g.interiors.framework;
    g.debug.run('companion.dismiss');
    g.time.clockScale = 0;
    g.time.setHour(14);
    f.fade = async () => {};
    const ids = g.world.city.places.filter(place => place.interiorId).map(place => place.id).sort();
    const cols = Math.ceil(Math.sqrt(ids.length));
    const w = 240, h = 180;
    const sheet = document.createElement('canvas');
    sheet.width = cols * w;
    sheet.height = Math.ceil(ids.length / cols) * h;
    const c = sheet.getContext('2d');
    c.imageSmoothingEnabled = true;
    c.imageSmoothingQuality = 'high';
    window.getWebP = () => sheet.toDataURL('image/webp', .862).split(',')[1];
    // A window requests its panorama only on the first visible draw. Track
    // windows rendered by this exact camera, including oblique side views.
    const frame = () => new Promise(done => requestAnimationFrame(done));
    window.capture = async i => {
      const id = ids[i];
      const def = f.definitions.get(id);
      if (!def || !await f.enter(id)) throw new Error('No entry for ' + id);
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      const trigger = f.currentExitTrigger().clone();
      const direction = trigger.clone().copy(def.spawnPoint).add(f.origin).sub(trigger);
      direction.y = 0;
      if (direction.lengthSq() < .1) {
        const a = def.spawnHeading ?? Math.PI;
        direction.set(Math.sin(a), 0, Math.cos(a));
      }
      direction.normalize();
      const eye = trigger.addScaledVector(direction, .66);
      eye.y = f.origin.y + 1.59;
      const look = eye.clone().addScaledVector(direction, 7);
      look.y -= .36;
      const cam = g.viewCamera.clone();
      cam.position.copy(eye);
      cam.lookAt(look);
      cam.fov = 43;
      cam.aspect = w / h;
      cam.updateProjectionMatrix();
      const hidden = [], panes = new Map(), drawn = new Set();
      g.scene.traverseVisible(obj => {
        if (obj.isSprite || obj === g.player.entity.object3d) {
          obj.visible = false;
          hidden.push(obj);
        }
        if (!obj.name.startsWith('Window • ')) return;
        const previous = obj.onBeforeRender;
        panes.set(obj, previous);
        obj.onBeforeRender = function (...params) {
          previous.apply(this, params);
          if (params[2] === cam) drawn.add(this.material.uniforms);
        };
      });
      try {
        const end = performance.now() + 6000;
        g.renderer.render(g.scene, cam);
        while ([...drawn].some(u => !u.panorama.value)) {
          if (performance.now() > end) throw Error('Window image timeout in ' + id);
          await frame();
          g.renderer.render(g.scene, cam);
        }
        if (drawn.size) {
          for (const u of drawn) u.loaded.value = 1;
          g.renderer.render(g.scene, cam);
        }
        c.drawImage(g.renderer.domElement, (i % cols) * w, Math.floor(i / cols) * h, w, h);
      } finally {
        for (const [obj, previous] of panes) obj.onBeforeRender = previous;
        for (const obj of hidden) obj.visible = true;
      }
    };
    return ids;
  });
  for (let i = 0; i < ids.length; i++) {
    await p.evaluate(i => window.capture(i), i);
    if (i % 20 === 0) console.log('Captured', i + 1, ids[i]);
  }
  const atlas = Buffer.from(await p.evaluate(() => window.getWebP()), 'base64');
  assert.deepEqual(errors, []);
  assert.equal(atlas.toString('ascii', 8, 12), 'WEBP');
  assert(atlas.length > ids.length * 1100);
  writeFileSync('public/models/atelier/windows.webp', atlas);
  writeFileSync('src/world/city/doorIndex.json', JSON.stringify(ids, null, 2) + '\n');
  console.log('Rendered', ids.length, 'doorways in', atlas.length, 'bytes');
}, { width: 640, height: 480 });
