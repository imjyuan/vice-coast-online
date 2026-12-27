import { describe, it, expect } from 'vitest';
import { directory, roomId, storeys } from '../src/world/interiors/Floors';
import { createPlaces } from '../src/world/Places';
import { Journal } from '../src/systems/interiors/Journal';
import { Pool, SHOTS, TABLE } from '../src/systems/interiors/Pool';

const addresses = createPlaces([], [
  { x:520,z:150,w:22,d:26,h:51.2,style:'artDeco',facing:'E' },
  { x:520,z:85,w:22,d:26,h:28.4,style:'artDeco',facing:'E' },
],[]);
const hotels=addresses.filter(p=>p.source==='bay');

describe('Upper floors',()=>{
  it('preserves the public door and gives every storey a stable, distinct room',()=>{
    expect(storeys(hotels[0])).toBe(16);
    expect(storeys(hotels[1])).toBe(9);
    expect(directory(addresses.at(-1)!)).toEqual([]);
    const upper=directory(hotels[0]);
    expect(upper).toHaveLength(15);
    expect(upper).toEqual(directory({...hotels[0]}));
    expect(new Set(upper.map(f=>f.type)).size).toBe(15);
    expect(upper[0].type).toBe('suite');
    expect(roomId(hotels[0],1)).toBe(hotels[0].id);
    const ids=hotels.flatMap(p=>directory(p).map(r=>r.id));
    expect(new Set(ids).size).toBe(23);
    expect(ids.every(id=>/^[a-z0-9_-]{1,60}$/i.test(id))).toBe(true);
  });
  it('does not award street stamps for other floors or carry them across addresses',()=>{
    const book=new Journal();
    const address=hotels[1].id, id=roomId(hotels[1],3);
    book.restore({visited:[address,id],floors:[id,address,roomId(hotels[1],13)],lightsOff:[id,'bad'],balls:12},addresses);
    expect([...book.visited]).toEqual([address]);
    expect([...book.floors]).toEqual([id]);
    expect([...book.lightsOff]).toEqual([id]);
    expect(book.balls).toBe(0);
    book.balls=5;
    const next=new Journal();
    next.restore(book.serialize(),addresses);
    expect(next.serialize()).toEqual(book.serialize());
    next.restore({visited:[address]},addresses);
    expect(next.floors.size).toBe(0);
    expect(next.balls).toBe(0);
  });
});

function settle(pool:Pool,rate=60) {
  for (let i=0;pool.moving && i<rate*8;i++) pool.tick(1/rate);
  expect(pool.moving).toBe(false);
  expect(pool.balls.every(b=>Number.isFinite(b.x+b.z+b.u+b.v))).toBe(true);
}

describe('Six-ball practice',()=>{
  it('previews the first collision and keeps the result independent of display refresh rate',()=>{
    const states=[24,60,144].map(rate=>{
      const m=new Pool();
      const aim=m.aim();
      expect(aim.object).toBe(m.balls[1]);
      expect(Math.hypot(aim.x-m.balls[1].x,aim.z)).toBeCloseTo(2*TABLE.ball,6);
      m.shoot();m.shoot();
      expect(m.shots).toBe(1);
      settle(m,rate);
      expect(m.contacts).toBeGreaterThanOrEqual(5);
      return m.balls;
    });
    expect(states[0]).toEqual(states[1]);
    expect(states[1]).toEqual(states[2]);
  });
  it('re-spots scratches on free cloth, even with an object at the head spot',()=>{
    const m=new Pool();
    Object.assign(m.balls[1],{x:-.641,z:0});
    Object.assign(m.balls[0],{x:0,z:.38});
    m.angle=Math.PI/2;
    m.shoot();
    settle(m);
    expect(m.scratches).toBe(1);
    expect(m.sunk).toBe(0);
    expect(m.balls[0].down).toBe(false);
    expect(Math.abs(m.balls[0].z)).toBeGreaterThan(2*TABLE.ball);
  });
  it('pockets a colour through the side and ends a rack exactly once',()=>{
    const m=new Pool();
    for (const b of m.balls.slice(2)) b.down=true;
    Object.assign(m.balls[0],{x:0,z:0});
    Object.assign(m.balls[1],{x:0,z:.4});
    m.angle=Math.PI/2;
    m.shoot();
    settle(m);
    expect(m.sunk).toBe(6);
    expect(m.done).toBe(true);
    m.shoot();
    expect(m.shots).toBe(1);
  });
  it('limits an unfinished game and never charges for invalid control input',()=>{
    const m=new Pool();
    m.angle=NaN;m.shoot();
    expect(m.shots).toBe(0);
    m.angle=Math.PI;
    m.power=0;
    m.shots=SHOTS-1;
    m.shoot();
    expect(m.done).toBe(false);
    settle(m);
    expect(m.done).toBe(true);
    expect(m.sunk).toBe(0);
  });
});
