import { DoubleSide, MathUtils, MeshBasicMaterial, SphereGeometry, Mesh, SRGBColorSpace, TextureLoader } from 'three';
import { fixture } from '../../gfx/Atelier';
import type { RoomArt } from './RoomArt';

export interface Feature {
  update(dt:number, time:number): void;
  feed?(): void;
  project?(): void;
}

/** Fish circle in three loose shoals. Food gathers them at the front,
 * then sinks through the current and disperses the shoals again. */
export function lagoon(a: RoomArt, z: number): Feature {
  a.prop('LagoonTank',0,z);
  const pane = a.own(new MeshBasicMaterial({color:0x75f6ef,transparent:true,opacity:.112,depthWrite:false}));
  a.plane(0,1.884,z+.843,5.71,2.151,0,pane);
  for (const x of [-1.91,1.91]) a.lamp(x,2.79,z+.572,0x6ff9ff,6.68,4.28);
  const colors = a.own(new MeshBasicMaterial({vertexColors:true,side:DoubleSide}));
  const school = Array.from({length:15},(_,i)=>{
    const source = fixture(['Clownfish','Lemonfin','BlueTang'][i%3]);
    if (!source) return;
    const fish = new Mesh(source.geometry,colors);
    fish.scale.setScalar(.746+.442*Math.abs(Math.cos(i*1.47)));
    a.group.add(fish);
    return fish;
  });
  const grain = a.own(new SphereGeometry(.021,6,4));
  const water = a.own(new MeshBasicMaterial({color:0xccfffc,transparent:true,opacity:.52,depthWrite:false}));
  const crumb = a.own(new MeshBasicMaterial({color:0xfdd06c}));
  const sprites = Array.from({length:43},(_,j)=>{
    const sphere = new Mesh(grain,j<26?water:crumb);
    sphere.scale.setScalar(j<26?.49+Math.sin(j*7.48)**2:1.4);
    a.group.add(sphere);
    return sphere;
  });
  let hunger = 0, age = 10, drop = 0;
  return {
    feed() { age = 0; drop = drop > 0 ? -.8 : .8; },
    update(dt,time) {
      age += dt;
      hunger = MathUtils.damp(hunger,age<5?1:0,age<5?1.55:1.12,dt);
      const level = 2.64-Math.min(5,age)*.233;
      school.forEach((fish,i)=>{
        if (!fish) return;
        const t = time*(.286+(i%5)*.027)+i*4.076;
        const near = time*1.29+i*2.39;
        const x = MathUtils.lerp(Math.sin(t)*2.411,drop+Math.sin(near)*.53,hunger);
        const y = MathUtils.lerp(1.491+(i%4)*.347+.148*Math.sin(t*2.13),level+.168*Math.cos(near*1.42),hunger);
        const d = MathUtils.lerp(.04+.52*Math.cos(t),.436+.143*Math.cos(near),hunger);
        const yaw = Math.atan2(.236*Math.sin(t),Math.cos(t));
        const angle = Math.atan2(.45*Math.sin(near),Math.cos(near));
        fish.position.set(x,y,z+d);
        fish.rotation.set(0,yaw+Math.atan2(Math.sin(angle-yaw),Math.cos(angle-yaw))*hunger+.149*Math.sin(i+time*7.2),
          .118*Math.cos(t*3.3)+hunger*.093,'YXZ');
      });
      sprites.forEach((p,j)=>{
        const t = (time*.292+j*.3967)%1;
        if (j<26) p.position.set((j%2===0?-1:1)*(1.905+.087*Math.sin(time+j))+t*.108,1.14+t*1.751,z+.434);
        else {
          p.visible = age<5 && age<(4.27+.67*Math.sin(j));
          if (p.visible) p.position.set(drop+.45*Math.sin(7.8*j+.219*age),level+.168*Math.sin(j),z+.49+.124*Math.cos(j));
        }
      });
    },
  };
}

/** The projector reads only the current save's small local prints. */
export function cinema(a: RoomArt, z: number): Feature {
  const back = -z+.21;
  a.wall(0,2.236,back,6.048,3.607,.139,0x102537);
  a.wall(0,2.24,back+.079,5.799,3.358,.031,0xffe5b6);
  const board = a.print(0,2.24,back+.111,5.641,0,0,false);
  board.scale.y = .844;
  const uv = board.geometry.getAttribute('uv');
  a.prop('ReelProjector',0,1.626,Math.PI);
  const lamp = a.own(new MeshBasicMaterial({color:0xffde9b,transparent:true,opacity:.066,depthWrite:false,side:DoubleSide}));
  const glow = a.own(board.geometry.clone());
  const pos = glow.getAttribute('position');
  for (let i=0;i<4;i++) {
    const side = i & 1 ? 1 : -1, from = i>1;
    pos.setXYZ(i,side*(from ? .055 : 2.713),from?1.086:2.214,from?1.121:back+.121);
  }
  const beam = new Mesh(glow,lamp);
  a.group.add(beam);
  const images = [...(a.ctx.game.interiors?.life.journal.photos.values() ?? [])];
  const loader = new TextureLoader();
  const roll = images.map(url=>{
    const t = a.own(loader.load(url));
    t.colorSpace = SRGBColorSpace;
    return a.own(new MeshBasicMaterial({map:t,toneMapped:false}));
  });
  const original = board.material;
  let age = 0, index = -1;
  const count = roll.length || 4;
  function next() {
    index=(index+1)%count;
    age=0;
    board.material=roll[index] ?? original;
    for (let i=0;i<4;i++) {
      const u=i%2, v=i<2?1:0;
      if (roll.length) uv.setXY(i,u,v);
      else uv.setXY(i,index%2*.5+.007+u*.486,(index<2 ? .507 : .007)+v*.486);
    }
    uv.needsUpdate=true;
  }
  next();
  return {
    project: next,
    update(dt,time) {
      age+=dt;
      if(age>6.7) next();
      lamp.opacity=.057+.004*Math.sin(time*7)+.008*Math.cos(time*17);
    },
  };
}
