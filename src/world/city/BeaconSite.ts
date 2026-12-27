import type { V3 } from '../../core/entities';

/** Measurements match the shared datum of the Beacon* meshes in the Blender library. */
export const BEACON = {x:984, y:1.28, z:-282, radius:12.64, deck:16.8, bridge:926, steps:96} as const;
export const LIGHT_ID = 'north_light';
export const landingAtLight = (x: number, y: number, z: number): V3 =>
  ({x:BEACON.x+x, y:BEACON.y+y, z:BEACON.z+z});
export const LIGHT_DOOR = landingAtLight(-5.8,0,0);
export const LIGHT_START = {x:BEACON.bridge-1, y:0, z:BEACON.z};
export const LIGHT_MARKS = [
  { label:'东南航标', bearing:.93, range:92 },
  { label:'近岸航标', bearing:-.232, range:103 },
  { label:'北航标', bearing:2.154, range:87 },
].map(m => ({...m, x:BEACON.x+m.range*Math.sin(m.bearing),z:BEACON.z+m.range*Math.cos(m.bearing)}));
export const LIGHT_TOP = BEACON.y + BEACON.deck;
export const LIGHT_LIFT = {
  below: landingAtLight(-2.57,.105,0),
  above: landingAtLight(2.87,BEACON.deck+.105,.06),
  console: landingAtLight(0,BEACON.deck,3.67),
};

export function towerRadius(h:number): number { return 5.02 - h * .046; }

export function atLight(p: V3, radius = 5.39): boolean {
  return (p.x-BEACON.x)**2+(p.z-BEACON.z)**2 < radius * radius && p.y > BEACON.y-.32 && p.y < LIGHT_TOP+4;
}

/** Accurately preserve a position on either winding of the spiral stair.
 * Vertical casts from the sky at the same x/z would land on the gallery. */
export function lightLevel(p: V3): number | null {
  if (!atLight(p, 6)) return null;
  const x=p.x-BEACON.x, z=p.z-BEACON.z;
  const r=Math.hypot(x,z);
  if (r < 1.45) return null;
  const angle=(Math.PI - Math.atan2(x,z)) / (Math.PI*2);
  const turn=BEACON.deck/2;
  const gap = r < 3.816 && angle > 1-20/48;
  const candidates = [0];
  if (r <= 3.82) candidates.push(angle*turn,(1+angle)*turn);
  if (!gap) candidates.push(BEACON.deck);
  const level = p.y - BEACON.y;
  const nearest = candidates.reduce((a,b) => Math.abs(level-a) < Math.abs(level-b) ? a : b);
  return Math.abs(nearest-level) < .94 ? BEACON.y+nearest : null;
}
