import { readFileSync } from 'node:fs';
import { Box3, BoxGeometry, Group, Mesh, MeshStandardMaterial } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadSharedClips, sharedRigs } from '../scripts/sharedRigAssets';
import { prepareCarModel } from '../src/gfx/CarModel';

const read = (name: string) => readFileSync(`public/models/${name}.glb`);

describe('published NPC assets', () => {
  it('preserves geometry, materials, skin and joint order in Three.js', async () => {
    const pack = loadSharedClips(read('player_heroine'));
    for (const name of sharedRigs) {
      const source = read(name);
      const packed = pack(source);
      expect(packed.length).toBeLessThan(source.length);
      const original = JSON.parse(source.toString('utf8', 20, 20 + source.readUInt32LE(12)));
      const parsed = await new GLTFLoader().parseAsync(Uint8Array.from(packed).buffer, '');
      const json = JSON.parse(packed.toString('utf8', 20, 20 + packed.readUInt32LE(12)));
      for (const key of ['nodes', 'materials', 'skins', 'meshes', 'scenes']) {
        expect(json[key]).toEqual(original[key]);
      }
      expect(parsed.animations).toHaveLength(0);
      const start = 28 + source.readUInt32LE(12);
      const payload = packed.subarray(28 + packed.readUInt32LE(12), 28 + packed.readUInt32LE(12) + json.buffers[0].byteLength);
      expect(payload.equals(source.subarray(start, start + payload.length))).toBe(true);
    }
  });

  it('keeps custom animations intact when a rig is re-exported with a changed clip', () => {
    const pack = loadSharedClips(read('player_heroine'));
    const modified = read(sharedRigs[0]);
    modified[modified.length - 8] ^= 1;
    expect(pack(modified)).toBe(modified);
  });
});

describe('vehicle batching', () => {
  it('retains placement and paint while grouping body meshes', async () => {
    const root = new Group();
    const paint = new MeshStandardMaterial({ name: 'Body_Color' });
    for (const x of [1, -1]) {
      const m = new Mesh(new BoxGeometry(0.5, 1, 1), paint);
      m.position.set(x, 0.25, 0.5);
      root.add(m);
    }
    root.updateMatrixWorld(true);
    const car = await prepareCarModel(root);
    expect(car.children).toHaveLength(1);
    expect((car.children[0] as Mesh).material).toBe(paint);
    expect(new Box3().setFromObject(car)).toEqual(new Box3().setFromObject(root));
  });
});

describe('model startup', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('reports completion for each active asset and only tries backup rigs after both heroes fail', async () => {
    vi.stubGlobal('window', {});
    const fixture = await new GLTFLoader().parseAsync('{"asset":{"version":"2.0"},"scenes":[{}]}', '');
    const load = vi.spyOn(GLTFLoader.prototype, 'loadAsync').mockImplementation(async (url) => {
      if (url.endsWith('player_custom_female.glb') || url.endsWith('player_heroine.glb')) throw new Error('absent');
      return fixture;
    });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { preloadModels, getLoadedModel } = await import('../src/gfx/ModelAssets');
    const progress: number[] = [];
    let total = 0;
    await preloadModels((done, all) => { progress.push(done); total = all; });
    expect(progress).toEqual(Array.from({ length: total + 1 }, (_, i) => i));
    expect(load).toHaveBeenCalledTimes(total + 1);
    expect(getLoadedModel('player_main')).toBeTruthy();
    expect(getLoadedModel('player_xbot')).toBeNull();
    expect(getLoadedModel('npc_soldier')).toBeNull();
  });
});
