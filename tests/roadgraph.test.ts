import { describe, expect, it } from 'vitest';
import { Config } from '../src/core/Config';
import { Random } from '../src/core/Random';
import { LANDMARKS } from '../src/data/landmarks';
import { SidewalkNav } from '../src/systems/peds/brains/SidewalkNav';
import { buildRoadGraph } from '../src/world/RoadGraphBuilder';
import { roadHalfWidth, ROAD_LINES, type RoadLineDef } from '../src/world/roadNetwork';

describe('RoadGraph builder on a small grid', () => {
  const lines: RoadLineDef[] = [
    { axis: 'x', at: 0, from: 0, to: 200, kind: 'street' },
    { axis: 'x', at: 100, from: 0, to: 200, kind: 'avenue' },
    { axis: 'z', at: 0, from: 0, to: 100, kind: 'street' },
    { axis: 'z', at: 100, from: 0, to: 100, kind: 'street' },
    { axis: 'z', at: 200, from: 0, to: 100, kind: 'street' },
  ];
  const graph = buildRoadGraph(lines);

  it('creates a node at every intersection and edges between consecutive ones', () => {
    expect(graph.nodes.length).toBe(6);
    expect(graph.edges.length).toBe(7);
    const corner = graph.nodes.find((n) => n.position.x === 0 && n.position.z === 0);
    expect(corner?.edges.length).toBe(2);
    const t = graph.nodes.find((n) => n.position.x === 100 && n.position.z === 0);
    expect(t?.edges.length).toBe(3);
    expect(t?.hasLight).toBe(true);
    expect(corner?.hasLight).toBe(false);
  });

  it('varies walking routes and never cuts diagonally across a junction, even in flight', () => {
    // Use a four-way junction. A T-junction's outside curb can have a
    // single legal crossing, even when the route selection is unbiased.
    const streets = buildRoadGraph(ROAD_LINES);
    const avenue = streets.edges.find(e => e.kind === 'avenue' && streets.nodes[e.b].edges.length === 4)!;
    const sw = streets.sidewalks[avenue.sidewalks[0]];
    const origin = sw.points[1];
    const routes = new Set<number>();
    const rng = new Random(530);
    for (let i = 0; i < 100; i++) {
      const nav = new SidewalkNav();
      nav.sidewalk = sw;
      nav.end = 1;
      nav.advance(streets, rng, i % 2 ? null : sw.points[0]);
      const end = nav.sidewalk.points[1 - nav.end];
      expect(Math.min(Math.abs(end.x - origin.x), Math.abs(end.z - origin.z))).toBeLessThanOrEqual(3);
      if (i % 2) routes.add(nav.sidewalk.id);
    }
    expect(routes.size).toBeGreaterThan(1);
  });

  it('derives right-hand lanes and sidewalks', () => {
    const avenue = graph.edges.find((e) => e.kind === 'avenue');
    expect(avenue).toBeDefined();
    expect(avenue?.lanes.length).toBe(4);
    expect(avenue?.sidewalks.length).toBe(2);
    const street = graph.edges.find((e) => e.kind === 'street');
    expect(street?.lanes.length).toBe(2);
    // Lane 0 traveling a→b lies on the right of the direction of travel.
    const lane = graph.lanes[street!.lanes[0]];
    const mid = lane.points[0].clone().add(lane.points[1]).multiplyScalar(0.5);
    const a = graph.nodes[street!.a].position;
    const rel = mid.clone().sub(a);
    expect(rel.dot(street!.right)).toBeGreaterThan(0);
  });

  it('finds shortest paths with A*', () => {
    const from = graph.nodes.find((n) => n.position.x === 0 && n.position.z === 0)!.id;
    const to = graph.nodes.find((n) => n.position.x === 200 && n.position.z === 100)!.id;
    const path = graph.astar(from, to);
    expect(path).not.toBeNull();
    expect(path![0]).toBe(from);
    expect(path![path!.length - 1]).toBe(to);
    let length = 0;
    for (let i = 0; i + 1 < path!.length; i++) length += graph.edgeBetween(path![i], path![i + 1])!.length;
    expect(length).toBeCloseTo(300, 5);
  });

  it('answers nearest queries', () => {
    const lane = graph.nearestLanePoint({ x: 50, y: 0, z: 2 });
    expect(lane).not.toBeNull();
    expect(Math.abs(lane!.point.z)).toBeLessThan(4);
    const sidewalk = graph.nearestSidewalkPoint({ x: 50, y: 0, z: 9 });
    expect(sidewalk).not.toBeNull();
    expect(sidewalk!.point.z).toBeCloseTo(8, 5);
    const rng = new Random(7);
    const random = graph.randomLanePointNear({ x: 100, y: 0, z: 50 }, 10, 80, rng);
    expect(random).not.toBeNull();
    const d = Math.hypot(random!.point.x - 100, random!.point.z - 50);
    expect(d).toBeGreaterThanOrEqual(10);
    expect(d).toBeLessThanOrEqual(80);
  });
});

describe('Vice City road network', () => {
  const graph = buildRoadGraph(ROAD_LINES);

  it('is one connected component with lights at intersections', () => {
    expect(graph.nodes.length).toBeGreaterThan(25);
    expect(graph.isConnected()).toBe(true);
    expect(graph.nodes.filter((n) => n.hasLight).length).toBeGreaterThan(15);
  });

  it('routes between 50 random node pairs', () => {
    const rng = new Random(42);
    for (let i = 0; i < 50; i++) {
      const a = rng.int(0, graph.nodes.length - 1);
      const b = rng.int(0, graph.nodes.length - 1);
      const path = graph.astar(a, b);
      expect(path).not.toBeNull();
      expect(path![0]).toBe(a);
      expect(path![path!.length - 1]).toBe(b);
    }
  });

  it('has flat island nodes at Bay Road', () => {
    const island = graph.nodes.find((n) => n.position.x === 560 && n.position.z === 0);
    expect(island?.position.y).toBe(0);
  });

  it('keeps each landmark off both sidewalks and its entrance near the actual curb corner', () => {
    const sw = Config.world.sidewalkWidth;
    for (const l of LANDMARKS) {
      const node = graph.nearestNode(l.door).position;
      const ns = ROAD_LINES.find((line) => line.axis === 'z' && line.at === node.x)!;
      const ew = ROAD_LINES.find((line) => line.axis === 'x' && line.at === node.z)!;
      const hx = roadHalfWidth(ns.kind), hz = roadHalfWidth(ew.kind);
      expect(Math.abs(l.position.x - node.x) - l.footprint.w / 2, l.id).toBeCloseTo(hx + sw);
      expect(Math.abs(l.position.z - node.z) - l.footprint.d / 2, l.id).toBeCloseTo(hz + sw);
      // Check setback from the curb, not from the centre of a four-lane avenue.
      const x = Math.abs(l.door.x - node.x) - hx;
      const z = Math.abs(l.door.z - node.z) - hz;
      expect(Math.min(x, z), l.id).toBeGreaterThan(0);
      expect(Math.min(x, z), l.id).toBeLessThan(sw);
      expect(Math.hypot(x, z), l.id).toBeLessThanOrEqual(6.5);
      if (ns.kind === 'street' && ew.kind === 'street') {
        expect(Math.hypot(x + hx, z + hz), l.id).toBeLessThanOrEqual(15);
      }
    }
  });

  it('generates parking spots and crosswalks', () => {
    expect(graph.parkingSpots.length).toBeGreaterThan(500);
    expect(graph.crosswalks.length).toBeGreaterThan(80);
    for (const spot of graph.parkingSpots.slice(0, 50)) {
      const edge = graph.edges[spot.edgeId];
      expect(edge.kind === 'street' || edge.kind === 'avenue').toBe(true);
    }
  });
});
