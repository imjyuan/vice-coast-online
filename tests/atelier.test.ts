import { readFileSync } from 'node:fs';
import { MeshoptDecoder } from 'meshoptimizer';
import { Mesh } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { expect, it } from 'vitest';
import { detailLevel, loadDetailLevels } from '../src/gfx/DetailLevels';
import { VEHICLES } from '../src/data/vehicles';
import { BODY_PARTS } from '../src/gfx/MotorWorks';

it('loads the compressed Blender library including interactive props and all vehicle layers', async () => {
  const raw = readFileSync('public/models/atelier/coast-kit.glb');
  const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(Uint8Array.from(raw).buffer, '');
  await loadDetailLevels(gltf);
  const models = new Set<string>();
  const reduced = new Set<string>();
  gltf.scene.traverse(m => {
    if (!(m instanceof Mesh)) return;
    expect(models.has(m.name), m.name).toBe(false);
    models.add(m.name);
    const geo = m.geometry;
    geo.computeBoundingSphere();
    expect(geo.boundingSphere?.radius, m.name).toBeGreaterThan(.01);
    const n = geo.getAttribute('position').count;
    const far = detailLevel(geo, 1);
    if (far !== geo) {
      reduced.add(m.name);
      expect(far.index!.count).toBeGreaterThan(0);
      expect(far.index!.count).toBeLessThan(geo.index.count);
      expect(far.index!.array.every(i => i < n)).toBe(true);
      expect(far.getAttribute('color')).toBe(geo.getAttribute('color'));
    }
    for (const k of ['normal','color']) expect(geo.getAttribute(k)?.count, m.name + '/' + k).toBe(n);
  });
  expect(models.size).toBeGreaterThanOrEqual(249);
  expect(reduced.has('RoadWheel')).toBe(true);
  expect(reduced.size).toBe(Object.keys(VEHICLES).length * 2 + 1);
  for (const shop of ['Hotel', 'Apartment', 'Post', 'Florist', 'Books', 'Cafe', 'Gym', 'Arcade', 'Surf', 'Gallery', 'Fashion', 'Office', 'Records']) {
    expect(models.has('Blade' + shop), shop).toBe(true);
  }
  for (const name of ['PalmGalley', 'CopperPan', 'GriddleCake', 'BerryStack', 'SoakingTub', 'BathRack', 'DayRoom0',
    'DayRoom1', 'DayRoom2', 'TeaTable0', 'TeaTable1', 'TeaTable2', 'Porcelain', 'Laundry', 'Vanity', 'BukRail',
    'PocketDoor', 'CabinetRadio', 'ShopDoor', 'CasaMarina', 'RescueBay', 'TrustVault', 'CashPoint', 'Espresso', 'Longboard0',
    'Longboard1', 'Longboard2', 'RoadWheel', 'Gramophone', 'WheelLanding', 'ShellSofa', 'Mailbox', 'Binoculars',
    'ScaleCity', 'Treadmill', 'ChartLid', 'VelvetCase', 'ReadingTable', 'SandCourt', 'VolleyBall', 'TideFountain',
    'DisplayCeramic', 'CanopyWindow', 'Jacaranda', 'GardenArbour', 'WeightBench', 'LibraryLadder', 'DrawingDesk',
    'GullRoost','GullHead','GullFlight','GullWingL','GullWingR','GullTipL','GullTipR',
    'BeaconReef', 'BeaconPier', 'BeaconTower', 'BeaconStair', 'BeaconLantern', 'BeaconLens',
    'BeaconGlass', 'BeaconLights', 'BeaconFar', 'BrassLift', 'ClubTable', 'MapleCue', 'BreakLight', 'CueRack', 'LagoonTank', 'Clownfish', 'BlueTang',
    'Lemonfin', 'ReelProjector', 'TheatrePair', 'Alize', 'AlizeStripe', 'AlizeBeacon', 'AlizeDistant', 'AlizeDistantStripe',
    'SunYacht', 'YachtGlass', 'YachtLights', 'SailingClub', 'ScoreDigit0', 'ScoreDigit1', 'ScoreDigit2', 'ScoreDigit3', 'ChannelMark', 'Runabout', 'LaunchGlass', 'MooringPost']) {
    expect(models.has(name), name).toBe(true);
  }
  for (const id of Object.keys(VEHICLES)) {
    for (const part of BODY_PARTS) {
      const name = id[0].toUpperCase() + id.slice(1) + part;
      expect(models.has(name), name).toBe(true);
      if (part !== 'Glass') expect(reduced.has(name), name).toBe(true);
    }
  }
});
