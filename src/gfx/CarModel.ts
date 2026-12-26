import { BufferAttribute, BufferGeometry, Group, LOD, Mesh, type Material } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** Fold rigid parts into one draw per material. Bake transforms in the GLB's original space. */
function batch(parts: Mesh[], reduced?: Uint32Array[]): Group {
  const groups = new Map<Material, BufferGeometry[]>();
  for (const [i, part] of parts.entries()) {
    const material = part.material as Material;
    const geometry = new BufferGeometry();
    geometry.attributes = part.geometry.attributes;
    geometry.setIndex(reduced ? new BufferAttribute(reduced[i], 1) : part.geometry.index);
    // Expand only the selected faces so the low-detail model doesn't retain full vertex buffers.
    const transformed = geometry.toNonIndexed().applyMatrix4(part.matrixWorld);
    if (!groups.has(material)) groups.set(material, []);
    groups.get(material)!.push(transformed);
  }
  const root = new Group();
  for (const [material, geometries] of groups) {
    const merged = geometries.length === 1 ? geometries[0] : mergeGeometries(geometries);
    if (!merged) throw new Error('Incompatible vehicle part attributes');
    root.add(new Mesh(merged, material));
  }
  return root;
}

async function reduceParts(parts: Mesh[]): Promise<Uint32Array[]> {
  const worker = new Worker(new URL('./carLod.worker.ts', import.meta.url), { type: 'module' });
  try {
    return await new Promise<Uint32Array[]>((resolve, reject) => {
      worker.onerror = (event) => reject(new Error(event.message));
      worker.onmessageerror = () => reject(new Error('Invalid vehicle LOD data'));
      worker.onmessage = (event) => event.data ? resolve(event.data) : reject(new Error('Vehicle simplification unavailable'));
      worker.postMessage(parts.map(({ geometry }) => ({
        positions: geometry.getAttribute('position').array,
        indices: geometry.index!.array,
      })));
    });
  } finally {
    worker.terminate();
  }
}

/** Compute once per asset, not per vehicle. Near sports cars keep their full-resolution mesh. */
export async function prepareCarModel(source: Group): Promise<Group> {
  const parts: Mesh[] = [];
  source.traverse((obj) => {
    if (obj instanceof Mesh) parts.push(obj);
  });
  if (!parts.length || parts.some((p) => !p.geometry.index || p.matrixWorld.determinant() <= 0 ||
      Array.isArray(p.material) || p.material.transparent || 'isSkinnedMesh' in p || p.morphTargetInfluences)) return source;
  try {
    const triangles = parts.reduce((sum, p) => sum + p.geometry.index!.count / 3, 0);
    if (triangles < 20_000) return batch(parts);
    if (typeof Worker === 'undefined') return source;
    const distant = batch(parts, await reduceParts(parts));
    const lod = new LOD();
    lod.addLevel(source, 0);
    lod.addLevel(distant, 22, 0.12);
    return new Group().add(lod);
  } catch (error) {
    console.warn('[ModelAssets] using original vehicle geometry:', error);
    return source;
  }
}
