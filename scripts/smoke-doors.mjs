// Exercise the production build, including actual E key events at both sides
// of every portal. Teleport only between addresses and up to exit prompts.
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { withGame } from './game-preview.mjs';

const atlas = JSON.parse(readFileSync('src/world/city/doorIndex.json', 'utf8'));
await withGame(async (page, errors) => {
  page.setDefaultTimeout(9000);
  const step = n => page.evaluate(n => new Promise(done => {
    const run = () => --n <= 0 ? done() : requestAnimationFrame(run);
    requestAnimationFrame(run);
  }), n);
  const interact = async () => {
    await page.keyboard.down('e');
    await step(2);
    await page.keyboard.up('e');
    await step(3);
  };
  const { places, registered } = await page.evaluate(() => {
    const g = window.__game, f = g.interiors.framework;
    g.debug.run('companion.dismiss');
    g.time.clockScale = 0;
    g.time.setHour(14);
    window.room = f;
    window.warp = ({door, doorHeading:a}, offset) => {
      g.player.teleport({x: door.x + Math.sin(a) * offset, y: door.y + .12, z: door.z + Math.cos(a) * offset}, a + Math.PI, false);
      g.camera.setOrbit(a,.11);
      g.camera.snap();
    };
    window.hasEntry = () => g.state.prompts.some(p => p.text.includes('进入'));
    // Read the real static boxes created for this visit. Ignore street traffic,
    // triggers and the eleven permanent shops in their own dedicated slots.
    window.boxes = map => {
      const ox = f.origin.x + map.ox, oz = f.origin.z + map.oz, out = [];
      g.physics.world.colliders.forEach(c => {
        if (c.parent() || c.isSensor()) return;
        const p = c.translation(), y = p.y - f.origin.y;
        if (Math.abs(y) > 5 || Math.abs(p.x - ox) > 18 || Math.abs(p.z - oz) > 10) return;
        const h = c.halfExtents();
        if (y + h.y > .08 && y - h.y < 1.77) out.push([p.x - ox, p.z - oz, h.x, h.z]);
      });
      return out;
    };
    // Flood at 25 cm spacing with a 35 cm player radius plus 5 cm controller margin.
    window.walk = visit => {
      const map = f.floorMap, fixed = window.boxes(map);
      const hit = (x,z) => fixed.some(([u,v,w,d]) =>
        Math.max(0, Math.abs(x-u) - w) ** 2 + Math.max(0, Math.abs(z-v) - d) ** 2 < .4 ** 2);
      const pos = g.player.position, x = pos.x - f.origin.x - map.ox, z = pos.z - f.origin.z - map.oz;
      if (hit(x,z)) throw Error('Spawn obstructed');
      const queue = [[Math.round(x*4),Math.round(z*4)]], key = (a,b) => a*1000+b;
      const tried = new Set([key(...queue[0])]), reached = new Set();
      const exit = f.currentExitTrigger().clone();
      let canExit = false;
      for (let k = 0; k < queue.length; k++) {
        const [a,b] = queue[k], u = a/4, v = b/4;
        if (Math.abs(u - (map.cx ?? 0)) > map.width/2 || Math.abs(v) > map.depth/2) throw Error('Open boundary');
        if (Math.hypot(u+map.ox+f.origin.x-exit.x, v+map.oz+f.origin.z-exit.z) < 1.47) canExit = true;
        const nearest = visit.nearest(u,v);
        if (nearest) reached.add(nearest);
        for (const [i,j] of [[a-1,b],[a+1,b],[a,b-1],[a,b+1]]) {
          if (tried.has(key(i,j))) continue;
          tried.add(key(i,j));
          if (!hit(i/4,j/4)) queue.push([i,j]);
        }
      }
      if (!canExit || !fixed.length || queue.length < 50) throw Error('No route to exit');
      for (const spot of visit.spots) {
        if (!reached.has(spot) || hit(spot.x,spot.z)) throw Error('Unreachable ' + spot.label);
      }
      return {count:visit.spots.length, footprint:{ox:map.ox,oz:map.oz}};
    };
    return { places: g.world.city.places, registered: f.registeredIds };
  });
  assert.equal(places.length,177);
  const doors = places.filter(p => p.interiorId);
  assert.equal(doors.length,175);
  assert.deepEqual(registered.sort(), atlas);
  assert.deepEqual(doors.map(p => p.interiorId).sort(), atlas);
  assert.equal(new Set(atlas).size,175);
  if (process.argv.includes('--floors')) {
    const levels = await page.evaluate(() => {
      room.fade = async () => {};
      return room.upperIds;
    });
    assert.equal(levels.length,914);
    assert.equal(new Set(levels).size,levels.length);
    const failed = [];
    let total = 0;
    const kinds = {}, buildings = new Set();
    for (let j = 0; j < levels.length; j += 8) {
      const reports = await page.evaluate(async ids => {
        const g = window.__game;
        const out = [];
        for (const id of ids) {
          const p = room.landmarkFor(id);
          if (!p || !await room.enter(id)) throw Error('Unable to enter ' + id);
          const visit = g.interiors.life.visit;
          const floor = visit.floor;
          const info = {id, address:p.id, type:floor.type, side:visit.plan.side, number:floor.number};
          const pos = g.player.serialize();
          const location = {ox:room.floorMap.ox, oz:room.floorMap.oz};
          try {
            if (Math.hypot(pos.x-p.door.x,pos.z-p.door.z)>2.41 || pos.y>3) throw Error('Invalid saved coordinates');
            if (!visit.spots.some(s => s.action === 'floors')) throw Error('Missing lift');
            info.spots = window.walk(visit).count;
          } catch(e) { info.error = e.message; }
          if (!await room.exit() || window.boxes(location).length || room.handles.has(id)) throw Error('Release failed ' + id);
          out.push(info);
        }
        return out;
      }, levels.slice(j,j+8));
      for (const r of reports) {
        if (r.error) failed.push(r);
        buildings.add(r.address);
        kinds[r.type] = (kinds[r.type] ?? 0) + 1;
        total += r.spots ?? 0;
      }
      if (j%128 === 0) console.log('Visited',j+reports.length,'upper floors');
    }
    console.log(kinds);
    console.log(levels.length,'rooms in', buildings.size,'buildings with',total,'use points, failures',failed.length);
    if (failed.length) {
      console.error(failed.slice(0,12));
      throw Error('Blocked: '+[...new Set(failed.map(r=>r.type+' '+r.error))].join(', '));
    }
    assert.equal(buildings.size,145);
    assert.equal(Object.keys(kinds).length,15);
    assert.deepEqual(await page.evaluate(() => window.__game.debug.errors),[]);
    return;
  }
  // The named street position remains the save anchor even when the sidewalk is busy.
  const sample = doors.find(p => p.id === 'house_806_224N');
  assert(sample);
  const obstacles = await page.evaluate(ids => ids.filter(id => !room.streetLanding(room.streetExit(id))), atlas);
  assert.deepEqual(obstacles, [], 'Every building needs a safe landing');
  for (const [group, width] of [[8, .32], [4, 1.05]]) {
    await page.evaluate(async ([id, group, width]) => {
      const g = window.__game;
      if (!await room.enter(id)) throw Error('Test entry failed');
      const p = room.streetExit();
      window.blocker = g.physics.addStaticCuboid({x:p.x, y:p.y+.7, z:p.z},
        {x:width,y:.7,z:.48}, {groups:group});
    }, [sample.interiorId, group, width]);
    await step(4);
    const distance = await page.evaluate(async () => {
      const g = window.__game, before = room.streetExit();
      if (!await room.exit()) throw Error('Could not step around blocked door');
      const after = g.player.position;
      g.physics.removeCollider(window.blocker);
      return Math.hypot(before.x-after.x,before.z-after.z);
    });
    assert(distance >= .68 && distance < 2.26, 'Blocked doorway needs an adjacent landing');
  }
  console.log('Street landings ready. Pedestrian and car obstructions passed.');
  let count = 0, scanned = 0, spots = 0;
  const seen = new Set();
  for (const p of doors) {
    try {
      // Retain normal fades on the first example of each type.
      await page.evaluate(([p,fast]) => {
        const f = window.room;
        window.realFade ??= f.fade;
        f.fade = fast ? async () => {} : window.realFade;
        window.warp(p,1.09);
      }, [p, seen.has(p.venue)]);
      seen.add(p.venue);
      await step(11);
      if (!await page.evaluate(() => window.hasEntry())) await page.evaluate(p => window.warp(p,.13), p);
      await page.waitForFunction(() => window.hasEntry());
      await interact();
      await page.waitForFunction(id => room.current === id && !room.transitioning, p.interiorId);
      await step(6);
      const info = await page.evaluate(p => {
        const g = window.__game, f = window.room;
        const saved = g.player.serialize(), pos = g.player.position;
        if (Math.abs(pos.y - f.origin.y) > .28 || !g.player.isAlive) throw Error('Invalid floor');
        if (Math.abs(saved.y - p.door.y) > .6 || Math.hypot(saved.x-p.door.x,saved.z-p.door.z) > 2.4) throw Error('Unsafe save');
        const report = p.venue === 'original' ? null : window.walk(g.interiors.life.visit);
        const v = f.currentExitTrigger().clone();
        v.z -= .48;
        v.y += .05;
        g.player.teleport(v,0,false);
        return report;
      }, p);
      await step(8);
      await interact();
      await page.waitForFunction(() => !room.current && !room.transitioning);
      await step(6);
      await page.evaluate(([p,info]) => {
        const g = window.__game, pos = g.player.position;
        if (Math.abs(pos.y - p.door.y) > .41 || Math.hypot(pos.x-p.door.x,pos.z-p.door.z) > 2.33 ||
            !g.player.isAlive || !g.worldRoot.visible || g.state.interior) throw Error('Unsafe return');
        if (info && (window.boxes(info.footprint).length || room.handles.has(p.interiorId))) throw Error('Room leaked');
      }, [p, info]);
      if (info) { scanned++; spots += info.count; }
      assert.deepEqual(errors,[]);
      if (++count % 25 === 0) console.log(count, 'entrances and exits passed,', spots, 'use points');
    } catch (cause) {
      const state = await page.evaluate(() => {
        const g = window.__game;
        const pos = g.player.position, nearby = [];
        g.physics.world.colliders.forEach(c => {
          const v = c.translation();
          if (!c.isSensor() && Math.hypot(v.x-pos.x,v.y-pos.y,v.z-pos.z)<3)
            nearby.push([c.collisionGroups()>>>16, v]);
        });
        return [room.current,pos.toArray(),g.physics.groundHeightAt(pos.x,pos.z,pos.y+.35,1.5),nearby,g.state.prompts,g.debug.errors];
      });
      throw new Error(p.id + ' ' + JSON.stringify(state), {cause});
    }
  }
  const villa = places.find(p => p.venue === 'villa');
  await page.evaluate(v => window.warp(v,1.23), villa);
  await step(16);
  for (const inward of [true,false]) {
    if (!inward) await page.evaluate(() => {
      window.__game.camera.setOrbit(-Math.PI/2,.08);
      window.__game.camera.snap();
    });
    await page.keyboard.down('w');
    await page.waitForFunction(inside => {
      const g = window.__game;
      return inside ? g.player.position.x < 842.7 && g.interiors.life.journal.visited.has('ocean_villa')
        : g.player.position.x > 845.2;
    }, inward);
    await page.keyboard.up('w');
    await step(9);
  }
  assert.equal(scanned,164);
  assert(spots >= 1281);
  assert.deepEqual(await page.evaluate(() => window.__game.debug.errors),[]);
  console.log(count+1, 'addresses including villa (north light tested separately),', scanned, 'floor plans,', spots, 'reachable interactions');
}, { width: 832, height: 468 });
