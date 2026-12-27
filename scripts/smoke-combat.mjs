import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { withGame } from './game-preview.mjs';

/** Run against a loaded production or self-contained game. Checks the actual
 * WebGL output and the fixed-step -> animated pose -> particles path. */
export async function combatCheck(page) {
  await page.evaluate(() => {
    const g = window.__game;
    g.debug.run('companion.dismiss');
    g.time.setHour(14);
    g.time.clockScale = 0;
    g.player.teleport({ x: 920, y: .12, z: 132 }, 0, false);
    g.camera.setOrbit(Math.PI, .063);
    g.camera.snap();
    g.weapons.give('rifle', 90);
    g.weapons.equip('rifle');
    g.input.setAim(true);
  });
  await page.waitForFunction(() => {
    const g = window.__game;
    return g.player.entity.grounded && g.player.entity.rig.actor.state === 'aim' && g.camera.aimBlend >= .99;
  });
  const result = await page.evaluate(() => {
    const g = window.__game;
    const { player, weapons, peds, particles, wanted } = g;
    const at = player.position.clone();
    const dt = 1 / 60;
    const clear = () => g.debug.run('particles.clear');
    const out = at.clone();
    const failures = [];
    const check = (pass, label) => { if (!pass) failures.push(label); };
    // Advance a frame explicitly to sample the flash before a real-time
    // browser stall can discard it. Weapon, physics and rendering stay live.
    g.stop();
    const shots = [];
    const off = g.events.on('weapon:fired', e => shots.push(e));
    const target = weapons.spawnDummy(at.x, at.z + 12);
    const health = target.health;
    g.input.setMouseWorld({ x: target.position.x, y: target.position.y + 1, z: target.position.z });
    g.physics.step(dt);
    clear();
    check(weapons.fireOnce(), 'player shot rejected');
    check(target.health < health, 'hitscan did not damage dummy immediately');
    player.update(.1, 1);
    particles.update(.1);
    const tip = player.entity.rig.actor.root.getObjectByName('rifle_Tip');
    const pool = particles.tracers;
    const position = tip.getWorldPosition(out);
    const trail = pool.pool[0];
    check(particles.flash.active && pool.activeCount === 1, 'first flash lost at 10 fps');
    check(trail.from.distanceTo(position) < .001, 'trail detached from gun');
    check(trail.to.distanceTo(shots[0].end) < .001 && trail.to.distanceTo(target.position) < 2, 'missed target endpoint');
    const from = trail.from.clone();
    const barrel = tip.getWorldDirection(out).clone();
    const head = pool.mesh.geometry.getAttribute('trailEnd');
    const firstDistance = from.distanceTo(out.fromBufferAttribute(head, 0));
    for (let i = 0; i < 2; i++) { player.update(dt, 1); particles.update(dt); }
    check(barrel.y < tip.getWorldDirection(out).y, 'recoil missing');
    check(trail.from.distanceTo(from) < .001 && from.distanceTo(out.fromBufferAttribute(head, 0)) > firstDistance, 'trail did not fly independently');

    // Pixel difference in the final tone-mapped output, including sand and sky.
    g.world.prepareView(0);
    const { width, height } = g.renderer.domElement;
    const scratch = document.createElement('canvas');
    scratch.width = width;
    scratch.height = height;
    const ctx = scratch.getContext('2d', { willReadFrequently: true });
    function read() {
      g.composer.render();
      ctx.drawImage(g.renderer.domElement, 0, 0);
      return ctx.getImageData(0, 0, width, height).data;
    }
    function changedPixels() {
      const withTrail = read();
      pool.mesh.visible = false;
      const withoutTrail = read();
      pool.mesh.visible = pool.activeCount > 0;
      let pixels = 0;
      for (let i = 0; i < withTrail.length; i += 4) {
        if (Math.abs(withTrail[i] - withoutTrail[i]) + Math.abs(withTrail[i+1] - withoutTrail[i+1]) +
          Math.abs(withTrail[i+2] - withoutTrail[i+2]) > 60) pixels++;
      }
      return pixels;
    }
    const visiblePixels = changedPixels();
    check(visiblePixels > 25, 'aimed trail nearly invisible: ' + visiblePixels);
    particles.update(.25);
    check(!particles.flash.active && pool.activeCount === 0 && !pool.mesh.visible, 'stale shot after fade');
    // Switch back to the normal camera. The old centred view hid nearly
    // the entire shot behind the player's head when firing without aiming.
    g.input.setAim(false);
    player.fixedUpdate(dt);
    g.physics.step(dt);
    player.update(dt, 1);
    g.camera.snap();
    g.camera.update(dt);
    weapons.update(dt);
    const hp = target.health;
    check(!weapons.isAiming && g.camera.mode === 'thirdPerson', 'aim camera still active');
    check(weapons.fireOnce() && target.health < hp, 'hip fire missed scripted target');
    for (let i = 0; i < 5; i++) {
      player.update(dt, 1);
      weapons.update(dt);
      particles.update(dt);
    }
    g.world.prepareView(0);
    const hipPixels = changedPixels();
    check(hipPixels > 25, 'hip fire occluded: ' + hipPixels);
    check(document.querySelector('.crosshair.visible .crosshair-marker.flash'), 'hip hit feedback missing');
    for (let i = 0; i < 36; i++) player.update(dt, 1);
    weapons.update(dt);
    check(!document.querySelector('.crosshair.visible'), 'crosshair lingered after firing');
    clear();
    g.input.setMouseWorld(null);
    weapons.clearDummies();

    // A police officer and SWAT officer use their actual movement and combat AI.
    // The same witness and crime events reach the HUD state as during normal play.
    g.debug.run('wanted.clear');
    g.debug.run('police.clear');
    const police = g.systems.get('police');
    const units = ['cop', 'swat'].map((type, i) => {
      const x = (i * 2 - 1) * 6;
      const pos = { x: at.x + x, y: at.y, z: at.z + 14 };
      return police.dispatcher.spawnFootCop(type, pos, Math.atan2(-x, -14), i ? 'rifle' : 'pistol');
    });
    const burst = ['shot_fired', 'kill_ped', 'kill_cop', 'explosion', 'kill_swat'];
    const stars = [];
    for (const type of burst) {
      g.events.emit('crime:committed', { actor: 'player', type, position: at, loud: true });
      stars.push(g.state.wanted.level);
    }
    check(stars.every(s => s === 1), 'stacked wanted stars: ' + stars);
    g.physics.step(dt);
    clear();
    const confirmed = [];
    for (let n = 0; n < 100 && confirmed.length < units.length; n++) {
      shots.length = 0;
      peds.fixedUpdate(dt);
      g.physics.step(dt);
      peds.update(dt, 1);
      particles.update(dt);
      for (const shot of shots) {
        const ped = shot.shooter;
        if (!units.includes(ped) || confirmed.includes(ped.typeId)) continue;
        const actor = peds.renderer.rigged[ped.instanceIndex].actor;
        const marker = actor.root.getObjectByName(shot.weaponId + '_Tip');
        check(ped.aiming && ped.pose.speed01 > .08 && ['walk','run'].includes(actor.state), 'stationary shooter ' + ped.typeId);
        check(actor.aimingOnMove && actor.firing, 'arms still swinging ' + ped.typeId);
        check(marker.getWorldDirection(out).dot(shot.direction) > .999, 'wrong aim ' + ped.typeId);
        marker.getWorldPosition(out);
        check(pool.pool.slice(0, pool.activeCount).some(t => t.age === 0 && t.from.distanceTo(out) < .001), 'eye-height tracer ' + ped.typeId);
        confirmed.push(ped.typeId);
      }
    }
    check(confirmed.length === 2, 'shooters missing ' + confirmed);
    clear();
    const swat = units[1];
    weapons.npcFire(swat, 'shotgun', swat.position.clone().add({x:0,y:1.5,z:0}), {x:0,y:.02,z:1}, 1);
    peds.update(dt, 1);
    particles.update(dt);
    check(pool.activeCount === 8 && pool.mesh.geometry.instanceCount === 8, 'pellets were dropped');
    check(pool.pool[0].width < 5, 'shotgun occludes crosshair');
    clear();
    check(pool.activeCount === 0 && !particles.flash.active, 'clear failed');
    off();
    wanted.clear('respawned');
    check(!g.state.wanted.level, 'respawn did not clear pursuit');
    return { visiblePixels, hipPixels, confirmed, stars, failures, errors: g.debug.errors };
  });
  console.log('Combat playback', result);
  assert.deepEqual(result.failures, []);
  assert.deepEqual(result.errors, []);
  return result;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) await withGame(combatCheck);
