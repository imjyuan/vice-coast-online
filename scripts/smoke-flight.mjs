import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { withGame } from './game-preview.mjs';

export async function flightCheck(page) {
  const until = (fn, data, timeout = 16000) => page.waitForFunction(fn, data, { timeout });
  const key = k => page.keyboard.press(k);
  const run = async (keys, n) => page.evaluate(([keys,n]) => {
    const g = window.__game, flight = g.interiors.life.flight;
    try {
      for (const code of keys) g.input.hold(code);
      for (let i = 0; i < n; i++) flight.fixedUpdate(1/60);
    } finally { for (const code of keys) g.input.release(code); }
    const r = flight.run;
    return { x:r.x, y:r.y, z:r.z, speed:r.speed, heading:r.heading, stopped:r.stopped, height:r.height };
  }, [keys,n]);
  const board = async kind => {
    await until(() => !window.__game.input.isBlocked && window.__game.state.prompts.some(p => p.text.includes('驾驶')));
    await key('e');
    await until(kind => window.__game.interiors.life.flight.run?.kind === kind && document.body.dataset.flying === 'active', kind);
  };
  const leave = async k => {
    await key(k);
    await until(() => !window.__game.input.isBlocked && !window.__game.player.entity.sport &&
      window.__game.player.entity.object3d.visible && !document.body.dataset.flying);
  };
  const trip = async (k,x) => {
    await key('j');
    await until(() => window.__game.interiors.life.panel.active);
    await key(k);
    await until(x => window.__game.state.waypoint?.x === x && !window.__game.input.isBlocked, x);
  };
  const walk = async (x,z) => {
    // Use the real movement controller, ramps, deck and physics. Set the
    // starting bearing, then let the player's key state drive every step.
    await page.evaluate(([x,z]) => {
      const g = window.__game, p = g.player.position;
      g.camera.setOrbit(Math.atan2(p.x-x,p.z-z), .14);
      g.camera.snap();
      g.camera.update(1/60);
    }, [x,z]);
    await page.keyboard.down('ShiftLeft');
    await page.keyboard.down('w');
    try {
      await until(([x,z]) => {
        const g = window.__game, p = g.player.position;
        // Keep steering toward the destination as momentum changes at turns.
        const d = Math.hypot(p.x-x,p.z-z);
        if (d < .9) return true;
        g.camera.setOrbit(Math.atan2(p.x-x,p.z-z), .14);
        return false;
      }, [x,z], 26000);
    } finally {
      await page.keyboard.up('w');
      await page.keyboard.up('ShiftLeft');
      await until(() => {
        const v = window.__game.player.entity.velocity;
        return Math.hypot(v.x,v.z) < .35;
      });
    }
  };
  await page.evaluate(() => {
    const g = window.__game;
    g.debug.run('companion.dismiss');
    g.time.clockScale = 0;
    g.time.setHour(14);
    g.player.teleport({ x:902, y:.14, z:32 }, Math.PI/2, false);
    g.camera.setOrbit(0,.16);
    g.camera.snap();
    g.interiors.life.flight.traffic.clock = 5.18;
    g.interiors.life.flight.traffic.update(0);
    g.input.look(0,-1750);
  });
  await until(() => {
    const g = window.__game;
    return g.viewCamera.getWorldDirection(g.player.position.clone()).y > .998;
  });
  await key('Home');
  await until(() => window.__game.camera.pitch > .14);
  await page.keyboard.down('y');
  await until(() => {
    const g = window.__game, p = g.camera.tracking;
    if (!p) return false;
    const dir = g.viewCamera.getWorldDirection(p.clone());
    return dir.y > .7 && dir.dot(p.clone().sub(g.viewCamera.position).normalize()) > .998;
  });
  await until(() => window.__game.camera.fov < 39);
  await page.keyboard.up('y');
  await key('Home');
  await page.evaluate(() => {
    const g = window.__game;
    g.player.teleport({x:910,y:.12,z:140},0,false);
    g.vehicles.spawn('suv',{x:908.4,y:.035,z:140},0,{color:0x275978});
  });
  await until(() => window.__game.state.prompts.some(p => p.key === 'F'));
  await key('f');
  await until(() => window.__game.player.isMounted && window.__game.camera.mode === 'vehicle');
  await page.keyboard.down('PageUp');
  await until(() => {
    const g = window.__game;
    return g.viewCamera.getWorldDirection(g.player.position.clone()).y > .997 && g.viewCamera.position.y > 1.95;
  });
  await page.keyboard.up('PageUp');
  await key('Home');
  await until(() => window.__game.camera.pitch > 0);
  await key('f');
  await until(() => !window.__game.player.isMounted);
  await trip('y',915);
  await page.evaluate(() => {
    const g = window.__game;
    g.player.teleport({x:893, y:.19, z:-234}, Math.PI/2, false);
  });
  await walk(915, -234);
  await walk(915, -240.24);
  await board('helicopter');
  await leave('e');
  assert.equal(await page.evaluate(() => window.__game.state.blips.some(p => p.id === 'air-parked')), false);
  await board('helicopter');
  await page.keyboard.down('Space');
  await until(() => window.__game.interiors.life.flight.run.height > 1);
  await page.keyboard.up('Space');
  const hover = await run(['Space'],100);
  assert(hover.height > 20);
  await key('e');
  await key('c');
  await until(() => {
    const f = window.__game.interiors.life.flight;
    return f.view === 1 && f.cockpit.root.visible && !f.rig.root.visible;
  });
  await key('c');
  await until(() => window.__game.interiors.life.flight.view === 2 && window.__game.interiors.life.flight.rig.root.visible);
  await key('c');
  await until(() => window.__game.interiors.life.flight.view === 0);
  await key('r');
  await until(() => window.__game.interiors.life.flight.tour.active);
  await key('r');
  await until(() => !window.__game.interiors.life.flight.tour.active);
  // Reverse onto open sand to the west and actually land away from H.
  await run(['KeyS'],84);
  await run([],76);
  const landed = await run(['ShiftLeft'],360);
  assert(landed.stopped && landed.x < 908 && landed.x > 890, JSON.stringify(landed));
  await leave('e');
  assert(await page.evaluate(() => window.__game.state.blips.some(p => p.id === 'air-parked')));
  await board('helicopter');
  await leave('e');
  await page.evaluate(() => window.__game.player.teleport({x:915, y:.24, z:-243}, Math.PI, false));
  await until(() => window.__game.state.prompts.some(p => p.text.includes('召回')));
  await key('e');
  await until(() => window.__game.player.position.z > -241 && !window.__game.state.blips.some(p => p.id === 'air-parked'));
  await board('helicopter');
  await run(['Space','KeyW','KeyA'],118);
  await page.evaluate(() => window.__game.save.clear());
  await key('p');
  await until(() => window.__game.save.hasSave());
  assert(await page.evaluate(() => window.__game.save.load()));
  await until(() => {
    const g = window.__game;
    return !g.input.isBlocked && !g.interiors.life.flight.active && !g.player.entity.sport && g.player.entity.object3d.visible
      && g.player.position.y < 1 && Math.abs(g.player.position.z + 240.22) < .3;
  });
  await trip('n',965.4);
  await walk(915,-234);
  await walk(965.4,-234);
  assert(await page.evaluate(() => !window.__game.player.entity.swimming && window.__game.player.position.y > .64));
  const moored = () => page.evaluate(() => {
    const f = window.__game.interiors.life.flight;
    return f.mooring.length === 3 && f.sample(965.4, -229.62) > 2;
  });
  assert(await moored(), 'seaplane cabin missing at the jetty');
  await board('seaplane');
  assert(await page.evaluate(() => window.__game.interiors.life.flight.mooring.length === 0));
  await page.keyboard.down('w');
  await until(() => window.__game.interiors.life.flight.run.speed > 1);
  await page.keyboard.up('w');
  const cruise = await run(['KeyW'],236);
  assert(cruise.speed > 29 && cruise.height > 4);
  const turn = await run(['Space','KeyD'],63);
  assert(turn.heading < cruise.heading - .35 && turn.height > cruise.height);
  await key('c');
  await until(() => window.__game.interiors.life.flight.cockpit.root.visible);
  const wet = await run(['ShiftLeft', 'KeyS'],390);
  assert(wet.stopped && wet.y < 0, JSON.stringify(wet));
  await leave('e');
  await until(() => window.__game.interiors.life.flight.sample(965.4, -229.62) > 2);
  assert(await moored(), 'seaplane did not return to the jetty');
  // Fly the full circuit under key input against the shipped terrain. No
  // position writes, gate skips or direct changes to the progress journal.
  const circuit = async () => {
    await board('seaplane');
    await key('r');
    await until(() => window.__game.interiors.life.flight.tour.active);
    const race = await page.evaluate(() => {
      const g = window.__game, f = g.interiors.life.flight, r = f.run;
      const money = g.economy.cash;
      const codes = ['KeyW','KeyA','KeyD','Space','ShiftLeft'];
      const toggle = (code,on) => on ? g.input.hold(code) : g.input.release(code);
      const gates = [];
      try {
        for (let i = 0; i < 14000 && f.tour.active; i++) {
          const target = f.tour.goal;
          const dx = target.x - r.x, dz = target.z - r.z;
          const angle = Math.atan2(dx,dz) - r.heading;
          const error = Math.atan2(Math.sin(angle), Math.cos(angle)) - r.rudder * .21;
          const rise = target.y - r.y - r.climb * .32;
          toggle('KeyW',i < 221);
          toggle('KeyA',error > .012);
          toggle('KeyD',error < -.012);
          toggle('Space',rise > 1.4 && !r.onSurface);
          toggle('ShiftLeft',rise < -1.4);
          f.fixedUpdate(1/60);
          if (f.tour.passed > gates.length) gates.push(Math.round(r.y));
        }
      } finally { for (const code of codes) g.input.release(code); }
      return { gates, seconds:f.tour.elapsed, bonus:g.economy.cash - money, record:f.journal.airTime, x:r.x,y:r.y,z:r.z };
    });
    assert.equal(race.gates.length,9,JSON.stringify(race));
    assert(race.record > 0 && race.record <= Math.round(race.seconds*100));
    await leave('j');
    return race;
  };
  const first = await circuit();
  const second = await circuit();
  assert.deepEqual([first.bonus,second.bonus],[1750,0]);
  await board('seaplane');
  await run(['KeyW','Space'],230);
  await key('c');
  await until(() => window.__game.interiors.life.flight.cockpit.root.visible);
  await page.evaluate(() => window.__game.player.kill('wasted'));
  await until(() => {
    const g = window.__game, f = g.interiors.life.flight;
    return !f.active && !f.cockpit.root.visible && !g.player.entity.sport && !document.body.dataset.flying;
  });
  const errors = await page.evaluate(() => window.__game.debug.errors);
  assert.deepEqual(errors, []);
  return { hover, landed, cruise, turn, wet, first, second };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await withGame(async page => {
    try {
      console.log('Flight', JSON.stringify(await flightCheck(page)));
    } catch (e) {
      console.log(await page.evaluate(() => {
        const g = window.__game;
        return [g.player.position.toArray(), g.state.waypoint, g.state.prompts, g.camera.pitch, g.interiors.life.flight.run,
          g.input.isBlocked, g.interiors.life.panel.active, g.debug.errors];
      }));
      throw e;
    }
  });
}
