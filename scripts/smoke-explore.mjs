import { strict as assert } from 'node:assert';
import { withGame } from './game-preview.mjs';

// Only this test browser's isolated storage is used. Both slots survive a
// reload, including the destination floor and per-apartment decor.
await withGame(async (page, errors) => {
  const frames = n => page.evaluate(n => new Promise(resolve => {
    const next = () => --n <= 0 ? resolve() : requestAnimationFrame(next);
    requestAnimationFrame(next);
  }), n);
  const press = async key => {
    await page.keyboard.down(key);
    await frames(2);
    await page.keyboard.up(key);
    await frames(3);
  };
  const ready = () => page.waitForFunction(() => window.__GAME_READY__ && !document.getElementById('loading'), null, {timeout:120000});
  const reload = async () => { await page.reload(); await ready(); };
  const button = label => page.locator('.title .menu-button').filter({hasText:label}).click();
  const playing = () => page.waitForFunction(() => !window.__game.input.isBlocked);
  const stop = () => page.evaluate(() => window.__game.navigation.floorTarget?.stop);
  await button('开始新游戏');
  await page.waitForFunction(() => window.__game.debug.run('cutscene.playing') === 'm1_gate');
  await page.evaluate(() => window.__game.debug.run('cutscene.skip'));
  await playing();
  await frames(8);
  const story = await page.evaluate(() => {
    const g = window.__game;
    g.player.entity.medkits = 4;
    if (!g.save.save()) throw Error('Story save failed');
    return localStorage.getItem('leonida.save.main');
  });
  assert(story);
  await reload();
  await button('自由漫游');
  await playing();
  await frames(16);
  assert.deepEqual(await page.evaluate(() => {
    const g = window.__game;
    const apt = g.world.city.places.find(p => p.venue==='apartment');
    g.interiors.life.journal.home(apt).set = 2;
    g.player.entity.medkits = 1;
    return [g.save.activeSlot,g.missions.active,g.state.objective];
  }),['roam',null,null]);

  await press('m');
  const field = page.locator('.map-search');
  const rows = page.locator('.map-place');
  await field.waitFor();
  assert.equal(await rows.count(),await page.evaluate(() => window.__game.world.city.places.length));
  for (const [term,ids] of [
    ['北湾机场',['helipad','plane']],['飞行器',['helipad','plane']],['水上飞机',['plane']],
    ['枪械店',['gunstore']],['火箭炮',['gunstore']],['榴弹',['gunstore']],['武器店',['gunstore']],
  ]) {
    await field.fill(term);
    assert.deepEqual(await rows.evaluateAll(rs => rs.map(r => r.dataset.address).sort()),ids,term);
  }
  await page.locator('.map-shortcuts button').filter({hasText:'空港'}).click();
  assert.equal(await rows.count(),2);
  await page.locator('.map-shortcuts button').filter({hasText:'武器'}).click();
  assert.equal(await rows.first().getAttribute('data-address'),'gunstore');
  await field.fill('台球');
  assert.equal(await rows.count(),140);
  const door = await rows.first().getAttribute('data-address');
  const floor = await rows.first().getAttribute('data-stop');
  await field.press('Enter');
  await playing();
  assert.equal(await stop(),floor);
  await press('p');
  assert.equal(await page.evaluate(() => localStorage.getItem('leonida.save.main')),story);
  await reload();
  await button('继续漫游');
  await playing();
  assert.equal(await stop(),floor);
  assert.deepEqual(await page.evaluate(() => {
    const g=window.__game, b=g.interiors.life.journal;
    return [g.save.activeSlot,g.missions.active,g.player.entity.medkits,Array.from(b.homes.values())[0].set];
  }),['roam',null,1,2]);
  await page.evaluate(id => {
    const g=window.__game, p=g.world.city.places.find(p=>p.id===id);
    g.player.teleport({...p.door,y:p.door.y+.11},p.doorHeading+Math.PI,false);
  },door);
  await frames(16);
  await press('e');
  const arrival = id => page.waitForFunction(id => {
    const i=window.__game.interiors;
    return i.current===id && !i.framework.transitioning;
  },id);
  await arrival(door);
  await press('i');
  assert.equal(await page.evaluate(() => {
    const panel=window.__game.interiors.life.panel;
    return panel.stops[panel.selected].number;
  }),floor);
  await press('Enter');
  await arrival(door+'_f'+parseInt(floor));
  assert.equal(await stop(),undefined);
  assert(await page.evaluate(() => window.__game.interiors.life.visit.spots.some(s=>s.action==='cue')));

  await press('m');
  await field.fill('天台');
  assert.equal(await rows.count(),23);
  await field.press('Escape');
  await field.press('Escape');
  await playing();
  // Switching to the story from a live session must not import the last room.
  await press('Escape');
  // Unlocking the pointer is asynchronous. Wait until the browser can target
  // the actual menu before sending the next click, including on slow GPUs.
  await page.waitForFunction(() => !document.pointerLockElement && window.__game.ui.isPaused);
  // Exercise a delayed lock grant after the pause UI has taken control.
  await page.evaluate(async () => {
    const canvas=window.__game.canvas;
    try { await canvas.requestPointerLock(); } catch { /* some browsers require a new gesture */ }
  });
  await frames(4);
  assert(await page.evaluate(() => !document.pointerLockElement && window.__game.ui.isPaused));
  await page.locator('.pause .menu-button').filter({hasText:'返回主菜单'}).click();
  await page.locator('.title:not([hidden])').waitFor();
  await frames(3);
  await button('继续剧情');
  // Check the resumed slot and mission before asserting restored state.
  await page.waitForFunction(() => window.__GAME_READY__ && !document.getElementById('loading') &&
    window.__game.save.activeSlot === 'main' && window.__game.missions.active === 'm1', null, {timeout:120000});
  assert.deepEqual(await page.evaluate(() => {
    const g = window.__game;
    return [g.save.activeSlot,g.player.entity.medkits,g.interiors.current,g.interiors.life.journal.homes.size];
  }),['main',4,null,0]);
  assert.deepEqual(errors,[]);
  console.log('Separate story and roam saves, restored navigation,',door,floor,'and story resume passed');
}, {startStory:false});
