// Build first. This test uses the production relay on an ephemeral loopback port.
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';

const relay = spawn(process.execPath, ['server/standalone.mjs'], {
  windowsHide: true, env: { ...process.env, HOST: '127.0.0.1', PORT: '0' },
  stdio: ['ignore', 'pipe', 'inherit'],
});
let browser;
const errors = [];
const frames = (p, n = 6) => p.evaluate(n => new Promise(done => {
  const step = () => --n <= 0 ? done() : requestAnimationFrame(step);
  requestAnimationFrame(step);
}), n);
async function press(page, key) {
  await page.keyboard.down(key);
  await frames(page, 3);
  await page.keyboard.up(key);
  await frames(page);
}
const both = f => Promise.all(pages.map(f));
const pages = [];
async function enter(page, address) {
  await page.evaluate(({door, doorHeading}) => {
    g.player.teleport({ ...door, y: door.y + .12 }, doorHeading + Math.PI, false);
    g.camera.setOrbit(doorHeading, .13);
    g.camera.snap();
  }, address);
  await frames(page, 14);
  await press(page, 'e');
  await page.waitForFunction(id => i.current === id && !i.framework.transitioning, address.id);
}
const leave = async page => {
  await page.evaluate(() => {
    const v = i.framework.currentExitTrigger().clone();
    v.z -= .48;
    v.y += .05;
    g.player.teleport(v, 0, false);
  });
  await frames(page, 9);
  await press(page, 'e');
  await page.waitForFunction(() => !i.current && !i.framework.transitioning);
};
try {
  const startup = await once(relay.stdout, 'data', {signal: AbortSignal.timeout(10000)});
  const url = String(startup[0]).match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];
  assert.ok(url);
  browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH || process.env.CHROMIUM_PATH,
    args: ['--ignore-gpu-blocklist', '--enable-webgl', '--enable-unsafe-swiftshader', '--mute-audio',
      '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] });
  for (let j = 0; j < 2; j++) {
    const p = await browser.newPage({ viewport: {width: 1024, height: 576} });
    pages.push(p);
    p.on('pageerror', e => { errors.push(e.message); console.warn(e.message); });
    p.on('console', m => { if (m.type() === 'error') { errors.push(m.text()); console.warn(m.text()); } });
    p.setDefaultTimeout(14000);
  }
  const [a,b] = pages;
  await both(async (p,j) => {
    await p.goto(url, { waitUntil: 'domcontentloaded' });
    await p.waitForFunction(() => window.__GAME_READY__ && !document.querySelector('#loading'), null, {timeout: 90000});
    await frames(p);
    await p.keyboard.press('Enter');
    await p.waitForFunction(() => window.__game.debug.run('cutscene.playing') === 'm1_gate');
    await p.evaluate(() => window.__game.debug.run('cutscene.skip'));
    await p.waitForFunction(() => !window.__game.input.isBlocked);
    await frames(p, 12);
    await p.evaluate(j => {
      window.g = window.__game;
      window.i = g.interiors;
      g.time.clockScale = 0;
      g.time.setHour(15);
      g.debug.run('companion.dismiss');
      window.mp = g.systems.get('multiplayer');
      window.other = () => mp.avatars.values().next().value;
      mp.connect('COAST7', j ? 'Bob' : 'Alice');
    }, j);
    await p.waitForFunction(() => mp.localId && other()?.root.visible && other().state.actor);
  });
  const [hotel, flat] = await a.evaluate(() => ['hotel', 'apartment'].map(k => g.world.city.places.find(s => s.venue === k)));
  const [aid, bid] = await both(p => p.evaluate(() => mp.localId));
  console.log('Street visibility OK', hotel.id, flat.id);
  await enter(a, hotel);
  await b.waitForFunction(id => other().state.interior === id && !other().root.visible, hotel.id);
  await enter(b, flat);
  await a.waitForFunction(id => other().state.interior === id && !other().root.visible, flat.id);
  const hit = () => a.evaluate(targetId => mp.transport.send({type:'hit', targetId, damage: 9, weaponId:'pistol'}), bid);
  const health = () => b.evaluate(() => g.player.health);
  const hp = await health();
  await hit();
  await frames(b, 20);
  assert.equal(await health(), hp);
  await b.evaluate(id => mp.teleportToPlayer(id), aid);
  await frames(b, 17);
  assert(await b.evaluate(({door}) => !i.current && Math.hypot(g.player.position.x-door.x,g.player.position.z-door.z)<2, hotel));
  await press(b, 'e');
  await b.waitForFunction(id => i.current === id && !i.framework.transitioning, hotel.id);
  await both(p => p.waitForFunction(() => other().root.visible && other().state.interior === i.current));
  await hit();
  await b.waitForFunction(hp => g.player.health < hp, hp);
  console.log('Independent addresses, teleport to door and damage isolation OK');
  await a.evaluate(() => {
    i.life.journal.outfits[g.state.activeCharacter] = 2;
    g.player.entity.rig.actor.dress(2);
    const exit = i.framework.currentExitTrigger().clone();
    exit.y += .08;
    exit.z -= 2.7;
    g.player.teleport(exit,0,false);
  });
  await frames(a,15);
  await press(a, 'g');
  await b.waitForFunction(() => other().actor.state === 'welcome' && other().actor.outfit === 2);
  if (process.env.DUO_SHOT) await b.screenshot({path: process.env.DUO_SHOT});
  console.log('Appearance and waving OK');
  const floor = async (page,n) => {
    await press(page,'i');
    await page.waitForFunction(()=>i.life.panel.page === 'floors');
    const point = await page.evaluate(n => {
      const b = i.life.panel.canvas.getBoundingClientRect();
      return [b.left + (75 + (n-1)%3*182)*b.width/610, b.top + (175+Math.floor((n-1)/3)*56)*b.height/556];
    },n);
    await page.mouse.click(...point);
    await page.waitForFunction(n=>i.life.visit?.floor?.number === n && !i.framework.transitioning,n);
  };
  await floor(a,2);
  await b.waitForFunction(() => !other().root.visible && other().state.interior.endsWith('_f2'));
  await floor(b,3);
  await a.waitForFunction(() => !other().root.visible && other().state.interior.endsWith('_f3'));
  const upstairsHp = await health();
  await hit();
  await frames(b,20);
  assert.equal(await health(),upstairsHp);
  await floor(b,2);
  await both(p => p.waitForFunction(() => other().root.visible && other().state.interior === i.current));
  await both(p => p.evaluate(() => {
    if (g.player.serialize().y > 3) throw Error('Saved in the sky');
  }));
  console.log('Same building: isolated floors, shared suite and safe saves OK');
  await leave(a);
  await b.waitForFunction(() => !other().root.visible && !other().state.interior);
  await leave(b);
  await both(p => p.waitForFunction(() => other().root.visible));
  await a.evaluate(() => {
    i.life.journal.board = 2;
    g.player.teleport({x:951,y:.358,z:126},Math.PI/2,false);
  });
  await b.waitForFunction(() => other().board && other().boardId === 2 && other().actor.state === 'paddle');
  await a.evaluate(() => {
    g.player.teleport({x:910,y:.12,z:140},0,false);
    window.car = g.vehicles.spawn('suv',{x:908.4,y:.035,z:140},0,{color:0x2557a8});
  });
  await frames(a,30);
  await press(a,'f');
  await a.waitForFunction(() => g.player.isMounted);
  await b.waitForFunction(() => other().car?.id === 'suv' && !other().board && other().actor.state === 'drive');
  await a.keyboard.down('w');
  await b.waitForFunction(() => other().state.forwardSpeed > 2 && other().car.wheels[0].rotation.x > 0);
  await a.keyboard.down('d');
  await b.waitForFunction(() => Math.abs(other().car.wheels[0].rotation.y) > .08 && !other().car.wheels[2].rotation.y);
  await a.keyboard.up('d');
  await a.keyboard.up('w');
  await a.keyboard.down('s');
  await b.waitForFunction(() => other().state.forwardSpeed < -.5);
  const spin = () => b.evaluate(() => other().car.wheels[0].rotation.x);
  const before = await spin();
  await frames(b, 15);
  assert((await spin()) < before);
  await a.keyboard.up('s');
  await press(a,'f');
  await b.waitForFunction(() => !other().car.root.visible && !other().state.driving);
  // Clear the test SUV from the launch lane before live projectile checks.
  await a.evaluate(() => g.vehicles.despawn(window.car));
  console.log('Surf, SUV, steering, forward/reverse, dismount OK');
  await both((p,index) => p.evaluate(index => {
    g.player.teleport({ x: index ? 961 : 963.42, y:.844, z:316.15 }, Math.PI, false);
    g.camera.setOrbit(-.645,.32);
    g.camera.snap();
  },index));
  await frames(a,22);
  await press(a,'e');
  await press(a,'Enter');
  await a.waitForFunction(() => i.life.boating.active);
  await b.waitForFunction(() => other().state.emote === 'helm' && other().launch?.root.visible && other().actor.state === 'drive');
  await a.keyboard.down('w');
  await b.waitForFunction(() => other().root.position.x > 972);
  await a.keyboard.up('w');
  await press(a,'j');
  await b.waitForFunction(() => !other().launch.root.visible && other().state.emote !== 'helm');
  await a.waitForFunction(() => !i.life.boating.active && !g.input.isBlocked);
  console.log('Helm, boat motion and return to the pier OK');
  await press(a, 'k');
  await press(a, 'o');
  assert(await a.evaluate(() => i.life.finder.active && !mp.panel.modalOpen));
  await press(a, 'k');
  await press(a, 'o');
  assert(await a.evaluate(() => mp.panel.modalOpen));
  await press(a, 'o');
  await a.evaluate(() => mp.disconnect());
  await b.waitForFunction(() => !mp.avatars.size && mp.latestPlayers.size === 1);
  await press(a, 'o');
  const fields = a.locator('.mp-connect-row input');
  await fields.nth(0).fill('Alice');
  await fields.nth(1).fill('COAST7');
  await a.locator('.mp-mode-card .mp-btn').first().click();
  await both(p => p.waitForFunction(() => mp.activeEvent?.mode === 'koth' && mp.latestPlayers.size === 2));
  console.log('Starting a room event on the join acknowledgement OK');
  // Two independent WebGL clients. Hold aim, then fire a single real rifle
  // round and compare the spectator's muzzle and impact to both source frames.
  await both((p, j) => p.evaluate(j => {
    g.player.teleport({ x: 922, y: .12, z: j ? 125 : 132 }, Math.PI / 2, false);
    g.camera.setOrbit(-Math.PI / 2, .075);
    g.camera.snap();
    g.debug.run('wanted.clear');
    g.debug.run('police.clear');
  }, j));
  await frames(a, 15);
  await a.evaluate(() => {
    g.weapons.give('rifle', 60);
    g.weapons.equip('rifle');
    g.input.setAim(true);
  });
  await b.waitForFunction(() => {
    const av = other();
    return av?.root.visible && av.actor.state === 'aim' && av.state.weaponId === 'rifle'
      && Number.isFinite(av.state.aimPitch) && av.actor.root.getObjectByName('rifle_Tip');
  });
  await b.evaluate(() => {
    const av = other(), particles = g.particles;
    const update = particles.update.bind(particles);
    particles.update = dt => {
      update(dt);
      if (!av.actor.firing || !particles.tracerCount || window.observed) return;
      const tip = av.actor.root.getObjectByName('rifle_Tip');
      const point = tip.getWorldPosition(av.pos.clone());
      const shot = particles.tracers.pool.find(t => t.age === 0 && point.distanceTo(t.from) < .01);
      if (!shot) return;
      window.observed = { positionError: point.distanceTo(shot.from), end: shot.to.toArray(),
        direction: tip.getWorldDirection(point).toArray(), flash: particles.flash.active };
      particles.update = update;
    };
  });
  const shot = await a.evaluate(() => {
    let actual;
    const off = g.events.on('weapon:fired', e => {
      if (e.shooter !== 'player') return;
      actual = { direction: e.direction, end: e.end };
    });
    g.weapons.fireOnce();
    off();
    return actual;
  });
  assert(shot?.end);
  await b.waitForFunction(() => window.observed);
  const seen = await b.evaluate(() => window.observed);
  assert(seen.flash && seen.positionError < .001);
  for (const [i, key] of ['x','y','z'].entries()) {
    assert(Math.abs(seen.end[i] - shot.end[key]) < .001, 'network trail missed the shot endpoint');
    assert(Math.abs(seen.direction[i] - shot.direction[key]) < .005, 'spectator muzzle points away from shot');
  }
  await a.evaluate(() => {
    g.input.setAim(false);
    g.weapons.equip('fists');
  });
  await b.waitForFunction(() => !other().actor.root.getObjectByName('rifle_Tip') && other().actor.state !== 'aim');
  console.log('Synced aim, visible recoil, first-frame flash, true muzzle, impact and holstering OK');
  // Airframes are separate from the beach boat and a remote player must
  // return to their normal character after each landing.
  for (const [kind, x, y, z] of [['helicopter',915,.24,-240.22], ['seaplane',965.4,.76,-232.65]]) {
    await a.evaluate(([x,y,z]) => {
      g.debug.run('wanted.clear');
      g.debug.run('police.clear');
      g.player.teleport({x,y,z},Math.PI,false);
    }, [x,y,z]);
    await a.waitForFunction(() => g.state.prompts.some(p => p.text.includes('驾驶')));
    await press(a,'e');
    await a.waitForFunction(kind => i.life.flight.run?.kind === kind,kind);
    await b.waitForFunction(kind => {
      const av = other();
      return av?.state.aircraft === kind && av.aircraft?.type === kind && !av.charPivot.visible && !av.launch?.root.visible;
    },kind);
    await a.evaluate(() => {
      const flight = i.life.flight, input = g.input;
      input.hold('KeyW');
      input.hold('Space');
      for (let n = 0; n < 241; n++) flight.fixedUpdate(1/60);
      input.hold('KeyD');
      for (let n = 0; n < 28; n++) flight.fixedUpdate(1/60);
    });
    await b.waitForFunction(() => {
      const av = other(), s = av.state;
      return s.y > 5 && Math.abs(s.bank) > .15 && Number.isFinite(s.nose) && av.aircraft?.main &&
        Math.abs(av.aircraft.root.rotation.z - s.bank) < .001 && s.weaponId === 'fists' && !s.emote;
    });
    await a.evaluate(() => ['KeyW','Space','KeyD'].forEach(k => g.input.release(k)));
    await press(a,'j');
    await b.waitForFunction(() => !other().state.aircraft && !other().aircraft && other().charPivot.visible);
  }
  console.log('Synced helicopter and floatplane, pitch, bank and disembarking OK');

  await both((p,j) => p.evaluate(j => {
    g.debug.run('wanted.clear');
    g.debug.run('police.clear');
    g.debug.run('player.heal');
    g.debug.run('player.armor',100);
    g.player.teleport({x:909,y:.11,z:j ? 165 : 130},j ? Math.PI : 0,false);
    g.camera.setOrbit(Math.PI,.03);
    g.camera.snap();
  },j));
  await a.waitForFunction(() => Math.abs(other().pos.z-165) < .18);
  await b.evaluate(() => {
    window.packets = [];
    const launch = g.weapons.launchers;
    const remote = launch.remote.bind(launch);
    launch.remote = (...args) => {
      remote(...args);
      const [,weapon,serial,point,,burst] = args;
      packets.push({weapon,serial,z:point.z,burst:!!burst,present:launch.rounds.some(r => r.serial === serial),hp:g.player.health});
    };
  });
  await a.evaluate(() => {
    g.weapons.give('rocket',4);
    g.weapons.equip('rocket');
    g.input.setAim(true);
  });
  await b.waitForFunction(() => other().actor.root.getObjectByName('rocket_Tip') && other().state.weaponId === 'rocket');
  const immediate = await a.evaluate(() => {
    const calls = [];
    const send = mp.transport.send.bind(mp.transport);
    mp.transport.send = msg => { if (['shoot','hit'].includes(msg.type)) calls.push(msg); send(msg); };
    g.input.setMouseWorld({x:909,y:1.03,z:165});
    g.events.on('weapon:detonated', e => window.lastBurst = e);
    const fired = g.weapons.fireOnce();
    g.input.setMouseWorld(null);
    g.input.setAim(false);
    mp.transport.send = send;
    return { fired, calls };
  });
  assert(immediate.fired && immediate.calls.length === 1 && immediate.calls[0].type === 'shoot');
  await b.waitForFunction(() => packets.length >= 2 && g.player.health < 100);
  const pair = await b.evaluate(() => packets);
  assert.equal(pair.length,2);
  assert.equal(pair[0].serial,immediate.calls[0].shotId);
  assert.equal(pair[0].serial,pair[1].serial);
  assert(pair[0].present && !pair[0].burst && pair[0].hp === 100);
  assert(!pair[1].present && pair[1].burst && Math.abs(pair[1].z - 165) < 1);
  console.log('Synced rocket spawn, delayed impact and damage in two WebGL clients OK');
  for (const page of pages) assert.deepEqual(await page.evaluate(() => g.debug.errors), []);
  assert.deepEqual(errors, []);
  console.log('Camera lock, lobby and disconnect OK');
} catch (e) {
  for (const p of pages) {
    console.log(await p.evaluate(() => window.g && [i.current, g.player.position.toArray(), g.player.health, g.state.prompts,
      window.packets, window.lastBurst, mp?.connState, other()?.state, other()?.root.visible, other()?.actor.state, g.debug.errors]).catch(() => 'page closed'));
  }
  throw e;
} finally {
  relay.kill();
  await browser?.close();
}
