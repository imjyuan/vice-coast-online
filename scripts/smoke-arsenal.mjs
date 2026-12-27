import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { withGame } from './game-preview.mjs';

export async function arsenalCheck(page) {
  const ready = () => page.waitForFunction(() => !window.__game.input.isBlocked);
  await page.evaluate(() => {
    const g = window.__game;
    g.debug.run('companion.dismiss');
    g.time.clockScale = 0;
    g.time.setHour(14);
    g.player.teleport({ x: 909, y: .12, z: 130 }, 0, false);
    g.camera.setOrbit(Math.PI, .13);
    g.camera.snap();
  });
  await page.keyboard.down('PageUp');
  await page.waitForFunction(() => window.__game.viewCamera.getWorldDirection(window.__game.player.position.clone()).y > .998);
  await page.keyboard.up('PageUp');
  const angle = await page.evaluate(() => {
    const g = window.__game;
    return { pitch: g.camera.pitch, eye: g.viewCamera.position.y, above: g.viewCamera.getWorldDirection(g.player.position.clone()).y };
  });
  assert.ok(angle.eye > .37 && angle.pitch < -1.47);
  await page.keyboard.press('Home');
  await page.waitForFunction(() => window.__game.camera.pitch > 0);
  assert.equal(await page.evaluate(() => window.__game.interiors.enter('gunstore')), true);
  await ready();

  // Buy from the live counter UI, including the switch to ammunition.
  // Restore the initial wallet and slots before testing the other route.
  const snapshot = await page.evaluate(() => {
    const g = window.__game, counter = g.shops.activeStore().layout.counter;
    const saved = { wallet: g.economy.serialize(), weapons: g.weapons.serialize() };
    g.player.teleport({ x: counter.x, y: 600.1, z: counter.z + .16 }, Math.PI, false);
    g.economy.add(25000, 'test');
    return saved;
  });
  await page.keyboard.press('e');
  const basket = [];
  for (const [id, price, refill, rounds] of [['rocket',8500,380,1],['grenade',6400,440,4],['revolver',2100,75,6]]) {
    const row = page.locator('.shop-row[data-item="' + id + '"]');
    await row.waitFor({ state: 'visible' });
    const balance = await page.evaluate(() => window.__game.economy.cash);
    assert.equal(await row.locator('.shop-row-action').textContent(), '购买');
    await row.click();
    assert.equal(await row.locator('.shop-row-action').textContent(), '补弹');
    const item = () => page.evaluate(id => {
      const g = window.__game;
      return { cash: g.economy.cash, ...g.weapons.ammo.slot(id) };
    }, id);
    assert.deepEqual(await item(), { cash: balance - price, mag: rounds, reserve: 0 });
    await row.click();
    assert.deepEqual(await item(), { cash: balance - price - refill, mag: rounds, reserve: rounds });
    basket.push(id);
  }
  await page.keyboard.press('Backspace');
  await ready();
  await page.evaluate(({ wallet, weapons }) => {
    window.__game.economy.deserialize(wallet);
    window.__game.weapons.deserialize(weapons);
  }, snapshot);

  const shop = await page.evaluate(() => {
    const g = window.__game;
    const shop = g.shops.activeStore();
    const stock = shop.interior.armory;
    const receipt = { count: 0, gear: [], ammo: [], armor: 0 };
    const listen = [
      g.events.on('robbery:completed', () => receipt.count++),
      g.events.on('pickup:collected', ({ kind, weaponId }) => {
        if (kind === 'weapon') receipt.gear.push(weaponId);
        if (kind === 'ammo') receipt.ammo.push(weaponId);
        if (kind === 'armor') receipt.armor++;
      }),
    ];
    const check = (ok, msg) => { if (!ok) throw new Error(msg); };
    const x = shop.layout.counter.x;
    const at = (x, z) => {
      g.player.teleport({ x, y: 600.1, z }, Math.PI, false);
      g.shops.update(1/60);
    };
    check(!stock.unlocked && stock.remaining === 9, 'public stock');
    at(x - 5.18, -3);
    check(stock.remaining === 9, 'taken before unlock');
    check(g.shops.rows().length === 9, 'catalogue');
    g.weapons.give('rifle', 30);
    g.debug.run('player.armor', 100);
    const clerk = shop.clerk;
    check(g.debug.run('robbery.start', 'gunstore'), 'hold-up did not start');
    check(g.debug.run('robbery.skip', 16), 'cash bag did not finish');
    check(!stock.unlocked && receipt.count === 1, 'cash unlocked guns');
    clerk.kill('player');
    check(stock.unlocked && stock.displays.every(s => s.marker.visible), 'register-first path failed');
    check(['01 轻武器 ×4', '02 重武器 ×4', '柜台防弹衣'].every(s => stock.guide.includes(s)), 'incomplete loot guide');
    g.events.emit('ped:died', { ped: clerk, source: 'player' });
    check(receipt.count === 1, 'double cash payout');
    check(!g.debug.run('robbery.start', 'gunstore') && !g.shops.purchase('pistol').ok, 'dead clerk trade');
    for (const side of [-1, 1]) for (let i = 0; i <= 36; i++) at(x + side * 5.25, 3.6 - .2 * i);
    at(x - 1.55, -.97);
    check(stock.remaining === 0 && stock.displays.every(s => !s.goods.visible && !s.marker.visible), 'items left behind');
    check(stock.guide.includes('装备已拿齐'), 'missing clear notice');
    check(receipt.gear.length === 8 && receipt.ammo.length === 8 && receipt.armor === 1, 'inconsistent inventory');
    check(g.weapons.ammo.slot('rifle').reserve === 90 && g.weapons.ammo.slot('rocket').reserve === 4, 'duplicates or ammunition');
    check(g.player.serialize().spareArmor === 100, 'full vest lost');
    const weapons = g.weapons.serialize();
    g.weapons.deserialize(weapons);
    const hero = g.player.entity;
    hero.armor = 1;
    g.player.applyDamage({ amount: 3, type: 'bullet' });
    check(hero.spareArmor === 0 && hero.armor === 100, 'spare not equipped');
    at(x, -1.15);
    for (const stop of listen) stop();
    return { ...receipt, slots: weapons.slots.length, closed: shop.closedUntilDay };
  });
  assert.equal(shop.slots, 9);
  assert.equal(await page.evaluate(() => window.__game.interiors.exit()), true);
  await ready();
  const drained = await page.evaluate(async () => {
    const g = window.__game;
    g.wanted.machine.clear('debug');
    await g.interiors.enter('gunstore');
    const stock = g.shops.runtime('gunstore').interior.armory;
    const closed = !g.shops.activeStore() && !stock.unlocked && stock.remaining === 0;
    await g.interiors.exit();
    g.time.day++;
    await g.interiors.enter('gunstore');
    const store = g.shops.activeStore();
    const stocked = !!store?.clerk?.isAlive && !stock.unlocked && stock.remaining === 9;
    const hero = g.player;
    const clerk = store.clerk;
    const before = g.pickups.live.filter(p => p.pickupKind === 'cash').length;
    hero.teleport({ x: store.layout.counter.x + .35, y: 600.08, z: 2.07 }, Math.PI, false);
    g.camera.setOrbit(0, -.035);
    g.camera.snap();
    g.camera.update(.016);
    g.weapons.equip('sniper');
    g.physics.step(1/60);
    g.input.setMouseWorld({ x: clerk.position.x, y: clerk.position.y + 1.55, z: clerk.position.z });
    g.weapons.fireOnce();
    g.input.setMouseWorld(null);
    const killed = !clerk.isAlive && stock.unlocked && g.pickups.live.filter(p => p.pickupKind === 'cash').length > before;
    return { closed, stocked, killed, x:store.layout.counter.x, cash:g.economy.cash };
  });
  const {x, cash, ...status} = drained;
  assert.deepEqual(status, { closed: true, stocked: true, killed: true });
  await ready();
  // Walk the two aisles, round the counter and take the register cash.
  // No teleports between the fixtures: the real player capsule must fit.
  for (const [dx,z] of [[5.48,2.74],[5.48,-3.16],[5.48,1.79],[0,1.79],[-5.48,2.74],[-5.48,-3.16],
    [-5.48,.14],[-1.54,-.66],[0,-1.08]]) {
    const target = [x+dx,z];
    await page.evaluate(([x,z]) => {
      const g = window.__game, p = g.player.position;
      g.camera.setOrbit(Math.atan2(p.x-x,p.z-z), .14);
      g.camera.snap();
      g.camera.update(1/60);
      g.input.hold('KeyW');
    },target);
    try {
      await page.waitForFunction(([x,z]) => {
        const g = window.__game, p = g.player.position;
        if (Math.hypot(p.x-x,p.z-z) < .48) return true;
        g.camera.setOrbit(Math.atan2(p.x-x,p.z-z), .14);
        return false;
      },target,{ timeout:6000 });
    } finally {
      await page.evaluate(() => window.__game.input.release('KeyW'));
    }
  }
  const collected = await page.evaluate(async () => {
    const g = window.__game, stock = g.shops.runtime('gunstore').interior.armory;
    const result = {remaining:stock.remaining, cash:g.economy.cash, left:stock.displays.filter(s => s.goods.visible).map(s => s.id)};
    await g.interiors.exit();
    return result;
  });
  assert.equal(collected.remaining, 0, JSON.stringify(collected));
  assert(collected.cash > cash, 'cash was unreachable');
  await ready();
  await page.evaluate(() => {
    const g = window.__game;
    g.wanted.machine.clear('debug');
    g.player.teleport({ x: 909, y: .11, z: 130 }, 0, false);
    g.camera.setOrbit(Math.PI, .03);
    g.camera.snap();
  });
  for (const [key, id] of [['8','grenade'], ['9','revolver'], ['7','rocket']]) {
    await page.keyboard.press(key);
    await page.waitForFunction(id => window.__game.weapons.current === id, id);
  }
  await page.evaluate(() => window.__game.input.setAim(true));
  await page.waitForFunction(() => window.__game.camera.aimBlend > .99);
  const shots = await page.evaluate(() => {
    const g = window.__game;
    g.stop();
    const dt = 1 / 60, w = g.weapons, launch = w.launchers;
    const check = (ok, msg) => { if (!ok) throw new Error(msg); };
    const step = n => { for (let i = 0; i < n; i++) launch.update(dt); };
    const blasts = [];
    g.events.on('weapon:detonated', e => blasts.push(e));
    const target = w.spawnDummy(909, 165);
    g.physics.step(dt);
    g.input.setMouseWorld(target.chest(g.player.position.clone()));
    check(w.fireOnce(), 'rocket rejected');
    check(target.health === 100 && launch.rounds.length === 1 && blasts.length === 0, 'rocket was hitscan');
    step(10);
    const mid = launch.rounds[0].mesh.position.z;
    check(mid > 140 && mid < 148 && target.hits === 0, 'incorrect travel');
    step(30);
    check(target.hits === 1 && blasts.length === 1 && !launch.rounds.length, 'rocket missed or exploded twice');
    w.equip('grenade');
    g.input.setMouseWorld({ x: 909, y: .7, z: 168 });
    w.update(dt);
    check(launch.dots.visible && launch.dots.count > 1, 'trajectory missing');
    check(w.fireOnce(), 'grenade rejected');
    const origin = launch.rounds[0].mesh.position.clone();
    check(origin.y > 1 && origin.y < 2.2, 'freshly equipped launcher at feet');
    const preview = launch.dots.instanceMatrix.array;
    const end = (launch.dots.count-1)*16;
    const landing = origin.clone().set(preview[end+12], preview[end+13], preview[end+14]);
    for (let i = 0; i < 50; i++) {
      if (launch.rounds[0]?.bounces) break;
      step(1);
    }
    const first = launch.rounds[0].mesh.position.clone();
    check(first.distanceTo(landing) < .46 && first.z - origin.z > 10, 'grenade marker missed the first bounce');
    const bounces = launch.rounds[0]?.bounces;
    check(bounces > 0 && blasts.length === 1, 'no grenade bounce');
    step(140);
    check(!launch.rounds.length && blasts.length === 2, 'fuse');
    const next = w.spawnDummy(909, 152);
    g.physics.step(dt);
    w.equip('revolver');
    g.input.setMouseWorld(next.chest(g.player.position.clone()));
    check(w.fireOnce() && next.hits === 1 && w.ammo.slot('revolver').mag === 5, 'revolver hit');
    w.equip('grenade');
    w.fireOnce();
    check(launch.rounds.length === 1, 'relaunch');
    w.deserialize(w.serialize());
    check(!launch.rounds.length && !launch.dots.visible, 'load left projectile active');

    // Fire up into the actual kinematic patrol collider. Use a deterministic
    // spawn for reproducibility and retain the real physics and damage paths.
    g.debug.run('police.clear');
    g.debug.run('police.heli');
    const h = g.systems.get('police').helicopters[0];
    const hp = h.health;
    h.position.set(909, 45.5, 136);
    h.syncPose();
    g.physics.step(dt);
    g.camera.setOrbit(Math.PI,-1.438);
    g.camera.snap();
    g.camera.update(dt);
    w.equip('rocket');
    w.ammo.completeReload('rocket');
    g.input.setMouseWorld(h.position);
    check(w.fireOnce(), 'anti-air launch failed');
    step(17);
    check(h.health === hp && launch.rounds[0]?.mesh.position.y > 20, 'high shot was blocked or immediate');
    step(30);
    check(h.health < hp && blasts.length === 3 && blasts[2].point.y > 43, 'no helicopter hit');
    return { mid, bounces, bounceError:first.distanceTo(landing), impacts: blasts.map(e => e.point) };
  });
  return { angle, basket, shop, drained:status, collected, shots };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await withGame(async page => console.log('Arsenal', JSON.stringify(await arsenalCheck(page))));
}
