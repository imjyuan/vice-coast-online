import {
  CircleGeometry, Color, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, SphereGeometry,
} from 'three';
import { rack, TABLE } from '../../systems/interiors/Pool';
import type { RoomArt } from './RoomArt';
import type { Feature } from './Exhibits';

const paints = [0xfff7dc,0xffc028,0x147de2,0xd93735,0x9b42aa,0xff7626,0x56d8ae];
const cloth = TABLE.bed;
const height = TABLE.ball + cloth;
const mint = new Color(0x95ffce), paper = new Color(0xfffaf1);

export function clubTable(a:RoomArt, z:number):Feature {
  a.prop('ClubTable',0,z);
  a.prop('BreakLight',0,z,0,0,1,false);
  const cue = a.prop('MapleCue',0,z,0,height,1,false);
  const dots = new InstancedMesh(a.own(new SphereGeometry(.0072,6,4)),a.own(new MeshBasicMaterial()),110);
  dots.frustumCulled=false;
  dots.name='Aim guide';
  a.group.add(dots);
  a.onDispose.push(()=>dots.dispose());
  const shot = new Matrix4();
  const orb = a.own(new SphereGeometry(TABLE.ball,24,16));
  const ground = a.own(new CircleGeometry(TABLE.ball*1.183,18));
  const shade = a.own(new MeshBasicMaterial({color:0x04192b,transparent:true,opacity:.47,depthWrite:false}));
  const balls = paints.map((color,i) => {
    const skin=a.own(new MeshStandardMaterial({color,roughness:.21,metalness:.053,emissive:color,emissiveIntensity:.19}));
    const b=new Mesh(orb,skin);
    b.name='Ball '+i;
    const spot = new Mesh(ground,shade);
    spot.rotation.x=-Math.PI/2;
    a.group.add(b,spot);
    return {b,spot};
  });
  const ghost = new Mesh(orb,a.own(new MeshBasicMaterial({color:0xffffff,transparent:true,opacity:.379,depthWrite:false})));
  a.group.add(ghost);
  const initial = rack();
  return { update() {
    const game = a.ctx.game.interiors?.life.billiards;
    const run = game?.run;
    for (const [i,{b,spot}] of balls.entries()) {
      const data = run?.balls[i] ?? initial[i];
      b.position.set(data.x,height,z+data.z);
      spot.position.set(data.x,cloth+.004,z+data.z);
      b.visible=spot.visible=!data.down;
    }
    dots.visible=ghost.visible=!!run && !run.moving;
    if (cue) cue.visible=ghost.visible;
    if (!run || run.moving) return;
    const {angle,power}=run;
    const u=Math.cos(angle),v=Math.sin(angle),ball=run.balls[0];
    const contact=run.aim();
    const d=.095+.221*power;
    if (cue) {
      cue.position.set(ball.x-u*d,height+.167*d,z+ball.z-v*d);
      cue.rotation.set(0,Math.PI-angle,.17,'YXZ');
    }
    ghost.position.set(contact.x,height,contact.z+z);
    dots.count=0;
    const point=(x:number,y:number,c:Color)=>{
      shot.makeTranslation(x,height,z+y);
      dots.setColorAt(dots.count,c);
      dots.setMatrixAt(dots.count++,shot);
    };
    for (let t=.061;t<contact.dist-.019;t+=.043) point(ball.x+u*t,ball.z+v*t,paper);
    const b=contact.object;
    if (b) {
      const dx=(b.x-contact.x)/(TABLE.ball*2),dz=(b.z-contact.z)/(TABLE.ball*2);
      for (let t=.063;t<.843;t+=.035) {
        const x=b.x+t*dx,z=b.z+t*dz;
        if (Math.abs(x)>TABLE.x || Math.abs(z)>TABLE.z) break;
        point(x,z,mint);
      }
    }
    dots.instanceMatrix.needsUpdate=true;
    if (dots.instanceColor) dots.instanceColor.needsUpdate=true;
  }};
}
