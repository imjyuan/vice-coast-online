import { readFileSync } from 'node:fs';
import { Box3, BoxGeometry, Group, Mesh, MeshStandardMaterial, SkinnedMesh, Vector3 } from 'three';
import { MeshoptDecoder } from 'meshoptimizer';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { prepareCarModel } from '../src/gfx/CarModel';
import { detailLevel, loadDetailLevels } from '../src/gfx/DetailLevels';
import { CAST_MOTIONS } from '../src/gfx/CastActor';
import { CAST_PATHS, MOTION_BANKS, motionBank, type CastKey } from '../src/gfx/ModelAssets';

// Node has Blob URLs but no image decoder. Only stub the browser bitmap step so
// Three still parses the embedded image, materials, skin and actual motion tracks.
beforeEach(() => {
  vi.stubGlobal('self', globalThis);
  vi.stubGlobal('createImageBitmap', async (blob: Blob) => {
    if (!blob.size) throw new Error('Empty embedded image');
    return { width: 1, height: 1, close: () => {} };
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.resetModules();
});

async function parseModel(url: string) {
  const bytes = readFileSync('public/' + url);
  const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(Uint8Array.from(bytes).buffer, '');
  const textures = gltf.parser.json.textures ?? [];
  for (let i = 0; i < textures.length; i++) expect(await gltf.parser.getDependency('texture', i)).toBeTruthy();
  return gltf;
}

describe('Blender aircraft', () => {
  it('loads articulated rotor, propeller, cabin, wings, windsock and cockpit meshes', async () => {
    const { scene } = await parseModel('./models/zephyr.glb');
    const parts = ['Salina','SalinaMain','SalinaTail','Kestrel','KestrelProp','Sunline','WindSleeve','SalinaDeck','KestrelDeck'];
    for (const name of parts) {
      const mesh = scene.getObjectByName(name) as Mesh;
      expect(mesh?.isMesh, name).toBe(true);
      expect(mesh.geometry.getAttribute('color').count, name).toBe(mesh.geometry.getAttribute('position').count);
      expect(mesh.geometry.getAttribute('position').count, name).toBeGreaterThan(30);
    }
    const width = (name: string) => new Box3().setFromObject(scene.getObjectByName(name)!).getSize(new Vector3()).x;
    expect(width('Sunline')).toBeGreaterThan(22);
    expect(width('Kestrel')).toBeGreaterThan(12);
    expect(scene.getObjectByName('SalinaMain')!.position.y).toBeGreaterThan(2.4);
    expect(scene.getObjectByName('KestrelProp')!.position.z).toBeGreaterThan(2.5);
  });
});

describe('Blender cast', () => {
  it('binds every authored action to each independent rig and keeps feet near the origin', async () => {
    const banks = { mira: await parseModel(CAST_PATHS.mira), sol: await parseModel(CAST_PATHS.sol) };
    for (const bank of Object.values(banks)) {
      expect(bank.animations.map((c) => c.name)).toEqual(expect.arrayContaining(Object.values(CAST_MOTIONS)));
    }
    expect(Object.keys(CAST_PATHS)).toHaveLength(12);
    for (const key of Object.keys(CAST_PATHS) as CastKey[]) {
      const source = motionBank(key);
      const bank = banks[source];
      const targets = new Set(bank.animations.flatMap((c) => c.tracks.map((t) => t.name.split('.')[0])));
      expect(targets.has('Hips')).toBe(true);
      const model = key === source ? bank : await parseModel(CAST_PATHS[key]);
      if (key !== source) expect(model.animations).toHaveLength(0);
      await loadDetailLevels(model);
      const mesh = model.scene.getObjectByProperty('isSkinnedMesh', true) as SkinnedMesh;
      expect(mesh, key).toBeInstanceOf(SkinnedMesh);
      expect(mesh.geometry.getAttribute('skinWeight').count).toBe(mesh.geometry.getAttribute('position').count);
      const high = mesh.geometry;
      const mid = detailLevel(high, 1), low = detailLevel(high, 2);
      if (key === 'mira') {
        expect(mid).toBe(high);
        expect(low).toBe(high);
      } else {
        for (const [parent, child] of [[high, mid], [mid, low]]) {
          expect(child.index?.count, key).toBeGreaterThan(0);
          expect(child.index?.count, key).toBeLessThan(parent.index!.count);
          expect(child.index!.array.every(i => i < high.getAttribute('position').count)).toBe(true);
          for (const name of ['position', 'skinWeight', 'skinIndex', 'normal', 'color']) {
            expect(child.getAttribute(name), name).toBe(high.getAttribute(name));
          }
        }
      }
      for (const name of targets) expect(model.scene.getObjectByName(name), key + '/' + name).toBeDefined();
      expect(model.scene.getObjectByName('RightHand')).toBeDefined();
      model.scene.updateMatrixWorld(true);
      const bounds = new Box3().setFromObject(model.scene);
      expect(Math.abs(bounds.min.y), key).toBeLessThan(0.05);
      expect(bounds.max.y, key).toBeGreaterThan(1.5);
      expect(bounds.max.y, key).toBeLessThan(2.05);
    }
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
  it('loads only the new cast and retries interrupted character and motion requests with bounded parallelism', async () => {
    vi.stubGlobal('window', {});
    const fixture = await new GLTFLoader().parseAsync('{"asset":{"version":"2.0"},"scenes":[{}]}', '');
    const attempts = new Map<string, number>();
    let active = 0, peak = 0;
    const interrupted = [...MOTION_BANKS, 'luz'] as const;
    const load = vi.spyOn(GLTFLoader.prototype, 'loadAsync').mockImplementation(async (url) => {
      peak = Math.max(peak, ++active);
      await Promise.resolve();
      active--;
      if (interrupted.some((k) => CAST_PATHS[k] === url)) {
        const count = (attempts.get(url) ?? 0) + 1;
        attempts.set(url, count);
        if (count === 1) throw new Error('transient error');
        return parseModel(url);
      }
      return fixture;
    });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { preloadModels, getLoadedModel } = await import('../src/gfx/ModelAssets');
    const progress: number[] = [];
    let total = 0;
    await preloadModels((done, all) => { progress.push(done); total = all; });
    expect(progress).toEqual(Array.from({ length: total + 1 }, (_, i) => i));
    expect(load).toHaveBeenCalledTimes(total + interrupted.length);
    expect(peak).toBe(5);
    const requests = load.mock.calls.map(([url]) => url);
    expect(requests).toEqual(expect.arrayContaining(Object.values(CAST_PATHS)));
    expect(requests.some((url) => /\/models\/(player|npc_)/.test(url))).toBe(false);
    for (const key of interrupted) {
      expect(getLoadedModel(key)).toBeTruthy();
      expect(attempts.get(CAST_PATHS[key])).toBe(2);
    }
  });

  it('prevents spawning unanimated characters when a motion bank is unavailable', async () => {
    vi.stubGlobal('window', {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const fixture = await new GLTFLoader().parseAsync('{"asset":{"version":"2.0"},"scenes":[{}]}', '');
    vi.spyOn(GLTFLoader.prototype, 'loadAsync').mockImplementation(async (url) => {
      if (url === CAST_PATHS.sol) throw new Error('unavailable');
      return url === CAST_PATHS.mira ? parseModel(url) : fixture;
    });
    const { preloadModels } = await import('../src/gfx/ModelAssets');
    await expect(preloadModels()).rejects.toThrow('motion library: sol');
  });

  it('fits all eight props to both armatures and keeps the supporting wrist and shoulder attached', async () => {
    vi.stubGlobal('window', {});
    const empty = await new GLTFLoader().parseAsync('{"asset":{"version":"2.0"},"scenes":[{}]}', '');
    vi.spyOn(GLTFLoader.prototype, 'loadAsync').mockImplementation(async url =>
      url.includes('/cast/') || url.includes('/gun_') ? parseModel(url) : empty);
    const { preloadModels } = await import('../src/gfx/ModelAssets');
    const { CastActor } = await import('../src/gfx/CastActor');
    await preloadModels();
    const actors = ['vega', 'mira', 'kai', 'axel', 'sol', 'ben'] as const;
    for (const id of actors) {
      const actor = new CastActor(id, id === 'vega');
      const parent = new Group();
      parent.add(actor.root);
      parent.position.set(14, .25, 57);
      parent.rotation.y = -.72;
      const at = (name: string) => actor.root.getObjectByName(name)!.getWorldPosition(new Vector3());
      const aim = new Vector3(.51, .14, .77).normalize();
      for (const weapon of ['pistol', 'smg', 'rifle', 'sniper', 'shotgun', 'rocket', 'grenade', 'revolver']) {
        const label = id + '/' + weapon;
        actor.hold(weapon);
        const tip = actor.root.getObjectByName(weapon + '_Tip')!;
        for (const motion of ['aim', 'walk', 'run'] as const) {
          actor.play(motion, true, aim);
          actor.update(.34);
          const grip = tip.parent!.getWorldPosition(new Vector3());
          expect(tip.getWorldDirection(new Vector3()).dot(aim), label).toBeGreaterThan(.999);
          expect(at('RightHand').distanceTo(grip), label).toBeLessThan(.103);
          expect(at('LeftHand').distanceTo(at(weapon + '_Support')), label).toBeLessThan(.097);
          if (weapon !== 'pistol' && weapon !== 'revolver') expect(at('RightArm').distanceTo(at(weapon + '_Brace')), label).toBeLessThan(.18);
        }
        actor.fire(weapon, aim);
        actor.update(.04);
        const first = tip.getWorldDirection(new Vector3());
        actor.update(.05);
        expect(tip.getWorldDirection(new Vector3()).y, label).toBeGreaterThan(first.y);
        actor.update(.6);
        actor.update(.01);
        expect(tip.getWorldDirection(new Vector3()).dot(aim), label).toBeGreaterThan(.999);
        for (const pitch of [.86,1.43,1.535]) {
          const sky = new Vector3(0, Math.sin(pitch), Math.cos(pitch));
          actor.play('aim', true, sky);
          actor.update(.31);
          expect(tip.getWorldDirection(new Vector3()).dot(sky), label + ' elevated').toBeGreaterThan(.998);
          expect(at('RightHand').distanceTo(tip.parent!.getWorldPosition(new Vector3())), label + ' elevated grip').toBeLessThan(.135);
        }
      }
      actor.dress(2);
      actor.hold(null);
      expect(actor.root.getObjectByName('shotgun_Tip')).toBeUndefined();
      expect(actor.root.rotation.y).toBe(0);
      actor.play('handsUp');
      actor.update(.4);
      actor.dispose();
    }
  }, 15000);

  it('swaps protagonists without moving the root and restores hand and steering transforms', async () => {
    vi.stubGlobal('window', {});
    const fixture = await new GLTFLoader().parseAsync('{"asset":{"version":"2.0"},"scenes":[{}]}', '');
    vi.spyOn(GLTFLoader.prototype, 'loadAsync').mockImplementation(async (url) => {
      if (url === CAST_PATHS.mira || url === CAST_PATHS.sol || url === CAST_PATHS.kai || url.endsWith('/gun_pistol.glb')) return parseModel(url);
      return fixture;
    });
    const { preloadModels, getLoadedAnimations } = await import('../src/gfx/ModelAssets');
    const { buildPed, animatePed, setPedCharacter } = await import('../src/gfx/PedBuilder');
    await preloadModels();
    const rig = buildPed('lucia');
    const root = rig.root;
    root.position.set(4, 2, 1);
    expect(rig.actor.key).toBe('mira');
    const [heroIdle, npcIdle] = MOTION_BANKS.map((k) => getLoadedAnimations(k).find((c) => c.name === CAST_MOTIONS.idle)!);
    expect(rig.actor.mixer.existingAction(heroIdle)?.isRunning()).toBe(true);
    expect(rig.actor.mixer.existingAction(npcIdle)).toBeNull();
    setPedCharacter(rig, 'jason');
    expect(rig.actor.mixer.existingAction(npcIdle)?.isRunning()).toBe(true);
    expect(rig.actor.mixer.existingAction(heroIdle)).toBeNull();
    expect(rig.root).toBe(root);
    expect(root.children).toHaveLength(1);
    expect(rig.actor.key).toBe('kai');
    const pose = { phase: 0, speed01: 0, aiming: true, handsUp: false, fallen: 0, weaponId: 'pistol' };
    const hand = root.getObjectByName('RightHand')!;
    const mesh = root.getObjectByProperty('isSkinnedMesh', true) as SkinnedMesh;
    const openHand = mesh.geometry;
    animatePed(rig, pose, 0.3);
    expect(mesh.geometry).not.toBe(openHand);
    const tip = root.getObjectByName('pistol_Tip')!;
    const barrel = tip.getWorldDirection(new Vector3());
    expect(tip.getWorldPosition(new Vector3()).distanceTo(hand.getWorldPosition(new Vector3()))).toBeLessThan(.35);
    expect(barrel.z).toBeGreaterThan(0.95);
    for (const speed01 of [0.22, 0.8]) {
      animatePed(rig, { ...pose, speed01 }, 0.3);
      const knee = root.getObjectByName('RightLeg')!;
      const before = knee.quaternion.clone();
      animatePed(rig, { ...pose, speed01 }, 0.1);
      expect(before.angleTo(knee.quaternion)).toBeGreaterThan(0.01);
      expect(tip.getWorldDirection(new Vector3()).z).toBeGreaterThan(0.95);
    }
    const driving = { ...pose, driving: true, steer: 1, vehicleArchetype: 'sports' };
    animatePed(rig, driving, 0.25);
    expect(root.getObjectByName('pistol_Tip')).toBeUndefined();
    expect(mesh.geometry).toBe(openHand);
    const arm = root.getObjectByName('RightArm')!;
    const q = arm.quaternion.clone();
    for (let i = 0; i < 20; i++) animatePed(rig, driving, 0);
    expect(q.angleTo(arm.quaternion)).toBeLessThan(0.002);
    animatePed(rig, { ...pose, handsUp: true }, 0.3);
    expect(rig.actor.state).toBe('handsUp');
    expect(rig.actor.root.scale.y).toBe(1);
    expect(root.position.toArray()).toEqual([4, 2, 1]);
    rig.actor.dispose();
  });
});
