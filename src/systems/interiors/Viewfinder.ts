import { MathUtils, Vector3 } from 'three';
import type { Game } from '../../core/Game';
import type { PropInstance } from '../../world/Props';
import { Groups } from '../../physics/Physics';
import { LANDING } from '../../world/city/PierWheel';
import type { Journal } from './Journal';
import { COMMISSIONS, framed, nearbyPhoto, type Commission } from './PhotoTour';
import './viewfinder.css';

type Mode = 'photo' | 'scope' | 'ride';
const labels = ['座舱', '远景', '外景'];

/** The three modes use the live renderer. Only an explicit shutter press
 * reads its colour buffer. The PNG never includes HTML overlays. */
export class Viewfinder {
  private mode: Mode | null = null;
  private readonly anchor = new Vector3();
  private readonly dir = new Vector3();
  private readonly target = new Vector3();
  private yaw = 0;
  private tilt = 0;
  private fov = 40;
  private angle = 0;
  private height = 0;
  private shot = false;
  private landscape = false;
  private collect = false;
  private commission?: Commission;
  private tracking = false;
  private messageUntil = 0;
  private readonly thumbnail = document.createElement('canvas');
  private readonly status = document.createElement('aside');
  private busy = false;
  private clean = false;
  private readonly layer = document.createElement('div');
  private readonly stats = document.createElement('span');
  private readonly tip = document.createElement('div');
  private readonly label = document.createElement('strong');
  private readonly flash = document.createElement('div');

  constructor(private readonly game: Game, private readonly journal: Journal) {
    this.thumbnail.width = 352;
    this.thumbnail.height = 198;
    this.status.className = 'commission';
    this.status.setAttribute('aria-live', 'polite');
    this.layer.id = 'coast-lens';
    const edge = document.createElement('div');
    edge.className = 'sight';
    this.flash.className = 'shutter';
    this.layer.append(edge, this.label, this.stats, this.tip, this.status, this.flash);
    this.layer.hidden = true;
    document.body.append(this.layer);
  }

  get active(): boolean { return this.mode !== null; }
  get riding(): boolean { return this.mode === 'ride'; }

  private open(mode: Mode): void {
    this.mode = mode;
    this.commission = undefined;
    this.tracking = false;
    this.collect = false;
    this.status.hidden = true;
    this.messageUntil = 0;
    this.landscape = false;
    this.clean = false;
    this.shot = false;
    this.angle = 0;
    this.layer.className = 'coast-' + mode;
    this.layer.hidden = false;
    this.game.input.pushBlocker('coast-lens');
    document.body.dataset.coastCamera = mode;
    this.game.camera.snap();
  }

  /** Portrait and full length presets start clear of the character's head. */
  photo(): void {
    this.open('photo');
    const actor = this.game.player.entity;
    this.yaw = actor.chair?.heading ?? actor.heading;
    this.tilt = .046;
    this.fov = 41;
    this.height = actor.chair ? .89 : .938;
    if (!this.game.state.interior && !actor.chair) this.commission = nearbyPhoto(actor.position, this.game.world.city.places);
    if (this.commission?.id === 'gulls') {
      this.commission = { ...this.commission, target:this.game.world.city.gulls.subject };
    }
    this.setLens(false);
  }

  private setLens(landscape: boolean): void {
    const actor = this.game.player.entity;
    this.landscape = landscape;
    this.tracking = landscape && this.commission?.id === 'gulls';
    actor.rig.actor.root.visible = !landscape;
    this.label.textContent = landscape ? this.commission?.drone ? '露台航拍' : '海岸风景' : '海岸留影';
    this.tip.textContent = landscape
      ? '鼠标 / WASD 转动　滚轮变焦　1–3 人像　空格下载　V 隐藏　K 退出'
      : '鼠标 / WASD 环绕　滚轮变焦　1 全身　2 近景　3 特写　4 风景　G 招手　空格下载　V 隐藏　K 退出';
    this.yaw = actor.chair?.heading ?? actor.heading;
    this.tilt = landscape ? .014 : .046;
    this.fov = landscape ? 55 : 41;
    if (landscape) {
      this.anchor.copy(actor.chair ?? actor.position);
      this.anchor.y += actor.chair ? 1.27 : this.tracking ? .68 : 1.614;
      if (this.tracking) {
        this.label.textContent = '银鸥跟拍';
        this.tip.textContent = 'G  惊起银鸥　鼠标 / WASD 自由取景　R 跟拍　滚轮变焦　空格下载　K 退出';
      }
      if (this.commission) {
        if (this.commission.drone) this.anchor.copy(this.commission.drone);
        const v = this.dir.copy(this.commission.target).sub(this.anchor);
        this.yaw = Math.atan2(v.x, v.z);
        this.tilt = Math.atan2(v.y, Math.hypot(v.x, v.z));
        this.fov = this.commission.lens;
      }
    }
    this.messageUntil = 0;
  }

  scope(p: PropInstance): void {
    this.open('scope');
    this.anchor.set(p.x, p.y + 1.604 * p.scale, p.z);
    this.game.player.entity.rig.actor.root.visible = false;
    this.yaw = Math.atan2(LANDING.x - p.x, LANDING.z - 6.75 - p.z);
    const near = Math.hypot(LANDING.x - p.x, LANDING.z - 6.75 - p.z);
    this.tilt = Math.atan2(16.2, near);
    this.fov = MathUtils.clamp(2500 / near, 15, 44);
    if (p.y > 8) {
      this.yaw = p.rotY;
      this.tilt = -.129;
      this.fov = 47;
    }
    this.label.textContent = p.y > 8 ? '屋顶观景镜' : '海滨望远镜';
    this.tip.textContent = '鼠标 / 方向键 转动　W / S 变焦　R 回望街区　空格保存　V 隐藏　E 退出';
  }

  ride(): void {
    this.open('ride');
    const w = this.game.world.city.wheel;
    w.board();
    const chair = this.game.player.entity.chair = { x: 0, y: 0, z: 0, heading: 0 };
    w.seat(chair);
    this.angle = 2;
    this.preset();
    this.tip.textContent = '鼠标 / 方向键 环顾　滚轮变焦　C 切换视角　空格保存　V 隐藏　E 下车';
  }

  private preset(): void {
    this.tilt = [.143, -.183, .129][this.angle];
    this.yaw = [.059, -1.07, .659][this.angle];
    this.fov = [42, 61, 49][this.angle];
  }

  close(): void {
    if (!this.active) return;
    if (this.riding) {
      this.game.world.city.wheel.disembark();
      this.game.player.entity.chair = null;
    }
    if (this.mode === 'scope' || this.landscape) this.game.player.entity.rig.actor.root.visible = true;
    this.game.input.popBlocker('coast-lens');
    this.mode = null;
    this.shot = false;
    this.layer.hidden = true;
    delete document.body.dataset.coastCamera;
    this.game.camera.snap();
  }

  /** Apply after the wheel simulation, before Player.update places the skinned root. */
  placeRider(): void {
    const seat = this.game.player.entity.chair;
    if (this.riding && seat) this.game.world.city.wheel.seat(seat);
  }

  update(): void {
    const { input, player, time, camera } = this.game;
    const key = (code: string) => input.wasPressed(code);
    if (key('KeyE') || key('KeyK') || key('Escape') || key('Backspace') ||
      camera.mode === 'cinematic' || player.isMounted || this.game.ui?.isModal) {
      for (const k of ['KeyE', 'Escape', 'KeyK']) input.consume(k);
      this.close();
      return;
    }
    const now = time.realDt;
    const delta = (a: string, b: string) => Number(input.isDown(a)) - Number(input.isDown(b));
    const scope = this.mode === 'scope';
    const spin = this.fov / 50;
    const horiz = delta('ArrowRight', 'ArrowLeft') + delta('KeyD', 'KeyA');
    const vert = delta('ArrowUp', 'ArrowDown') + (scope ? 0 : delta('KeyW', 'KeyS'));
    const forward = scope || this.landscape || (this.riding && this.angle === 1);
    if (horiz || vert || input.mouseDeltaX || input.mouseDeltaY) this.tracking = false;
    this.yaw -= (input.mouseDeltaX * .0026 + MathUtils.clamp(horiz, -1, 1) * now * 1.48) * spin;
    this.tilt += (forward ? 1 : -1) * (-input.mouseDeltaY * .0024 + MathUtils.clamp(vert, -1, 1) * now) * spin;
    this.tilt = MathUtils.clamp(this.tilt, forward ? -1.13 : -.21, forward ? 1.15 : .91);
    if (this.riding && this.angle === 0) this.yaw = MathUtils.clamp(this.yaw, -.76, .76);
    const zoom = delta('Minus', 'Equal') + (scope ? delta('KeyS', 'KeyW') : 0);
    this.fov = MathUtils.clamp(this.fov + input.wheelDelta * 3 + zoom * now * 31, scope ? 5 : 15, 85);
    if (key('KeyV')) {
      this.clean = !this.clean;
      this.layer.classList.toggle('clean', this.clean);
    }
    if (key('Space') && !this.busy) { input.consume('Space'); this.shot = true; }
    if (this.riding) {
      const wheel = this.game.world.city.wheel;
      if (wheel.progress >= 1) {
        this.close();
        this.game.events.emit('notification', { text: '环游一周，已回到日落栈桥', kind: 'info' });
        return;
      }
      if (key('KeyC')) { this.angle = (this.angle + 1) % 3; this.preset(); }
      this.label.textContent = '日落摩天轮　' + labels[this.angle] + '　' + Math.floor(wheel.progress * 100) + '%';
    } else if (scope) {
      if (key('KeyR')) { this.yaw += Math.PI; this.tilt = .055; this.fov = 38; }
    } else {
      if (key('Digit4') || (key('KeyR') && this.landscape)) this.setLens(true);
      if (this.landscape && (key('Digit1') || key('Digit2') || key('Digit3'))) this.setLens(false);
      if (this.landscape && this.commission && key('KeyX')) {
        input.consume('KeyX');
        this.collect = true;
      }
      const seated = !!player.entity.chair;
      if (key('Digit1')) { this.height = seated ? .89 : .938; this.fov = 41; }
      if (key('Digit2')) { this.height = seated ? 1.064 : 1.327; this.fov = 34; }
      if (key('Digit3')) { this.height = seated ? 1.292 : 1.554; this.fov = 29; }
      if (this.landscape && this.commission?.id === 'gulls' && key('KeyG')) {
        this.game.world.city.gulls.startle();
        this.tracking = true;
      }
      if (key('KeyG') && !seated && !this.landscape) player.entity.greeting = 2.09;
    }
    const heading = ((Math.round((forward ? Math.PI - this.yaw : -this.yaw) * 180 / Math.PI) % 360) + 360) % 360;
    const readout = 'VC　 /　' + String(heading).padStart(3, '0') + '°　　 ' + (50 / this.fov).toFixed(1) + '×';
    if (this.stats.textContent !== readout) this.stats.textContent = readout;
  }

  frame(pos: Vector3, look: Vector3): number {
    const actor = this.game.player.entity;
    if (this.tracking && this.commission) {
      const v = this.dir.copy(this.commission.target).sub(this.anchor);
      this.yaw = Math.atan2(v.x,v.z);
      this.tilt = Math.atan2(v.y,Math.hypot(v.x,v.z));
    }
    const d = this.dir.set(Math.sin(this.yaw) * Math.cos(this.tilt), Math.sin(this.tilt), Math.cos(this.yaw) * Math.cos(this.tilt));
    const t = this.target.copy(actor.chair ?? actor.position);
    if (this.landscape) {
      pos.copy(this.anchor);
      look.copy(pos).addScaledVector(d, 10);
    } else if (this.mode === 'scope') {
      pos.copy(this.anchor).addScaledVector(d, .645);
      look.copy(pos).addScaledVector(d, 10);
    } else if (this.riding) {
      if (this.angle === 1) {
        // Look out through the open side, past both wheel trusses.
        pos.copy(t);
        pos.y += 1.447;
        pos.z += d.z >= 0 ? 4.7 : -4.7;
        look.copy(pos).addScaledVector(d, 20);
      } else {
        if (this.angle === 0) {
          look.copy(t);
          look.y += 1.158;
          pos.copy(look).addScaledVector(d, 1.494);
        } else {
          // Pan slightly with the passenger and keep the entire wheel in shot.
          look.set(LANDING.x + (t.x - LANDING.x) * .166, 18.34 + (t.y - 18) * .134, t.z);
          pos.copy(look).addScaledVector(d, 45.2);
          pos.y = Math.max(3.15, pos.y);
        }
      }
    } else {
      look.copy(t);
      look.y += this.height;
      const distance = this.height > (actor.chair ? 1.19 : 1.425) ? .852 : this.height > (actor.chair ? .99 : 1.144) ? 1.778 : 3.15;
      // A seated pivot can be inside the box used for the sofa's high
      // back. Start the camera probe above it so a clear view stays clear.
      this.anchor.copy(look);
      if (actor.chair) this.anchor.y = Math.max(t.y + 1.264, look.y);
      const hit = this.game.physics.raycast(this.anchor, d, distance + .18, { groups: Groups.STATIC | Groups.VEHICLE, exclude: actor });
      let radius = hit ? Math.max(.59, hit.toi - .142) : distance;
      if (hit && radius < distance && this.height <= 1.34) {
        const rise = Math.min(1.57, actor.chair ? 1.294 : 1.544) - this.height;
        look.y += rise * MathUtils.clamp(1.55 - radius, 0, 1);
      }
      if (d.y < 0) radius = Math.min(radius, (this.height - .12) / -d.y);
      pos.copy(look).addScaledVector(d, radius);
      if (this.game.state.interior) pos.y = Math.min(pos.y, t.y + 2.65);
    }
    return this.fov;
  }

  private flashShutter(): void {
    this.flash.animate([{ opacity: .9 }, { opacity: 0 }], { duration: 330 });
  }

  private showStatus(text: string, ready: boolean): void {
    this.status.hidden = false;
    if (this.status.textContent !== text) {
      this.status.textContent = text;
      this.status.classList.toggle('ready', ready);
    }
  }

  private develop(c: Commission): void {
    const src = this.game.canvas;
    const ratio = 16 / 9, w = Math.min(src.width, src.height * ratio), h = w / ratio;
    const ctx = this.thumbnail.getContext('2d');
    if (!ctx || !w) return;
    ctx.drawImage(src, (src.width - w) * .5, (src.height - h) * .5, w, h, 0, 0, 352, 198);
    const reward = this.journal.develop(c.id, this.thumbnail.toDataURL('image/jpeg', .76));
    if (reward) this.game.economy?.add(reward, 'coast_camera');
    const progress = this.journal.photos.size + '/' + COMMISSIONS.length;
    this.showStatus((reward ? '已收录  ' + progress + '    +$' + reward : '已更新相册') + '    ·    ' + c.title + '    /    J 手册查看', true);
    this.messageUntil = this.game.time.realElapsed + 3.5;
    this.flashShutter();
  }

  afterRender(): void {
    if (this.mode === 'photo' && this.commission) {
      const c = this.commission;
      const ready = this.landscape && framed(c, this.game.viewCamera);
      if (this.collect && ready) this.develop(c);
      else if (this.game.time.realElapsed >= this.messageUntil || this.collect) {
        const action = !this.landscape ? '4  切换风景取景'
          : !ready ? 'R  重新对准景物' : this.journal.photos.has(c.id) ? 'X  重拍并替换' : 'X  拍摄并收藏';
        this.showStatus('摄影委托  /  ' + c.title + '    ·    ' + action, ready);
      }
      this.collect = false;
    }
    if (!this.shot || this.busy) return;
    this.shot = false;
    this.busy = true;
    const mode = this.landscape ? 'view' : this.mode;
    this.flashShutter();
    this.game.canvas.toBlob(blob => {
      this.busy = false;
      if (!blob) return;
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = 'Vice-Coast-' + mode + '-' + Date.now() + '.png';
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 5000);
    }, 'image/png');
  }

  dispose(): void { this.close(); this.layer.remove(); }
}
