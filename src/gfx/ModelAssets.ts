import { AnimationClip, Box3, BufferAttribute, BufferGeometry, Color, Group, Matrix4, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { prepareCarModel } from './CarModel';

export const CAST_PATHS = {
  mira: './models/cast/mira.glb',
  sol: './models/cast/sol.glb',
  luz: './models/cast/luz.glb',
  ines: './models/cast/ines.glb',
  nika: './models/cast/nika.glb',
  kai: './models/cast/kai.glb',
  theo: './models/cast/theo.glb',
  reef: './models/cast/reef.glb',
  ben: './models/cast/ben.glb',
  axel: './models/cast/axel.glb',
  omar: './models/cast/omar.glb',
  vega: './models/cast/vega.glb',
} as const;
export type CastKey = keyof typeof CAST_PATHS;

// Mira has reference-specific proportions. The other eleven actors share Sol's skeleton.
export const MOTION_BANKS = ['mira', 'sol'] as const;
export function motionBank(key: CastKey): (typeof MOTION_BANKS)[number] {
  return key === 'mira' ? 'mira' : 'sol';
}

const MODEL_PATHS = {
  ...CAST_PATHS,
  lifeguard: './models/lifeguard.glb',
  umbrella: './models/umbrella.glb',
  beach_hotel: './models/beach_hotel.glb',
  beach_villa: './models/beach_villa.glb',
  cafe_set: './models/cafe_set.glb',
  scooter: './models/scooter.glb',
  car_ferrari: './models/car_ferrari.glb',
  car_police: './models/car_police.glb',
  car_swat: './models/car_swat.glb',
  car_truck_red: './models/car_truck_red.glb',
  car_truck_green: './models/car_truck_green.glb',
  car_truck_yellow: './models/car_truck_yellow.glb',
  gun_pistol: './models/gun_pistol.glb',
  gun_smg: './models/gun_smg.glb',
  gun_shotgun: './models/gun_shotgun.glb',
  gun_rifle: './models/gun_rifle.glb',
  gun_sniper: './models/gun_sniper.glb',
  decor_chair: './models/decor_chair.glb',
  decor_boombox: './models/decor_boombox.glb',
  bldg_a: './models/bldg_a.glb',
  bldg_b: './models/bldg_b.glb',
  bldg_c: './models/bldg_c.glb',
  bldg_d: './models/bldg_d.glb',
} as const;
export type ModelAssetKey = keyof typeof MODEL_PATHS;

const loadedModels = new Map<ModelAssetKey, Group>();
const loadedAnimations = new Map<ModelAssetKey, AnimationClip[]>();
const mergedCache = new Map<ModelAssetKey, BufferGeometry>();

const startupModels = Object.keys(MODEL_PATHS) as ModelAssetKey[];

/** Reports completed model slots, including unavailable assets. */
export async function preloadModels(onProgress?: (completed: number, total: number) => void): Promise<void> {
  if (typeof window === 'undefined' || typeof fetch === 'undefined') return;
  const loader = new GLTFLoader();
  const draco = new DRACOLoader();
  draco.setDecoderPath('./draco/');
  loader.setDRACOLoader(draco);
  const load = async (key: ModelAssetKey): Promise<void> => {
    if (loadedModels.has(key)) return;
    try {
      const gltf = await loader.loadAsync(MODEL_PATHS[key]);
      gltf.scene.updateMatrixWorld(true);
      const model = key.startsWith('car_') && !gltf.animations.length ? await prepareCarModel(gltf.scene) : gltf.scene;
      loadedModels.set(key, model);
      if (gltf.animations.length) loadedAnimations.set(key, gltf.animations);
    } catch (err) {
      console.warn(`[ModelAssets] failed to load ${MODEL_PATHS[key]}:`, err);
    }
  };

  let completed = 0;
  onProgress?.(0, startupModels.length);
  try {
    await Promise.all(startupModels.map(async (key) => {
      await load(key);
      onProgress?.(++completed, startupModels.length);
    }));
    // A missing secondary mesh can use Sol, but a missing bank cannot animate its cast.
    await Promise.all(MOTION_BANKS.map(async (key) => {
      if (!loadedModels.has(key)) await load(key);
      if (!loadedAnimations.has(key)) throw new Error('Unable to load motion library: ' + key);
    }));
  } finally {
    draco.dispose();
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
};

/** Clones and normalizes a loaded 3D firearm GLB so its longest axis matches real-world length. */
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
