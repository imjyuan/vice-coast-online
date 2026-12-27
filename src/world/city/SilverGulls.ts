import {
  DoubleSide, DynamicDrawUsage, Group, InstancedMesh, Matrix4, MeshStandardMaterial, Object3D, Vector3,
} from 'three';
import type { CoastView } from '../../gfx/CoastView';
import type { V3 } from '../../core/entities';
import { fixture } from '../../gfx/Atelier';
import { DRY_EDGE } from './Shore';

const turn = 2 * Math.PI;
export const BIRD_SPOT = { x: DRY_EDGE - 6.4, y: 0, z: 72 };
export const BIRD_PERCH = { x: DRY_EDGE - 1.72, y: .215, z: 72 };
const beaches = [72, -239, -82, -35, 168, 322];
const offsets = [[0,0],[-.27,-1.22],[.93,.92],[-.32,2.56],[.71,-2.8]];
const wings = ['GullWingL','GullWingR','GullTipL','GullTipR'];
const clamp = (x: number) => Math.max(0, Math.min(1, x));
const ease = (x: number) => x*x*(3-2*x);
const closeTo = (a: V3, b: V3, r: number) => Math.abs(a.y-b.y)<3 && (a.x-b.x)**2+(a.z-b.z)**2 < r*r;

/** One closed turn starts and ends at the same perch, tangent to the
 * beach. If the player stays put the bird can fly another lap. */
export class SilverGull {
  readonly pos = new Vector3();
  readonly period: number;
  private readonly direction: number;
  private elapsed = 0;
  private landing = false;
  private repeat = false;
  private height = 0;
  yaw = 0;
  pitch = 0;
  bank = 0;
  lift = 0;
  flap = 0;
  tip = 0;
  airborne = false;

  constructor(readonly home: V3, readonly seed: number, readonly sea = false) {
    this.pos.copy(home);
    this.direction = seed%3 === 2 ? -1 : 1;
    this.period = sea ? 21 + seed%11 : 10 + seed%7 * .52;
    this.yaw = this.direction === 1 ? -.79 : 3.74;
    if (sea) {
      this.repeat = this.airborne = true;
      this.elapsed = seed%5*.23;
    }
  }

  scare(delay: number): void {
    if (this.sea || this.airborne) return;
    this.elapsed = -delay;
    this.airborne = true;
    this.repeat = this.landing = false;
  }

  update(time: number, dt: number, avoid: boolean): void {
    const phase = this.seed * 1.658;
    if (this.airborne) {
      this.elapsed += dt;
      if (avoid) this.landing = false;
      // Commit to a clear landing before the descent. An interrupted
      // approach blends back into the climb, even in the last second.
      else if (!this.sea && this.elapsed >= this.period-3.2 && this.elapsed-dt < this.period-3.2) this.landing = true;
      if (this.elapsed >= this.period) {
        if (this.landing) this.airborne = false;
        else {
          this.elapsed %= this.period;
          this.repeat = true;
        }
      }
    }
    if (!this.airborne || this.elapsed < 0) {
      this.pos.copy(this.home);
      this.pos.y *= 1 + (this.seed%5-2)*.037;
      this.pitch = .025 * Math.sin(2.4*time+phase);
      this.bank = this.lift = this.height = 0;
      this.yaw = (this.direction === 1 ? 0 : Math.PI) - .83 * this.direction + .215*Math.sin(time*.416+phase);
      return;
    }
    const u = this.elapsed;
    const rise = this.repeat ? 1 : clamp(u / 2.65);
    const down = this.landing ? clamp((this.period-u) / 2.9) : 1;
    const goal = ease(rise)*ease(down);
    this.height = this.sea ? goal : Math.min(goal, this.height+dt*.68);
    const altitude = this.height;
    const radius = this.sea ? 40 + this.seed%7 : 12.5 + this.seed%4;
    const depth = this.sea ? 34 : 9 + this.seed%5;
    const a = turn*u/this.period;
    this.pos.x = this.home.x + radius*(1-Math.cos(a));
    this.pos.z = this.home.z + this.direction*depth*Math.sin(a);
    const beat = (this.sea ? 15.6 : 19.5)*time + phase;
    const drive = Math.max(1-clamp((this.repeat ? 3 : u)*.53),
      clamp((Math.sin(time*1.64+phase)+.18)*2.2), 1-down);
    this.flap = .18 + (.058+.611*drive)*Math.sin(beat);
    this.tip = -.25 + (.066+.41*drive)*Math.sin(beat-.86);
    this.lift = altitude;
    this.pos.y = this.home.y*(this.sea ? 1 : 1+(this.seed%5-2)*.037) + altitude*(4.8 + this.seed%5*.64 + .735*Math.sin(time*1.23+phase) - .04*drive*Math.sin(beat));
    this.yaw = Math.atan2(radius*Math.sin(a), this.direction*depth*Math.cos(a));
    this.bank = -.296 * altitude * this.direction;
    this.pitch = -.49*Math.sin(rise*Math.PI) + .25*Math.sin(down*Math.PI) - .042*Math.cos(time*1.23+phase);
  }
}

/** The seven Blender parts are shared by every group on the beach. Each
 * instance goes into either the folded or the outstretched set, never both. */
export class SilverGulls {
  private readonly root = new Group();
  private readonly birds: SilverGull[] = [];
  private readonly models: InstancedMesh[] = [];
  private readonly coat = new MeshStandardMaterial({vertexColors:true, roughness:.85, side:DoubleSide});
  private readonly pose = new Object3D();
  private readonly joint = new Matrix4();
  private readonly turn = new Matrix4();
  private readonly move = new Matrix4();

  constructor(parent: Group) {
    this.root.name = 'Silver gulls';
    parent.add(this.root);
    for (const [site,z] of beaches.entries()) {
      for (const [i,[dx,dz]] of offsets.entries()) {
        this.birds.push(new SilverGull({x:BIRD_PERCH.x+dx,y:.195,z:z+dz},site*7+i));
      }
    }
    for (const [i,z] of [-323,-123,-21,122,255].entries()) {
      for (let j=0;j<3;j++) this.birds.push(new SilverGull(
        {x:947+j*2,y:9+2*j+i%3*3,z:z-2.3*j}, 31+i*6+j,true));
    }
    for (const name of ['GullRoost','GullHead','GullFlight',...wings]) {
      const geo = fixture(name)?.geometry;
      if (!geo) continue;
      const layer = new InstancedMesh(geo,this.coat,this.birds.length);
      layer.name = name;
      layer.count = 0;
      layer.instanceMatrix.setUsage(DynamicDrawUsage);
      // Per-bird culling happens below, before writing any matrices.
      layer.frustumCulled = false;
      layer.castShadow = layer.receiveShadow = true;
      this.models.push(layer);
      this.root.add(layer);
    }
  }

  grounded(visit:(pos: V3, size: number) => void): void {
    if (!this.root.visible) return;
    for (const b of this.birds) if (!b.lift && !b.sea) visit(b.pos,.79);
  }
  get subject(): Vector3 { return this.birds[0].pos; }
  startle(): void {
    for (let i=0; i<offsets.length; i++) this.birds[i].scare(i*.084);
  }

  update(player: Vector3, time: number, dt: number): void {
    for (const bird of this.birds) {
      const avoid = !bird.sea && closeTo(player,bird.home,3.14);
      if (avoid) bird.scare(0);
      bird.update(time,dt,avoid);
    }
  }

  submit(view: Vector3, time: number, night: number, cone?: CoastView): void {
    this.root.visible = this.models.length===7 && view.x>675 && view.x<1330 && Math.abs(view.z)<660 && view.y<240;
    if (!this.root.visible) return;
    this.coat.emissive.setRGB(.069*night,.077*night,.087*night);
    for (const mesh of this.models) mesh.count = 0;
    const pose=this.pose;
    for (const bird of this.birds) {
      if (cone && !cone.includes(bird.pos.x-view.x,bird.pos.z-view.z,8)) continue;
      if (view.distanceToSquared(bird.pos) > (bird.sea || bird.airborne ? 179**2 : 54**2)) continue;
      pose.position.copy(bird.pos);
      pose.rotation.set(bird.pitch,bird.yaw,bird.bank,'YXZ');
      pose.scale.setScalar(1+(bird.seed%5-2)*.037);
      pose.updateMatrix();
      if (!bird.airborne || bird.lift===0) {
        this.put(0,pose.matrix);
        const t = time*1.93 + bird.seed*2.17;
        const peck = Math.pow(Math.max(0,Math.sin(t*.735)),15);
        this.joint.copy(pose.matrix).multiply(this.move.makeTranslation(0,.047,.107));
        this.joint.multiply(this.turn.makeRotationY(.61*Math.sin(t)*Math.cos(t*.55)));
        this.joint.multiply(this.turn.makeRotationX(.15*Math.sin(t*1.48)+.85*peck));
        this.joint.multiply(this.move.makeTranslation(0,-.047,-.107));
        this.put(1,this.joint);
      } else {
        this.put(2,pose.matrix);
        for (let i=0;i<2;i++) {
          const side=2*i-1;
          this.joint.copy(pose.matrix);
          this.hinge(.047*side,.032,bird.flap*side);
          this.put(3+i,this.joint);
          this.hinge(.317*side,.064,bird.tip*side);
          this.put(5+i,this.joint);
        }
      }
    }
    for (const layer of this.models) {
      layer.visible = layer.count>0;
      if (layer.visible) layer.instanceMatrix.needsUpdate=true;
    }
  }

  private hinge(x:number,y:number,a:number): void {
    this.joint.multiply(this.move.makeTranslation(x,y,0));
    this.joint.multiply(this.turn.makeRotationZ(a));
    this.joint.multiply(this.move.makeTranslation(-x,-y,0));
  }
  private put(i:number, matrix:Matrix4): void {
    const m=this.models[i];
    m.setMatrixAt(m.count++,matrix);
  }
  dispose(): void {
    this.root.removeFromParent();
    for (const m of this.models) m.dispose();
    this.coat.dispose();
  }
}
