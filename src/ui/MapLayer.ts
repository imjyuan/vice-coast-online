import { paintBeach, paintWater } from './CoastChart';
import { BEACON } from '../world/city/BeaconSite';
import type { BuildingRecord } from '../gfx/BuildingBuilder';
import { Config } from '../core/Config';
import { DISTRICTS, type Rect } from '../data/districts';
import { SLIP, YACHT } from '../world/city/Moorings';
import type { LandmarkDef } from '../data/landmarks';
import type { RoadGraph } from '../world/RoadGraph';
import { UiConfig } from '../systems/ui/config';

/**
 * The static city map rendered once to an offscreen canvas. Both the minimap and the
 * full map blit it with their own transform, so per-frame cost is a single drawImage.
 * Layer pixel (0, 0) is world (-halfExtent, -halfExtent); +x east, +y (canvas) = +z south.
 */
export class MapLayer {
  readonly canvas: HTMLCanvasElement;
  readonly pxPerMeter: number;
  readonly halfExtent: number;
  readonly size: number;

  constructor(graph: RoadGraph, landmarks: readonly LandmarkDef[], buildings: readonly BuildingRecord[] = []) {
    this.pxPerMeter = UiConfig.map.staticPxPerMeter;
    this.halfExtent = UiConfig.map.halfExtent;
    this.size = Math.ceil(this.halfExtent * 2 * this.pxPerMeter);
    this.canvas = document.createElement('canvas');
    this.canvas.width = this.size;
    this.canvas.height = this.size;
    const ctx = this.canvas.getContext('2d');
    if (!ctx) throw new Error('2d canvas unavailable for the map layer');
    this.paint(ctx, graph, landmarks);
    // Match the true footprint of the 145 generated addresses at all zoom levels.
    ctx.fillStyle = '#53656756';
    for (const b of buildings) {
      ctx.fillRect(this.toLayer(b.x - b.w / 2), this.toLayer(b.z - b.d / 2), b.w * this.pxPerMeter, b.d * this.pxPerMeter);
    }
    this.fillRect(ctx, {x0: 824.6, x1: 843.5, z0: 41.5, z1: 58.5});
  }

  /** Layer-space x for a world x (same for z → y). */
  toLayer(world: number): number {
    return (world + this.halfExtent) * this.pxPerMeter;
  }

  private paint(ctx: CanvasRenderingContext2D, graph: RoadGraph, landmarks: readonly LandmarkDef[]): void {
    const c = UiConfig.map.colors;
    const s = this.pxPerMeter;
    ctx.fillStyle = c.water;
    ctx.fillRect(0, 0, this.size, this.size);

    ctx.save();
    ctx.setTransform(s,0,0,s,this.toLayer(0),this.toLayer(0));
    paintWater(ctx);
    ctx.restore();
    ctx.fillStyle = c.land;
    for (const r of [Config.world.mainland, Config.world.island, Config.world.swamp]) this.fillRect(ctx, r);

    for (const d of DISTRICTS) {
      ctx.fillStyle = hex(d.mapColor);
      this.fillRect(ctx, d.rect);
    }

    // The beach, boardwalk and pier double as orientation marks near the spawn point.
    ctx.save();
    ctx.setTransform(s,0,0,s,this.toLayer(0),this.toLayer(0));
    paintBeach(ctx);
    ctx.restore();
    ctx.fillStyle = '#b98864';
    this.fillRect(ctx, { x0: 870, x1: 878, z0: -410, z1: 410 });
    this.fillRect(ctx, { x0: 878, x1: 985, z0: -4.5, z1: 4.5 });
    this.fillRect(ctx, { x0: 951, x1: 971, z0: -20, z1: -4.5 });
    this.fillRect(ctx, { x0: SLIP.start - 3.75, x1: SLIP.end, z0: SLIP.z - SLIP.half, z1: SLIP.z + SLIP.half });
    this.fillRect(ctx,{x0:BEACON.bridge,x1:BEACON.x,z0:BEACON.z-2.25,z1:BEACON.z+2.25});
    for (const [r,c] of [[14,'#8b9090'],[12,'#e4d5b7'],[5,'#d84933'],[2,'#fff2ce']] as const) {
      ctx.fillStyle=c;
      ctx.beginPath();
      ctx.arc(this.toLayer(BEACON.x),this.toLayer(BEACON.z),r*s,0,Math.PI*2);
      ctx.fill();
    }
    ctx.fillStyle = '#f9f3df';
    this.fillRect(ctx, { x0: YACHT.x - 8.1, x1: YACHT.x + 7.56, z0: YACHT.z - 2.36, z1: YACHT.z + 2.36 });
    ctx.fillStyle = '#ef674d';
    ctx.beginPath();
    ctx.arc(this.toLayer(961), this.toLayer(-12), 6 * s, 0, Math.PI * 2);
    ctx.fill();

    // Roads: outline pass then fill pass so intersections merge cleanly.
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let pass = 0; pass < 2; pass++) {
      for (const e of graph.edges) {
        const a = graph.nodes[e.a].position;
        const b = graph.nodes[e.b].position;
        const w = Math.max(1.5, e.width * s);
        if (pass === 0) {
          ctx.strokeStyle = c.roadOutline;
          ctx.lineWidth = w + Math.max(1, s * 1.5);
        } else {
          ctx.strokeStyle =
            e.surface === 'dirt' ? c.roadDirt : e.isHighway ? c.roadHighway : e.kind === 'avenue' ? c.roadMajor : c.roadMinor;
          ctx.lineWidth = w;
        }
        ctx.beginPath();
        ctx.moveTo(this.toLayer(a.x), this.toLayer(a.z));
        ctx.lineTo(this.toLayer(b.x), this.toLayer(b.z));
        ctx.stroke();
      }
    }

    ctx.fillStyle = c.footprint;
    for (const l of landmarks) {
      const w = l.footprint.w * s;
      const d = l.footprint.d * s;
      ctx.fillRect(this.toLayer(l.position.x) - w / 2, this.toLayer(l.position.z) - d / 2, w, d);
    }
  }

  private fillRect(ctx: CanvasRenderingContext2D, r: Rect): void {
    ctx.fillRect(this.toLayer(r.x0), this.toLayer(r.z0), (r.x1 - r.x0) * this.pxPerMeter, (r.z1 - r.z0) * this.pxPerMeter);
  }
}

function hex(color: number): string {
  return `#${color.toString(16).padStart(6, '0')}`;
}
