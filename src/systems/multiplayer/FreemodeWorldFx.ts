import {
  AdditiveBlending,
  BoxGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  TorusGeometry,
} from 'three';
import type { ActiveFreemodeEvent } from './protocol';

/**
 * Renders glowing 3D world beacons for active GTA Online-style Freemode Events:
 * - King of the Castle: translucent vertical capture cylinder + rotating ground ring
 * - Hot Property: spinning golden glowing briefcase + tall vertical beam
 * - Checkpoint Rush: glowing cyan-gold checkpoint ring + light column
 * - Bounty Hunt: pulsing crimson ring around the hunted player
 */
export class FreemodeWorldFx {
  readonly group = new Group();

  // King of the Castle capture zone
  private readonly kothGroup = new Group();
  private readonly kothCylinderMat: MeshBasicMaterial;
  private readonly kothRing: Mesh;
  private readonly kothRingMat: MeshBasicMaterial;

  // Hot Property golden briefcase
  private readonly caseGroup = new Group();
  private readonly caseMesh: Group;
  private readonly caseBeam: Mesh;

  // Checkpoint Rush target ring
  private readonly cpGroup = new Group();
  private readonly cpRing: Mesh;
  private readonly cpBeam: Mesh;

  // Bounty Hunt pulsing ring
  private readonly bountyRing: Mesh;

  private elapsed = 0;

  constructor(parent: Group) {
    this.group.name = 'multiplayer_freemode_fx';

    // 1. King of the Castle beacon
    this.kothCylinderMat = new MeshBasicMaterial({
      color: 0x35e6ff,
      transparent: true,
      opacity: 0.16,
      side: DoubleSide,
      depthWrite: false,
      blending: AdditiveBlending,
    });
    const kothCyl = new Mesh(new CylinderGeometry(14, 14, 18, 40, 1, true), this.kothCylinderMat);
    kothCyl.position.y = 9;
    this.kothRingMat = new MeshBasicMaterial({
      color: 0xffd23f,
      transparent: true,
      opacity: 0.8,
      blending: AdditiveBlending,
    });
    this.kothRing = new Mesh(new TorusGeometry(14, 0.28, 12, 48), this.kothRingMat);
    this.kothRing.rotation.x = Math.PI / 2;
    this.kothRing.position.y = 0.35;
    this.kothGroup.add(kothCyl, this.kothRing);
    this.kothGroup.visible = false;

    // 2. Hot Property spinning golden briefcase
    this.caseMesh = new Group();
    const goldMat = new MeshStandardMaterial({
      color: 0xffc83d,
      emissive: 0x6b4500,
      metalness: 0.85,
      roughness: 0.2,
    });
    const body = new Mesh(new BoxGeometry(0.75, 0.52, 0.22), goldMat);
    const handle = new Mesh(new TorusGeometry(0.14, 0.03, 8, 16, Math.PI), goldMat);
    handle.position.y = 0.26;
    this.caseMesh.add(body, handle);
    this.caseMesh.position.y = 1.25;
    this.caseBeam = new Mesh(
      new CylinderGeometry(0.45, 1.2, 36, 16, 1, true),
      new MeshBasicMaterial({
        color: 0xffd23f,
        transparent: true,
        opacity: 0.22,
        side: DoubleSide,
        depthWrite: false,
        blending: AdditiveBlending,
      }),
    );
    this.caseBeam.position.y = 18;
    this.caseGroup.add(this.caseMesh, this.caseBeam);
    this.caseGroup.visible = false;

    // 3. Checkpoint Rush ring + beam
    this.cpRing = new Mesh(
      new TorusGeometry(5.5, 0.26, 12, 36),
      new MeshBasicMaterial({ color: 0x35e6ff, transparent: true, opacity: 0.88, blending: AdditiveBlending }),
    );
    this.cpRing.rotation.x = Math.PI / 2;
    this.cpRing.position.y = 0.45;
    this.cpBeam = new Mesh(
      new CylinderGeometry(5.5, 5.5, 24, 28, 1, true),
      new MeshBasicMaterial({
        color: 0x35e6ff,
        transparent: true,
        opacity: 0.16,
        side: DoubleSide,
        depthWrite: false,
        blending: AdditiveBlending,
      }),
    );
    this.cpBeam.position.y = 12;
    this.cpGroup.add(this.cpRing, this.cpBeam);
    this.cpGroup.visible = false;

    // 4. Bounty red halo
    this.bountyRing = new Mesh(
      new TorusGeometry(2.4, 0.14, 10, 32),
      new MeshBasicMaterial({ color: 0xff3b3b, transparent: true, opacity: 0.82, blending: AdditiveBlending }),
    );
    this.bountyRing.rotation.x = Math.PI / 2;
    this.bountyRing.visible = false;

    this.group.add(this.kothGroup, this.caseGroup, this.cpGroup, this.bountyRing);
    parent.add(this.group);
  }

  update(
    dt: number,
    event: ActiveFreemodeEvent | null,
    localId: string | null,
    holderPos: { x: number; y: number; z: number } | null,
  ): void {
    this.elapsed += dt;
    this.kothGroup.visible = false;
    this.caseGroup.visible = false;
    this.cpGroup.visible = false;
    this.bountyRing.visible = false;

    if (!event) return;

    if (event.mode === 'koth') {
      this.kothGroup.visible = true;
      this.kothGroup.position.set(event.zonePos.x, event.zonePos.y, event.zonePos.z);
      const col = event.holderId === null ? 0x35e6ff : event.holderId === localId ? 0xffd23f : 0xff4242;
      this.kothCylinderMat.color.setHex(col);
      this.kothRingMat.color.setHex(col);
      this.kothRing.position.y = 0.35 + Math.sin(this.elapsed * 3) * 0.18;
    } else if (event.mode === 'hot_property') {
      this.caseGroup.visible = true;
      if (event.holderId && holderPos) {
        this.caseGroup.position.set(holderPos.x, holderPos.y + 1.8, holderPos.z);
        this.caseBeam.visible = event.holderId !== localId;
      } else {
        this.caseGroup.position.set(event.itemPos.x, event.itemPos.y, event.itemPos.z);
        this.caseBeam.visible = true;
      }
      this.caseMesh.rotation.y = this.elapsed * 2.2;
      this.caseMesh.position.y = 1.2 + Math.sin(this.elapsed * 3.5) * 0.22;
    } else if (event.mode === 'checkpoints') {
      const idx = localId ? (event.playerProgress[localId] ?? 0) : 0;
      const cp = event.checkpoints[idx];
      if (cp) {
        this.cpGroup.visible = true;
        this.cpGroup.position.set(cp.x, cp.y, cp.z);
        const pulse = 1 + Math.sin(this.elapsed * 4) * 0.06;
        this.cpRing.scale.setScalar(pulse);
      }
    } else if (event.mode === 'bounty' && holderPos) {
      this.bountyRing.visible = true;
      this.bountyRing.position.set(holderPos.x, holderPos.y + 0.35, holderPos.z);
      const s = 1 + Math.sin(this.elapsed * 5) * 0.14;
      this.bountyRing.scale.setScalar(s);
    }
  }

  dispose(): void {
    this.group.parent?.remove(this.group);
    this.group.traverse((o) => {
      const m = o as Mesh;
      if (m.isMesh) {
        m.geometry.dispose();
        if (Array.isArray(m.material)) m.material.forEach((mat) => mat.dispose());
        else (m.material as { dispose?: () => void }).dispose?.();
      }
    });
  }
}
