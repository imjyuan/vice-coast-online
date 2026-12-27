/** Six-ball practice rack. Coordinates match the Blender cushions, in metres. */
export const TABLE = { x:1.27, z:.635, ball:.034, pocket:.091, bed:.782 };
const R = TABLE.ball, diameter = 2 * R;
const X = TABLE.x - R, Z = TABLE.z - R;
export const SHOTS = 12;
export interface Ball { x:number; z:number; u:number; v:number; down:boolean }
const ball = (x:number,z:number): Ball => ({x,z,u:0,v:0,down:false});
const pockets = [-1,0,1].flatMap(t => [-1,1].map(k => [t*TABLE.x,k*TABLE.z]));
const part = 1/300;

export function rack(): Ball[] {
  const balls = [ball(-.641,0)];
  for (let i=0;i<3;i++) for (let j=0;j<=i;j++) {
    balls.push(ball(.521+i*.0598,(j-i*.5)*.069));
  }
  return balls;
}

export class Pool {
  readonly balls = rack();
  angle = .004;
  power = .77;
  shots = 0;
  scratches = 0;
  moving = false;
  // Monotone contact counters allow the audio to coalesce simultaneous hits.
  contacts = 0;
  private remainder = 0;

  get sunk() { return this.balls.slice(1).filter(b=>b.down).length; }
  get done() { return !this.moving && (this.shots >= SHOTS || this.sunk === 6); }

  shoot() {
    if (this.moving || this.done || !Number.isFinite(this.angle) || !Number.isFinite(this.power)) return;
    const speed = 1.013 + 4.027 * Math.max(0,Math.min(1,this.power));
    const cue = this.balls[0];
    cue.u = Math.cos(this.angle)*speed;
    cue.v = Math.sin(this.angle)*speed;
    this.shots++;
    this.remainder = 0;
    this.moving = true;
  }

  /** First encounter, for the translucent ghost ball and object trajectory. */
  aim() {
    const cue = this.balls[0], u = Math.cos(this.angle), v = Math.sin(this.angle);
    let dist = Math.min(Math.abs(u)<1e-7 ? Infinity : (Math.sign(u)*X-cue.x)/u,
      Math.abs(v)<1e-7 ? Infinity : (Math.sign(v)*Z-cue.z)/v);
    let object: Ball | undefined;
    for (const b of this.balls) {
      if (b===cue || b.down) continue;
      const x=b.x-cue.x, z=b.z-cue.z, side=x*v-z*u, along=x*u+z*v;
      if (along<=0 || Math.abs(side)>=diameter) continue;
      const d = Math.max(0,along-Math.sqrt(diameter*diameter-side*side));
      if (d<dist) { object=b; dist=d; }
    }
    const x=cue.x+dist*u,z=cue.z+dist*v;
    return {x,z,dist,object};
  }

  tick(dt:number) {
    if (!this.moving || !Number.isFinite(dt) || dt<=0) return;
    this.remainder+=Math.min(.25,dt);
    while (this.moving && this.remainder+1e-10>=part) {
      this.remainder-=part;
      this.integrate();
    }
  }

  private integrate() {
    // Even a full-power break travels less than a quarter diameter in a tick.
    for (const b of this.balls) {
      if (b.down) continue;
      b.x+=b.u*part;
      b.z+=b.v*part;
      if (pockets.some(([x,z])=>(x-b.x)**2+(z-b.z)**2<TABLE.pocket**2)) {
        b.u=b.v=0;
        b.down=true;
        if (b===this.balls[0]) this.scratches++;
        continue;
      }
      if (Math.abs(b.x)>X) {
        b.x=Math.sign(b.x)*X;
        b.u=-Math.sign(b.x)*Math.abs(b.u)*.842;
        b.v*=.974;
      }
      if (Math.abs(b.z)>Z) {
        b.z=Math.sign(b.z)*Z;
        b.v=-Math.sign(b.z)*Math.abs(b.v)*.842;
        b.u*=.974;
      }
    }
    for (let j=1;j<this.balls.length;j++) {
      const b=this.balls[j];
      if (b.down) continue;
      for (let k=0;k<j;k++) {
        const a=this.balls[k];
        if (a.down) continue;
        const dx=b.x-a.x,dz=b.z-a.z,len=dx*dx+dz*dz;
        if (len>=diameter**2) continue;
        const d=Math.sqrt(len),nx=d>0?dx/d:1,nz=d>0?dz/d:0;
        const gap=(diameter-d)*.5;
        b.x+=gap*nx; b.z+=gap*nz;
        a.x-=gap*nx; a.z-=gap*nz;
        const hit=(a.u-b.u)*nx+(a.v-b.v)*nz;
        if (hit>0) {
          const force=hit*.969;
          a.u-=force*nx; a.v-=force*nz;
          b.u+=force*nx; b.v+=force*nz;
          if (hit>.22) this.contacts++;
        }
      }
    }
    this.moving=false;
    for (const b of this.balls) {
      const speed=Math.hypot(b.u,b.v);
      if (speed<.022) { b.u=b.v=0; continue; }
      const slow=Math.max(0,1-part*(.36+.585/speed));
      b.u*=slow; b.v*=slow;
      this.moving=true;
    }
    if (!this.moving) {
      const cue=this.balls[0];
      if (cue.down) {
        for (let i=0;i<8;i++) {
          const z=(i%2 ? 1 : -1)*Math.ceil(i/2)*.146;
          if (this.balls.some(b=>!b.down && Math.hypot(b.x+.641,b.z-z)<diameter+.002)) continue;
          Object.assign(cue,ball(-.641,z));
          break;
        }
      }
      // Turn to the nearest live object ball. Aiming and force remain manual.
      let best=Infinity;
      for (const b of this.balls) {
        if (b===cue || b.down) continue;
        const d=Math.hypot(cue.x-b.x,cue.z-b.z);
        if (d<best) { best=d; this.angle=Math.atan2(b.z-cue.z,b.x-cue.x); }
      }
    }
  }
}
