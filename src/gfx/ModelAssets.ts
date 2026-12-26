import { AnimationClip, Box3, BufferAttribute, BufferGeometry, Color, Group, Matrix4, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { prepareCarModel } from './CarModel';

export type ModelAssetKey =
  | 'player'
  | 'player_rpm'
  | 'player_xbot'
  | 'player_heroine'
  | 'player_custom_female'
  | 'player_main'
  | 'lifeguard'
  | 'umbrella'
  | 'beach_hotel'
  | 'beach_villa'
  | 'cafe_set'
  | 'scooter'
  | 'npc_soldier'
  | 'npc_swimmer_man'
  | 'npc_police'
  | 'npc_doctor_m'
  | 'npc_office_f'
  | 'npc_street_m'
  | 'npc_elder_m'
  | 'npc_obj_beach_f'
  | 'npc_obj_club_f'
  | 'npc_obj_office_f'
  | 'npc_obj_jogger_f'
  | 'npc_obj_street_m'
  | 'npc_obj_business_m'
  | 'npc_obj_swimmer_m'
  | 'npc_obj_casual_m'
  | 'npc_obj_gang_m'
  | 'npc_obj_elder_m'
  | 'car_ferrari'
  | 'car_police'
  | 'car_swat'
  | 'car_truck_red'
  | 'car_truck_green'
  | 'car_truck_yellow'
  | 'gun_pistol'
  | 'gun_smg'
  | 'gun_shotgun'
  | 'gun_rifle'
  | 'gun_sniper'
  | 'decor_chair'
  | 'decor_boombox'
  | 'bldg_a'
  | 'bldg_b'
  | 'bldg_c'
  | 'bldg_d';

const MODEL_PATHS: Record<ModelAssetKey, string> = {
  player: './models/player.glb',
  player_rpm: './models/player_rpm.glb',
  player_xbot: './models/player_xbot.glb',
  player_heroine: './models/player_heroine.glb',
  player_custom_female: './models/player_custom_female.glb',
  player_main: './models/player_main.glb',
  lifeguard: './models/lifeguard.glb',
  umbrella: './models/umbrella.glb',
  beach_hotel: './models/beach_hotel.glb',
  beach_villa: './models/beach_villa.glb',
  cafe_set: './models/cafe_set.glb',
  scooter: './models/scooter.glb',
  npc_soldier: './models/npc_soldier.glb',
  npc_swimmer_man: './models/npc_swimmer_man.glb',
  npc_police: './models/npc_police.glb',
  npc_doctor_m: './models/npc_doctor_m.glb',
  npc_office_f: './models/npc_office_f.glb',
  npc_street_m: './models/npc_street_m.glb',
  npc_elder_m: './models/npc_elder_m.glb',
  npc_obj_beach_f: './models/npc_obj_beach_f.glb',
  npc_obj_club_f: './models/npc_obj_club_f.glb',
  npc_obj_office_f: './models/npc_obj_office_f.glb',
  npc_obj_jogger_f: './models/npc_obj_jogger_f.glb',
  npc_obj_street_m: './models/npc_obj_street_m.glb',
  npc_obj_business_m: './models/npc_obj_business_m.glb',
  npc_obj_swimmer_m: './models/npc_obj_swimmer_m.glb',
  npc_obj_casual_m: './models/npc_obj_casual_m.glb',
  npc_obj_gang_m: './models/npc_obj_gang_m.glb',
  npc_obj_elder_m: './models/npc_obj_elder_m.glb',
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
};

const loadedModels = new Map<ModelAssetKey, Group>();
const loadedAnimations = new Map<ModelAssetKey, AnimationClip[]>();
const mergedCache = new Map<ModelAssetKey, BufferGeometry>();

// PedBuilder only consults these rigs if both active heroes are unavailable.
const reserveModels = new Set<ModelAssetKey>(['player_main', 'player_xbot', 'player_rpm', 'npc_soldier', 'player']);
const startupModels = (Object.keys(MODEL_PATHS) as ModelAssetKey[]).filter((key) => !reserveModels.has(key));

/** Reports completed model slots, including failed loads handled by procedural fallbacks. */
export async function preloadModels(onProgress?: (completed: number, total: number) => void): Promise<void> {
  if (typeof window === 'undefined' || typeof fetch === 'undefined') return;
  const loader = new GLTFLoader();
  const draco = new DRACOLoader();
  draco.setDecoderPath('./draco/');
  loader.setDRACOLoader(draco);
  const load = async (key: ModelAssetKey): Promise<boolean> => {
    if (loadedModels.has(key)) return true;
    try {
      const gltf = await loader.loadAsync(MODEL_PATHS[key]);
      gltf.scene.updateMatrixWorld(true);
      const model = key.startsWith('car_') && !gltf.animations.length ? await prepareCarModel(gltf.scene) : gltf.scene;
      loadedModels.set(key, model);
      if (gltf.animations.length) loadedAnimations.set(key, gltf.animations);
      return true;
    } catch (err) {
      console.warn(`[ModelAssets] failed to load ${MODEL_PATHS[key]}:`, err);
      return false;
    }
  };

  let completed = 0;
  onProgress?.(0, startupModels.length);
  try {
    // The original heroine is also the shared animation library for peds, drivers and online players.
    const sharedHero = load('player_heroine');
    await Promise.all(startupModels.map(async (key) => {
      const success = await (key === 'player_heroine' ? sharedHero : load(key));
      if (key === 'player_custom_female' && !success && !(await sharedHero)) {
        if (!(await load('player_main')) && !(await load('player_xbot'))) {
          if (await load('player_rpm')) await load('npc_soldier');
          else await load('player');
        }
      }
      onProgress?.(++completed, startupModels.length);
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

/** Clones an AnimationClip and rewrites any `mixamorig[:]` prefix to `targetPrefix` for cross-rig playback. */
export function retargetClipStripPrefix(clip: AnimationClip, targetPrefix = ''): AnimationClip {
  const cloned = clip.clone();
  for (const track of cloned.tracks) {
    track.name = track.name.replace(/^mixamorig:?/, targetPrefix);
  }
  return cloned;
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
