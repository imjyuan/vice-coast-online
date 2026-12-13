import { Box3, BufferAttribute, Group, Mesh, PlaneGeometry, PointLight, Vector3 } from 'three';
import { Config } from '../../core/Config';
import type { Random } from '../../core/Random';
import { DISTRICT_BY_ID } from '../../data/districts';
import { addBuilding, solidBox, type BuildContext, type Lot } from '../../gfx/BuildingBuilder';
import { cloneModelScene, cloneScaledToHeight, getMergedPropGeometry } from '../../gfx/ModelAssets';
import type { CityMaterials } from '../../gfx/Materials';
import { Groups, type Physics } from '../../physics/Physics';
import type { Props } from '../Props';
import type { RoadGraph } from '../RoadGraph';
import type { ChunkBatches } from './ChunkBatches';
import type { StaticEntities } from './StaticEntities';

const W = Config.world;
const LOT_Y = W.lotSurfaceY;

export interface SpecialAreaOptions {
  batches: ChunkBatches;
  physics: Physics;
  entities: StaticEntities;
  props: Props;
  rng: Random;
  materials: CityMaterials;
  parent: Group;
  graph: RoadGraph;
}

/**
 * Hand-authored set pieces: Vice Beach sand/boardwalk/pier and bayfront hotels,
 * the Docks cranes and marina, Grassrivers shacks and reeds, the Port Gellhorn
 * trailer park, plus street furniture along every sidewalk.
 */
export function buildSpecialAreas(opts: SpecialAreaOptions): { meshes: Mesh[]; buildings: number } {
  const { batches, physics, entities, props, rng, materials, parent, graph } = opts;
  const ctx: BuildContext = { batches, physics, entities };
  const meshes: Mesh[] = [];
  let buildings = 0;

  beach();
  villaPlaza();
  bayfront();
  streetFurniture();
  return { meshes, buildings };

  function beach(): void {
    // Sand strip east of the boardwalk down to the water line.
    const sand = new Mesh(new PlaneGeometry(W.island.x1 - 878, W.island.z1 - W.island.z0, 1, 1), materials.sand);
    sand.rotation.x = -Math.PI / 2;
    sand.position.set((878 + W.island.x1) / 2, 0.03, 0);
    sand.receiveShadow = true;
    sand.name = 'beachSand';
    const uv = sand.geometry.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 8, uv.getY(i) * 160);
    sand.geometry.setAttribute('color', new BufferAttribute(new Float32Array(uv.count * 3).fill(1), 3));
    sand.matrixAutoUpdate = false;
    sand.updateMatrix();
    parent.add(sand);
    meshes.push(sand);

    // Boardwalk: low coastal planks between Ocean Drive's sidewalk and the sand (vehicles can cross freely onto the beach).
    for (let z = W.island.z0 + 10; z < W.island.z1 - 10; z += 40) {
      const len = Math.min(40, W.island.z1 - 10 - z);
      batches.layer(874, z + len / 2, 'planks').addBox(874, 0.06, z + len / 2, 8, 0.12, len, 0xa57a4e, { uvScale: 4, topColor: 0xb8895a });
      physics.addStaticCuboid(
        { x: 874, y: 0.06, z: z + len / 2 },
        { x: 4, y: 0.06, z: len / 2 },
        { entity: entities.wood, filter: Groups.ALL & ~Groups.VEHICLE },
      );
    }
    for (let z = W.island.z0 + 20; z < W.island.z1 - 10; z += 14) {
      props.add('palm', 871 + rng.range(-0.5, 0.5), 0.12, z + rng.range(-3, 3), rng.range(0, 6.28), rng.range(0.85, 1.15));
      if (rng.chance(0.35)) props.add('bench', 877, 0.12, z + 5, Math.PI / 2);
    }
    for (let z = W.island.z0 + 70; z < W.island.z1 - 40; z += 150) props.add('lifeguard', 915, 0.03, z, Math.PI / 2);
    // Hero lifeguard tower right near the Vice Beach spawn plaza.
    props.add('lifeguard', 915, 0.03, 25, Math.PI / 2);
    // Coastal scooter parked near the beach spawn (matches reference video).
    for (const [sx, sz, rot] of [
      [904.5, 30, -0.35],
      [848.0, 56, 1.4],
    ] as const) {
      const scooter = cloneModelScene('scooter');
      if (scooter) {
        scooter.position.set(sx, 0.03, sz);
        scooter.rotation.y = rot;
        scooter.updateMatrixWorld(true);
        parent.add(scooter);
        physics.addStaticCuboid({ x: sx, y: 0.55, z: sz }, { x: 0.4, y: 0.5, z: 0.9 }, { entity: entities.metalProp, rotationY: rot });
      }
    }
    const hasCustomUmbrella = Boolean(getMergedPropGeometry('umbrella'));
    const umbrellaColors = hasCustomUmbrella ? [0xffffff] : [0xff4fa3, 0x35e6ff, 0xffd23f, 0xffffff, 0xff7a3a];
    for (let i = 0; i < 90; i++) {
      const z = rng.range(W.island.z0 + 20, W.island.z1 - 20);
      props.add('umbrella', rng.range(884, 926), 0.03, z, rng.range(0, 6.28), rng.range(0.85, 1.1), rng.pick(umbrellaColors));
    }

    // Pier at z = 0 running east into the ocean on piles, with railings and a pavilion.
    const pierX0 = 878;
    const pierX1 = 985;
    const pierY = 1.4;
    const pierBatch = batches.layer(930, 0, 'planks');
    pierBatch.addBox((pierX0 + pierX1) / 2, pierY, 0, pierX1 - pierX0, 0.3, 9, 0xa57a4e, { uvScale: 4, topColor: 0xb8895a });
    physics.addStaticCuboid({ x: (pierX0 + pierX1) / 2, y: pierY, z: 0 }, { x: (pierX1 - pierX0) / 2, y: 0.15, z: 4.5 }, { entity: entities.wood });
    for (const s of [-1, 1]) {
      pierBatch.addBox((pierX0 + pierX1) / 2, pierY + 0.7, s * 4.3, pierX1 - pierX0, 1.0, 0.15, 0xd8c8a8);
      physics.addStaticCuboid({ x: (pierX0 + pierX1) / 2, y: pierY + 0.7, z: s * 4.3 }, { x: (pierX1 - pierX0) / 2, y: 0.5, z: 0.08 }, { entity: entities.wood });
    }
    for (let x = pierX0 + 6; x < pierX1; x += 8) {
      for (const s of [-1, 1]) {
        const h = pierY - W.seabedDepth;
        batches.layer(x, 0, 'flat').addBox(x, W.seabedDepth + h / 2, s * 3.5, 0.5, h, 0.5, 0x5a4a3a);
      }
    }
    solidBox(ctx, 'flat', pierX1 - 8, pierY + 0.15, 0, 10, 4, 8, 0x8fe3dc, rng, { topColor: 0xf7a8c4 });
    batches.layer(pierX1 - 8, 0, 'flat').addGableRoof(pierX1 - 8, pierY + 4.15, 0, 11, 9, 1.6, 0xf7a8c4, false);
    // Ramp from the boardwalk up onto the pier deck.
    pierBatch.addBox(880, 0.8, 0, 6, 0.2, 9, 0xa57a4e, { topColor: 0xb8895a });
    physics.addStaticCuboid({ x: 880, y: 0.75, z: 0 }, { x: 3.2, y: 0.12, z: 4.5 }, { entity: entities.wood, rotation: pitchQuat(-0.2) });

    // Crosswalk stripes across Ocean Drive (x = 860) connecting the Villa Plaza to the boardwalk.
    const crossBatch = batches.layer(860, 50, 'flat');
    for (const cz of [14, 50, 86]) {
      for (let sx = -4; sx <= 4; sx += 1.6) {
        crossBatch.addBox(860 + sx, 0.03, cz, 0.7, 0.02, 3.2, 0xf2f0e8);
      }
    }

    // Glowing promenade bollards along the Ocean Pier & Vice Beach boardwalk (warm sunset/night glow).
    for (let px = pierX0 + 8; px <= pierX1 - 14; px += 12) {
      for (const s of [-1, 1]) {
        batches.layer(px, 0, 'flat').addBox(px, pierY + 1.35, s * 4.25, 0.14, 0.65, 0.14, 0x2a2f3a);
        batches.layer(px, 0, 'neon').addBox(px, pierY + 1.75, s * 4.25, 0.24, 0.24, 0.24, 0xffe4a8);
      }
    }
    for (let bz = W.island.z0 + 30; bz <= W.island.z1 - 30; bz += 24) {
      batches.layer(878, bz, 'flat').addBox(877.8, 0.55, bz, 0.18, 0.95, 0.18, 0x303642);
      batches.layer(878, bz, 'neon').addBox(877.8, 1.1, bz, 0.24, 0.22, 0.24, 0xffd796);
    }

    // Tropical flowering planters (palm ferns + magenta bougainvillea) & shaded beach cabanas.
    for (let bz = -180; bz <= 220; bz += 32) {
      const planter = batches.layer(870, bz, 'flat');
      planter.addBox(869.6, 0.28, bz, 1.6, 0.52, 4.4, 0xeae2d2);
      planter.addBox(869.6, 0.72, bz, 1.3, 0.52, 3.8, 0x2d7d46);
      planter.addBox(869.6, 1.02, bz - 1.0, 0.75, 0.34, 0.9, 0xf0488c);
      planter.addBox(869.6, 1.00, bz + 1.1, 0.7, 0.32, 0.85, 0xff7eb3);
    }
    const cabanaCanopies = [0x35e6ff, 0xff7aa8, 0xffd25a, 0x72f2c4];
    for (let i = 0; i < 6; i++) {
      const cz = -120 + i * 56;
      const cx = 890;
      const cab = batches.layer(cx, cz, 'flat');
      for (const ox of [-2.1, 2.1]) {
        for (const oz of [-1.8, 1.8]) {
          cab.addBox(cx + ox, 1.35, cz + oz, 0.16, 2.7, 0.16, 0xf4efe6);
        }
      }
      cab.addBox(cx, 2.75, cz, 4.7, 0.18, 4.1, cabanaCanopies[i % cabanaCanopies.length]);
      cab.addBox(cx, 0.14, cz, 4.2, 0.22, 3.6, 0xc79e6e);
      cab.addBox(cx - 0.9, 0.42, cz, 1.1, 0.32, 2.1, 0xfaf7f0);
      cab.addBox(cx + 0.9, 0.42, cz, 1.1, 0.32, 2.1, 0xfaf7f0);
      // Extra beach palms framing each cabana
      props.add('palm', cx - 3.6, 0.03, cz + 3.2, rng.range(0, 6.28), rng.range(0.95, 1.25));
    }

    // Scenic offshore sailboats & yachts moored in the Vice Beach bay for ocean horizon depth.
    const yachts: readonly [number, number, number][] = [
      [1028, -95, 0.25],
      [1055, -25, -0.18],
      [1042, 68, 0.35],
      [1082, 145, -0.22],
      [1035, 225, 0.12],
      [1065, -185, 0.4],
    ];
    for (const [yx, yz, trimCol] of yachts) {
      const yb = batches.layer(yx, yz, 'flat');
      const stripe = trimCol > 0.2 ? 0x1d6fb8 : trimCol > 0 ? 0xff4fa3 : 0x20b5a8;
      // Hull + deck + cabin + mast + crisp sail
      yb.addBox(yx, 0.18, yz, 3.8, 1.1, 11.5, 0xf6f8fc);
      yb.addBox(yx, 0.55, yz, 3.95, 0.22, 11.0, stripe);
      yb.addBox(yx, 1.25, yz - 1.2, 2.6, 1.2, 4.8, 0xe8eff5);
      yb.addBox(yx, 1.35, yz - 1.2, 2.68, 0.45, 3.8, 0x1c3148);
      yb.addBox(yx, 5.6, yz + 0.5, 0.18, 9.2, 0.18, 0xd8dce3);
      yb.addBox(yx, 6.2, yz - 1.4, 0.12, 6.8, 3.4, 0xffffff);
      batches.layer(yx, yz, 'neon').addBox(yx, 10.3, yz + 0.5, 0.24, 0.24, 0.24, 0xffe4a0);
    }
  }

  function villaPlaza(): void {
    // Reserved Ocean Drive block (x: 760..860, z: 0..100) — coastal plaza + enterable 2-story Villa.
    batches.layer(810, 50, 'concrete').addQuad(770, 10, 850, 90, LOT_Y, 0xdfd8c8, 10);
    physics.addStaticCuboid(
      { x: 810, y: LOT_Y - 0.15, z: 50 },
      { x: 40, y: 0.15, z: 40 },
      { entity: entities.sidewalk, filter: Groups.ALL & ~Groups.VEHICLE },
    );

    // Palm-lined courtyard & café seating along Ocean Drive & the boardwalk.
    for (const pz of [16, 30, 70, 84]) {
      props.add('palm', 847, LOT_Y, pz, rng.range(0, 6.28), 1.0);
    }
    for (const cz of [24, 38, 62, 76]) {
      props.add('cafeSet', 847.5, LOT_Y, cz, Math.PI / 2);
    }
    for (const bz of [20, 40, 60, 80]) {
      props.add('cafeSet', 874.5, 0.12, bz, 0);
    }

    // Enterable 2-story Beachfront Villa at (834, 0.05, 50) facing +X toward Ocean Drive & Vice Beach.
    const vx = 834;
    const vy = 0.05;
    const vz = 50;
    const villa = cloneModelScene('beach_villa');
    if (villa) {
      villa.position.set(vx, vy, vz);
      villa.updateMatrixWorld(true);
      parent.add(villa);
    }

    const boxCol = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, entity = entities.building): void => {
      physics.addStaticCuboid(
        { x: (x0 + x1) * 0.5, y: (y0 + y1) * 0.5, z: (z0 + z1) * 0.5 },
        { x: Math.abs(x1 - x0) * 0.5, y: Math.abs(y1 - y0) * 0.5, z: Math.abs(z1 - z0) * 0.5 },
        { entity },
      );
    };

    // 1F floor & entrance patio
    boxCol(vx - 10, vx + 12.8, vy - 0.2, vy + 0.05, vz - 9, vz + 9, entities.sidewalk);
    // 2F floor (split around stairwell x: vx-5.0..vx+4.2, z: vz-8.6..vz-5.4)
    boxCol(vx - 10, vx + 10, vy + 3.85, vy + 4.05, vz - 5.4, vz + 9);
    boxCol(vx - 10, vx - 5.0, vy + 3.85, vy + 4.05, vz - 9, vz - 5.4);
    boxCol(vx + 4.2, vx + 10, vy + 3.85, vy + 4.05, vz - 9, vz - 5.4);
    // 2F Ocean-View Balcony
    boxCol(vx + 10, vx + 13.2, vy + 3.85, vy + 4.05, vz - 8.8, vz + 8.8);
    // Roof slab
    boxCol(vx - 10.4, vx + 13.6, vy + 7.8, vy + 8.55, vz - 9.4, vz + 9.4);

    // Exterior walls (leaving 4m open doorway at z: vz-2..vz+2 on 1F & 2F)
    boxCol(vx - 10.0, vx - 9.6, vy, vy + 7.8, vz - 9.0, vz + 9.0); // Back wall
    boxCol(vx - 9.6, vx + 10.0, vy, vy + 7.8, vz + 8.6, vz + 9.0); // South wall
    boxCol(vx - 9.6, vx + 10.0, vy, vy + 7.8, vz - 9.0, vz - 8.6); // North wall
    boxCol(vx + 9.6, vx + 10.0, vy, vy + 7.8, vz - 8.6, vz - 2.0); // Front north half
    boxCol(vx + 9.6, vx + 10.0, vy, vy + 7.8, vz + 2.0, vz + 8.6); // Front south half
    // Balcony railings (prevent falling off 2F balcony)
    boxCol(vx + 13.0, vx + 13.2, vy + 4.05, vy + 5.1, vz - 8.8, vz + 8.8);
    boxCol(vx + 10.0, vx + 13.2, vy + 4.05, vy + 5.1, vz + 8.6, vz + 8.8);
    boxCol(vx + 10.0, vx + 13.2, vy + 4.05, vy + 5.1, vz - 8.8, vz - 8.6);

    // Walkable sloped staircase ramp aligned to step nosings (x: vx+4.2 -> vx-5.4, y: vy+0.2 -> vy+4.15)
    const rollAngle = -Math.atan2(4.0, 9.0);
    physics.addStaticCuboid(
      { x: vx - 0.7, y: vy + 2.15, z: vz - 7.0 },
      { x: 5.2, y: 0.16, z: 1.45 },
      { entity: entities.wood, rotation: { x: 0, y: 0, z: Math.sin(rollAngle / 2), w: Math.cos(rollAngle / 2) } },
    );
    // Upper stairwell side guard rail (south side only — top exit at vx-5.0 is completely open!)
    boxCol(vx - 5.0, vx + 4.2, vy + 4.05, vy + 5.0, vz - 5.45, vz - 5.35);

    // Warm, soft interior lighting + interior decorative rugs, plants, paintings & balcony chairs
    const light1F = new PointLight(0xffcfa0, 2.5, 20, 1.5);
    light1F.position.set(vx, vy + 3.2, vz + 1.0);
    const light2F = new PointLight(0xffdcb8, 2.2, 20, 1.5);
    light2F.position.set(vx + 1.0, vy + 7.0, vz + 1.0);
    parent.add(light1F, light2F);

    const decor = batches.layer(vx, vz, 'flat');
    // 1F & 2F woven area rugs
    decor.addBox(vx + 1.2, vy + 0.06, vz + 4.5, 4.8, 0.04, 4.6, 0x2f6d78);
    decor.addBox(vx + 2.0, vy + 4.06, vz + 4.0, 4.4, 0.04, 4.4, 0x3b7a82);
    // Framed wall art on back wall (1F & 2F)
    for (const [py, pz] of [
      [vy + 2.1, vz + 3.5],
      [vy + 2.1, vz - 2.5],
      [vy + 5.9, vz + 2.0],
      [vy + 5.9, vz - 3.0],
    ]) {
      decor.addBox(vx - 9.52, py, pz, 0.08, 1.4, 2.2, 0x5c3c24);
      decor.addBox(vx - 9.46, py, pz, 0.04, 1.1, 1.9, 0xf27457);
    }
    // Potted indoor plants (1F & 2F corners)
    for (const [px, py, pz] of [
      [vx + 8.4, vy + 0.05, vz + 7.4],
      [vx + 8.4, vy + 0.05, vz - 7.4],
      [vx - 8.4, vy + 0.05, vz + 7.6],
      [vx + 8.4, vy + 4.05, vz + 7.4],
      [vx - 8.4, vy + 4.05, vz - 3.6],
    ]) {
      decor.addBox(px, py + 0.25, pz, 0.5, 0.5, 0.5, 0x7c5338);
      decor.addBox(px, py + 0.85, pz, 0.85, 0.75, 0.85, 0x2d7a36);
    }
    // 2F Ocean-view balcony lounge chairs
    for (const bz of [vz - 5.5, vz + 5.5]) {
      decor.addBox(vx + 11.6, vy + 4.25, bz, 1.2, 0.36, 1.0, 0x7c5338);
      decor.addBox(vx + 11.6, vy + 4.48, bz, 1.0, 0.10, 0.9, 0xf26b80);
      decor.addBox(vx + 11.1, vy + 4.75, bz, 0.22, 0.5, 0.9, 0xf26b80);
    }

    // High-detail Three.js open-source interior props inside the Villa (SheenChair, BoomBox)
    const placeVillaProp = (key: 'decor_chair' | 'decor_boombox', h: number, px: number, py: number, pz: number, rotY = 0): void => {
      const m = cloneScaledToHeight(key, h);
      if (!m) return;
      m.position.set(px, py, pz);
      m.rotation.y = rotY;
      m.updateMatrixWorld(true);
      parent.add(m);
      if (key === 'decor_chair') {
        physics.addStaticCuboid({ x: px, y: py + h * 0.5, z: pz }, { x: 0.45, y: h * 0.5, z: 0.45 }, { entity: entities.wood });
      }
    };
    // 1F DJ BoomBox + Living room SheenChairs
    placeVillaProp('decor_boombox', 0.42, vx - 7.5, vy + 1.10, vz - 1.8, Math.PI / 2);
    placeVillaProp('decor_chair', 0.92, vx + 3.6, vy + 0.05, vz + 2.8, -Math.PI * 0.75);
    placeVillaProp('decor_chair', 0.92, vx + 3.6, vy + 0.05, vz + 5.6, -Math.PI * 0.25);
    // 2F VIP Lounge SheenChairs
    placeVillaProp('decor_chair', 0.92, vx + 4.2, vy + 4.05, vz + 2.6, -Math.PI * 0.75);
    placeVillaProp('decor_chair', 0.92, vx + 4.2, vy + 4.05, vz + 4.8, -Math.PI * 0.25);

    // Interior furniture colliders
    boxCol(vx - 6.5, vx - 4.5, vy + 0.05, vy + 1.25, vz + 1.8, vz + 7.2, entities.wood); // 1F Bar
    boxCol(vx - 8.2, vx - 6.8, vy + 0.05, vy + 1.25, vz - 3.4, vz - 0.2, entities.metalProp); // 1F DJ Deck
    boxCol(vx - 0.5, vx + 2.5, vy + 0.05, vy + 0.95, vz + 5.2, vz + 6.2, entities.prop); // 1F Sofa
    boxCol(vx + 0.5, vx + 3.5, vy + 4.05, vy + 4.95, vz + 4.5, vz + 5.5, entities.prop); // 2F Sofa
    boxCol(vx - 8.6, vx - 7.2, vy + 4.05, vy + 5.25, vz + 5.1, vz + 6.5, entities.metalProp); // 2F Safe
  }

  function bayfront(): void {
    // Hotels between the bay shore (x 500) and Bay Road (x 560), facing east onto the road.
    const d = DISTRICT_BY_ID.viceBeach;
    for (let z = -400; z < 400; z += 100) {
      const lot: Lot = { x0: 506, x1: 550, z0: z + 10, z1: z + 100 - 10, facing: 'E', district: d };
      // Split the 80 m block face into two hotel lots.
      for (const [a, b] of [
        [lot.z0, lot.z0 + 38],
        [lot.z1 - 38, lot.z1],
      ]) {
        batches.layer(528, (a + b) / 2, 'concrete').addQuad(lot.x0, a, lot.x1, b, LOT_Y, d.lotColor, 8);
        const heroHotel = z === 0 || z === -100 ? cloneModelScene('beach_hotel') : null;
        if (heroHotel) {
          heroHotel.position.set(528, LOT_Y, (a + b) / 2);
          heroHotel.updateMatrixWorld(true);
          parent.add(heroHotel);
          const hBox = new Box3().setFromObject(heroHotel);
          const hSize = new Vector3();
          const hCenter = new Vector3();
          hBox.getSize(hSize);
          hBox.getCenter(hCenter);
          physics.addStaticCuboid(
            { x: hCenter.x, y: hCenter.y, z: hCenter.z },
            { x: Math.max(1, hSize.x * 0.5), y: Math.max(1, hSize.y * 0.5), z: Math.max(1, hSize.z * 0.5) },
            { entity: entities.building },
          );
          buildings++;
        } else if (addBuilding(ctx, { ...lot, z0: a, z1: b }, 'artDeco', rng)) {
          buildings++;
        }
      }
      props.add('palm', 552, LOT_Y, z + 50, rng.range(0, 6.28));
    }
    // Seawall along the whole west shore of the island.
    batches.layer(502, 0, 'concrete').addBox(502, 0.3, 0, 4, 0.6, W.island.z1 - W.island.z0, 0x9a9a92, { uvScale: 8, topColor: 0xb0b0a8 });
    physics.addStaticCuboid({ x: 502, y: 0.3, z: 0 }, { x: 2, y: 0.3, z: (W.island.z1 - W.island.z0) / 2 }, { entity: entities.sidewalk });
  }

  function streetFurniture(): void {
    for (const sw of graph.sidewalks) {
      const edge = graph.edges[sw.edgeId];
      const a = sw.points[0];
      const b = sw.points[1];
      const len = a.distanceTo(b);
      if (len < 20) continue;
      const dir = b.clone().sub(a).normalize();
      // Outward normal of the sidewalk (away from the road).
      const out = edge.right.clone().multiplyScalar(sw.side);
      const isBeach = a.x > 500;
      const isDowntownCore = Math.abs(a.x) < 260 && a.z > -400 && a.z < 300;
      const spacing = isBeach ? 16 : 30;
      for (let t = 10; t < len - 8; t += spacing) {
        const px = a.x + dir.x * t + out.x * 1.4;
        const pz = a.z + dir.z * t + out.z * 1.4;
        const yaw = Math.atan2(-out.z, out.x);
        const roll = rng.next();
        if (isBeach && roll < 0.55) props.add('palm', px, W.sidewalkHeight, pz, rng.range(0, 6.28), rng.range(0.8, 1.1));
        else if (roll < 0.25) props.add('bench', px - out.x * 0.6, W.sidewalkHeight, pz - out.z * 0.6, yaw + Math.PI / 2);
        else if (roll < 0.4) props.add('hydrant', px, W.sidewalkHeight, pz, 0);
        else if (roll < 0.5 && !isDowntownCore) props.add('dumpster', px, W.sidewalkHeight, pz, yaw);
        else if (roll < 0.62 && isDowntownCore) props.add('palm', px, W.sidewalkHeight, pz, rng.range(0, 6.28), 0.9);
      }
    }
  }

  function pitchQuat(angle: number): { x: number; y: number; z: number; w: number } {
    return { x: 0, y: 0, z: Math.sin(angle / 2), w: Math.cos(angle / 2) };
  }
}
