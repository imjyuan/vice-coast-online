import {
  AdditiveBlending, BackSide, Color, CylinderGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, ShaderMaterial, type Vector3,
} from 'three';
import type { Collider } from '@dimforge/rapier3d-compat';
import { fixture } from '../../gfx/Atelier';
import type { Physics } from '../../physics/Physics';
import type { StaticEntities } from './StaticEntities';
import { BEACON as L, LIGHT_MARKS, landingAtLight, towerRadius } from './BeaconSite';

const turn = Math.PI*2;
const arc = turn/48;
const at = landingAtLight;

/** The beam widens and fades with range. Draw the far surface of the cone
 * once, even if a player stands underneath the lantern on the gallery. */
function makeBeam() {
  const shape = new CylinderGeometry(8.1, .522, 129, 32, 1, true);
  shape.translate(0,65.52,0);
  shape.rotateX(Math.PI / 2);
  const shader = new ShaderMaterial({
    side: BackSide, blending:AdditiveBlending, depthWrite:false, transparent:true,
    uniforms:{ strength:{value:0}, beamColor:{value:new Color(0xffda89)} },
    vertexShader:`
      varying vec3 point;
      varying vec3 facing;
      varying float range;
      void main(){
        vec4 viewPos = modelViewMatrix * vec4(position,1.);
        point = -viewPos.xyz;
        facing = normalMatrix * normal;
        range = clamp(position.z / 129.,0.,1.);
        gl_Position = projectionMatrix * viewPos;
      }`,
    fragmentShader:`
      uniform float strength;
      uniform vec3 beamColor;
      varying vec3 point;
      varying vec3 facing;
      varying float range;
      void main(){
        float thickness = abs(dot(normalize(point), normalize(facing)));
        gl_FragColor=vec4(beamColor, strength * (1. - smoothstep(.01,1.,range)) *
          (.52+.48*exp(-range*9.)) * pow(max(.0001,thickness),.52));
        #include <colorspace_fragment>
      }`,
  });
  const cone = new Mesh(shape,shader);
  cone.rotation.x = .104;
  cone.renderOrder = 3;
  cone.position.y = 19.95;
  cone.name = 'North light · sweeping beam';
  return cone;
}

export class NorthLight {
  readonly root = new Group();
  private readonly close = new Group();
  private readonly distant = new Group();
  private readonly works = new Group();
  private readonly beam = makeBeam();
  private readonly stone = new MeshStandardMaterial({side:DoubleSide, vertexColors:true, roughness:.74});
  private readonly glass = new MeshStandardMaterial({vertexColors:true, roughness:.15, transparent:true, opacity:.18, side:DoubleSide, depthWrite:false});
  private readonly light = new MeshBasicMaterial({vertexColors:true, toneMapped:false});
  private readonly bulb = new MeshBasicMaterial({vertexColors:true, toneMapped:false});
  private readonly buoys: Mesh[] = [];
  private readonly colliders: Collider[] = [];
  target = 0;
  private until = 0;
  private mode = 0;
  bearing = 0;
  manual = false;

  constructor(parent:Group, private readonly physics:Physics, entities:StaticEntities) {
    this.root.name = '北岬灯塔';
    this.root.position.set(L.x,L.y,L.z);
    parent.add(this.root);
    this.root.add(this.close,this.distant,this.works);
    this.works.add(this.beam);
    this.distant.visible = false;
    for (const key of ['Reef','Pier','Tower','Stair','Lantern','Glass','Lights','Lens','Far']) {
      const geo = fixture('Beacon'+key)?.geometry;
      if (!geo) continue;
      const material = key==='Lens' ? this.bulb : key==='Glass' ? this.glass : key==='Lights' ? this.light : this.stone;
      const obj = new Mesh(geo,material);
      obj.name = 'North light · '+key;
      obj.castShadow = material === this.stone && key !== 'Far';
      obj.receiveShadow = material === this.stone;
      if (key==='Lens') { obj.position.y=19.95; this.works.add(obj); }
      else (key==='Far' ? this.distant : this.close).add(obj);
    }
    const mark = fixture('ChannelMark');
    if (mark) for (const p of LIGHT_MARKS) {
      const obj = new Mesh(mark.geometry, mark.material);
      obj.position.set(p.x-L.x,-1.63,p.z-L.z);
      obj.scale.setScalar(1.35);
      this.root.add(obj);
      this.buoys.push(obj);
    }
    this.buildColliders(entities);
  }

  private buildColliders(e: StaticEntities) {
    const p = this.physics, out = this.colliders;
    const box = (x:number,y:number,z:number,w:number,h:number,d:number,angle=0, entity=e.building) => {
      out.push(p.addStaticCuboid(at(x,y,z), {x:w/2,y:h/2,z:d/2}, {entity,rotationY:angle}));
    };
    const segment = (angle:number,r:number,height:number,width:number,h:number,d:number) => {
      box(Math.sin(angle)*r,height,Math.cos(angle)*r,width,h,d,angle);
    };
    const cylinder = (r:number,y:number,h:number) => {
      out.push(p.addStaticCylinder(at(0,y,0), h/2,r,{entity:e.building}));
    };
    // Timber gangway, 7 m slope up from the dry beach, and handrails.
    const slope=Math.atan2(L.y,7);
    out.push(p.addStaticCuboid(at(-54.5,-L.y/2-.108,0),
      { x:Math.hypot(7,L.y)/2+.015,y:.11,z:2.19 },
      { entity:e.wood, rotation:{x:0,y:0,z:Math.sin(slope/2),w:Math.cos(slope/2)} }));
    box(-31.49,-.14,0,39.06,.28,4.38,0,e.wood);
    for (const sign of [-1,1]) {
      box(-35.22,-.12,sign*2.11,45.58,2.34,.21,0,e.wood);
      box(-54.29,-.51,sign*2.08,.91,1.04,.32,0,e.wood);
    }
    cylinder(L.radius,-1.685,3.37);
    for (let i=0; i<48; i++) {
      const a=i*arc;
      if (Math.abs(i-36)>1) segment(a,12.04,.527,1.58,1.054,.567);
      segment(a,5.636,L.deck+.57,.749,1.14,.119);
      // Three rings taper with the wall. Six open bays form the 3.6 m wide entry.
      const front = i>=33 && i<39;
      for (const [lo,hi] of [[front ? 3.195 : 0,5.6],[5.6,11.2],[11.2,16.69]]) {
        const mid=(lo+hi)/2, r=towerRadius(mid)-.154;
        segment(a+arc*.5,r,mid,.136*(r+.27),hi-lo,.42);
      }
    }
    for (const sign of [-1,1]) box(-4.888,1.61,sign*1.89,1.09,3.22,.436);
    box(-5.168,3.345,0,2.14,.325,4.72);
    cylinder(1.392,8.408,16.816);
    cylinder(1.54,19.105,4.64);
    box(-1.186,1.29,0,.425,2.59,1.718);
    box(0,17.353,4.64,1.842,1.125,.706);
    for (let j=0; j<20; j++) segment((j+24.5)*arc,3.841,17.323,.536,1.075,.09);
    const end=11*Math.PI/6;
    box(Math.sin(end)*2.58,17.323,Math.cos(end)*2.58,.095,1.075,2.525,end);

    // The rendered treads are supported by two continuous turns of ramp.
    // Share vertices at the joins so Rapier can remove internal edge contacts.
    const vertices:number[] = [], indices:number[] = [];
    const vertex = (a:number,r:number,h:number) => {
      const i=vertices.length/3;
      vertices.push(r*Math.sin(a),h,r*Math.cos(a));
      return i;
    };
    let prev = -1;
    for (let j=0;j<=L.steps;j++) {
      const a=Math.PI-j*arc, h=L.deck*j/L.steps;
      const i=vertex(a,1.36,h);
      vertex(a,3.905,h);
      if (prev>=0) indices.push(prev,i,prev+1, i,i+1,prev+1);
      prev=i;
    }
    // Open well over the final 20 steps. The gallery is a continuous outer ring.
    const deck = vertices.length/3;
    for (let j=0; j<48; j++) {
      for (const r of [1.29,3.816,5.826]) vertex(j*arc,r,L.deck);
    }
    for (let j=0; j<48; j++) {
      const edge=deck+j*3, next=deck+((j+1)%48)*3;
      for (let k=j>=24 && j<44 ? 1 : 0; k<2; k++) {
        const a=edge+k,b=next+k;
        indices.push(a,a+1,b, b,a+1,b+1);
      }
    }
    out.push(p.addStaticTrimesh(new Float32Array(vertices),new Uint32Array(indices),
      {position:L,entity:e.wood,fixInternalEdges:true}));
  }

  signal(mode:number,t:number):void {
    this.mode=mode;
    this.until=t+65;
  }

  update(view:Vector3,time:number,night:number):void {
    const d = view.distanceToSquared(this.root.position);
    if (!(this.root.visible=d<795**2)) return;
    this.close.visible=d<172**2;
    this.distant.visible=!this.close.visible;
    const special = this.manual || time < this.until;
    const pattern = special ? this.mode : 0;
    if (!this.manual) this.bearing=time*(pattern===1 ? .92 : .447);
    this.works.rotation.y=this.bearing;
    for (const [index,obj] of this.buoys.entries()) {
      obj.position.y=-1.627+.063*Math.sin(index*2.8+time*1.7);
      obj.rotation.z=.073*Math.sin(index*1.91+time*1.315);
      obj.visible=this.manual || d<225**2;
    }
    this.beam.rotation.x=this.manual ? Math.atan2(20.41,LIGHT_MARKS[this.target].range) : .104;
    this.stone.emissive.setRGB(.136,.117,.098).multiplyScalar(.39+night*.56);
    this.light.color.setScalar(.8 + night*1.51);
    const energy=Math.max(night, special ? 1 : 0);
    this.bulb.color.setScalar(.76 + energy*1.71);
    this.beam.visible=energy>.042;
    const u=this.beam.material.uniforms;
    u.strength.value=(this.manual ? .82 : .41)*energy;
    u.beamColor.value.setHex(pattern===1 ? 0x7ef4df : pattern===2 ? 0xff967a : 0xffdf9a);
  }

  dispose():void {
    for (const c of this.colliders) this.physics.removeCollider(c);
    this.root.removeFromParent();
    this.beam.material.dispose();
    this.beam.geometry.dispose();
    for (const m of [this.light,this.stone,this.glass,this.bulb]) m.dispose();
  }
}
