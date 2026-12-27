import { Mesh, type BufferGeometry, type MeshStandardMaterial } from 'three';
import { getLoadedModel } from './ModelAssets';

/** All fixtures share one vertex-coloured material. Only the model cache owns it. */
export function fixture(name: string): Mesh<BufferGeometry, MeshStandardMaterial> | null {
  const o = getLoadedModel('atelier')?.getObjectByName(name);
  return o instanceof Mesh ? o as Mesh<BufferGeometry, MeshStandardMaterial> : null;
}
