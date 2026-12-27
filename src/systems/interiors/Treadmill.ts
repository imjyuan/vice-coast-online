import { Vector3 } from 'three';
import type { Game } from '../../core/Game';
import type { Spot } from '../../world/interiors/AddressInterior';
import { ROOM_X } from '../../world/interiors/RoomArt';
import type { CoastPanel } from './CoastPanel';
import type { Journal } from './Journal';
import { Intervals } from './Intervals';
import './treadmill.css';

const { min, max, duration, goals, tolerance } = Intervals;
const percent = (v: number) => (v - min) * 100 / (max - min) + '%';

/** A real moving character on the aisle belt. Keep the pre-run location
 * for dismounting so the player's capsule never gets stuck in the rail. */
export class Treadmill {
  private readonly widget = document.createElement('aside');
  private readonly start = new Vector3();
  private readonly stage = document.createElement('strong');
  private readonly target = document.createElement('span');
  private readonly speed = document.createElement('b');
  private readonly zone = document.createElement('i');
  private readonly needle = document.createElement('em');
  private readonly progress = document.createElement('progress');
  private readonly score = document.createElement('small');
  private angle = 0;
  private room = '';
  run?: Intervals;
  get active(): boolean { return !!this.run; }

  constructor(private readonly game: Game, private readonly panel: CoastPanel, private readonly journal: Journal) {
    const meter = document.createElement('div'), help = document.createElement('p');
    meter.append(this.zone, this.needle);
    this.widget.id = 'pace-track';
    this.widget.hidden = true;
    this.progress.max = goals.length * duration;
    this.progress.setAttribute('aria-label', '训练时间');
    this.zone.style.width = 2 * tolerance * 100 / (max - min) + '%';
    help.textContent = 'W 加速   ·   S 减速   ·   松开保持   ·   J 离开';
    this.widget.append(this.progress, this.stage, this.target, this.speed, meter, this.score, help);
    document.body.append(this.widget);
  }

  offer(s: Spot): void {
    this.panel.choose('海风跑团  ·  变速跑', '跟上五段目标速度。白线停在绿区内越久，分数越高。\n达到 60 分即可获得护甲，每间健身房每日首胜另有奖金。',
      ['开始训练', '稍后再来'], choice => { if (!choice) this.begin(s); });
  }

  private begin(s: Spot): void {
    const g = this.game, hero = g.player.entity, origin = g.interiors?.framework.origin;
    if (!origin || !g.state.interior || !hero.isAlive || hero.mounted || this.active) return;
    this.room = g.state.interior;
    this.start.copy(hero.position);
    this.angle = hero.heading;
    this.run = new Intervals();
    hero.greeting = hero.dancing = 0;
    hero.aiming = false;
    hero.sport = 'walk';
    hero.sportTarget.set(origin.x + ROOM_X + s.ax, origin.y + .27, origin.z + s.az);
    hero.teleport(hero.sportTarget, s.index);
    g.input.pushBlocker('pace-track');
    g.camera.snap();
    this.widget.hidden = false;
    document.body.dataset.running = 'treadmill';
    this.draw(this.run);
  }

  update(dt: number): void {
    const g = this.game, m = this.run;
    if (!m) return;
    if (!g.player.isAlive || g.player.isMounted || g.state.interior !== this.room || g.camera.mode === 'cinematic') {
      this.close();
      return;
    }
    const k = g.input;
    if (k.wasPressed('KeyJ') || k.wasPressed('Escape') || k.wasPressed('Backspace')) {
      k.consume('Escape');
      k.consume('KeyJ');
      this.close();
      return;
    }
    const prev = m.stage;
    m.step(dt, Number(k.isDown('KeyW') || k.isDown('ArrowUp')) - Number(k.isDown('KeyS') || k.isDown('ArrowDown')));
    if (prev !== m.stage) g.audio.play('ui.blip');
    const hero = g.player.entity;
    hero.sport = m.speed > 7.3 ? 'run' : 'walk';
    hero.moveSpeed01 = m.speed / (3.6 * 7);
    if (!m.done) { this.draw(m); return; }
    this.close();
    this.journal.tempo = Math.max(this.journal.tempo, m.score);
    const first = m.passed && this.journal.firstToday('pace:' + this.room, g.time.day);
    if (first) g.economy?.add(95, 'coast_pace');
    if (m.passed) g.player.addArmor(25);
    this.panel.note(m.passed ? '达成配速目标' : '调整呼吸，再来一次', '本次 ' + m.score + ' 分     ·     跑过 ' +
      m.distance.toFixed(1) + ' 米     ·     个人纪录 ' + this.journal.tempo + ' 分\n' +
      (m.passed ? '获得 25 点护甲' + (first ? '和 $95 奖金' : '，今日奖金已领取') : '下一段即将开始时留意目标速度，进入绿区就可以松手。'));
  }

  private draw(m: Intervals): void {
    this.stage.textContent = '变速跑   ' + (m.stage + 1) + '/' + goals.length;
    this.target.textContent = '目标  ' + m.goal + ' km/h';
    this.speed.textContent = m.speed.toFixed(1) + ' km/h';
    this.speed.style.color = m.onTarget ? '#84efc2' : '#ffc577';
    this.needle.style.left = percent(m.speed);
    this.zone.style.left = percent(m.goal - tolerance);
    this.progress.value = m.elapsed;
    this.score.textContent = m.score + ' 分    /    ' + Math.floor(m.distance) + ' 米     ·     ' +
      (duration - m.inStep).toFixed(1) + ' 秒后' + (m.stage === goals.length - 1 ? '结束' : '切换至 ' + goals[m.stage + 1] + ' km/h');
  }

  frame(pos: Vector3, look: Vector3): number {
    const player = this.game.player.entity;
    const p = player.sportTarget, s = Math.sin(player.heading);
    pos.set(p.x + s * .745, p.y + 1.396, p.z + 3.019);
    look.set(p.x, p.y + .532, p.z);
    return 53 + 12 * Math.max(0, 1.15 - this.game.viewCamera.aspect);
  }

  close(): void {
    if (!this.active) return;
    const g = this.game;
    this.run = undefined;
    this.widget.hidden = true;
    delete document.body.dataset.running;
    g.input.popBlocker('pace-track');
    if (g.systems.has('player')) {
      const hero = g.player.entity;
      hero.sport = null;
      hero.moveSpeed01 = 0;
      if (hero.isAlive && !hero.mounted && g.state.interior === this.room) hero.teleport(this.start, this.angle);
    }
    if (g.systems.has('camera')) g.camera.snap();
  }

  dispose() {
    this.close();
    this.widget.remove();
  }
}
