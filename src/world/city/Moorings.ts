/** Metres in the street coordinate system, +X towards open water. */
export const SLIP = { start: 936, end: 969.5, z: 315, top: .72, half: 2.1 } as const;
export const BOARD = { x: 963.4, y: SLIP.top, z: 316.19, heading: Math.PI / 2 } as const;
export const YACHT = { x: 955.15, z: 310.24 } as const;
export const BERTH = { x: BOARD.x, z: SLIP.z + 4.13, heading: BOARD.heading } as const;
export const HELM = { x: .443, y: .662, z: -.703 } as const;

export const moorings = [
  // Easting, northing, heading, length multiplier, racing stripe.
  [1028, -95, 0.25, 1.22, 0x1a7799],
  [1024, -25, -0.38, 0.96, 0xf26455],
  [1008, 68, 0.35, 1.36, 0x137e81],
  [1082, 145, -0.22, 1, 0xfdac32],
  [1035, 225, 0.12, 1.1, 0xff785a],
  [1065, -185, 0.4, 1.3, 0x137e81],
  [442, 73, -.14, 1.24, 0xf99947],
  [461, -133, .18, 1.13, 0x138993],
  [412, -35, -.61, .9, 0xe65d61],
] as const;
