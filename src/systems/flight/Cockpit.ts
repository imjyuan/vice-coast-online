import {
  CanvasTexture, Group, Mesh, MeshBasicMaterial, PlaneGeometry, SRGBColorSpace, Vector3,
} from 'three';
import { aircraftPart } from '../../gfx/Aircraft';
import type { FlightModel } from './FlightModel';

/** Blender glareshield and window frame, plus an emissive instrument panel.
 * Both are fixed to the aircraft. Looking around moves the dials off axis. */
export class Cockpit {
  readonly root = new Group();
  private readonly cabin = aircraftPart('SalinaDeck');
  private readonly prop = aircraftPart('KestrelDeck');
  private readonly canvas = document.createElement('canvas');
  private readonly ink = this.canvas.getContext('2d')!;
  private readonly texture = new CanvasTexture(this.canvas);
  private readonly readout = new Mesh(new PlaneGeometry(1.12, .26), new MeshBasicMaterial({ map:this.texture, toneMapped:false }));
  private nextFrame = 0;
  private readonly eye = new Vector3();

  constructor(parent: Group) {
    this.cabin.castShadow = this.prop.castShadow = false;
    this.canvas.width = 896;
    this.canvas.height = 208;
    this.texture.colorSpace = SRGBColorSpace;
    this.readout.position.set(0,-.392,.706);
    this.readout.rotation.y = Math.PI;
    this.root.add(this.cabin, this.prop, this.readout);
    this.root.visible = false;
    parent.add(this.root);
  }

  frame(r: FlightModel, pos: Vector3, look: Vector3, yaw: number, pitch: number, aspect: number): void {
    this.root.visible = true;
    // Keep the full dial cluster on the dashboard even in a tall viewport.
    const scale = Math.min(1, aspect * .79);
    this.readout.scale.setScalar(scale);
    this.readout.position.y = -.365 - scale * .027;
    this.cabin.visible = r.helicopter;
    this.prop.visible = !r.helicopter;
    this.root.rotation.set(-r.pitch, r.heading, r.roll, 'YXZ');
    this.eye.set(0,r.helicopter ? 1.78 : 2.18,r.helicopter ? .71 : .44).applyQuaternion(this.root.quaternion);
    pos.copy(r).add(this.eye);
    this.root.position.copy(pos);
    const pan = Math.max(-1.4, Math.min(1.4, yaw));
    const tilt = Math.max(-.91, Math.min(.81, pitch + .069));
    look.set(Math.sin(pan)*Math.cos(tilt), -Math.sin(tilt), Math.cos(pan)*Math.cos(tilt));
    look.applyQuaternion(this.root.quaternion).multiplyScalar(20).add(pos);
    if (r.elapsed < this.nextFrame && this.nextFrame - r.elapsed < .1) return;
    this.nextFrame = r.elapsed + .05;
    this.draw(r);
  }

  private draw(r: FlightModel): void {
    const p = this.ink;
    const gold = '#ffc778', mist = '#c8edef', green = '#66f6ca';
    const disk = (radius: number, color: string) => {
      p.beginPath();
      p.arc(0,0,radius,0,Math.PI*2);
      p.fillStyle = color;
      p.fill();
    };
    const label = (value: string, x: number, y: number, size: number, color: string) => {
      p.fillStyle = color;
      p.font = 'bold ' + size + 'px monospace';
      p.fillText(value,x,y);
    };
    p.fillStyle = '#111f2b';
    p.fillRect(0,0,896,208);
    p.textAlign = 'center';
    p.textBaseline = 'middle';
    const dial = (x: number, value: number, limit: number, unit: string) => {
      p.save(); p.translate(x,104);
      disk(93, '#557481'); disk(88, '#071b26');
      for (let i = 0; i <= 32; i++) {
        p.save();
        p.rotate((i/32-.5)*Math.PI*1.52);
        p.fillStyle = i>26 ? gold : mist;
        p.fillRect(-1.5,-79,i%4 ? 2 : 4,i%4 ? 7 : 14);
        p.restore();
      }
      p.save(); p.rotate((Math.min(1,Math.abs(value)/limit)-.5)*Math.PI*1.52);
      p.fillStyle='#ff724c'; p.fillRect(-3,-69,6,69);
      p.restore();
      disk(11,gold);
      label(String(Math.round(value)),0,33,26,mist);
      label(unit,0,59,15,green);
      p.restore();
    };
    dial(104, r.speed*3.6, r.helicopter ? 160 : 240, 'KM/H');
    dial(792, Math.max(0,r.y), 230, 'ALT M');
    // A moving artificial horizon with a fixed miniature aircraft.
    p.save(); p.translate(448,104);
    disk(96,'#638591'); disk(90,'#0c2a38');
    p.beginPath(); p.arc(0,0,83,0,Math.PI*2); p.clip();
    p.save(); p.rotate(r.roll); p.translate(0,r.pitch*138);
    p.fillStyle='#1876a1'; p.fillRect(-160,-160,320,160);
    p.fillStyle='#ab6442'; p.fillRect(-160,0,320,160);
    p.fillStyle=mist; p.fillRect(-135,-2,270,4);
    for (let j=-4;j<=4;j++) if (j) p.fillRect(-18,j*18,36,1.8);
    p.restore();
    p.fillStyle=gold;
    for (const s of [-1,1]) { p.fillRect(s*16,-3,s*42,6); p.fillRect(s*16,-3,s*5,16); }
    disk(5,gold); p.restore();
    for (const [x, title, value, unit] of [
      [273, 'POWER', Math.round(r.power * 100), '%'],
      [623, 'V/S', r.climb.toFixed(1), 'M/S'],
    ] as const) {
      p.fillStyle='#061620'; p.fillRect(x-62,26,124,156);
      label(title,x,55,17,mist);
      label(String(value),x,92,29,green);
      label(unit,x,122,15,green);
      for (let i=0;i<10;i++) {
        p.fillStyle = i<Math.abs(Number(value))/(x===273?10:1.65) ? gold : '#264557';
        p.fillRect(x-49+i*10,147,7,14);
      }
    }
    this.texture.needsUpdate = true;
  }

  dispose(): void {
    this.root.removeFromParent();
    this.texture.dispose();
    this.readout.geometry.dispose();
    this.readout.material.dispose();
  }
}
