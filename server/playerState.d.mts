import type { PlayerNetState } from '../src/systems/multiplayer/protocol';

export function playerState(
  previous: PlayerNetState, state: unknown, sanitizeName: (raw: string) => string
): PlayerNetState | null;
