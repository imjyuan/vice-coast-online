import { describe, expect, it } from 'vitest';
import { LANDMARKS } from '../src/data/landmarks';
import type { BuildingRecord } from '../src/gfx/BuildingBuilder';
import { Activity, Breakwater } from '../src/systems/interiors/Activities';
import { Journal, metres } from '../src/systems/interiors/Journal';
import { along, createPlaces, RESCUE_STATIONS } from '../src/world/Places';

const example: BuildingRecord = { x: 700, z: 50, w: 22, d: 12, h: 9, facing: 'N', style: 'artDeco' };
const blocks: BuildingRecord[] = [example, { ...example, x: 735 }, { ...example, x: 360 }, { ...example, x: 800 }];
const bay: BuildingRecord[] = [{ ...example, x: 578, facing: 'W' }];
const streets = createPlaces(blocks, bay, []);
const venues = createPlaces(blocks, bay, LANDMARKS);
const key = (letter = '') => ({ isDown: () => false, wasPressed: (code: string) => code === 'Key' + letter });

describe('walkable addresses', () => {
  it('registers each block, landmark, station, watchtower, pier and walk-through villa once', () => {
    expect(venues.length).toBe(blocks.length + bay.length + LANDMARKS.length + RESCUE_STATIONS.length + 4 + 3);
    expect(new Set(venues.map(p => p.id)).size).toBe(venues.length);
    expect(venues.filter(p => !p.interiorId).map(p => p.venue)).toEqual(['villa', 'beacon']);
    expect(venues.filter(p => p.venue === 'original')).toHaveLength(11);
    for (const p of venues) expect(p.id).toMatch(/^[a-z0-9_-]{1,60}$/i);
  });

  it('keeps door normals, stable identifiers and interior seeds across reordered building batches', () => {
    const reversed = createPlaces([...blocks].reverse(), bay, []);
    for (const p of streets) expect(reversed.find(v => v.id === p.id)?.seed).toBe(p.seed);
    const n = streets[0];
    expect(n.door.z).toBeCloseTo(example.z - example.d / 2 - n.setback);
    const west = streets[4];
    expect(west.venue).toBe('hotel');
    expect(along(west, 2, -west.setback).x).toBeCloseTo(bay[0].x - example.w / 2);
    expect(along(west, 2, 0).z).toBeCloseTo(example.z + 2);
  });
});

describe('exploration save data', () => {
  it('chooses a reachable store desk, and restores delivery and daily reward locks', () => {
    const b = new Journal();
    const from = streets[0];
    const d = b.offer(from, streets, 12)!;
    expect([streets[3].id, streets[4].id]).toContain(d.to);
    const dest = streets.find(p => p.id === d.to)!;
    expect(d.fee).toBe(40 + Math.round(metres(from.door, dest.door) * .64));
    b.delivery = d;
    expect(b.offer(streets[3], streets, 13)).toEqual(d);
    b.visited.add(from.id);
    b.lightsOff.add(dest.id);
    b.outfits.lucia = 2;
    b.board = 0;
    b.firstToday('coffee:' + from.id, 12);
    const restored = new Journal();
    restored.restore(JSON.parse(JSON.stringify(b.serialize())), streets);
    expect(restored.serialize()).toEqual(b.serialize());
    expect(restored.firstToday('coffee:' + from.id, 12)).toBe(false);
    expect(restored.firstToday('coffee:' + from.id, 13)).toBe(true);
    restored.delivery = null;
    restored.firstToday('post:' + from.id, 12);
    expect(restored.offer(from, streets, 12)).toBeNull();
    expect(restored.offer(from, streets, 13)).toBeTruthy();
    expect(restored.offer(from, [from], 13)).toBeNull();
  });

  it('discards missing, unserviceable and repriced routes without losing valid visited addresses', () => {
    const b = new Journal();
    const d = b.offer(streets[0], streets, 1)!;
    for (const change of [{from:'removed'}, {to:'ocean_villa'}, {to:d.from}, {to:streets[1].id},
      {to:streets[2].id}, {item:'???'}, {fee:d.fee + 1}]) {
      b.restore({delivery: {...d,...change}, visited: [d.from,'gone',d.from], lightsOff: 42, board: '0',
        prints: [0,3,5,.2], replies: [3], outfits: {lucia: -1, jason: 5}, savings: -99}, streets);
      expect(b.delivery).toBeNull();
      expect([...b.visited]).toEqual([d.from]);
      expect([...b.prints]).toEqual([0,3]);
      expect(b.replies.size + b.lightsOff.size + b.savings + b.outfits.jason + b.outfits.lucia).toBe(0);
      expect(b.board).toBe(-1);
    }
  });

  it('keeps transfers balanced and clears the account on a pre-banking save', () => {
    let cash = 550;
    const b = new Journal();
    const move = (n: number) => b.transfer(n, amount => {
      if (cash < amount) return false;
      cash -= amount;
      return true;
    }, amount => { cash += amount; });
    for (const n of [-100, 0, 1.5, NaN, 1000, Infinity]) expect(move(n)).toBe(false);
    expect(move(300)).toBe(true);
    const save = b.serialize();
    b.restore(save, streets);
    expect(move(-301)).toBe(false);
    expect(move(-250)).toBe(true);
    expect(cash).toBe(500);
    expect(cash + b.savings).toBe(550);
    b.restore(undefined, streets);
    expect(b.savings).toBe(0);
    expect(move(-1)).toBe(false);
  });

  it('requires owned postcards and a new day, and never issues duplicate replies after reload', () => {
    const b = new Journal();
    expect(b.postCard(0, 0)).toBe(false);
    b.prints.add(0);
    expect(b.postCard(0, 0)).toBe(true);
    expect(b.collectReply(0, 0)).toBe(false);
    b.restore(b.serialize(), streets);
    expect(b.postCard(0, 1)).toBe(false);
    expect(b.collectReply(0, 1)).toBe(true);
    b.restore(b.serialize(), streets);
    expect(b.collectReply(0, 2)).toBe(false);
  });
});

describe('coastal challenges', () => {
  it('avoids free hits during the preview and resets a failed memory sequence', () => {
    const game = new Activity('bouquet', 0);
    game.update(key('W'), 2.6);
    expect(game.score).toBe(0);
    game.update(key('W'), .1);
    expect(game.score).toBe(20);
    game.update(key('D'), .1);
    expect(game.score).toBe(0);
    game.update(key(), 2.7);
    for (let j = 0; j < 5; j++) game.update(key('W'), .05);
    expect([game.done,game.passed,game.score]).toEqual([true,true,100]);
  });
  it('distinguishes a completed dance from three misses at the coffee bar', () => {
    const dance = new Activity('dance', 0);
    for (let j = 0; j < 4; j++) {
      expect(dance.done).toBe(false);
      const seconds = Math.acos((.5 - dance.zone) / .48) / (2.04 + .29 * j);
      dance.update(key('E'),seconds);
    }
    expect([dance.done,dance.passed,dance.score]).toEqual([true,true,100]);
    const miss = new Activity('coffee',0);
    for (let j = 0; j < 3; j++) miss.update(key('E'),.24);
    expect([miss.done,miss.passed]).toEqual([true,false]);
  });
  it('substeps ball collisions through slow frames and freezes the final score', () => {
    const a = new Breakwater(), b = new Breakwater();
    a.step(1, 1);
    for (let j = 0; j < 120; j++) b.step(1/120, 1);
    expect(a.x).toBeCloseTo(b.x);
    expect(a.y).toBeCloseTo(b.y);
    expect(a.paddle).toBe(405);
    const game = new Activity('arcade', 1);
    game.arcade.tiles.fill(false, 0, 5);
    game.arcade.life = 0;
    game.update(key(), 5);
    expect([game.done,game.passed,game.score]).toEqual([true,true,5]);
  });
});
