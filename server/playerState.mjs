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
  const aircraft = !interior && !driving && !swimming && s.alive &&
    (s.aircraft === 'helicopter' || s.aircraft === 'seaplane') ? s.aircraft : undefined;
  return {
    ...previous,
    name: typeof s.name === 'string' && s.name.trim() ? sanitizeName(s.name) : previous.name,
    color: typeof s.color === 'string' && /^#[0-9a-f]{6}$/i.test(s.color) ? s.color : previous.color,
    interior,
    actor: s.actor === 'mira' || s.actor === 'kai' ? s.actor : undefined,
    outfit: [1, 2, 3, 4].includes(s.outfit) ? s.outfit : 0,
    x: clamp(s.x, -50000, 50000), y: clamp(s.y, -200, 2000), z: clamp(s.z, -50000, 50000),
    heading: s.heading % (Math.PI * 2),
    aircraft,
    bank: aircraft ? clamp(s.bank, -.72, .72) : undefined,
    nose: aircraft ? clamp(s.nose, -.48, .48) : undefined,
    aimPitch: !aircraft && !driving && !swimming && s.alive && !emotes.has(s.emote) && Number.isFinite(s.aimPitch)
      ? clamp(s.aimPitch, -1.1, 1.535) : undefined,
    speed01: clamp(s.speed01, 0, 1),
    jumping: !aircraft && !driving && !swimming && !!s.jumping,
    swimming,
    driving,
    vehicleArchetype: driving ? s.vehicleArchetype : null,
    vehicleColor: driving ? Math.round(clamp(s.vehicleColor, 0, 0xffffff)) : 0xffffff,
    forwardSpeed: driving ? clamp(s.forwardSpeed, -60, 120) : 0,
    steer: driving ? clamp(s.steer, -1, 1) : 0,
    seat: driving && [1, 2, 3].includes(s.seat) ? s.seat : 0,
    health: clamp(s.health, 0, 100),
    alive: !!s.alive,
    weaponId: aircraft ? 'fists' : token(s.weaponId) || 'fists',
    emote: !aircraft && emotes.has(s.emote) ? s.emote : null,
  };
}

const props = new Set(['pistol', 'smg', 'rifle', 'shotgun', 'sniper', 'rocket', 'grenade', 'revolver']);
const finitePoint = v => v && [v.x, v.y, v.z].every(x => Number.isFinite(x) && Math.abs(x) <= 51000);
const xyz = ({ x, y, z }) => ({ x, y, z });

/** Relay only the visual ray. Older clients omit the optional impact point. */
export function visualShot({ weaponId, origin, direction, end, shotId, burst }) {
  if (!props.has(weaponId) || !finitePoint(origin) || !finitePoint(direction)) return null;
  const len = Math.hypot(direction.x, direction.y, direction.z);
  if (len < 1e-6) return null;
  const shot = {
    weaponId, origin: xyz(origin),
    direction: { x: direction.x / len, y: direction.y / len, z: direction.z / len },
  };
  if (weaponId === 'rocket' || weaponId === 'grenade') {
    if (!Number.isSafeInteger(shotId) || shotId < 1) return null;
    shot.shotId = shotId;
    if (burst === true) shot.burst = true;
  }
  if (finitePoint(end) && Math.hypot(end.x - origin.x, end.y - origin.y, end.z - origin.z) <= 320) {
    shot.end = xyz(end);
  }
  return shot;
}

/** A flyover or a different floor cannot claim an event at street level. */
export function streetDistance(s, target) {
  if (!s.alive || s.interior || s.aircraft || Math.abs(s.y - target.y) > 6) return Infinity;
  return Math.hypot(s.x - target.x, s.z - target.z);
}
