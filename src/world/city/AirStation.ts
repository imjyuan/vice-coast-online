import { Config } from '../../core/Config';

/** Service apron and the short walk down to the water. +X is out to sea. */
export const PAD = { x: 915, y: .14, z: -243, heading: Math.PI * .5 };
export const JETTY = { z: -234, start: 936, end: 971, half: 2.06, top: .66 };
export const BEACH_GATE = { x: PAD.x, y: PAD.y, z: PAD.z + 2.78, heading: Math.PI };
export const FLOAT_GATE = { x: 965.4, y: JETTY.top, z: JETTY.z + 1.35, heading: 0 };
export const FLOATS = { x: FLOAT_GATE.x, y: Config.world.waterLevel, z: JETTY.z + 4.38, heading: Math.PI * .5 };
