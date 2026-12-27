import { BufferAttribute, BufferGeometry, Mesh } from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';

// Only the asset cache owns these. Every instance retains the same bone and
// paint attributes; swapping an index buffer never changes an animation.
const alternatives = new WeakMap<BufferGeometry, readonly BufferGeometry[]>();

export async function loadDetailLevels(gltf: GLTF): Promise<void> {
  const jobs: Promise<void>[] = [];
  gltf.scene.traverse(mesh => {
    if (!(mesh instanceof Mesh)) return;
    const ids: number[] | undefined = mesh.userData.coastIndices;
    if (!Array.isArray(ids) || !ids.length) return;
    const source: BufferGeometry = mesh.geometry;
    const layers = ids.map(async id => {
      const index = await gltf.parser.getDependency('accessor', id);
      if (!(index instanceof BufferAttribute) || index.itemSize !== 1 || index.count % 3 !== 0) {
        throw new Error('Invalid index buffer on ' + mesh.name);
      }
      const geometry = new BufferGeometry();
      for (const [key, attr] of Object.entries(source.attributes)) geometry.setAttribute(key, attr);
      geometry.setIndex(index);
      geometry.boundingBox = source.boundingBox;
      geometry.boundingSphere = source.boundingSphere;
      return geometry;
    });
    jobs.push(Promise.all(layers).then(levels => { alternatives.set(source, levels); }));
  });
  await Promise.all(jobs);
}

export function detailLevel(source: BufferGeometry, level: number): BufferGeometry {
  return alternatives.get(source)?.[level - 1] ?? source;
}
