import { Group, type Vector3 } from 'three';
import type { CharacterId } from '../core/peers';
import { CastActor, type CastMotion } from './CastActor';
import type { CastKey } from './ModelAssets';

export interface PedPalette {
  skin: number;
  hair: number;
  shirt: number;
  pants: number;
  shoes: number;
}

export interface PedPose {
  /** Walk cycle phase in radians; advance by speed * dt * stride rate. */
  phase: number;
  /** 0 = standing, 1 = full sprint; scales limb swing and bob. */
  speed01: number;
  /** Arms forward for aiming. */
  aiming: boolean;
  aimDirection?: Vector3;
  velocity?: Vector3;
  /** Both arms straight up (cower). */
  handsUp: boolean;
  /** 0 = upright, 1 = lying on the back (death tip-over). */
  fallen: number;
  /** 0..1 punch swing progress (optional). */
  punch?: number;
  /** Guard / block pose (optional). */
  blocking?: boolean;
  /** Airborne jump pose (optional). */
  jumping?: boolean;
  /** Seated driving pose inside/on a vehicle (optional). */
  driving?: boolean;
  /** Seated passenger pose inside a vehicle (optional). */
  sitting?: boolean;
  gesture?: 'welcome' | 'dance' | 'lounge' | 'paddle' | 'pass' | 'drive' | 'run' | 'walk' | 'idle';
  /** Steering wheel input -1..1 while driving (optional). */
  steer?: number;
  /** Swimming in water (optional). */
  swimming?: boolean;
  /** Used only to fit the visual model within a low roof. */
  vehicleArchetype?: string;
  /** Currently equipped weapon id for visible held 3D gun (optional). */
  weaponId?: string | null;
}

export const PED_PALETTES: Record<string, PedPalette> = {
  lucia: { skin: 0xffe0d7, hair: 0x261f28, shirt: 0xffe7a5, pants: 0xfff3e9, shoes: 0xfff3e2 },
  jason: { skin: 0x804638, hair: 0x201b26, shirt: 0x10796f, pants: 0x293354, shoes: 0xfff4d6 },
  beachgoer: { skin: 0xe0b08a, hair: 0xd8b56b, shirt: 0xff6fa3, pants: 0x35e6ff, shoes: 0xfff0d0 },
  business: { skin: 0xc48b62, hair: 0x2a1c14, shirt: 0x1f1f2a, pants: 0x1a1a24, shoes: 0x101010 },
  worker: { skin: 0x8f5a3a, hair: 0x1a1210, shirt: 0xff8a1f, pants: 0x3a4a7a, shoes: 0x3a2a1a },
  cop: { skin: 0xc87c5a, hair: 0x24192c, shirt: 0x344f78, pants: 0x172441, shoes: 0x191f32 },
};

// Preserve the story and save-file IDs when choosing new Blender models.
export const PLAYER_CAST = { lucia: 'mira', jason: 'kai' } as const satisfies Record<CharacterId, CastKey>;

export interface PedRig {
  root: Group;
  actor: CastActor;
  palette: PedPalette;
}

export function buildPed(id: CharacterId): PedRig {
  const root = new Group();
  const actor = new CastActor(PLAYER_CAST[id]);
  root.add(actor.root);
  return { root, actor, palette: PED_PALETTES[id] };
}

/** Switch the skinned actor without replacing the player entity or its world transform. */
export function setPedCharacter(rig: PedRig, id: CharacterId): void {
  const key = PLAYER_CAST[id];
  if (rig.actor.key === key) return;
  const next = new CastActor(key);
  rig.actor.dispose();
  rig.root.add(next.root);
  rig.actor = next;
  rig.palette = PED_PALETTES[id];
}

function playerMotion(pose: PedPose, current: CastMotion): CastMotion {
  if (pose.driving) return pose.vehicleArchetype === 'scooter' ? 'ride' : 'drive';
  if (pose.gesture) return pose.gesture;
  if (pose.sitting) return 'sit';
  if (pose.swimming) return pose.speed01 >= 0.12 ? 'swimFwd' : 'swimIdle';
  if (pose.handsUp) return 'handsUp';
  if (pose.punch) return 'punch';
  if (pose.blocking) return 'block';
  if (pose.jumping) return 'jump';
  if (pose.aiming && pose.speed01 < 0.08) return 'aim';
  if (pose.speed01 >= (current === 'run' ? 0.36 : 0.5)) return 'run';
  if (pose.speed01 >= (current === 'walk' ? 0.04 : 0.08)) return 'walk';
  return 'idle';
}

export function animatePed(rig: PedRig, pose: PedPose, dt = 0): void {
  const { actor } = rig;
  const motion = playerMotion(pose, actor.state);
  const seated = pose.driving || pose.sitting;
  actor.fitSeat(seated ? pose.vehicleArchetype : undefined);
  actor.hold(seated || pose.gesture || pose.swimming || pose.fallen > 0 || pose.handsUp ? null : pose.weaponId);
  actor.play(motion, pose.aiming, pose.aiming ? pose.aimDirection : undefined, pose.velocity);
  // Match contact timing to the authored stride at normal movement speed.
  const rate = pose.swimming ? 0.85 + 0.55 * pose.speed01
    : motion === 'run' ? Math.min(1.35, Math.max(0.8, pose.speed01 * 7 / 4.5))
    : motion === 'walk' ? Math.min(1.42, Math.max(0.6, pose.speed01 * 7 / 1.36))
    : 1;
  actor.update(dt * rate, pose.steer, dt);
  if (!pose.driving && !pose.sitting) rig.root.rotation.x = -pose.fallen * (Math.PI / 2);
  if (pose.fallen > 0) rig.root.position.y += pose.fallen * 0.15;
}
