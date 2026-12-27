import { catalog, ModelTransfer, type TransferProgress } from './ModelTransfer';
import { loadDetailLevels } from './DetailLevels';
import { assetUrl } from './assetUrl';
import { MeshoptDecoder } from 'meshoptimizer';
import { AnimationClip, Box3, BufferAttribute, BufferGeometry, Color, Group, Matrix4, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

import { MODEL_PATHS, type CastKey, type ModelAssetKey } from './manifest';
export { CAST_PATHS, type CastKey, type ModelAssetKey } from './manifest';

// Mira has reference-specific proportions. The other eleven actors share Sol's skeleton.
export const MOTION_BANKS = ['mira', 'sol'] as const;
export function motionBank(key: CastKey): (typeof MOTION_BANKS)[number] {
  return key === 'mira' ? 'mira' : 'sol';
}

const loadedModels = new Map<ModelAssetKey, Group>();
const loadedAnimations = new Map<ModelAssetKey, AnimationClip[]>();
const mergedCache = new Map<ModelAssetKey, BufferGeometry>();

const startupModels = Object.keys(MODEL_PATHS) as ModelAssetKey[];

const transfer = new ModelTransfer();

/** Track network bytes separately from scene and skeleton decoding. */
export async function preloadModels(
  onProgress?: (completed: number, total: number) => void, onDownload?: TransferProgress,
): Promise<void> {
  if (typeof window === 'undefined' || typeof fetch === 'undefined') return;
  if (catalog) await transfer.download(Object.values(catalog).flat(), onDownload);
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const load = async (key: ModelAssetKey): Promise<void> => {
    if (loadedModels.has(key)) return;
    try {
      const gltf = catalog
        ? await loader.parseAsync(transfer.unpack(catalog[key]), '')
        : await loader.loadAsync(assetUrl(MODEL_PATHS[key]));
      await loadDetailLevels(gltf);
      gltf.scene.updateMatrixWorld(true);
      loadedModels.set(key, gltf.scene);
      if (gltf.animations.length) loadedAnimations.set(key, gltf.animations);
    } catch (err) {
      console.warn(`[ModelAssets] failed to load ${MODEL_PATHS[key]}:`, err);
    }
  };

  let completed = 0;
  onProgress?.(0, startupModels.length);
  // Bound simultaneous downloads and decodes. Put failed requests at the
  // tail, giving other transfers a chance to finish before a single retry.
  const pending = [...startupModels];
  const retried = new Set<ModelAssetKey>();
  const worker = async () => {
    for (let key = pending.shift(); key; key = pending.shift()) {
      await load(key);
      if (!loadedModels.has(key) && !retried.has(key)) {
        retried.add(key);
        pending.push(key);
        continue;
      }
      onProgress?.(++completed, startupModels.length);
    }
  };
  await Promise.all(Array.from({ length: 5 }, worker));
  transfer.clear();
  if (!loadedModels.has('atelier')) throw new Error('Unable to load coastal scenery');
  // These scenes have no substitute. Fail here, while the loading screen
  // can still offer a retry, before registering half of the world systems.
  if (!loadedModels.has('zephyr')) throw new Error('Unable to load airfield models');
  // A missing secondary mesh can use Sol, but a missing bank cannot animate its cast.
  for (const key of MOTION_BANKS) {
    if (!loadedAnimations.has(key)) throw new Error('Unable to load motion library: ' + key);
  }
}

export function getLoadedModel(key: ModelAssetKey): Group | null {
  return loadedModels.get(key) ?? null;
}

export function getLoadedAnimations(key: ModelAssetKey): AnimationClip[] {
  return loadedAnimations.get(key) ?? [];
}

/** Clones a loaded GLB scene with shadows enabled for hero placement. */
export function cloneModelScene(key: ModelAssetKey): Group | null {
  const src = loadedModels.get(key);
  if (!src) return null;
  const clone = src.clone(true);
  clone.traverse((obj) => {
    const mesh = obj as Mesh;
    if (mesh.isMesh) {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
    }
  });
  return clone;
}

/** Clones a loaded GLB, centers its XZ base at (0,0,0), and scales it to `targetHeight` meters. */
export function cloneScaledToHeight(key: ModelAssetKey, targetHeight: number): Group | null {
  const clone = cloneModelScene(key);
  if (!clone) return null;
  const box = new Box3().setFromObject(clone);
  const size = new Vector3();
  const center = new Vector3();
  box.getSize(size);
  box.getCenter(center);
  const s = size.y > 0.001 ? targetHeight / size.y : 1;
  const wrapper = new Group();
  clone.scale.setScalar(s);
  clone.position.set(-center.x * s, -box.min.y * s, -center.z * s);
  wrapper.add(clone);
  return wrapper;
}

/**
 * Merges a loaded GLB's meshes into a single vertex-colored `BufferGeometry` so it
 * can be rendered in one draw call via `Props` (`InstancedMesh` + `materials.flat`).
 */
export function getMergedPropGeometry(key: ModelAssetKey): BufferGeometry | null {
  const cached = mergedCache.get(key);
  if (cached) return cached;
  const src = loadedModels.get(key);
  if (!src) return null;

  src.updateMatrixWorld(true);
  const parts: BufferGeometry[] = [];
  const tmpColor = new Color();
  const invRoot = new Matrix4().copy(src.matrixWorld).invert();
  const localMat = new Matrix4();

  src.traverse((obj) => {
    const mesh = obj as Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    const g = mesh.geometry.clone();
    localMat.multiplyMatrices(invRoot, mesh.matrixWorld);
    g.applyMatrix4(localMat);

    for (const attrName of Object.keys(g.attributes)) {
      if (attrName !== 'position' && attrName !== 'normal') {
        g.deleteAttribute(attrName);
      }
    }
    if (!g.getAttribute('normal')) g.computeVertexNormals();

    const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    if (mat && (mat as MeshStandardMaterial).color) {
      tmpColor.copy((mat as MeshStandardMaterial).color);
    } else {
      tmpColor.setHex(0xffffff);
    }

    const count = g.getAttribute('position').count;
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      colors[i * 3] = tmpColor.r;
      colors[i * 3 + 1] = tmpColor.g;
      colors[i * 3 + 2] = tmpColor.b;
    }
    g.setAttribute('color', new BufferAttribute(colors, 3));
    parts.push(g.index ? g.toNonIndexed() : g);
  });

  if (parts.length === 0) return null;
  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  if (!merged) return null;
  merged.computeBoundingSphere();
  mergedCache.set(key, merged);
  return merged;
}

const WEAPON_MODEL_META: Record<string, { key: ModelAssetKey; targetLen: number }> = {
  pistol: { key: 'gun_pistol', targetLen: 0.34 },
  smg: { key: 'gun_smg', targetLen: 0.56 },
  shotgun: { key: 'gun_shotgun', targetLen: 0.92 },
  rifle: { key: 'gun_rifle', targetLen: 0.88 },
  sniper: { key: 'gun_sniper', targetLen: 1.15 },
  rocket: { key: 'gun_rocket', targetLen: 1.24 },
  grenade: { key: 'gun_grenade', targetLen: .82 },
  revolver: { key: 'gun_revolver', targetLen: .48 },
};

/** A held prop is already authored in armature space with a grip origin.
 * Only store displays and pickups need a centred, enlarged copy. */
export function heldProp(weaponId: string): Group | null {
  const meta = Object.hasOwn(WEAPON_MODEL_META, weaponId) && WEAPON_MODEL_META[weaponId];
  return meta ? cloneModelScene(meta.key) : null;
}

/** Centre and normalize display props independently from the character rig. */
export function cloneWeaponModel(weaponId: string, scaleMul = 1): Group | null {
  const meta = WEAPON_MODEL_META[weaponId];
  if (!meta) return null;
  const cloned = cloneModelScene(meta.key);
  if (!cloned) return null;
  const box = new Box3().setFromObject(cloned);
  const size = new Vector3();
  const center = new Vector3();
  box.getSize(size);
  box.getCenter(center);
  const longest = Math.max(size.x, size.y, size.z, 0.05);
  const s = (meta.targetLen / longest) * scaleMul;
  cloned.scale.setScalar(s);
  cloned.position.set(-center.x * s, -center.y * s, -center.z * s);
  const wrap = new Group();
  wrap.add(cloned);
  return wrap;
}
