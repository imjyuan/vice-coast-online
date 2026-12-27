/** Particle system tunables. */
export const ParticlesConfig = {
  /** Pool capacity of the additive layer (sparks, flash, fire, fireball). */
  additiveCapacity: 2048,
  /** Pool capacity of the normal-blended layer (smoke, dust, blood, shards). */
  normalCapacity: 2048,
  tracerCapacity: 128,
  /** Seconds a tracer takes to fade out. */
  tracerLife: 0.195,
  tracerColor: 0xffb52e,
  incomingColor: 0xff591e,
  muzzleFlash: { duration: 0.078, lightIntensity: 5.8, lightDistance: 5.5, spriteSize: 0.39 },
  /** Particles below the ground plane by more than this are killed early (keeps dust from sinking). */
  floorY: -0.5,
};
