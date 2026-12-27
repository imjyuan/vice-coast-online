import {
  BufferGeometry, Float32BufferAttribute, Line, LineBasicMaterial, Vector3,
} from 'three';
import type { Game } from '../../core/Game';
import { Aircraft } from '../../gfx/Aircraft';
import { Groups } from '../../physics/Physics';
import type { PoliceSystem } from '../police';
import type { LoopHandle } from '../audio/api';

// Different altitudes and opposing circuits keep the routes separated.
// The first arc passes directly above the initial beach, including in free roam.
const routes = [
  { kind: 'jet', x: 655, z: 17, y: 128, w: 252, d: 384, rate: .119, start: -.69 },
  { kind: 'seaplane', x: 995, z: 4, y: 55, w: 91, d: 353, rate: -.094, start: 2.76 },
  { kind: 'jet', x: 812, z: -6, y: 183, w: 327, d: 448, rate: -.146, start: 1.53 },
] as const;
type Route = typeof routes[number];

export function airPosition(path: Route, time: number, pos: Vector3): void {
  const a = path.start + time * path.rate;
  pos.set(path.x + path.w * Math.cos(a), path.y + Math.sin(a * 2) * 6.1, path.z + path.d * Math.sin(a));
}

function vapour() {
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(new Float32Array(16*3),3));
  const line = new Line(geo, new LineBasicMaterial({ color: 0xfff4de, transparent:true, depthWrite:false, opacity:.47 }));
  line.frustumCulled = false;
  return line;
}

export class AirTraffic {
  readonly flights = routes.map(route => ({
    route, craft: new Aircraft(route.kind), trails: route.kind === 'jet' ? [vapour(), vapour()] : [],
  }));
  private readonly point = new Vector3();
  private audio?: LoopHandle;
  private clock = 0;
  private range = Infinity;

  constructor(private readonly game: Game) {
    for (const flight of this.flights) {
      game.worldRoot.add(flight.craft.root, ...flight.trails);
      flight.craft.root.traverse(m => m.castShadow = false);
    }
    this.update(0);
  }

  nearest(eye: Vector3): Vector3 {
    // Choose a visible flight on key-down. Do not switch to another plane
    // just because its distance changes during a flyover.
    let best = Infinity;
    let pos = this.flights[0].craft.root.position;
    const consider = (p: Vector3) => {
      if (p.y <= eye.y + 4) return;
      const range = this.point.subVectors(p, eye).length();
      const blocked = this.game.physics.raycast(eye, this.point.normalize(), range, { groups: Groups.STATIC });
      const score = range + (blocked ? 3000 : 0);
      if (score < best) { best = score; pos = p; }
    };
    for (const { craft } of this.flights) consider(craft.root.position);
    for (const h of this.game.systems.get<PoliceSystem>('police')?.helicopters ?? []) {
      if (h.isAlive) consider(h.position);
    }
    return pos;
  }

  update(dt: number): void {
    const game = this.game;
    this.clock += dt;
    let closest = Infinity;
    for (const { route: r, craft, trails } of this.flights) {
      const body = craft.root, a = r.start + this.clock * r.rate;
      airPosition(r, this.clock, body.position);
      const dx = -r.w * r.rate * Math.sin(a), dz = r.d * r.rate * Math.cos(a);
      const speed = Math.hypot(dx, dz);
      const pitch = Math.atan2(12.2 * r.rate * Math.cos(2*a), speed);
      const bank = Math.atan(r.w * r.d * r.rate ** 3 / (speed * 9.81));
      body.rotation.set(-pitch, Math.atan2(dx, dz), bank, 'YXZ');
      const range = game.viewCamera.position.distanceTo(body.position);
      // Keep navigation lights small when the tracking lens zooms in.
      craft.animate(this.clock, dt, .9, range * Math.min(1, game.viewCamera.fov / 62));
      if (!trails.length) continue;
      closest = Math.min(range, closest);
      for (let k = 0; k < trails.length; k++) {
        const pos = trails[k].geometry.getAttribute('position');
        const side = (k ? 1 : -1) * 4.12;
        for (let j = 0; j < pos.count; j++) {
          const t = this.clock - .055 - j * .127;
          airPosition(r, t, this.point);
          const angle = r.start + t * r.rate;
          const vx = -r.w * r.rate * Math.sin(angle), vz = r.d * r.rate * Math.cos(angle);
          const off = side / Math.hypot(vx,vz);
          pos.setXYZ(j, this.point.x + off * vz, this.point.y - 1.79 + side * Math.sin(bank), this.point.z - off * vx);
        }
        pos.needsUpdate = true;
        trails[k].material.opacity = .44 - .278 * game.world.night01;
      }
    }
    const loud = game.state.interior ? 0 : Math.max(0, 1 - closest/267);
    if (loud > 0 && !this.audio) this.audio = game.audio.loop('vehicle.engine.jet.loop', { volume: 0, bus: 'ambient' });
    if (this.audio) {
      if (loud <= 0) { game.audio.stop(this.audio); this.audio = undefined; }
      else game.audio.setLoopParams(this.audio, { volume: .345 * loud * loud,
        pitch: 1 + Math.max(-.195, Math.min(.195, (this.range - closest) / Math.max(.01,dt) * .004)) });
    }
    this.range = closest;
  }

  dispose(): void {
    if (this.audio) this.game.audio.stop(this.audio);
    for (const { craft, trails } of this.flights) {
      craft.dispose();
      for (const trail of trails) {
        trail.removeFromParent();
        trail.geometry.dispose();
        trail.material.dispose();
      }
    }
  }
}
