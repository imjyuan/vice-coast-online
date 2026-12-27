import type { Entity, V3 } from '../../core/entities';

/** Events private to the weapons system (declaration merging; see src/core/Events.ts). */
declare module '../../core/Events' {
  interface GameEvents {
    'weapon:detonated': { weaponId: 'rocket' | 'grenade'; shotId: number; point: V3; radius: number };
    /** Weapon wheel opened/closed; the crosshair hides while it is open. */
    'weapon:wheelToggled': { open: boolean };
    /** A melee swing resolved (hit may be null); combo is 1..3. */
    'weapon:meleeSwung': { combo: number; hit: Entity | null };
  }
}

export {};
