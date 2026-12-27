import { readFileSync } from 'node:fs';
import { Mesh } from 'three';
import { MeshoptDecoder } from 'meshoptimizer';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { afterEach, expect, it, vi } from 'vitest';
import { ModelTransfer, type Piece } from '../src/gfx/ModelTransfer';
import { MODEL_PATHS } from '../src/gfx/manifest';
import { compactModel, modelDelivery } from '../scripts/model-delivery.mjs';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('streams the whole release into bounded pieces and restores every model in order', async () => {
  const { files, models } = await modelDelivery(MODEL_PATHS);
  expect(files.size).toBeGreaterThan(18);
  let requested = 0;
  const read = vi.fn(async (path: string) => {
    const bytes = files.get(path.slice(2))!;
    requested += bytes.length;
    expect(bytes.length).toBeLessThanOrEqual(512 * 1024);
    return new Response(Uint8Array.from(bytes));
  });
  vi.stubGlobal('fetch', read);
  const transfer = new ModelTransfer();
  let done = 0, total = 0;
  const pieces = Object.values(models).flat();
  await transfer.download([...pieces, pieces[0]], (n, size) => { done = n; total = size; });
  expect(requested).toBeLessThan(8500000);
  expect(read).toHaveBeenCalledTimes(files.size);
  expect([done, total]).toEqual([requested, requested]);
  for (const [key, parts] of Object.entries(models)) {
    const block = transfer.unpack(parts);
    const doc = JSON.parse(new TextDecoder().decode(new Uint8Array(block, 20, new DataView(block).getUint32(12, true))));
    const src = readFileSync('public/' + MODEL_PATHS[key as keyof typeof MODEL_PATHS]);
    const source = JSON.parse(src.subarray(20, 20 + src.readUInt32LE(12)).toString());
    for (const name of ['meshes', 'animations', 'skins', 'nodes', 'images']) expect(doc[name]).toEqual(source[name]);
    for (const image of doc.images ?? []) {
      const picture = (b: Buffer, d: typeof doc) => {
        const v = d.bufferViews[image.bufferView];
        const start = 28 + b.readUInt32LE(12) + (v.byteOffset ?? 0);
        return b.subarray(start, start + v.byteLength);
      };
      expect(picture(Buffer.from(block), doc).equals(picture(src, source))).toBe(true);
    }
  }
  transfer.clear();
  expect(() => transfer.unpack(models.mira)).toThrow('Missing model piece');
}, 30000);

it('keeps all prop triangles and precise vertex attributes with the actual Three loader', async () => {
  const raw = readFileSync('public/' + MODEL_PATHS.atelier);
  const gltf = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const open = async (bytes: Buffer) => (await gltf.parseAsync(Uint8Array.from(bytes).buffer, '')).scene;
  const original = await open(raw);
  const optimized = await open(await compactModel(raw));
  let meshes = 0;
  const worst: Record<string, number> = { position: 0, color: 0, normal: 0 };
  original.traverse(m => {
    if (!(m instanceof Mesh)) return;
    const n = optimized.getObjectByName(m.name);
    if (!(n instanceof Mesh)) throw new Error('Missing ' + m.name);
    meshes++;
    const a = m.geometry, b = n.geometry;
    expect(Buffer.from(a.index.array.buffer).equals(Buffer.from(b.index.array.buffer))).toBe(true);
    for (const key of Object.keys(worst)) {
      const before = a.getAttribute(key), after = b.getAttribute(key);
      expect(after.count).toBe(before.count);
      let error = worst[key];
      for (let i = 0; i < before.count; i++) {
        error = Math.max(error, Math.abs(before.getX(i) - after.getX(i)),
          Math.abs(before.getY(i) - after.getY(i)), Math.abs(before.getZ(i) - after.getZ(i)));
      }
      worst[key] = error;
    }
  });
  expect(meshes).toBe(249);
  expect(worst.position).toBeLessThan(.000008);
  expect(worst.color).toBeLessThan(.000008);
  expect(worst.normal).toBeLessThanOrEqual(.0015);
}, 20000);

it('preserves completed downloads after truncated or unavailable chunks', async () => {
  vi.useFakeTimers();
  const parts: Piece[] = [['./first.bin', 5], ['./second.bin', 5]];
  let available = false;
  const request = vi.fn(async (path: string) => {
    if (path === parts[0][0] && !available) return new Response('cut');
    return new Response('hello');
  });
  vi.stubGlobal('fetch', request);
  const transfer = new ModelTransfer();
  const failed = expect(transfer.download(parts)).rejects.toThrow('Incomplete downloads: 1');
  await vi.runAllTimersAsync();
  await failed;
  available = true;
  await transfer.download(parts);
  expect(request.mock.calls.filter(([url]) => url === parts[0][0])).toHaveLength(4);
  expect(request.mock.calls.filter(([url]) => url === parts[1][0])).toHaveLength(1);
});
