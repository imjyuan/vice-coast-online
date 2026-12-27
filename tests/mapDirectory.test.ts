import { describe, expect, it } from 'vitest';
import { mapDirectory, searchMap, type MapFilter } from '../src/ui/MapDirectory';
import { createPlaces } from '../src/world/Places';
import { directory } from '../src/world/interiors/Floors';

const places = createPlaces([], [
  { x:520,z:150,w:22,d:26,h:51.2,style:'artDeco',facing:'E' },
  { x:520,z:85,w:22,d:26,h:51.2,style:'artDeco',facing:'E' },
], []);
const hotel = places[0];
const index = mapDirectory(places, [
  { id:'speedboat', name:'码头', door:{x:580,y:0,z:50}, address:'驾驶快艇' },
  { id:'roof', name:'观景露台', door:hotel.door, address:hotel.name },
]);
const search = (q: string, mode: MapFilter = 'near') => searchMap(index, hotel.door, new Set([hotel.id]), q, mode);

describe('Street and lift directory', () => {
  it('finds a street address with and without the spaces on the sign', () => {
    expect(search(hotel.address)[0].destination.id).toBe(hotel.id);
    expect(search(hotel.address.replaceAll(' ', ''))[0].destination.id).toBe(hotel.id);
    expect(search(hotel.name)[0].floor).toBeUndefined();
    expect(search('北岬灯塔')[0].destination.id).toBe('north_light');
  });
  it('combines a venue with a specific activity on a single floor', () => {
    const floor = directory(hotel).find(f => f.type === 'billiards')!;
    for (const q of ['酒店 台球','酒店台球','Ｐｏｏｌ', hotel.name + ' ' + floor.number + '楼 桌球']) {
      const hit = search(q)[0];
      expect(hit.floor).toEqual({address:hotel.id,stop:floor.number+'F',name:floor.name});
      expect(hit.distance).toBeCloseTo(0);
    }
    expect(search('酒店 台球 影院')).toEqual([]);
    expect(search('酒店 17f')).toEqual([]);
    expect(search('酒店 2层')[0].floor?.stop).toBe('2F');
    expect(search('天台').map(h=>h.floor?.stop)).toEqual(['RF','RF']);
  });
  it('preserves distance order and separates outings and new addresses', () => {
    expect(search('')).toHaveLength(places.length);
    const hits = search('酒店');
    expect(hits[0].visited).toBe(true);
    expect(hits[0].distance).toBeLessThan(hits[1].distance);
    expect(search('', 'new')).toHaveLength(places.length-1);
    expect(search('酒店','new')[0].destination.id).toBe(places[1].id);
    expect(search('快艇','new')).toEqual([]);
    expect(search('快艇')[0].venue).toBeUndefined();
    expect(search('', 'trips').map(h=>h.destination.id)).toEqual(['speedboat']);
  });
});
