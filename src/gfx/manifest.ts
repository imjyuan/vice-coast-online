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

export const MODEL_PATHS = {
  atelier: './models/atelier/coast-kit.glb',
  zephyr: './models/zephyr.glb',
  ...CAST_PATHS,
  gun_pistol: './models/gun_pistol.glb',
  gun_smg: './models/gun_smg.glb',
  gun_shotgun: './models/gun_shotgun.glb',
  gun_rifle: './models/gun_rifle.glb',
  gun_sniper: './models/gun_sniper.glb',
  gun_rocket: './models/gun_rocket.glb',
  gun_grenade: './models/gun_grenade.glb',
  gun_revolver: './models/gun_revolver.glb',
} as const;
export type ModelAssetKey = keyof typeof MODEL_PATHS;
