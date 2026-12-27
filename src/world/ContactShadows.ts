import { CanvasTexture, DynamicDrawUsage, InstancedMesh, Matrix4, MeshBasicMaterial, PlaneGeometry } from 'three';
import type { V3 } from '../core/entities';
import type { Game } from '../core/Game';

/** Small grounding shadows survive low sun angles and disabled real-time shadow maps. */
export class ContactShadows {
  private readonly matrix = new Matrix4();
  private readonly shadows: InstancedMesh<PlaneGeometry, MeshBasicMaterial>;

  constructor(private readonly game: Game) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const ctx = canvas.getContext('2d')!;
    const gradient = ctx.createRadialGradient(32, 32, 1, 32, 32, 32);
    gradient.addColorStop(0, '#180e28a0');
    gradient.addColorStop(.4, '#180e2855');
    gradient.addColorStop(1, '#180e2800');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 64, 64);
    const material = new MeshBasicMaterial({
      map: new CanvasTexture(canvas), transparent: true, depthWrite: false, toneMapped: false,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -3,
    });
    this.shadows = new InstancedMesh(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), material, 160);
    this.shadows.name = 'contactShadows';
    this.shadows.frustumCulled = false;
    this.shadows.instanceMatrix.setUsage(DynamicDrawUsage);
    this.shadows.count = 0;
    game.scene.add(this.shadows);
  }

  private readonly bird = (p: V3, size: number) => {
    const eye=this.game.viewCamera.position;
    if ((eye.x-p.x)**2+(eye.z-p.z)**2 < 36**2) this.place(p, size, 0);
  };

  private place(p: V3, size: number, y = p.y): void {
    if (this.shadows.count >= this.shadows.instanceMatrix.count) return;
    this.matrix.makeScale(size, 1, size * .82).setPosition(p.x, y + .006, p.z);
    this.shadows.setMatrixAt(this.shadows.count++, this.matrix);
  }

  update(): void {
    this.shadows.count = 0;
    const room = this.game.state.interior;
    if ((!this.game.worldRoot.visible && !room) || !this.game.systems.has('player')) return;
    const player = this.game.player;
    const feet = player.entity;
    if (!player.isMounted && !feet.inWater && feet.grounded && !feet.chair && !feet.boarding) {
      this.place(player.position, room ? 1.14 : 1.28);
    }
    if (!room) this.game.world.city.gulls.grounded(this.bird);
    const peds = this.game.peds;
    if (peds && !room) {
      for (const ped of peds.all) {
        if (!ped.isAlive || ped.state === 'inVehicle' || ped.state === 'knockedDown') continue;
        const d2 = player.position.distanceToSquared(ped.position);
        if (d2 < 48 * 48 && Math.abs(ped.velocity.y) < .5) this.place(ped.position, 1.15);
      }
    }
    this.shadows.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.shadows.removeFromParent();
    this.shadows.material.map?.dispose();
    this.shadows.material.dispose();
    this.shadows.geometry.dispose();
    this.shadows.dispose();
  }
}
