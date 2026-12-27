import type { PerspectiveCamera } from 'three';

/** Horizontal silhouette of the camera frustum. The same wedge covers the
 * reflection in a horizontal mirror. A small angular margin absorbs cached
 * camera motion; the world-space margin retains nearby shadow casters. */
export class CoastView {
  revision = 0;
  private angle = Infinity;
  private half = 0;
  private lx = 0;
  private lz = 0;
  private rx = 0;
  private rz = 0;

  set(camera: PerspectiveCamera): void {
    camera.updateWorldMatrix(true,false);
    const b=camera.matrixWorld.elements;
    const aim=Math.atan2(-b[8],-b[10]);
    const f=camera.projectionMatrix.elements;
    // Bound the four corner rays. A lens facing the ground may include
    // the entire horizon. Keep the full circle for overhead cameras.
    const forward=Math.hypot(b[8],b[10]);
    const roll=Math.abs(b[1]);
    const depth=forward-Math.abs(b[9])/f[5]-roll/f[0];
    const half=depth<.04 || roll>.05 ? Math.PI : Math.min(Math.PI,Math.atan2(1/f[0]+roll/f[5],depth)+.153);
    if (Math.abs(aim-this.angle)<.055 && Math.abs(half-this.half)<.048) return;
    this.angle=aim;
    this.half=half;
    this.lx=Math.cos(aim-half);
    this.lz=-Math.sin(aim-half);
    this.rx=-Math.cos(aim+half);
    this.rz=Math.sin(aim+half);
    this.revision++;
  }

  includes(dx:number, dz:number, margin:number): boolean {
    if (this.half>=Math.PI) return true;
    const left=dx*this.lx+dz*this.lz >= -margin;
    const right=dx*this.rx+dz*this.rz >= -margin;
    return this.half>=Math.PI/2 ? left || right : left && right;
  }
}
