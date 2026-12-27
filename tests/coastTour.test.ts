import { describe, expect, it, vi } from 'vitest';
import { PerspectiveCamera, Vector3 } from 'three';
import type { Game } from '../src/core/Game';
import type { CoastPanel } from '../src/systems/interiors/CoastPanel';
import { Journal } from '../src/systems/interiors/Journal';
import { COMMISSIONS, FILM_BONUS, framed, nearbyPhoto, PHOTO_FEE, validThumbnail } from '../src/systems/interiors/PhotoTour';
import { nextStop, PilotLog, RESCUE_RADIO } from '../src/systems/interiors/PilotLog';
import { createPlaces, type Place } from '../src/world/Places';

const [hotel] = createPlaces([], [{x: 532, z: 66, w: 25, h: 34, d: 26, facing: 'E', style: 'artDeco'}], []);
const photo = (s = 'A') => 'data:image/jpeg;base64,/9j/' + s.repeat(100) + '/9k=';

describe('coast photography', () => {
  it('requires both a matching location and a valid projection, aim and lens', () => {
    for (const shot of COMMISSIONS.filter(c => c.radius)) {
      expect(nearbyPhoto(shot.spot, [])?.id).toBe(shot.id);
      expect(nearbyPhoto({...shot.spot, y: shot.spot.y + 4}, [])).toBeUndefined();
      const camera = new PerspectiveCamera(shot.lens, 16/9, .05, 2000);
      camera.position.copy(shot.spot);
      camera.position.y += 1.57;
      camera.lookAt(new Vector3().copy(shot.target));
      camera.updateMatrixWorld();
      expect(framed(shot, camera), shot.id).toBe(true);
      camera.rotateY(Math.PI);
      camera.updateMatrixWorld();
      expect(framed(shot, camera)).toBe(false);
      camera.lookAt(new Vector3().copy(shot.target));
      camera.fov = shot.lens * 2;
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      expect(framed(shot, camera)).toBe(false);
    }
  });

  it('puts the camera clear of either roof edge and rejects an adjacent ledge or street', () => {
    const t = hotel.roof!;
    for (const sign of [-1,1]) {
      const site = { ...hotel, roof: { ...t, sign } };
      const work = nearbyPhoto(t.center, [site]);
      expect(work?.id).toBe('decks');
      expect((work!.drone!.x - t.center.x) * sign).toBeGreaterThan(t.hx);
      expect(work!.drone!.y).toBeGreaterThan(t.center.y + 20);
      expect(nearbyPhoto({ ...t.center, x: t.center.x + t.hx + .32 }, [site])).toBeUndefined();
      expect(nearbyPhoto(hotel.door, [site])).toBeUndefined();
    }
  });

  it('awards each target and the final bonus once, replaces retakes and filters unsafe saved values', () => {
    const b = new Journal();
    const amount = COMMISSIONS.reduce((sum, c) => sum + b.develop(c.id, photo()), 0);
    expect(amount).toBe(COMMISSIONS.length * PHOTO_FEE + FILM_BONUS);
    expect(b.develop('wheel', photo('B'))).toBe(0);
    expect(b.photos.get('wheel')).toBe(photo('B'));
    expect(b.develop('unlisted', photo())).toBe(0);
    const data = b.serialize();
    const loaded = new Journal();
    loaded.restore(data, []);
    expect(loaded.photos).toEqual(b.photos);
    expect(loaded.develop('decks', photo())).toBe(0);
    for (const invalid of ['https://invalid.test/picture', 'data:image/svg+xml,' + 'x'.repeat(256), photo().repeat(1000), 99]) {
      expect(validThumbnail(invalid)).toBe(false);
      loaded.restore({ ...data, photos: { ...data.photos, wheel: invalid, extra: photo() } }, []);
      expect(loaded.photos.has('wheel')).toBe(false);
      expect(loaded.photos.has('extra')).toBe(false);
    }
  });
});

describe('last ferry', () => {
  const place = (id: string, venue: Place['venue'], x: number): Place =>
    ({ ...hotel, id, venue, door: { x, y: 0, z: 0 } });
  const docks = [place('far', 'books', 49), place('near', 'books', 1), place('agency', 'office', 6),
    place('rescue_100', 'rescue', 9), place(RESCUE_RADIO, 'rescue', 13), place('pier_pavilion', 'pier', 12)];
  const position = { x: 0, y: 0, z: 0 };
  it('routes to a nearby clue by venue, but only accepts the correct radio station', () => {
    expect([0,1,2,3,4].map(i => nextStop(docks, position, i)?.id)).toEqual(['near','agency',RESCUE_RADIO,'pier_pavilion',undefined]);
    expect(nextStop(docks.filter(p => p.id !== RESCUE_RADIO), position, 2)).toBeUndefined();
  });

  it('rejects skips and wrong answers, survives a reload and never repeats the treasure or outfit unlock', () => {
    const save = vi.fn(() => true), pay = vi.fn();
    const game = { economy: {add: pay}, save: {save}, audio: {play: vi.fn()}, world: {city: { places: docks }}, player: { position } } as unknown as Game;
    const choose = vi.fn();
    const panel = { choose, note: vi.fn() } as unknown as CoastPanel;
    const last = () => choose.mock.calls.at(-1)![3] as (answer: number) => void;
    const b = new Journal();
    const log = new PilotLog(game, panel, b);
    log.inspect('locker');
    expect(b.log).toBe(0);
    log.inspect('ledger');
    log.inspect('survey');
    last()(0);
    expect(b.log).toBe(1);
    log.inspect('survey');
    last()(1);
    expect(b.log).toBe(2);
    const loaded = new Journal();
    const outfits = { lucia: 4, jason: 4 };
    loaded.restore({ ...b.serialize(), outfits }, docks);
    expect(loaded.outfits).toEqual({ lucia: 0, jason: 0 });
    const progress = new PilotLog(game, panel, loaded);
    expect(progress.radio(docks[3])).toBe(false);
    expect(progress.radio(docks[4])).toBe(true);
    expect(progress.radio(docks[4])).toBe(false);
    progress.inspect('locker');
    last()(1);
    expect(pay).not.toHaveBeenCalled();
    progress.inspect('locker');
    const unlock = last();
    unlock(2);
    unlock(2);
    progress.inspect('locker');
    expect(pay).toHaveBeenCalledExactlyOnceWith(680, 'coast_log');
    expect(save).toHaveBeenCalledTimes(4);
    expect(loaded.log).toBe(4);
    b.restore({ ...loaded.serialize(), outfits }, docks);
    expect(b.outfits).toEqual(outfits);
  });
});
