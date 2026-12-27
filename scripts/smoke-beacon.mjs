import { strict as assert } from 'node:assert';
import { withGame } from './game-preview.mjs';

// The test steers the camera but uses normal movement, physics and control
// inputs. Teleports are used only to set up separate test cases.
await withGame(async page => {
  const frames = (n=4) => page.evaluate(n => new Promise(resolve => {
    const frame = () => --n <= 0 ? resolve() : requestAnimationFrame(frame);
    requestAnimationFrame(frame);
  }), n);
  const press = async key => {
    await page.keyboard.down(key);
    await frames(2);
    await page.keyboard.up(key);
    await frames();
  };
  const place = async (x,y,z,heading=Math.PI/2) => {
    await page.evaluate(({x,y,z,heading}) => {
      const g=window.__game;
      g.player.teleport({x,y,z},heading,false);
      g.camera.setOrbit(heading+Math.PI,.1);
      g.camera.snap();
    },{x,y,z,heading});
    await frames(16);
  };
  const height = () => page.evaluate(() => window.__game.player.position.y);
  const restore = async () => {
    const before = await page.evaluate(() => {
      const player=window.__game.player, data=player.serialize();
      player.deserialize(JSON.parse(JSON.stringify(data)));
      return data.y;
    });
    await frames(12);
    assert(Math.abs(before-await height()) < .26, 'wrong level after loading');
  };
  await page.locator('.title .menu-button').filter({hasText:'自由漫游'}).click();
  await page.waitForFunction(() => !window.__game.input.isBlocked);
  await page.evaluate(() => { window.__game.time.clockScale=0; });
  await place(925.22,.16,-282);
  await page.keyboard.down('Shift');
  await page.keyboard.down('w');
  try {
    await page.waitForFunction(() => window.__game.player.position.x>=980.95, null, {timeout:40000});
  } finally {
    await page.keyboard.up('w');
    await page.keyboard.up('Shift');
  }
  await frames(25);
  assert(await page.evaluate(() => {
    const g=window.__game;
    return g.interiors.life.journal.visited.has('north_light') && g.state.prompts.some(p=>p.text.includes('升降机'));
  }));
  await press('e');
  await frames(12);
  assert(await height()>18);
  await restore();
  await press('e');
  await frames(12);
  assert(await height()<1.7);
  console.log('Bridge, tower entrance, stamp, lift and return passed');

  await place(983.58,1.38,-284.51);
  await page.evaluate(() => {
    const game=window.__game;
    const steer=() => {
      const v=game.player.position, dx=v.x-984, dz=v.z+282;
      const correction = Math.max(-.67,Math.min(.67,(Math.hypot(dx,dz)-2.59)*1.33+.17));
      game.camera.setOrbit(Math.atan2(dx,dz)+Math.PI/2-correction,-.053);
      if (v.y<18.065) window.steerId=requestAnimationFrame(steer);
    };
    steer();
  });
  await page.keyboard.down('w');
  try {
    for (const h of [3,7,10,14,17,18.063]) {
      await page.waitForFunction(h=>window.__game.player.position.y>h,h,{timeout:16000});
    }
  } finally {
    await page.keyboard.up('w');
    await page.evaluate(()=>cancelAnimationFrame(window.steerId));
  }
  await frames(18);
  assert(await height()>18);
  for (const j of [10,30,58,78,89]) {
    const t=Math.PI-j*Math.PI/24;
    await place(984+2.6*Math.sin(t),1.48+j*.175,-282+2.6*Math.cos(t),t-Math.PI/2);
    await restore();
    if (j===30) {
      const before=await height();
      await page.evaluate(async () => {
        const g=window.__game, id=g.characters.active;
        await g.characters.switchTo(id==='lucia' ? 'jason' : 'lucia');
        if (g.characters.active===id) throw Error('switch blocked');
        await g.characters.switchTo(id);
      });
      await frames(12);
      assert(Math.abs(await height()-before)<.32,'wrong landing after character switch');
    }
  }
  console.log('Two complete turns, five save points and mid-stair character switch passed');

  await place(984,18.25,-278.63,0);
  const cash = () => page.evaluate(()=>window.__game.state.cash);
  const balance=await cash();
  for (let round=0; round<2; round++) {
    await press('e');
    await press('Enter');
    assert(await page.evaluate(()=>window.__game.interiors.life.watch.active));
    for (const [i,a] of [.93,-.232,2.154].entries()) {
      const bearing=() => page.evaluate(()=>window.__game.world.city.beacon.bearing);
      const target=await page.evaluate(()=>window.__game.world.city.beacon.target);
      assert.equal(target,i);
      // Use the same controls and tolerance as a player. Slow down near the mark.
      for (let attempt=0; attempt<3; attempt++) {
        const v=await bearing();
        if (Math.abs(v-a)<.05) break;
        const key = v<a ? 'a' : 'd';
        if (attempt) await page.keyboard.down('Shift');
        await page.keyboard.down(key);
        await page.waitForFunction(([a,key])=>{
          const angle=window.__game.world.city.beacon.bearing;
          return key==='a' ? angle>a-.023 : angle<a+.023;
        },[a,key],{timeout:9000});
        await page.keyboard.up(key);
        if (attempt) await page.keyboard.up('Shift');
        await frames(2);
      }
      assert(Math.abs(await bearing()-a)<.052);
      await press('Space');
      await frames();
    }
    assert(!await page.evaluate(()=>window.__game.interiors.life.watch.active));
    assert.equal(await cash(),balance+165);
    await press('Enter');
  }
  assert.deepEqual(await page.evaluate(()=>window.__game.debug.errors),[]);
  console.log('Two sets of three signals passed, daily reward paid once');
}, {startStory:false});
