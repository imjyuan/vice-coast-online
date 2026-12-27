// Lossless glTF buffer compression, including the corner colours on the brass trim.
// Run this after Blender export. Verify the actual decoder before replacing the GLB.
import { detailLevels } from './detail-levels.mjs';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { strict as assert } from 'node:assert';

await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
const ext = 'EXT_meshopt_compression';

function pack(file) {
  const src = readFileSync(file);
  const end = 20 + src.readUInt32LE(12);
  const gltf = JSON.parse(src.subarray(20, end).toString());
  if (gltf.extensionsRequired?.includes(ext)) return [src.length, src.length];
  assert.equal(gltf.buffers.length, 1);
  const extra = detailLevels(gltf, src.subarray(end + 8));
  const packed = [];
  function append(bytes) {
    const pad = (4 - bytes.length % 4) % 4;
    packed.push(bytes, Buffer.alloc(pad));
    offset += bytes.length + pad;
  }
  let offset = 0;
  for (const [i, view] of gltf.bufferViews.entries()) {
    const start = end + 8 + (view.byteOffset ?? 0);
    const data = extra.get(i) ?? src.subarray(start, start + view.byteLength);
    assert.equal(data.byteLength, view.byteLength);
    // Leave PNGs, inverse bind matrices and the small animation views in the
    // primary buffer. Decoding hundreds of tiny tracks would cost more than it saves.
    if (view.target !== 34962 && view.target !== 34963) {
      view.byteOffset = offset;
      append(data);
      continue;
    }
    const attrs = gltf.accessors.filter(a => a.bufferView === i);
    assert.equal(attrs.length, 1);
    const count = attrs[0].count;
    const byteStride = data.length / count;
    const mode = view.target === 34963 ? 'INDICES' : 'ATTRIBUTES';
    const compressed = MeshoptEncoder.encodeGltfBuffer(data, count, byteStride, mode);
    const decoded = new Uint8Array(data.length);
    MeshoptDecoder.decodeGltfBuffer(decoded, count, byteStride, compressed, mode);
    assert(data.equals(decoded));
    view.buffer = 1;
    view.extensions = { [ext]: { buffer: 0, byteOffset: offset, byteLength: compressed.length, byteStride, count, mode } };
    append(compressed);
  }
  gltf.buffers[0].extensions = { [ext]: { fallback: true } };
  gltf.buffers.unshift({ byteLength: offset });
  gltf.extensionsUsed = [...(gltf.extensionsUsed ?? []), ext];
  gltf.extensionsRequired = [...(gltf.extensionsRequired ?? []), ext];
  const json = Buffer.from(JSON.stringify(gltf));
  const padded = Buffer.alloc(Math.ceil(json.length / 4) * 4, 32);
  json.copy(padded);
  const header = Buffer.from(src.subarray(0, 20));
  const bin = Buffer.from(src.subarray(end, end + 8));
  header.writeUInt32LE(padded.length, 12);
  bin.writeUInt32LE(offset, 0);
  const out = Buffer.concat([header, padded, bin, ...packed]);
  out.writeUInt32LE(out.length, 8);
  writeFileSync(file, out);
  return [src.length, out.length];
}

const base = new URL('../public/models/', import.meta.url);
const files = ['atelier/coast-kit.glb', 'zephyr.glb', ...readdirSync(base).filter(name => /^gun_.*\.glb$/.test(name)),
  ...readdirSync(new URL('cast/', base))
  .filter(name => name.endsWith('.glb')).map(name => 'cast/' + name)];
let saved = 0;
for (const name of files) {
  const [before, after] = pack(new URL(name, base));
  saved += before - after;
  if (before !== after) console.log(name, before, '→', after, 'bytes');
}
console.log('Decoded buffers verified. Saved', saved, 'bytes.');
