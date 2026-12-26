import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { Plugin } from 'vite';

/** Only these six rigs use player_heroine clips in PedRenderer, VehicleRenderer and RemoteAvatar. */
export const sharedRigs = ['npc_street_m', 'npc_office_f', 'npc_doctor_m', 'npc_swimmer_man', 'npc_elder_m', 'npc_police'];

interface Rig {
  buffers: { byteLength: number; uri?: string }[];
  bufferViews: { byteOffset?: number; byteLength: number; byteStride?: number }[];
  accessors: { bufferView: number; byteOffset?: number; sparse?: unknown; type: string; componentType: number; count: number }[];
  nodes: { name?: string }[];
  meshes: { primitives: { indices?: number; attributes: Record<string, number>; targets?: unknown }[] }[];
  skins: { inverseBindMatrices?: number }[];
  animations?: {
    name: string;
    channels: { target: { node: number; path: string }; sampler: number }[];
    samplers: { input: number; output: number; interpolation?: string }[];
  }[];
  extensionsUsed?: string[];
  images?: unknown[];
}

/** Accept only self-contained GLB 2.0 files with a JSON chunk followed by a single BIN chunk. */
function readRig(bytes: Buffer) {
  if (bytes.toString('ascii', 0, 4) !== 'glTF' || bytes.readUInt32LE(4) !== 2 || bytes.toString('ascii', 16, 20) !== 'JSON') return;
  const end = 20 + bytes.readUInt32LE(12);
  if (bytes.toString('ascii', end + 4, end + 8) !== 'BIN\0' || end + 8 + bytes.readUInt32LE(end) !== bytes.length) return;
  const doc: Rig = JSON.parse(bytes.toString('utf8', 20, end));
  if (doc.buffers.length !== 1 || doc.buffers[0].uri || !doc.animations?.length) return;
  const bin = bytes.subarray(end + 8);

  // Compare channels by actual bone name, transform, interpolation and exact keyframe bytes.
  const keyframes = (index: number) => {
    const a = doc.accessors[index];
    const v = doc.bufferViews[a.bufferView];
    if (!v || a.sparse || v.byteStride || a.byteOffset || a.componentType !== 5126) return;
    const start = v.byteOffset ?? 0;
    return { type: a.type, count: a.count, bytes: bin.subarray(start, start + v.byteLength) };
  };
  const tracks = doc.animations.flatMap((clip) => clip.channels.map(({ target, sampler }) => {
    const s = clip.samplers[sampler];
    return {
      clip: clip.name, bone: doc.nodes[target.node].name, path: target.path, interpolation: s.interpolation,
      times: keyframes(s.input), values: keyframes(s.output),
    };
  }));
  return { doc, bin, tracks };
}

type ParsedRig = ReturnType<typeof readRig>;

function sameTracks(a: NonNullable<ParsedRig>, b: NonNullable<ParsedRig>): boolean {
  return a.tracks.length === b.tracks.length && a.tracks.every((t, i) => {
    const u = b.tracks[i];
    if (!t.bone || t.bone !== u.bone || t.clip !== u.clip || t.path !== u.path || t.interpolation !== u.interpolation) return false;
    return (['times', 'values'] as const).every((key) => {
      const x = t[key], y = u[key];
      return x && y && x.type === y.type && x.count === y.count && x.bytes.equals(y.bytes);
    });
  });
}

/**
 * Blender put the geometry and skin first, then all clip data. Keep the entire
 * referenced prefix without renumbering anything. Skip changed exports safely.
 */
function withoutSharedClips(source: Buffer, reference: ParsedRig): Buffer {
  const rig = readRig(source);
  if (!rig || !reference || !sameTracks(rig, reference)) return source;
  const { doc, bin } = rig;
  if (doc.images || doc.extensionsUsed || !doc.skins || doc.accessors.some((a) => a.sparse)) return source;
  const keep = doc.skins.map((s) => s.inverseBindMatrices ?? -1);
  for (const mesh of doc.meshes) {
    for (const p of mesh.primitives) {
      if (p.targets) return source;
      keep.push(p.indices ?? -1, ...Object.values(p.attributes));
    }
  }
  doc.accessors.length = Math.max(...keep) + 1;
  doc.bufferViews.length = Math.max(...doc.accessors.map((a) => a.bufferView)) + 1;
  const length = Math.max(...doc.bufferViews.map((v) => (v.byteOffset ?? 0) + v.byteLength));
  if (length <= 0 || length >= bin.length) return source;
  doc.buffers[0].byteLength = length;
  delete doc.animations;

  const json = Buffer.from(JSON.stringify(doc));
  const aligned = (n: number) => Math.ceil(n / 4) * 4;
  const end = 20 + aligned(json.length);
  const output = Buffer.alloc(end + 8 + aligned(length));
  source.copy(output, 0, 0, 20);
  output.writeUInt32LE(output.length, 8);
  output.writeUInt32LE(end - 20, 12);
  json.copy(output, 20);
  output.fill(0x20, 20 + json.length, end);
  output.writeUInt32LE(aligned(length), end);
  output.write('BIN\0', end + 4);
  bin.copy(output, end + 8, 0, length);
  return output;
}

export function loadSharedClips(hero: Buffer) {
  const reference = readRig(hero);
  return (source: Buffer) => withoutSharedClips(source, reference);
}

/** Work exclusively on Vite's published copies, keeping the artist's originals intact. */
export function sharedRigAssets(): Plugin {
  let sourceDir: string;
  return {
    name: 'shared-rig-assets',
    apply: 'build',
    configResolved(config) {
      sourceDir = resolve(config.publicDir, 'models');
    },
    async writeBundle({ dir }) {
      if (!dir || resolve(dir, 'models') === sourceDir) return;
      const path = (name: string) => resolve(dir, 'models', name + '.glb');
      const compact = loadSharedClips(await readFile(path('player_heroine')));
      let saved = 0;
      for (const name of sharedRigs) {
        const original = await readFile(path(name));
        const packed = compact(original);
        if (packed === original) continue;
        await writeFile(path(name), packed);
        saved += original.length - packed.length;
      }
      this.info(`Shared rig clips saved ${saved.toLocaleString('en-US')} bytes`);
    },
  };
}
