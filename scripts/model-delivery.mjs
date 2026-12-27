// Produce a delivery copy of each Blender binary. Original exports, indices,
// animations, weights, UVs and embedded image bytes remain available unchanged.
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gzipSync, gunzipSync } from 'node:zlib';

const codec = 'EXT_meshopt_compression';
const normalExtension = 'KHR_mesh_quantization';

function decode(info, bytes) {
  const { count, byteStride, mode, filter } = info;
  const data = new Uint8Array(byteStride * count);
  MeshoptDecoder.decodeGltfBuffer(data, count, byteStride, bytes, mode, filter);
  return data;
}

function normalBlock(view, info, attr, floats) {
  const rows = new Float32Array(info.count * 4);
  for (let j = 0; j < info.count; j++) {
    for (let c = 0; c < 3; c++) rows[4 * j + c] = floats[3 * j + c];
  }
  const packed = MeshoptEncoder.encodeFilterOct(rows, info.count, 8, 13);
  const bytes = MeshoptEncoder.encodeGltfBuffer(packed, info.count, 8, info.mode);
  const spec = { ...info, filter: 'OCTAHEDRAL', byteStride: 8 };
  const expanded = new Int16Array(decode(spec, bytes).buffer);
  // Flat surfaces and custom normals both have to survive the decoder.
  for (let i = 0; i < floats.length; i++) {
    const value = expanded[i + Math.floor(i / 3)] / 32767;
    if (Math.abs(value - floats[i]) > .0015) return null;
  }
  info.filter = spec.filter;
  info.byteStride = view.byteStride = 8;
  view.byteLength = info.count * 8;
  attr.componentType = 5122;
  attr.normalized = true;
  delete attr.min;
  delete attr.max;
  return bytes;
}

function fixedBlock(info, attr, floats) {
  // At one scene unit per metre the rounding error is under 0.008 mm.
  const fixed = x => Math.round(x * 65536) / 65536 || 0;
  const raw = new Uint8Array(floats.map(fixed).buffer);
  const output = MeshoptEncoder.encodeGltfBuffer(raw, info.count, info.byteStride, info.mode);
  assert(Buffer.from(raw).equals(decode(info, output)));
  if (attr.min) attr.min = attr.min.map(fixed);
  if (attr.max) attr.max = attr.max.map(fixed);
  return output;
}

export async function compactModel(src) {
  const end = 20 + src.readUInt32LE(12);
  const doc = JSON.parse(src.subarray(20, end).toString());
  if (!doc.extensionsRequired?.includes(codec)) return src;
  await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
  const byView = new Map();
  for (const mesh of doc.meshes) for (const p of mesh.primitives) {
    for (const kind of ['POSITION', 'COLOR_0', 'NORMAL']) {
      const attr = doc.accessors[p.attributes[kind]];
      if (attr?.type === 'VEC3' && attr.componentType === 5126) {
        byView.set(attr.bufferView, { attr, kind });
      }
    }
  }
  let size = 0, oct = false;
  const parts = [];
  for (const [i, view] of doc.bufferViews.entries()) {
    const info = view.extensions?.[codec];
    const stored = info ?? view;
    assert.equal(stored.buffer, 0);
    const start = end + 8 + (stored.byteOffset ?? 0);
    let bytes = src.subarray(start, start + stored.byteLength);
    const item = byView.get(i);
    if (item && info && !info.filter && info.byteStride === 12 && !item.attr.byteOffset) {
      const floats = new Float32Array(decode(info, bytes).buffer);
      if (item.kind === 'NORMAL') {
        const normals = normalBlock(view, info, item.attr, floats);
        if (normals) { bytes = normals; oct = true; }
      } else bytes = fixedBlock(info, item.attr, floats);
    }
    stored.byteOffset = size;
    stored.byteLength = bytes.length;
    const pad = (4 - bytes.length % 4) % 4;
    parts.push(bytes, Buffer.alloc(pad));
    size += bytes.length + pad;
  }
  if (oct) {
    for (const list of [doc.extensionsUsed, doc.extensionsRequired]) {
      if (!list.includes(normalExtension)) list.push(normalExtension);
    }
  }
  doc.buffers[0].byteLength = size;
  const data = Buffer.from(JSON.stringify(doc));
  const json = Buffer.alloc(Math.ceil(data.length / 4) * 4, 32);
  data.copy(json);
  const header = Buffer.from(src.subarray(0, 20));
  header.writeUInt32LE(json.length, 12);
  const bin = Buffer.from(src.subarray(end, end + 8));
  bin.writeUInt32LE(size, 0);
  const out = Buffer.concat([header, json, bin, ...parts]);
  out.writeUInt32LE(out.length, 8);
  return out;
}

// Individual pieces bound the cost of a retry on unreliable connections.
// A new actor invalidates only its own chunks, independent of the JS bundle.
export async function modelDelivery(paths) {
  const files = new Map();
  const models = {};
  const chunk = 512 * 1024;
  for (const [name, path] of Object.entries(paths)) {
    const web = await compactModel(readFileSync('public/' + path));
    const archive = gzipSync(web, { level: 9 });
    assert(gunzipSync(archive).equals(web));
    const pieces = [];
    for (let start = 0; start < archive.length; start += chunk) {
      const bytes = archive.subarray(start, start + chunk);
      const id = createHash('sha256').update(bytes).digest('hex').slice(0, 20);
      const file = 'models/stream/' + name + '-' + id + '.bin';
      files.set(file, bytes);
      pieces.push(['./' + file, bytes.length]);
    }
    models[name] = pieces;
  }
  return { models, files };
}
