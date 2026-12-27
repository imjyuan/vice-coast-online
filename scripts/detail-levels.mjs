// Store extra index buffers inside the same GLB. The source geometry, skin
// weights and colours stay untouched. Plain GLTF viewers use the full mesh.
import { MeshoptSimplifier } from 'meshoptimizer';
import { strict as assert } from 'node:assert';

await MeshoptSimplifier.ready;

export function detailLevels(gltf, bin) {
  const blocks = new Map();
  function array(id) {
    const a = gltf.accessors[id];
    const v = gltf.bufferViews[a.bufferView];
    const start = bin.byteOffset + (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
    assert(!v.byteStride, 'Expected non-interleaved Blender attributes');
    const Entry = {5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array}[a.componentType];
    return new Entry(bin.buffer, start, a.count * ({SCALAR: 1, VEC3: 3, VEC4: 4})[a.type]);
  }
  for (const mesh of gltf.meshes ?? []) {
    if (mesh.primitives.length !== 1) continue;
    const { attributes: attr, indices } = mesh.primitives[0];
    const character = attr.JOINTS_0 != null && attr.TEXCOORD_0 == null;
    const wheel = mesh.name.startsWith('RoadWheel ');
    const motor = /(?:Paint|Trim) \| UV-free/.test(mesh.name);
    if (!character && !wheel && !motor) continue;
    const vertices = array(attr.POSITION);
    const original = Uint32Array.from(array(indices));
    const levels = character ? [4150, 1230] : wheel ? [108] : [mesh.name.includes('Trim') ? 590 : 493];
    const ids = [];
    const pigment = array(attr.COLOR_0);
    const nch = pigment.length / (vertices.length / 3);
    const weights = Array.from({ length: nch }, (_, i) => i === 3 ? 0 : .05);
    for (const faces of levels) {
      if (faces * 3 >= original.length) continue;
      const [small] = MeshoptSimplifier.simplifyWithAttributes(
        original, vertices, 3, pigment, nch, weights, null, faces * 3, .071, ['Prune', 'Permissive'],
      );
      assert(small.length > 0 && small.length < original.length);
      assert(small.every(i => i < vertices.length / 3));
      const wide = vertices.length > 3 * 65535;
      const data = wide ? small : Uint16Array.from(small);
      const view = gltf.bufferViews.push({ buffer: 0, byteLength: data.byteLength, target: 34963 }) - 1;
      blocks.set(view, Buffer.from(data.buffer, data.byteOffset, data.byteLength));
      ids.push(gltf.accessors.push({ bufferView: view, type: 'SCALAR', componentType: wide ? 5125 : 5123, count: data.length }) - 1);
    }
    if (ids.length) mesh.extras = { ...mesh.extras, coastIndices: ids };
  }
  return blocks;
}
