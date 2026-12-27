import type { ClientMessage, PlayerNetState } from '../src/systems/multiplayer/protocol';

export function playerState(
  previous: PlayerNetState, state: unknown, sanitizeName: (raw: string) => string
): PlayerNetState | null;

type Shot = Extract<ClientMessage, { type: 'shoot' }>;
export function visualShot(shot: Shot): Omit<Shot, 'type'> | null;

export function streetDistance(s: PlayerNetState, target: { x: number; y: number; z: number }): number;
