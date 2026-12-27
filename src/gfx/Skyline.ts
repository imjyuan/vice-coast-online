import { Vector3 } from 'three';
import { Config } from '../core/Config';
import { Random } from '../core/Random';
import type { BuildContext, BuildingRecord } from './BuildingBuilder';
import type { GeometryBatch } from './GeometryBatch';
import { NO_BOTTOM, SIDES_ONLY } from './GeometryBatch';

const floor = Config.world.floorHeight;
const shell = 0xf7ecd5;
type Style = 'liner' | 'terrace' | 'spire';
type Outline = [number, number][];

/** Rounded and bevelled towers have a real strip of continuous glazing on each
 * facet. Window spacing is measured along the perimeter, not the bounding box. */
function outline(w: number, d: number, radius: number, segments: number): Outline {
  const r = Math.min(w,d) * radius;
  const ring: Outline = [];
  for (let q = 0; q < 4; q++) {
    for (let i = 0; i <= segments; i++) {
      const a = Math.PI / 2 * (q + i / segments);
      ring.push([(q < 2 ? 1 : -1) * (w/2-r) + r * Math.sin(a),
        (q === 0 || q === 3 ? 1 : -1) * (d/2-r) + r * Math.cos(a)]);
    }
  }
  return ring;
}

function ribbon(batch: GeometryBatch, x: number, z: number, ring: Outline, bottom: number, height: number,
  color: number, cap = false, taper = 1) {
  let u = 0;
  const y = bottom + height;
  const top: Vector3[] = [];
  for (let i = 0; i < ring.length; i++) {
    const [a,b] = ring[i], [c,d] = ring[(i+1)%ring.length];
    const end = u + Math.hypot(c-a,d-b)/(floor*4);
    const upper = new Vector3(x+a*taper,y,z+b*taper);
    batch.addQuadCorners([
      new Vector3(x+a,bottom,z+b),new Vector3(x+c,bottom,z+d),new Vector3(x+c*taper,y,z+d*taper),upper,
    ], color, [[u,0],[end,0],[end,height/(floor*4)],[u,height/(floor*4)]]);
    if (cap) top.push(upper);
    u = end;
  }
  if (cap) for (let i = 1; i < top.length - 2; i += 2) {
    batch.addQuadCorners([top[0],top[i],top[i+1],top[i+2]],color);
  }
}

/** Concentrate the taller silhouettes inland. A separate per-lot generator
 * keeps architectural edits independent of street placement and parking. */
export function skyline(ctx: BuildContext, lot: BuildingRecord, style: Style, trim: number, neon: number): void {
  const {x,z,w,d,h} = lot;
  const rng = Random.fromString('skyline/' + x + '/' + z);
  const base = h + Config.world.lotSurfaceY;
  const flat = ctx.batches.layer(x,z,'flat');
  const glass = ctx.batches.layer(x,z,'glass');
  const light = ctx.batches.layer(x,z,'neon');
  const financial = x > 610 && x < 755 && Math.abs(z) < 185;
  const central = Math.abs(x - 710) < 8 && Math.abs(z-24) < 5;
  const tall = central || rng.chance(financial ? .38 : x < 758 ? .202 : .048);
  const pearl = rng.pick([0xffe8c2,0xebf6eb,0xeacbc6,0xbcdfea,0xcbede5,0xfff3cd]);
  if (!tall) {
    const variant = rng.int(0,4);
    if (variant === 0 || variant === 4) {
      // Sail-like shade pergola and a roof garden on the sunny side.
      const ax = x-w*.154, az = z-d*.057;
      flat.addBox(ax,base+.34,az,w*.45,.33,d*.59,0xba8564);
      for (const s of [-1,1]) {
        for (const t of [-1,1]) flat.addBox(ax+s*w*.173,base+1.72,az+t*d*.218,.345,2.57,.345,trim);
        flat.addBox(ax+s*w*.176,base+3.05,az,.51,.291,d*.56,shell);
        flat.addBox(x+.278*w,base+.676,z+s*d*.261,w*.22,.915,d*.136,0xb69578,{topColor:0x45816a});
      }
      for (let i=-3; i<=3; i++) flat.addBox(ax,base+3.351,az+i*d*.083,w*.452,.24,d*.052,shell);
      flat.addBox(x+.27*w,base+1.156,z,w*.25,2.2,d*.264,trim,{topColor:pearl});
      return;
    }
    const crown = style === 'spire' ? 4.2 : 2.6;
    const cw = w * (style === 'liner' ? .67 : .46);
    const cd = d * .5;
    if (variant === 1) {
      const ring = outline(cw,cd,.415,3);
      ribbon(glass,x,z,ring,base,crown,pearl);
      ribbon(flat,x,z,outline(cw+.61,cd+.61,.413,3),base+crown,.382,shell,true);
      ribbon(flat,x,z,outline(cw*.662,cd*.662,.408,3),base+crown+.37,1.267,trim,true,.792);
    } else {
      glass.addBox(x,base+crown/2,z,cw,crown,cd,pearl,{faces:SIDES_ONLY,uvScale:crown*4});
      flat.addBox(x,base+crown,z,cw+1,.377,cd+1,shell,{topColor:0xcec3ae});
      if (style === 'spire' || variant === 3) {
        flat.addBox(x,base+crown+.9,z,cw*.65,1.8,cd*.65,trim,{faces:NO_BOTTOM});
        light.addBox(x,base+crown+1.55,z,cw*.65+.1,.14,cd*.65+.1,neon,{faces:SIDES_ONLY});
        if (variant === 3) {
          flat.addBox(x,base+crown+4.77,z,.213,6,.213,trim);
          light.addBox(x,base+crown+7.86,z,.256,.274,.256,neon);
        }
      }
    }
    return;
  }

  const type = central ? 'spire' : rng.pick(['spire','curve','liner'] as const);
  const height = central ? 23 : financial ? rng.int(8,17) : rng.int(5,11);
  const wide = w * rng.range(.639,.862), deep = d * rng.range(.653,.825);
  const x1=x + rng.range(-.054,.054)*w, z1=z + rng.range(-.054,.054)*d;
  const steps = type === 'spire' ? 3 : 2;
  const levels = steps === 3 ? [Math.floor(height*.61),Math.floor(height*.274)] : [Math.floor(height*.735)];
  levels.push(height - levels.reduce((a,b)=>a+b,0));
  let y = base;
  for (let i=0;i<steps;i++) {
    const N = levels[i], height = N*floor;
    const w1 = wide * (1-.189*i), d1 = deep * (1-.173*i);
    const radius = type === 'curve' ? .421 : type === 'liner' ? .214 : .089;
    const slices = type === 'curve' ? 4 : 1;
    const ring = outline(w1,d1,radius,slices);
    const ledge = outline(w1+.55,d1+.55,radius,slices);
    ribbon(glass,x1,z1,ring,y,height,pearl);
    ribbon(flat,x1,z1,ledge,y+height-.163,.348,shell,true);
    ribbon(light,x1,z1,ledge,y+height-.454,.133,neon);
    if (type === 'spire') {
      for (const [a,b] of ring) {
        flat.addBox(x1+a,y+height/2,z1+b,.597,height+.62,.597,shell);
      }
      for (const s of [-1,1]) {
        flat.addBox(x1+w1*.5*s,y+height/2,z1,.514,height+.92,1.842,trim);
        light.addBox(x1+(w1*.5+.275)*s,y+height/2,z1,.117,height,.219,neon);
      }
    } else {
      for (let j = 2; j < N; j += type==='curve' ? 2 : 1) {
        ribbon(flat,x1,z1,ledge,y+j*floor-.138,.226,shell);
      }
      for (const s of [-1,1]) flat.addBox(x1, y+height/2,z1+d1*s*.5,.894,height,.351,trim);
    }
    y += height;
  }
  const crown = Math.min(wide,deep) * (type === 'spire' ? .34 : .46);
  ribbon(flat,x1,z1,outline(crown,crown,.416,3),y,type==='spire' ? 4.99 : 2.65,trim,true,.63);
  if (type === 'spire') {
    for (let i=0; i<3; i++) {
      const offset = 4.8 + i*1.32;
      light.addBox(x1,y+offset,z1,crown*(.52-i*.147),1.46,crown*(.52-i*.147),neon);
    }
    flat.addBox(x1,y+9.21,z1,.358,5.17,.358,shell);
    light.addBox(x1,y+12.221,z1,.347,.978,.347,neon);
    y += 10;
  }
  ctx.physics.addStaticCuboid({x:x1,y:(base+y)/2,z:z1}, {x:wide/2,y:(y-base)/2,z:deep/2}, {entity:ctx.entities.building});
}
