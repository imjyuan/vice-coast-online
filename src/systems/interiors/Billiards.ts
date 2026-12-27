import { MathUtils, Vector3 } from 'three';
import type { Game } from '../../core/Game';
import type { Spot } from '../../world/interiors/AddressInterior';
import { ROOM_X } from '../../world/interiors/RoomArt';
import type { CoastPanel } from './CoastPanel';
import type { Journal } from './Journal';
import { Pool, SHOTS, TABLE } from './Pool';
import './billiards.css';

export class Billiards {
  private readonly widget = document.createElement('aside');
  private readonly score = document.createElement('b');
  private readonly state = document.createElement('span');
  private readonly meter = document.createElement('i');
  private readonly center = new Vector3();
  private lastHit = 0;
  private room = '';
  run?: Pool;

  constructor(private game:Game, private panel:CoastPanel, private book:Journal) {
    this.widget.id = 'coast-pool';
    this.widget.hidden = true;
    const track = document.createElement('div'), help = document.createElement('small');
    track.append(this.meter);
    help.textContent = 'A D 瞄准　Shift 微调　W S 力度　空格 出杆　J 离开';
    this.widget.append(this.score,this.state,track,help);
    document.body.append(this.widget);
  }

  offer(spot:Spot) {
    this.panel.choose('落袋俱乐部  ·  六球挑战',
      '十二杆内打进三颗彩球，每天首胜得 $125。白球落袋会复位。\n白线是母球路线，薄荷绿虚线指向第一颗彩球的出球方向。',
      ['摆球开局','下次再来'],i => {
        if (i || this.run) return;
        const g=this.game, origin=g.interiors?.framework.origin;
        if (!g.player.isAlive || !origin || !g.state.interior || g.interiors?.life.visit?.floor?.type!=='billiards') return;
        this.center.set(origin.x+ROOM_X+spot.ax,origin.y+TABLE.bed,origin.z+spot.az);
        this.room=g.state.interior;
        this.run=new Pool();
        this.lastHit=0;
        g.input.pushBlocker('club-billiards');
        g.camera.snap();
        this.widget.hidden=false;
        this.draw(this.run);
      });
  }

  update(dt:number) {
    const g=this.game,k=g.input,m=this.run;
    if (!m) return;
    if (!g.player.isAlive || g.player.isMounted || g.state.interior!==this.room || g.camera.mode==='cinematic' ||
        k.wasPressed('KeyJ') || k.wasPressed('Escape') || k.wasPressed('Backspace')) {
      k.consume('Escape'); k.consume('KeyJ'); this.close(); return;
    }
    if (m.moving) {
      const before=m.sunk;
      m.tick(dt);
      if (m.sunk>before) g.audio.play('ui.select');
      else if (m.contacts>this.lastHit) g.audio.play('ui.blip',{volume:.224});
      this.lastHit=m.contacts;
      if (m.done) {
        this.close();
        this.book.balls=Math.max(this.book.balls,m.sunk);
        const daily=m.sunk>=3 && this.book.firstToday('pool:six',g.time.day);
        if (daily) g.economy?.add(125,'coast_pool');
        this.panel.note(m.sunk===6?'六球清台':m.sunk>=3?'挑战完成':'再来一局？',
          '进球 '+m.sunk+'/6    ·    '+m.shots+' 杆    ·    白球落袋 '+m.scratches+' 次    ·    纪录 '+this.book.balls+' 球\n'+
          (daily?'今日首胜，已获得 $125。':m.sunk>=3?'今天已经领过首胜奖金。':'试试用 Shift 细调，让绿线对准袋口。'));
        return;
      }
    } else {
      const dx=Number(k.isDown('KeyD')||k.isDown('ArrowRight'))-Number(k.isDown('KeyA')||k.isDown('ArrowLeft'));
      const dy=Number(k.isDown('KeyW')||k.isDown('ArrowUp'))-Number(k.isDown('KeyS')||k.isDown('ArrowDown'));
      m.angle+=dx*dt*(k.isDown('ShiftLeft')||k.isDown('ShiftRight') ? .214 : 1.918);
      m.power=MathUtils.clamp(m.power+dy*dt*.666,.05,1);
      if (k.wasPressed('Space')||k.wasPressed('KeyE')) {
        k.consume('Space'); k.consume('KeyE');
        m.shoot();
        g.audio.play('ui.blip');
      }
    }
    this.draw(m);
  }

  private draw(m:Pool) {
    this.score.textContent='进球 '+m.sunk+'/6　剩余 '+(SHOTS-m.shots)+' 杆';
    this.state.textContent=m.balls[0].down?'白球复位中':m.moving?'滚动中':'力度 '+Math.round(m.power*100)+'%';
    this.meter.style.width=m.power*100+'%';
  }

  frame(eye:Vector3,look:Vector3):number {
    const p=this.center;
    eye.set(p.x,p.y+2.113,p.z+.339);
    look.set(p.x,p.y,p.z+.125);
    return Math.max(57,MathUtils.radToDeg(2*Math.atan(.841/this.game.viewCamera.aspect)));
  }
  close() {
    if (!this.run) return;
    this.run=undefined;
    this.widget.hidden=true;
    this.game.input.popBlocker('club-billiards');
    this.game.camera.snap();
  }
  dispose() { this.close(); this.widget.remove(); }
}
