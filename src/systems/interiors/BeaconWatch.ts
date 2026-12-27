import { DoubleSide, Mesh, MeshBasicMaterial, RingGeometry, type Vector3 } from 'three';
import type { V3 } from '../../core/entities';
import type { Game } from '../../core/Game';
import { el, setText } from '../../ui/dom';
import { atLight, BEACON, LIGHT_LIFT, LIGHT_MARKS, LIGHT_TOP } from '../../world/city/BeaconSite';
import type { CoastPanel } from './CoastPanel';
import type { Journal } from './Journal';
import './beacon.css';

const degrees = 180 / Math.PI;
const limit = 36;
const reward = 165;
const distance = (p:V3, q:V3) => Math.hypot(p.x-q.x,p.z-q.z);

/** The bearing is the actual lantern heading. The same transform drives
 * the sea beam, the optical sight and the positions of all three marks. */
export function bearingError(index:number, yaw:number): number {
  const a = LIGHT_MARKS[index].bearing - yaw;
  return Math.atan2(Math.sin(a),Math.cos(a));
}

export class BeaconWatch {
  active = false;
  private time = 0;
  private delay = 0;
  private readonly hud = el('section','beacon-watch');
  private readonly label = el('strong');
  private readonly help = el('span');
  private readonly clock = el('time');
  private readonly ring = new Mesh(new RingGeometry(2.68,3.17,48),
    new MeshBasicMaterial({color:0xffd78b,side:DoubleSide,toneMapped:false,transparent:true,opacity:.88}));

  constructor(private readonly game:Game, private readonly panel:CoastPanel, private readonly book:Journal) {
    const header = el('div','beacon-info');
    header.append(this.label,this.clock);
    const scope = el('div','beacon-reticle');
    const bottom = el('div','beacon-readout');
    bottom.append(this.help,el('small',undefined,'A / D 转动　 Shift 微调　 空格发信　 J 交班'));
    this.hud.append(header,scope,bottom);
    this.hud.hidden=true;
    document.body.append(this.hud);
    this.ring.name='North light · channel target';
    this.ring.visible=false;
    game.worldRoot.add(this.ring);
  }

  offer(p: V3, prompt:(s:string|null)=>void): boolean {
    if (!atLight(p,6.25)) return false;
    const g=this.game;
    const upper = Math.abs(p.y-LIGHT_TOP)<.64;
    const lower = Math.abs(p.y-BEACON.y)<.59;
    const desk = upper && distance(p,LIGHT_LIFT.console)<1.38;
    const lift = (upper || lower) && distance(p,upper ? LIGHT_LIFT.above : LIGHT_LIFT.below) < 1.47;
    if (!desk && !lift) return false;
    prompt(desk ? '操作灯塔 · 航标巡测' : upper ? '乘升降机返回塔底' : '乘升降机登上灯塔');
    if (!g.input.wasPressed('KeyE')) return true;
    g.input.consume('KeyE');
    prompt(null);
    if (desk) {
      this.panel.choose('北岬灯塔 · 值班台','转动灯室，依次照准三座海上浮标。\n也可以换上彩色灯光，观赏一分钟的海湾夜景。',
        ['航标巡测　·　36 秒内完成　$165','点亮松石色信号灯','点亮珊瑚色信号灯','等到入夜再点灯'], n=>{
          if (!atLight(g.player.position,6.25)) return;
          if (n===0) this.begin();
          else {
            if (n===3) {
              const dt=(19.55-g.time.hour+24)%24;
              if (dt>.001) g.time.addHours(dt);
            }
            g.world.city.beacon.signal(n===3 ? 0 : n,g.time.elapsed);
            g.audio.play('ui.select');
            g.ui?.notify('灯室已启动　·　按 K 在观景台拍照','info');
          }
        });
    } else {
      const dest=upper ? LIGHT_LIFT.below : LIGHT_LIFT.above;
      const heading=upper ? -Math.PI/2 : Math.PI/2;
      g.player.teleport(dest,heading,false);
      g.camera.setOrbit(heading + Math.PI, upper ? .125 : .061);
      g.camera.snap();
      g.audio.play('ui.select');
      if (!upper) g.ui?.notify('沿护栏向右走，在黄铜值班台按 E 接班','info');
    }
    return true;
  }

  private begin():void {
    const g=this.game, b=g.world.city.beacon;
    this.active=b.manual=true;
    this.time=limit;
    this.delay=0;
    b.target=0;
    b.bearing=.23;
    b.signal(0,g.time.elapsed);
    this.ring.visible=true;
    this.hud.hidden=false;
    document.body.classList.add('watching-light');
    g.input.pushBlocker('beacon');
    this.update(0);
    g.camera.snap();
  }

  update(dt:number):void {
    const g=this.game, input=g.input, b=g.world.city.beacon;
    if (input.wasPressed('KeyJ') || input.wasPressed('Escape') || input.wasPressed('Backspace')) {
      input.consume('Escape');
      input.consume('KeyJ');
      this.close();
      return;
    }
    if (!g.player.isAlive || g.player.isMounted || g.state.interior || g.camera.mode==='cinematic' ||
      distance(g.player.position,LIGHT_LIFT.console)>2.17 || Math.abs(g.player.position.y-LIGHT_TOP)>1) {
      this.close();
      return;
    }
    if (g.ui?.isModal) return;
    this.time=Math.max(0,this.time-dt);
    this.delay=Math.max(0,this.delay-dt);
    if (!this.time) {
      this.close();
      this.panel.note('巡测结束','还有航标没有收到信号。回到值班台可以再次尝试。');
      return;
    }
    const steer=Number(input.isDown('KeyA') || input.isDown('ArrowLeft'))-Number(input.isDown('KeyD') || input.isDown('ArrowRight'));
    const fine=input.isDown('ShiftLeft') || input.isDown('ShiftRight');
    b.bearing += steer * dt * (fine ? .25 : .946);
    const goal=LIGHT_MARKS[b.target];
    const diff=bearingError(b.target,b.bearing)*degrees, aligned=Math.abs(diff)<3;
    this.ring.position.set(goal.x,1.746,goal.z);
    this.ring.rotation.y=goal.bearing;
    this.ring.material.color.setHex(aligned ? 0x8dfdda : 0xffd080);
    this.hud.classList.toggle('on-target',aligned);
    setText(this.label,goal.label+'　'+(b.target+1)+' / 3');
    setText(this.clock,this.time.toFixed(1)+' s');
    setText(this.help,aligned ? '已对准　·　按空格发出信号' :
      (diff>0 ? '←　A 向左' : 'D 向右　→')+'　'+Math.abs(diff).toFixed(1)+'°');
    if (input.wasPressed('Space') && !this.delay) {
      input.consume('Space');
      this.delay=.28;
      if (!aligned) {
        this.time=Math.max(0,this.time-1.5);
        g.audio.play('ui.back');
        return;
      }
      g.audio.play('pickup.health');
      if (b.target+1<LIGHT_MARKS.length) { b.target++; return; }
      const paid=this.book.firstToday('beacon-watch',g.time.day);
      if (paid) g.economy?.add(reward,'coast_light');
      this.close();
      b.signal(1,g.time.elapsed);
      g.save.save();
      this.panel.note('三盏回信','三座浮标都收到了信号，航道恢复通行。\n用时 '+(limit-this.time).toFixed(1)+' 秒　·　'+
        (paid ? '值班报酬 $'+reward : '今日报酬已领取')+'\n松石色的灯光会在海面上再转一分钟。');
    }
  }

  frame(eye:Vector3, aim:Vector3):number {
    const b=this.game.world.city.beacon;
    const s=Math.sin(b.bearing),c=Math.cos(b.bearing),r=LIGHT_MARKS[b.target].range;
    eye.set(BEACON.x+s*2.76,22.577,BEACON.z+c*2.76);
    aim.set(BEACON.x+s*r,1.746,BEACON.z+c*r);
    return 34;
  }

  close():void {
    if (!this.active) return;
    this.active=false;
    this.game.world.city.beacon.manual=false;
    this.ring.visible=false;
    this.hud.hidden=true;
    document.body.classList.remove('watching-light');
    this.game.input.popBlocker('beacon');
    this.game.camera.snap();
  }

  dispose():void {
    this.close();
    this.ring.removeFromParent();
    this.ring.geometry.dispose();
    this.ring.material.dispose();
    this.hud.remove();
  }
}
