import {
  BufferGeometry, DoubleSide, Float32BufferAttribute, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, RingGeometry, Vector3,
} from 'three';
import { Config } from '../../core/Config';
import type { V3 } from '../../core/entities';
import type { Game } from '../../core/Game';
import { fixture } from '../../gfx/Atelier';
import { Runabout, Wake } from '../../gfx/Runabout';
import { BERTH, BOARD, HELM, YACHT } from '../../world/city/Moorings';
import type { LoopHandle } from '../audio/api';
import type { CoastPanel } from './CoastPanel';
import type { Journal } from './Journal';
import { deltaAngle, MARK_RADIUS, REGATTA_BONUS, REGATTA_TIME, Regatta, ROUTE } from './Regatta';
import './boating.css';

const water = Config.world.waterLevel;
const cameras = ['跟船', '驾驶座', '侧前'];
const landing = { ...BOARD, y: BOARD.y + .063 };
const routeKey = 'regatta:south';
const seconds = (ms: number) => (ms / 100).toFixed(2) + ' 秒';

export class Boating {
  private readonly wake = new Wake();
  private boat?: Runabout;
  private engine?: LoopHandle;
  private view = 0;
  private readonly course = new Group();
  private marks?: InstancedMesh;
  private readonly ring = new Mesh(new RingGeometry(MARK_RADIUS - .412, MARK_RADIUS, 80),
    new MeshBasicMaterial({ color: 0xfcdf78, side: DoubleSide, transparent: true, opacity: .82, depthWrite: false }));
  private readonly guide = new Mesh(new BufferGeometry(),
    new MeshBasicMaterial({ color: 0xffcf55, toneMapped: false, transparent: true, side: DoubleSide, depthWrite: false }));
  private readonly hud = document.createElement('section');
  private readonly dial = document.createElement('strong');
  private readonly cue = document.createElement('span');
  private readonly bearing = document.createElement('b');
  private readonly label = document.createElement('small');
  private readonly help = document.createElement('div');
  private race?: Regatta;
  get active(): boolean { return !!this.race; }
  get returnPoint() { return this.active ? landing : undefined; }
  get steer(): number { return this.race?.rudder ?? 0; }

  constructor(private readonly game: Game, private readonly panel: CoastPanel, private readonly book: Journal) {
    this.hud.id = 'boat-trip';
    this.hud.hidden = true;
    const bar = document.createElement('div');
    bar.append(this.bearing, this.cue, this.label, this.dial);
    this.hud.append(bar, this.help);
    document.body.append(this.hud);
  }

  init(): void {
    this.boat = new Runabout();
    this.park();
    this.wake.connect(this.game.world.dayNight.weather);
    this.game.worldRoot.add(this.course, this.wake.mesh);
    this.course.visible = false;
    this.course.add(this.ring, this.guide);
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.renderOrder = 4;
    // A double downward chevron remains legible when the water circle
    // itself is below the horizon or foreshortened in the helm view.
    const chevron: number[] = [];
    for (const y of [0, 1.71]) for (const side of [-1, 1]) {
      const d = side * 2.08;
      chevron.push(0,y,0, d,y+1.23,0, d,y+2.16,0, 0,y,0, d,y+2.16,0, 0,y+.93,0);
    }
    this.guide.geometry.setAttribute('position', new Float32BufferAttribute(chevron, 3));
    this.guide.renderOrder = 4;
    const buoy = fixture('ChannelMark');
    if (!buoy) return;
    const marks = this.marks = new InstancedMesh(buoy.geometry, buoy.material, 2 * ROUTE.length);
    for (const [i, target] of ROUTE.entries()) {
      const from = ROUTE[i - 1] ?? BERTH, to = ROUTE[i + 1] ?? target;
      const heading = Math.atan2(to.x - from.x, to.z - from.z);
      for (const side of [0,1]) {
        const u = side ? MARK_RADIUS : -MARK_RADIUS;
        marks.setMatrixAt(2 * i + side, new Matrix4().makeTranslation(
          target.x + Math.cos(heading) * u, water, target.z - Math.sin(heading) * u));
      }
    }
    this.course.add(marks);
  }

  private park(): void {
    const hull = this.boat?.root;
    if (!hull) return;
    this.game.worldRoot.add(hull);
    hull.position.set(BERTH.x + HELM.z, water + HELM.y, BERTH.z - HELM.x);
    hull.rotation.set(0, BERTH.heading, 0, 'YXZ');
    hull.visible = true;
  }

  idle(t: number): void {
    const hull = this.boat?.root;
    if (!hull || this.active) return;
    hull.position.y = water + HELM.y + .028 * Math.sin(t * 1.61);
    hull.rotation.z = .012 * Math.sin(t * 1.9);
    hull.rotation.x = .01 * Math.sin(t * 1.276);
  }

  offer(pos: V3, prompt: (label: string | null) => void, seat: (p: V3, a: number) => void): boolean {
    if (Math.abs(pos.y - BOARD.y) > .47 || this.game.player.entity.swimming) return false;
    const input = this.game.input;
    if ((pos.x - BOARD.x) ** 2 + (pos.z - BOARD.z) ** 2 < 2.46 ** 2) {
      prompt('南岸码头 · 驾驶快艇');
      if (input.wasPressed('KeyE')) {
        input.consume('KeyE');
        prompt(null);
        const record = this.book.regatta ? '个人最快 ' + seconds(this.book.regatta) : '从首次加速开始计时';
        const paid = this.book.rewards.get(routeKey) === this.game.time.day;
        this.panel.choose('南岸码头  /  银梭号', '自由航行可以绕岛一周。计时赛按顺序驶入九个金色浮标圈。\n'
          + record + '    ·    按 J 可以随时返航。',
          ['自由航行', '九标计时赛   ·   ' + REGATTA_TIME + ' 秒   ·   ' + (paid ? '今日奖金已领' : '首胜 $' + REGATTA_BONUS), '留在栈桥'],
          n => { if (n < 2) this.begin(n === 1); });
      }
      return true;
    }
    if (pos.x > YACHT.x - 3.72 && pos.x < YACHT.x + .105 && Math.abs(pos.z - YACHT.z) < 1.45) {
      prompt('游艇客席 · 坐下观海');
      if (input.wasPressed('KeyE')) {
        input.consume('KeyE');
        const s = pos.z < YACHT.z ? -1 : 1;
        const x = YACHT.x - 1.658 + .771 * Math.round(Math.max(-1, Math.min(1, (pos.x - YACHT.x + 1.658) / .771)));
        seat({ x, y: BOARD.y + .13, z: YACHT.z + 1.612 * s }, s < 0 ? 0 : Math.PI);
      }
      return true;
    }
    return false;
  }

  private begin(timed: boolean): void {
    const g = this.game, hero = g.player.entity;
    if (!this.boat || this.active || hero.sport || hero.mounted || !hero.isAlive || g.state.interior) return;
    this.race = new Regatta(timed);
    this.view = 0;
    hero.greeting = hero.dancing = 0;
    hero.aiming = false;
    hero.sport = 'drive';
    hero.moveSpeed01 = 0;
    g.input.pushBlocker('boating');
    this.course.visible = timed;
    hero.object3d.add(this.boat.root);
    this.boat.root.position.set(0, 0, 0);
    this.boat.root.rotation.set(0, 0, 0);
    this.hud.hidden = false;
    document.body.dataset.boat = 'active';
    this.engine = g.audio.loop('vehicle.engine.loop', { volume: .35 });
    g.audio.play('ui.select');
    this.draw();
    hero.teleport(hero.sportTarget, BERTH.heading);
    g.camera.snap();
  }

  update(dt: number): void {
    const run = this.race, g = this.game;
    if (!run) return;
    const input = g.input;
    if (!g.player.isAlive || g.player.isMounted || g.state.interior || g.camera.mode === 'cinematic') {
      this.close(false);
      return;
    }
    if (input.wasPressed('KeyJ') || input.wasPressed('Escape') || input.wasPressed('Backspace')) {
      input.consume('KeyJ');
      input.consume('Escape');
      this.close(true);
      return;
    }
    if (input.wasPressed('KeyC')) {
      input.consume('KeyC');
      this.view = (this.view + 1) % cameras.length;
    }
    const steer = Number(input.isDown('KeyA') || input.isDown('ArrowLeft')) - Number(input.isDown('KeyD') || input.isDown('ArrowRight'));
    const throttle = Number(input.isDown('KeyW') || input.isDown('ArrowUp')) - Number(input.isDown('KeyS') || input.isDown('ArrowDown'));
    const passed = run.passed;
    const hit = run.impact > 0;
    run.update(dt, throttle, steer, input.isDown('Space'));
    if (run.passed > passed) g.audio.play('ui.blip');
    else if (run.impact > 0 && !hit) g.audio.play('ui.back');
    if (this.engine) g.audio.engine(this.engine, Math.min(1, .11 + Math.abs(run.speed) / 24), Math.abs(throttle) * .66, Math.abs(run.speed));
    if (run.expired || run.finished) {
      const score = Math.round(run.elapsed * 100);
      const record = run.finished && (!this.book.regatta || score < this.book.regatta);
      const paid = run.finished && this.book.firstToday(routeKey, g.time.day);
      if (record) this.book.regatta = score;
      if (paid) g.economy?.add(REGATTA_BONUS, 'coast_regatta');
      this.close(true);
      const title = run.finished ? (record ? '新纪录' : '完成航线') + '    ' + seconds(score) : '时间到    ' + run.passed + ' / ' + ROUTE.length;
      this.panel.choose(title + (paid ? '   +$' + REGATTA_BONUS : ''),
        run.finished ? '最佳用时 ' + seconds(this.book.regatta) + '    ·    每个游戏日可领一次奖金。' : '大弯前松开油门，接近航标时开始转向。',
        ['再跑一次', '自由航行', '返回码头'], i => { if (i < 2) this.begin(i === 0); });
      return;
    }
    this.draw();
  }

  private draw(): void {
    const run = this.race!, time = this.game.time.elapsed, hero = this.game.player.entity;
    const s = Math.sin(run.heading), c = Math.cos(run.heading);
    const swell = .03 * Math.sin(time * 2.76 + run.distance * .166) + .017 * Math.sin(time * 1.83 + run.distance * .35);
    hero.sportTarget.set(run.x + c * HELM.x + s * HELM.z, water + HELM.y + swell, run.z - s * HELM.x + c * HELM.z);
    hero.heading = run.heading;
    hero.moveSpeed01 = Math.min(1, Math.abs(run.speed) / 22);
    const body = this.boat!.root;
    body.rotation.x = -.0028 * run.speed + swell * .271;
    body.rotation.z = -.113 * run.rudder * hero.moveSpeed01 + .014 * Math.sin(time * 1.9);
    this.wake.update(run.x, run.z, run.heading, run.speed, time, this.game.world.night01);
    const next = run.target;
    if (next) {
      this.ring.position.set(next.x, water + .094, next.z);
      const d = Math.hypot(next.x - run.x, next.z - run.z);
      this.guide.rotation.y = Math.atan2(run.x - next.x, run.z - next.z);
      this.guide.position.set(next.x, water + 1.55 + .314 * Math.sin(time * 3.2), next.z);
      this.guide.scale.setScalar(Math.max(.57, d * .018));
      this.guide.material.opacity = Math.min(.97, (d - MARK_RADIUS) / 10);
    }
    const aim = next ?? BERTH;
    const dx = aim.x - run.x, dz = aim.z - run.z;
    const turn = deltaAngle(Math.atan2(dx, dz) - run.heading);
    const distance = Math.round(Math.hypot(dx, dz));
    this.bearing.textContent = !next && distance < 8 ? '⚓' : '↑';
    this.bearing.style.transform = 'rotate(' + (!next && distance < 8 ? 0 : -turn) + 'rad)';
    this.cue.textContent = (next ? '航标 ' + (run.passed + 1) + ' / ' + ROUTE.length : '南岸码头') + '    ' + distance + ' m';
    this.label.textContent = next ? run.started ? '余时 ' + Math.max(0, REGATTA_TIME - run.elapsed).toFixed(1) + ' s' : 'W 起航计时'
      : '航程 ' + (run.distance / 1000).toFixed(2) + ' km';
    this.dial.textContent = Math.round(run.speed * 3.6) + ' km/h';
    this.help.textContent = run.impact > 0 ? '前方浅滩或障碍    ·    倒船后转向'
      : 'W 加速    S 倒车    A / D 转舵    空格刹车    C ' + cameras[this.view] + '    J 返航';
  }

  frame(pos: Vector3, look: Vector3): number {
    const run = this.race!, eye = this.game.player.entity.object3d;
    const origin = eye.position;
    const s = Math.sin(eye.rotation.y), c = Math.cos(eye.rotation.y);
    const place = (v: Vector3, u: number, y: number, f: number) =>
      v.set(origin.x + u * c + f * s, origin.y + y, origin.z - u * s + f * c);
    if (this.view === 1) {
      place(pos, 0, 1.126, .111);
      place(look, 0, -.176, 8.1);
      return 79;
    }
    if (this.view === 2) {
      place(pos, 4.32, 2.008, 6.91);
      place(look, -.27, .357, .18);
      return 43;
    }
    const shift = Math.abs(run.speed) * .057;
    place(pos, -HELM.x, 3.68 + shift * .6, -9.39 - shift);
    place(look, -HELM.x, .468, 3.94);
    return 53 + shift * 6;
  }

  close(returnToShore = false): void {
    if (!this.race) return;
    const g = this.game;
    this.race = undefined;
    this.park();
    this.wake.clear();
    if (this.engine) g.audio.stop(this.engine);
    this.engine = undefined;
    this.hud.hidden = true;
    this.course.visible = false;
    delete document.body.dataset.boat;
    g.input.popBlocker('boating');
    if (g.systems.has('player')) {
      const hero = g.player.entity;
      hero.sport = null;
      hero.moveSpeed01 = 0;
      if (returnToShore && hero.isAlive && !hero.mounted && !g.state.interior) hero.teleport(landing, landing.heading);
    }
    if (g.systems.has('camera')) {
      if (returnToShore) g.camera.setOrbit(-Math.PI / 2, .154);
      g.camera.snap();
    }
  }

  dispose(): void {
    this.close();
    this.boat?.dispose();
    this.wake.dispose();
    this.course.removeFromParent();
    this.marks?.dispose();
    this.ring.geometry.dispose();
    this.ring.material.dispose();
    this.guide.geometry.dispose();
    this.guide.material.dispose();
    this.hud.remove();
  }
}
