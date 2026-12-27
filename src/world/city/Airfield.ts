import { Vector3 } from 'three';
import type { SpecialAreaOptions } from './SpecialAreas';
import { FLOAT_GATE, JETTY, PAD } from './AirStation';

export const MAST = { x: 925, z: -247.5, height: 5.15 };

const arch = { x: 886, z: JETTY.z, y: 3.95, w: 4.98 };
const fork = { x: 907, z: JETTY.z + 3.364, w: 3.035 };
export const AIR_SIGNS = [
  { id:'air-gate', text:'北 湾 空 港', ...arch, color:0x83ffda, bg:0x103949 },
  { id:'air-01', text:'←  01 直升机', ...fork, y:2.36, color:0xffab46, bg:0x442d27 },
  { id:'air-02', text:'↑  02 水上飞机', ...fork, y:1.384, color:0x63efcd, bg:0x103949 },
];

/** The landing pad and jetty share the city's batched materials. The paint
 * lines sit just above the same steps and deck used by the character controller. */
export function buildAirfield({ physics, batches, entities }: Pick<SpecialAreaOptions, 'physics' | 'batches' | 'entities'>): void {
  const { flat, concrete, planks, neon } = batches.at(PAD.x, PAD.z).layers;
  const cream = 0xffedc3, green = 0x0b5863, amber = 0xffa638, dark = 0x283e49;
  const block = (x: number, y: number, z: number, w: number, h: number, d: number) => {
    physics.addStaticCuboid({ x, y, z }, { x: w / 2, y: h / 2, z: d / 2 }, { entity: entities.wood });
  };
  // Illuminated gate and a separate direction board at the fork. Clear of
  // the walkable strip even when sprinting directly along its edges.
  for (const [board, height, spread] of [[arch, 4.53, 2.22], [fork, 2.68, 1.138]] as const) {
    for (const side of [-1, 1]) {
      const pz = board.z + spread * side;
      block(board.x, height/2, pz, .254, height, .254);
      flat.addBox(board.x, height/2, pz, .244, height, .244, green);
      flat.addBox(board.x, .176, pz, .409, .352, .409, dark);
      for (const y of [.454, .695]) flat.addBox(board.x, y, pz, .261, .121, .261, cream);
    }
  }
  for (const b of AIR_SIGNS) {
    block(b.x, b.y, b.z, .22, b.w/4 + .226, b.w + .26);
    neon.addBox(b.x-.122, b.y + b.w/8 + .109, b.z, .05, .046, b.w + .19, b.color);
    flat.addBox(b.x+.13, b.y, b.z, .048, b.w/4 - .04, b.w, green);
  }
  const { x, y, z } = PAD;
  concrete.addBox(x, y - .134, z, 15.2, .268, 15.2, 0x708084);
  block(x, y - .134, z, 15.2, .268, 15.2);
  flat.addQuad(x - 7.26, z - 7.26, x + 7.26, z + 7.26, y + .009, green);
  const point = (r: number, i: number) => new Vector3(x + Math.sin(i * Math.PI / 48) * r, y + .023, z + Math.cos(i * Math.PI / 48) * r);
  for (let i = 0; i < 96; i++) {
    for (const [radius, width, color] of [[5.22, .31, cream], [6.493, .097, amber]]) {
      flat.addQuadCorners([point(radius, i), point(radius, i+1), point(radius-width, i+1), point(radius-width, i)], color);
    }
    if (i % 6 === 0) {
      const p = point(6.794, i);
      flat.addBox(p.x, y + .051, p.z, .326, .09, .326, dark);
      neon.addBox(p.x, y + .122, p.z, .231, .085, .231, i % 24 ? 0x4cffca : 0xffbe47);
    }
  }
  for (const s of [-1,1]) {
    flat.addQuad(x - 2.61, z + s * 1.77 - .43, x + 2.61, z + s * 1.77 + .43, y + .028, cream);
    for (const k of [-1,1]) {
      for (const j of [0,1,2]) flat.addBox(x + s * (6.79 - j * .386), y + .033, z + k * 6.54, .248, .019, 1.21, amber, {rotationY: -.26});
    }
  }
  flat.addQuad(x - .372, z - 1.35, x + .372, z + 1.35, y + .029, cream);
  // Wind indicator, two signal bars and a striped equipment cabinet.
  const { x: mx, z: mz, height } = MAST;
  flat.addBox(mx, .236, mz, 1.22, .47, 1.22, dark);
  block(mx, height / 2, mz, .386, height, .386);
  for (let j = 0; j < 12; j++) flat.addBox(mx, (j + .5) * height / 12, mz, .127, height / 12, .127, j % 2 ? cream : 0xe44526);
  neon.addBox(mx, height + .155, mz, .15, .109, .15, 0xff4633);
  for (let i = 0; i < 2; i++) {
    const p = mx - i * 2.05;
    flat.addBox(p, .496, -251, 1.86, .993, .951, i === 0 ? green : 0xca552e);
    flat.addBox(p, 1.052, -251, 1.965, .147, 1.05, cream);
    for (const s of [-1, 1]) flat.addBox(p + s * .575, .501, -251, .11, 1.015, .996, dark);
    block(p, .559, -251, 2, 1.118, 1.05);
  }
  const { start, end, top, half, z: coast } = JETTY;
  // Numbered wayfinding strip across the sand to the long pier.
  planks.addBox((start + 882) / 2, .03, coast, start - 882, .074, 2.76, 0xf8cc96, {uvScale: 2.1});
  block((start + 882) / 2, .03, coast, start - 882, .074, 2.76);
  for (let j = 0; j < 12; j++) for (const s of [-1,1]) {
    const a = 883.3 + j * 4.26;
    flat.addBox(a, .076, coast + s * 1.2, 4.09, .016, .156, green);
    flat.addBox(a, .082, coast + s * .214, .644, .021, .117, j > 7 ? green : 0xce6430, { rotationY: s * .749 });
  }
  for (let i = 0; i < 5; i++) {
    const high = (i+1) * (top - .068) / 6 + .068;
    const ax = start + (i-4.5) * .728;
    planks.addBox(ax, high / 2, coast, .728, high, 4.12, cream);
    flat.addBox(ax - .315, high + .003, coast, .104, .019, 4.12, green);
    block(ax, high / 2, coast, .728, high, 4.12);
  }
  const span = end - start, mid = start + span / 2;
  planks.addBox(mid, top - .172, coast, span, .344, half*2, 0xffdbaf, { uvScale: 3.2 });
  block(mid, top - .172, coast, span, .344, half * 2);
  for (const s of [-1,1]) {
    const edge = coast + half * s;
    flat.addBox(mid, top - .177, edge, span, .392, .139, green);
    neon.addBox(mid, top - .085, edge + s*.076, span, .049, .019, 0x43ffbc);
    flat.addBox(mid, top + .009, coast + s * 1.627, span, .018, .083, cream);
    for (let i = 0; i < 13; i++) {
      const px = start + i * (span - .282) / 12;
      const atGate = s > 0 && px > FLOAT_GATE.x - 3;
      flat.addBox(px, -1.116, edge, .304, 4.097, .304, 0x704636);
      if (atGate) continue;
      flat.addBox(px, 1.043, edge, .192, 1.04, .192, green);
      neon.addBox(px, 1.568, edge, .24, .121, .24, i % 3 === 0 ? amber : cream);
    }
    const run = s < 0 ? span - .282 : (span - .282)*.75;
    for (const l of [.43,.81]) flat.addBox(start + run / 2, top + l, edge, run, .082, .082, cream);
    block(start + run / 2, top + .425, edge, run, .85, .17);
  }
  // Painted boarding box. Piling height stays below the high wing.
  flat.addQuad(FLOAT_GATE.x - 1.43, coast + .37, FLOAT_GATE.x + 1.43, coast + 1.88, top + .012, green);
  for (let i = -3; i <= 3; i++) flat.addBox(FLOAT_GATE.x + i * .389, top + .025, coast + 1.678, .179, .026, .321, amber, { rotationY: -.337 });
}
