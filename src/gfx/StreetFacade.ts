import { Vector3 } from 'three';
import { Config } from '../core/Config';
import type { BatchLayer } from '../world/city/ChunkBatches';
import { faceBox, FACING_NORMAL, type BuildContext, type Facing } from './BuildingBuilder';

const BASE = Config.world.lotSurfaceY;
const IVORY = 0xfff4da;

/** Distances along the wall follow faceBox: positive points left when viewed from the street. */
export class StreetFacade {
  readonly width: number;
  private readonly normal;

  constructor(
    private readonly ctx: BuildContext,
    private readonly x: number,
    private readonly z: number,
    private readonly w: number,
    private readonly d: number,
    private readonly facing: Facing,
  ) {
    this.normal = FACING_NORMAL[facing];
    this.width = this.normal.x ? d : w;
  }

  point(along: number, height: number, depth = 0): Vector3 {
    const n = this.normal;
    return new Vector3(this.x + n.x * (this.w / 2 + depth) - n.z * along, BASE + height, this.z + n.z * (this.d / 2 + depth) + n.x * along);
  }

  trim(y: number, width: number, height: number, depth: number, color: number, along = 0, offset = 0, layer: BatchLayer = 'flat'): void {
    faceBox(this.ctx, layer, this.x, this.z, this.w / 2, this.d / 2, this.facing, BASE + y, width, height, depth, color, along, offset);
  }

  /** A ribbon of recessed blue glazing, transoms and champagne-coloured mullions. */
  display(along: number, width: number, frame: number): void {
    if (width < 1) return;
    this.trim(1.49, width, 2.34, 0.09, frame, along);
    this.trim(1.49, width - 0.18, 2.15, 0.03, 0x244456, along, 0.09);
    this.trim(1.93, width - 0.18, 1.24, 0.02, 0x447687, along, 0.12);
    this.trim(2.24, width, 0.065, 0.07, IVORY, along, 0.12);
    this.trim(2.43, width - 0.24, 0.16, 0.03, 0xffd497, along, 0.14, 'neon');
    const bays = Math.ceil(width / 2.2);
    for (let i = 1; i < bays; i++) {
      this.trim(1.49, 0.08, 2.23, 0.07, frame, along - width / 2 + i * width / bays, 0.12);
    }
    this.trim(0.31, width + 0.12, 0.14, 0.22, IVORY, along);
  }

  /** Extruded quarter-round corners give entrance canopies and balconies a curved silhouette. */
  canopy(y: number, width: number, depth: number, color: number, tube?: number): void {
    const half = width / 2;
    const r = Math.min(depth * 0.8, half * 0.4);
    const rim: [number, number][] = [[-half, 0]];
    for (const side of [-1, 1]) {
      for (let i = 0; i <= 3; i++) {
        const a = (side < 0 ? i : 3 - i) * Math.PI / 6;
        rim.push([side * (half - r + r * Math.cos(a)), depth - r + r * Math.sin(a)]);
      }
    }
    rim.push([half, 0]);
    const solid = this.ctx.batches.layer(this.x, this.z, 'flat');
    const top = rim.map(([u, v]) => this.point(u, y + 0.12, v));
    const bottom = rim.map(([u, v]) => this.point(u, y - 0.12, v));
    for (let i = 0; i < rim.length - 1; i++) {
      solid.addQuadCorners([bottom[i], top[i], top[i + 1], bottom[i + 1]], color);
      if (i > 0) {
        solid.addTriangle(top[0], top[i + 1], top[i], IVORY);
        solid.addTriangle(bottom[0], bottom[i], bottom[i + 1], 0xd5c4ac);
      }
    }
    if (tube) this.trim(y, width - 2 * r, 0.085, 0.055, tube, 0, depth, 'neon');
  }
}
