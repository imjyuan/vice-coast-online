import type { V3 } from '../../core/entities';
import type { BuildContext } from '../../gfx/BuildingBuilder';
import type { Place } from '../Places';
import type { Props } from '../Props';

export type Terrace = NonNullable<Place['roof']>;

/** Local +X points out to sea, mirrored on the western shore. */
export function landing(roof: Terrace) {
  const { center:c, hx, sign:s } = roof;
  const lift = {x:c.x - s * (hx-2.371), y:c.y, z:c.z};
  const call = {...lift, x:lift.x + s*2.415};
  const arrival = {...call, x:lift.x + s*4.46, y:c.y+.1, heading:s*Math.PI/2};
  return {lift, call, arrival};
}

export function onTerrace(pos: V3, p: Place): boolean {
  const t = p.roof;
  return !!t && Math.abs(t.center.y - pos.y) < 2.6 &&
    Math.abs(t.center.x - pos.x) <= t.hx + .279 && Math.abs(t.center.z - pos.z) <= t.hz + .279;
}

export function buildHotelDecks(ctx: BuildContext, props: Props, places: readonly Place[]) {
  for (const p of places) {
    if (!p.roof) continue;
    const {hx, hz, center: {x,y,z}, sign:s} = p.roof;
    const {lift, arrival} = landing(p.roof);
    const face = arrival.heading;
    const layer = ctx.batches.layer(x,z,'flat');
    const wood = ctx.batches.layer(x,z,'planks');
    const glow = ctx.batches.layer(x,z,'neon');
    const paint = [0x174f56,0x7e465c,0x21425c,0x238080][p.seed%4];
    const deck = [0xd68f61,0xefcc9a,0xe6af7f][p.seed%3];
    wood.addQuad(x-hx,z-hz,x+hx,z+hz,y,deck,3.67);
    ctx.physics.addStaticCuboid({x,y:y-.137,z}, {x:hx,y:.137,z:hz}, {entity:ctx.entities.wood});
    // Rails are solid all around. A single collider covers each span.
    for (const side of [-1,1]) for (const cross of [false,true]) {
      const px = cross ? x : x + side*(hx-.107);
      const pz = cross ? z + side*(hz-.107) : z;
      const run = cross ? hx : hz;
      const width = cross ? hx*2 : .167, length = cross ? .167 : hz*2;
      const part = (h:number, size:number, color:number) =>
        layer.addBox(px,y+h,pz,width,size,length,color);
      part(.189,.38,0xffebc3);
      part(.45,.141,paint);
      part(.788,.065,0xd2995b);
      part(1.121,.119,paint);
      glow.addBox(px,y+.375,pz,width+.032,.036,length+.032,0xffbd73);
      const n = Math.ceil(run * .674);
      for (let i=1; i<n; i++) {
        const d = run * (2*i/n-1);
        layer.addBox(px+(cross?d:0), y+.76,pz+(cross?0:d),.135,.823,.135,paint);
      }
      ctx.physics.addStaticCuboid({x:px,y:y+.678,z:pz}, {x:width/2,y:.678,z:length/2}, {entity:ctx.entities.metalProp});
    }
    props.add('lift',lift.x,y,lift.z,face);
    props.add('scope',x+s*(hx-1.346),y,z,face);
    const spacious = hx > 16 && hz > 14;
    for (const t of [-1,1]) {
      const a = z+t*(hz-1.42);
      for (const end of [-1,1]) props.add('patioPalm',x+end*(hx-1.423),y,a,t+end*1.635,1.072);
      props.add('planter',x,y,a,t>0 ? Math.PI : 0);
      const r = Math.min(8.57, hz*.539);
      props.add('bench',x+s*(hx-3.483),y,z+t*r,face);
      props.add('promenadeLamp',x+s*(hx-2.025),y,z+t*(r+1.475),face,.758);
      props.add('cafeSet',x-s*(hx-3.265),y,z+t*r,face);
      if (spacious) {
        props.add('cabana',x-s*2.884,y,z+t*9.727,face);
        props.add('patioPalm',x-s*4.829,y,z+t*11.289,-t,1.188);
        props.add('planter',x+s*5.141,y,z+t*9.727,face);
        props.add('planter',x+s*8.165,y,z+t*9.727,face);
      } else if (hx>9.93) {
        props.add('planter',x-s*.835,y,z+t*r,face);
      }
    }
    // An inlaid brass runner points back to the elevator, including in low light.
    for (const t of [-1,1]) {
      const a = lift.x+s*1.484, b=x+s*(hx-1.953), pz = z+t*1.167;
      layer.addQuad(Math.min(a,b),pz-.051,Math.max(a,b),pz+.051,y+.01,0xeab669);
      props.add('patioPalm',lift.x+s*.72,y,z+2.989*t,-t,.858);
    }
    layer.addBox(lift.x+s*1.534,y+2.69,z,.114,.094,1.84,0xffe9c1);
    glow.addBox(lift.x+s*1.563,y+2.699,z,.122,.077,1.698,0xffcc66);
  }
}
