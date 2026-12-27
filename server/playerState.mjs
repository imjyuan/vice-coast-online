// The Vite relay and the dependency-free production relay accept the same state.
// Only movement and appearance belong to clients. Identity, rewards and bounty stay on the server.
const clamp = (n, low, high) => Number.isFinite(n) ? Math.max(low, Math.min(high, n)) : 0;
const token = raw => typeof raw === 'string' && /^[a-z0-9_-]{1,60}$/i.test(raw) ? raw : null;
const emotes = new Set(['welcome', 'lounge', 'dance', 'pass', 'helm', 'board0', 'board1', 'board2']);

export function playerState(previous, s, sanitizeName) {
  if (!s || ![s.x, s.y, s.z, s.heading].every(Number.isFinite)) return null;
  // Interior instances occupy slots far apart along the X axis.
  const interior = token(s.interior);
  const driving = !interior && !!s.driving && !!token(s.vehicleArchetype);
  const swimming = !interior && !driving && !!s.swimming;
  return {
    ...previous,
    name: typeof s.name === 'string' && s.name.trim() ? sanitizeName(s.name) : previous.name,
    color: typeof s.color === 'string' && /^#[0-9a-f]{6}$/i.test(s.color) ? s.color : previous.color,
    interior,
    actor: s.actor === 'mira' || s.actor === 'kai' ? s.actor : undefined,
    outfit: [1, 2, 3, 4].includes(s.outfit) ? s.outfit : 0,
    x: clamp(s.x, -50000, 50000), y: clamp(s.y, -200, 2000), z: clamp(s.z, -50000, 50000),
    heading: s.heading % (Math.PI * 2),
    speed01: clamp(s.speed01, 0, 1),
    jumping: !driving && !swimming && !!s.jumping,
    swimming,
    driving,
    vehicleArchetype: driving ? s.vehicleArchetype : null,
    vehicleColor: driving ? Math.round(clamp(s.vehicleColor, 0, 0xffffff)) : 0xffffff,
    forwardSpeed: driving ? clamp(s.forwardSpeed, -60, 120) : 0,
    steer: driving ? clamp(s.steer, -1, 1) : 0,
    seat: driving && [1, 2, 3].includes(s.seat) ? s.seat : 0,
    health: clamp(s.health, 0, 100),
    alive: !!s.alive,
    weaponId: token(s.weaponId) || 'fists',
    emote: emotes.has(s.emote) ? s.emote : null,
  };
}
