import { Vector3 } from 'three';
import type { Game } from '../../core/Game';
import type { Spot } from '../../world/interiors/AddressInterior';
import { ROOM_X } from '../../world/interiors/RoomArt';
import type { CoastPanel } from './CoastPanel';
import type { Journal } from './Journal';
import { Skillet } from './Skillet';
import './kitchen.css';

/** The camera sits inside the counter edge and follows the flip, without
 * moving the player's collision capsule or their saved street position. */
export class Kitchen {
  private readonly widget = document.createElement('aside');
  private readonly burner = new Vector3();
  private readonly name = document.createElement('b');
  private readonly heat = document.createElement('span');
  private readonly pointer = document.createElement('i');
  private room = '';
  run?: Skillet;
  get active() { return !!this.run; }

  constructor(private game: Game, private panel: CoastPanel, private book: Journal) {
    this.widget.hidden = true;
    this.widget.id = 'coast-breakfast';
    const meter = document.createElement('div'), stripe = document.createElement('em');
    stripe.style.left = (Skillet.target - Skillet.band) * 100 + '%';
    stripe.style.width = Skillet.band * 200 + '%';
    meter.append(stripe, this.pointer);
    const help = document.createElement('small');
    help.textContent = '空格 加大火力　·　E 翻面 / 起锅　·　J 离开';
    this.widget.append(this.name, this.heat, meter, help);
    document.body.append(this.widget);
  }

  offer(s: Spot): void {
    this.panel.choose('莓果松饼  ·  双面煎烤',
      '白线进入绿区时按 E 翻面，再按一次起锅。第二面熟得更快。\n60 分即可恢复生命和体力，每天第一份合格早餐另得 $65。',
      ['热锅，倒入面糊', '先收起锅铲'], i => { if (i === 0) this.start(s); });
  }

  private start(s: Spot): void {
    const g = this.game;
    const origin = g.interiors?.framework.origin;
    if (this.active || !origin || !g.state.interior || !g.player.isAlive || !g.interiors?.life.visit?.home) return;
    this.room = g.state.interior;
    this.burner.set(origin.x + ROOM_X + s.ax, origin.y + 1.104, origin.z + s.az);
    this.run = new Skillet();
    g.input.pushBlocker('apartment-kitchen');
    g.camera.snap();
    this.widget.hidden = false;
    this.draw(this.run);
  }

  update(dt: number) {
    const g = this.game, key = g.input, m = this.run;
    if (!m) return;
    if (!g.player.isAlive || g.player.isMounted || g.state.interior !== this.room || g.camera.mode === 'cinematic' ||
      key.wasPressed('KeyJ') || key.wasPressed('Escape') || key.wasPressed('Backspace')) {
      key.consume('Escape');
      key.consume('KeyJ');
      this.close();
      return;
    }
    const flip = key.wasPressed('KeyE');
    if (flip) key.consume('KeyE');
    const wasFlying = m.flying;
    m.step(dt, key.isDown('Space'), flip);
    if (wasFlying !== m.flying) g.audio.play(m.flying ? 'ui.blip' : 'ui.select');
    if (!m.done) { this.draw(m); return; }
    this.close();
    this.book.brunch = Math.max(this.book.brunch, m.score);
    const daily = m.passed && this.book.firstToday('breakfast', g.time.day);
    if (m.passed) {
      g.player.heal(60);
      g.player.entity.stamina = 1;
      if (daily) g.economy?.add(65, 'coast_breakfast');
    }
    this.panel.note(m.passed ? '莓果松饼上桌了' : m.burnt ? '煎过头了' : '离金黄还差一点',
      '本次 ' + m.score + ' 分   ·   个人纪录 ' + this.book.brunch + ' 分\n' +
      (m.passed ? '恢复 60 点生命和全部体力' + (daily ? '，另获 $65。' : '。今日奖金已领取。') :
        '等白线靠近绿区中间再按 E。松开空格可以放慢火候。'));
  }

  private draw(m: Skillet) {
    this.name.textContent = m.side === 2 ? '起锅' : m.flying ? '翻面中' : '莓果松饼   ' + (m.side + 1) + ' / 2';
    this.heat.textContent = m.burnt ? '烤焦' : m.flying || m.side === 2 ? m.score + ' 分'
      : m.inZone ? m.side ? 'E  起锅' : 'E  翻面' : m.heat > Skillet.target ? '火太大' : '加热中';
    this.heat.style.color = m.inZone ? '#80ffd1' : '#ffd089';
    this.pointer.style.left = m.heat * 100 + '%';
  }

  frame(pos: Vector3, look: Vector3): number {
    const p = this.burner;
    pos.set(p.x - .524, p.y + .882, p.z + .773);
    look.set(p.x, p.y + .124 + (this.run?.cakeY ?? 0) * .364, p.z - .011);
    return 45 + 12 * Math.max(0, 1.15 - this.game.viewCamera.aspect);
  }

  close() {
    if (!this.run) return;
    this.run = undefined;
    this.widget.hidden = true;
    this.game.input.popBlocker('apartment-kitchen');
    if (this.game.systems.has('camera')) this.game.camera.snap();
  }

  dispose() {
    this.close();
    this.widget.remove();
  }
}
