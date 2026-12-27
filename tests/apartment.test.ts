import { describe, expect, it } from 'vitest';
import { Skillet } from '../src/systems/interiors/Skillet';
import { Journal } from '../src/systems/interiors/Journal';
import type { Place } from '../src/world/Places';

describe('apartment cooking', () => {
  it.each([12, 24, 30, 60, 90, 144])('keeps the two flip windows reachable at %i Hz', fps => {
    for (const fast of [false, true]) {
      const m = new Skillet();
      let top = 0, launches = 0, lastTurn = 0;
      for (let i = 0; i < fps * 15 && !m.done; i++) {
        const flip = !m.flying && m.heat >= Skillet.target - .5 / fps;
        if (flip) launches++;
        m.step(1 / fps, fast, flip);
        top = Math.max(top, m.cakeY);
        expect(m.turn).toBeGreaterThanOrEqual(lastTurn);
        lastTurn = m.turn;
      }
      expect(m.passed).toBe(true);
      expect(m.score).toBeGreaterThanOrEqual(85);
      expect(top).toBeGreaterThan(.47);
      expect(m.cakeY).toBe(0);
      expect(launches).toBe(2);
      expect(m.served).toBe(true);
      expect(m.turn).toBe(2);
    }
  });

  it('does not flip while airborne or salvage a burnt side', () => {
    const cake = new Skillet();
    cake.step(3.3, false, false);
    expect(cake.inZone).toBe(true);
    cake.step(.04, false, true);
    for (let k = 0; k < 15; k++) cake.step(.04, true, true);
    expect(cake.side).toBe(1);
    expect(cake.heat).toBeCloseTo(0);
    cake.step(6, false, false);
    cake.step(.5, false, true);
    expect(cake.burnt).toBe(true);
    expect(cake.flying).toBe(false);
    expect(cake.served).toBe(false);
    expect(cake.passed).toBe(false);
    expect(cake.done).toBe(true);
  });
  it('pressing flip as soon as the pan lands cannot win', () => {
    const cake = new Skillet();
    for (let j = 0; j < 50; j++) cake.step(.05, false, true);
    expect(cake.done).toBe(true);
    expect(cake.passed).toBe(false);
    expect(cake.served).toBe(false);
    expect(cake.score).toBe(0);
  });
});

describe('furnishing and photography', () => {
  const sites = [
    { id: 'north', seed: 32, venue: 'apartment' },
    { id: 'west', seed: 224, venue: 'apartment' },
    { id: 'inn', seed: 667, venue: 'hotel' },
  ] as Place[];
  it('keeps choices per address with a single thumbnail per photograph', () => {
    const book = new Journal();
    const photo = 'data:image/jpeg;base64,/9j/' + 'AwAY'.repeat(270);
    book.develop('wheel', photo);
    book.home(sites[0]).set = 2;
    book.home(sites[0]).photo = 'wheel';
    book.home(sites[1]).set = 0;
    book.brunch = 98;
    expect(book.firstToday('breakfast', 7)).toBe(true);
    const saved = book.serialize();
    book.home(sites[0]).set = 1;
    const loaded = new Journal();
    loaded.restore(JSON.parse(JSON.stringify(saved)), sites);
    expect(loaded.home(sites[0])).toEqual({ set: 2, photo: 'wheel' });
    expect(loaded.home(sites[1])).toEqual({ set: 0 });
    expect(loaded.brunch).toBe(98);
    expect(loaded.firstToday('breakfast', 7)).toBe(false);
    expect(loaded.firstToday('breakfast', 8)).toBe(true);
    expect(JSON.stringify(saved.homes)).not.toContain(photo);
  });
  it('handles older saves, removed sites and bad picture references', () => {
    const book = new Journal();
    book.restore({ homes: { west: { set: 2, photo: 'https://example.org/bad' }, north: { set: -97 },
      inn: { set: 1 }, historic: { set: 0 } }, brunch: 103 }, sites);
    expect(book.brunch).toBe(0);
    expect([...book.homes]).toEqual([['west', { set: 2 }]]);
    book.restore({ visited: ['north'] }, sites);
    expect(book.homes.size).toBe(0);
    expect(book.home(sites[0])).toEqual({ set: 1 });
    expect(book.visited.has('north')).toBe(true);
  });
});
