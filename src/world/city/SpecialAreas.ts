import { Group, Mesh, PointLight } from 'three';
import { Config } from '../../core/Config';
import type { Random } from '../../core/Random';
import { DISTRICT_BY_ID } from '../../data/districts';
import type { BuildContext, BuildingRecord, Lot } from '../../gfx/BuildingBuilder';
import type { CityMaterials } from '../../gfx/Materials';
import { Groups, type Physics } from '../../physics/Physics';
import type { Props } from '../Props';
import type { RoadGraph } from '../RoadGraph';
import { plantGarden } from './TideGardens';
import { buildBeachPier } from './BeachPier';
import { buildCoastalHotel } from '../../gfx/CoastalHotel';
import { beachGeometry } from './BeachResort';
import { BEACH_X } from './Ground';
import { BEACON } from './BeaconSite';
import type { ChunkBatches } from './ChunkBatches';
import type { StaticEntities } from './StaticEntities';

import { RESCUE_STATIONS } from '../Places';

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
 * Vice Beach, its boardwalk and pier, the villa plaza and bayfront hotels,
 * plus street furniture along every sidewalk.
 */
export function buildSpecialAreas(opts: SpecialAreaOptions): { meshes: Mesh[]; records: BuildingRecord[] } {
  const { batches, physics, entities, props, rng, materials, parent, graph } = opts;
  const ctx: BuildContext = { batches, physics, entities };
  const meshes: Mesh[] = [];
  const records: BuildingRecord[] = [];

  beach();
  villaPlaza();
  plantGarden(opts);
  bayfront();
  streetFurniture();
  return { meshes, records };

  function beach(): void {
    // Sand strip east of the boardwalk down to the water line.
    const sand = new Mesh(beachGeometry(BEACH_X), materials.sand);
    sand.position.set((BEACH_X + W.island.x1) / 2, 0, 0);
    sand.receiveShadow = true;
    sand.name = 'beachSand';
    sand.matrixAutoUpdate = false;
    sand.updateMatrix();
    parent.add(sand);
    meshes.push(sand);

    // Boardwalk: low coastal planks between Ocean Drive's sidewalk and the sand (vehicles can cross freely onto the beach).
    for (let z = W.island.z0 + 10; z < W.island.z1 - 10; z += 40) {
      const len = Math.min(40, W.island.z1 - 10 - z);
      batches.layer(874, z + len / 2, 'planks').addBox(874, 0.06, z + len / 2, 8, 0.12, len, 0xefdbb9, { uvScale: 3 });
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
    for (const z of RESCUE_STATIONS) {
      props.add('lifeguard', 915, 0, z, Math.PI / 2);
      props.add('scope', 916.1, 0, z - 3.764, Math.PI / 2);
    }
    const umbrellaColors = [0xffffff, 0xffeedb, 0xffdfdc, 0xd5fbff];
    // Staggered pairs with space around the pier, the lifeguard stairs, spawn
    // and the beach race checkpoint. The loungers face the ocean (+X).
    for (let i = 0; i < 90; i++) {
      const bay = Math.floor(i / 2) - 22;
      const isOuter = i % 2 === 0;
      const center = bay === 1 ? 15 : bay === 2 ? 22 : (bay - 0.5) * 18;
      const scatter = Math.abs(center) > 35 ? 5.8 : 1.24;
      const offsetZ = center + rng.range(-scatter, scatter);
      // Keep the full width of the boardwalk approach free, without moving
      // the other beach furniture or advancing the shared city RNG.
      const z = isOuter && Math.abs(offsetZ - BEACON.z) < 7
        ? BEACON.z + (offsetZ < BEACON.z ? -7 : 7) : offsetZ;
      const x = isOuter ? rng.range(921, 928) : rng.range(895, 900);
      const clearZ = z >= -253 && z <= -229 ? (z < -241 ? -254 : -227) : z;
      props.add('umbrella', x, 0, clearZ, Math.PI / 2 + rng.range(-0.44, 0.44), rng.range(0.93, 1.18), rng.pick(umbrellaColors));
    }
    buildBeachPier(ctx, rng, W.seabedDepth);

    // Crosswalk stripes across Ocean Drive (x = 860) connecting the Villa Plaza to the boardwalk.
    const crossBatch = batches.layer(860, 50, 'flat');
    for (const cz of [14, 50, 86]) {
      for (let sx = -4; sx <= 4; sx += 1.6) {
        crossBatch.addBox(860 + sx, 0.03, cz, 0.7, 0.02, 3.2, 0xf2f0e8);
      }
    }

    // Lights down the outer edge of the promenade.
    for (let bz = W.island.z0 + 30; bz <= W.island.z1 - 30; bz += 24) {
      batches.layer(878, bz, 'flat').addBox(877.8, 0.55, bz, 0.18, 0.95, 0.18, 0x303642);
      batches.layer(878, bz, 'neon').addBox(877.8, 1.1, bz, 0.24, 0.22, 0.24, 0xffd796);
    }

    // Keep the crosswalk exits open.
    for (let bz = -180; bz <= 220; bz += 32) {
      if ([14, 50, 86].some((crossing) => Math.abs(crossing - bz) < 4)) continue;
      props.add('planter', 869.61, .125, bz, Math.PI / 2);
    }
    // Keep all of this decorative scatter off the game RNG so parked vehicles stay put.
    const cabanas = [-128, -61, 20, 42, 83, 161];
    cabanas.forEach((z) => {
      props.add('cabana', 890, 0, z, Math.PI / 2);
      props.add('dune', 887.1, 0, z - 1.84, .615, 1.11);
      props.add('dune', 888.72, 0, z + 2.68, -.332);
      props.add('palm', 886.4, 0, z + 3.2, rng.range(0, 6.28), rng.range(0.95, 1.25));
    });

    for (let i = -25; i <= 25; i++) {
      const z = 8 + i * 15.67;
      if ([0, 14, 50, 86].some(exit => Math.abs(z - exit) < 4)) continue;
      props.add('dune', 879.63, .003, z, Math.PI / 2, 1.37);
      props.add('dune', 880.47, .005, z + .68, 1.04, .923);
      if (i % 3 === 0) props.add('promenadeLamp', 877.376, .12, z, Math.PI / 2);
      if (i % 5 === 2) props.add('mail', 870.86, .12, z + 1.734, Math.PI / 2);
    }
    for (const z of [-280, -122, -39, 31, 108, 307]) props.add('scope', 877.34, .12, z, Math.PI / 2);
  }

  function villaPlaza(): void {
    // Reserved Ocean Drive block (x: 760..860, z: 0..100) — coastal plaza + enterable 2-story Villa.
    // The shared lot slab already supplies the plaza paving.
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

    for (const [x, y, z, rotY] of [[3.385, .05, 3.333, -.876], [3.375, .05, 5.533, -2.078],
      [4.385, 4.05, 2.633, -.876], [4.375, 4.05, 4.833, -2.078], [11.481, 4.05, -5.534, Math.PI / 2],
      [11.481, 4.05, 5.534, Math.PI / 2]]) {
      physics.addStaticCuboid({ x: vx + x, y: vy + y + .44, z: vz + z }, { x: .447, y: .44, z: .452 }, { entity: entities.wood, rotationY: rotY });
    }
    for (const y of [.05, 4.05]) {
      const x = y < 1 ? 1 : 2, z = (y < 1 ? 5.7 : 5) - 1.366;
      boxCol(vx + x - .69, vx + x + .69, vy + y, vy + y + .485, vz + z - .35, vz + z + .35, entities.wood);
    }
    boxCol(vx - 6.795, vx - 4.051, vy + 4.05, vy + 4.81, vz - 3.121, vz - .521, entities.wood);
    boxCol(vx - 9.418, vx - 8.421, vy + 4.05, vy + 6.041, vz - .841, vz + 1.211, entities.wood);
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
        if (z === 0 || z === -100) {
          // Preserve the existing foundations and addresses of the four bay hotels.
          const lot: BuildingRecord = { x: 528.8, z: (a + b) / 2, w: 24, d: 16, h: 28.4, style: 'artDeco', facing: 'E' };
          buildCoastalHotel(ctx, lot, true);
          physics.addStaticCuboid({ x: lot.x, y: LOT_Y + lot.h / 2, z: lot.z }, { x: lot.w / 2, y: lot.h / 2, z: lot.d / 2 }, { entity: entities.building });
          records.push(lot);
        } else {
          // Keep the original west-block setbacks and seeded positions so
          // old hotel keys, routes and saves still point at the same addresses.
          const inset = rng.range(.8,2);
          const stories = rng.int(d.floors[0], d.floors[1]);
          for (let i = 0; i < 6; i++) rng.next(); // previous stucco/trim/glass and UV variation
          const crown = rng.chance(.55);
          if (crown) rng.next();
          rng.next();
          const hotel: BuildingRecord = {
            x: (lot.x0 + inset + lot.x1 - .4) / 2, z: (a + b) / 2,
            w: lot.x1 - .4 - lot.x0 - inset, d: b - a - 2 * inset,
            h: (stories + (crown ? 4 : 0)) * W.floorHeight, style:'artDeco', facing:'E',
          };
          buildCoastalHotel(ctx, hotel, true);
          physics.addStaticCuboid({x:hotel.x, y:LOT_Y + hotel.h/2, z:hotel.z},
            {x:hotel.w/2, y:hotel.h/2, z:hotel.d/2}, {entity:entities.building});
          records.push(hotel);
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
}
