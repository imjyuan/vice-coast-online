import './coast-address.css';
import { assetUrl } from '../../gfx/assetUrl';
import type { Game } from '../../core/Game';
import { cameraStops, outings, HARBOUR_TRIP, HELI_TRIP, PLANE_TRIP, type Destination } from './Destinations';
import { COMMISSIONS, FILM_BONUS, PHOTO_FEE } from './PhotoTour';
import { PRINT_NAMES } from '../../world/interiors/RoomArt';
import { Activity, type Challenge } from './Activities';
import { openLog } from './PilotLog';
import { Journal, metres } from './Journal';

export interface Stop { number: string; label: string; visited: boolean; current?: boolean; }
type Mode = 'floors' | 'guide' | 'activity' | 'album' | 'note' | 'choice';
const paper = '#fff2d8', ink = '#102f39', red = '#c34c36', teal = '#0d716d';
const tabs = ['周边', '未探访', '餐饮', '旅宿', '休闲', '生活', '公共', '海滨', '玩乐', '摄影'];
const OUTINGS = 8, CAMERA = 9;
const groups = ['', '', 'cafe food', 'apartment hotel villa safehouse', 'club records arcade gym gallery books casino',
  'workshop office post fashion florist gunstore gas store bank jewelry', 'clinic station custody watch', 'marina pier rescue surf beacon'];

/** The pocket guide uses the same address list as door triggers and saves. */
export class CoastPanel {
  private readonly canvas = document.createElement('canvas');
  private readonly g = this.canvas.getContext('2d')!;
  private readonly atlas = new Image();
  private readonly prompt = document.createElement('div');
  private page: Mode | null = null;
  private title = '';
  private message = '';
  private choices: readonly string[] = [];
  private stops: Stop[] = [];
  private selected = 0;
  private tab = 0;
  private nearby: Destination[] = [];
  private relock = false;
  private hover = -1;
  private readonly previews = new Map<string, HTMLImageElement>();
  private action?: (index: number) => void;
  private gameOver?: (activity: Activity) => void;
  activity?: Activity;
  get active(): boolean { return this.page !== null; }

  constructor(private readonly game: Game, private readonly book: Journal) {
    const c = this.canvas;
    c.id = 'coast-guide';
    c.width = 1220;
    c.height = 1112;
    c.style.cssText = 'position:fixed;z-index:24;left:50%;top:49%;transform:translate(-50%,-50%);' +
      'width:min(610px,94vw,99vh);height:auto;filter:drop-shadow(0 20px 28px #081e2570);pointer-events:auto;touch-action:none';
    c.setAttribute('aria-label', '海岸漫游手册');
    c.addEventListener('pointermove', e => this.pointer(e, false));
    c.addEventListener('click', e => this.pointer(e, true));
    c.addEventListener('wheel', e => {
      e.preventDefault();
      if (!e.deltaY || this.game.ui?.isModal) return;
      this.step(Math.sign(e.deltaY));
    }, { passive: false });
    this.g.scale(2, 2);
    c.hidden = true;
    this.prompt.id = 'coast-address';
    this.prompt.hidden = true;
    document.body.append(c, this.prompt);
    this.atlas.src = assetUrl('./models/atelier/prints.webp');
    this.atlas.onload = () => { if (this.active) this.draw(); };
  }

  strip(text: string): void {
    const hide = !text || this.active || !!this.game.ui?.isModal;
    if (this.prompt.hidden !== hide) this.prompt.hidden = hide;
    if (!hide && this.prompt.textContent !== text) this.prompt.textContent = text;
  }

  close(): void {
    this.game.input.popBlocker('coast-guide');
    this.canvas.hidden = true;
    this.page = null;
    this.action = undefined;
    this.gameOver = undefined;
    this.activity = undefined;
    if (this.relock) queueMicrotask(() => {
      if (!this.active && this.relock) {
        this.relock = false;
        if (!this.game.ui?.isModal && this.game.player.isAlive) this.game.input.requestPointerLock();
      }
    });
  }

  private open(page: Mode, title: string, message = ''): void {
    if (!this.active && this.game.input.pointerLocked) {
      this.relock = true;
      this.game.input.exitPointerLock();
    }
    this.hover = -1;
    this.page = page;
    this.title = title;
    this.message = message;
    this.selected = 0;
    this.game.input.pushBlocker('coast-guide');
    this.canvas.hidden = false;
    this.prompt.hidden = true;
    this.draw();
  }

  elevator(title: string, stops: Stop[], enter: (index: number) => void, destination?: string): void {
    this.stops = stops;
    this.action = enter;
    this.open('floors', title);
    const here = stops.findIndex(s => s.current);
    const target = stops.findIndex(s => s.number === destination);
    this.selected = target >= 0 && target !== here ? target : here === 0 ? 1 : 0;
    this.draw();
  }

  note(title: string, message: string): void { this.open('note', title, message); }
  choose(title: string, desc: string, options: readonly string[], onSelect: (index: number) => void): void {
    this.action = onSelect;
    this.choices = options;
    this.open('choice', title, desc);
  }
  challenge(kind: Challenge, seed: number, onFinish: (activity: Activity) => void): void {
    this.gameOver = onFinish;
    this.activity = new Activity(kind, seed);
    this.open('activity', this.activity.title, this.activity.instruction);
  }
  album(index?: number): void {
    this.selected = index ?? 0;
    this.open('album', '海风明信片');
    this.selected = index ?? 0;
    this.draw();
  }

  private from() {
    return this.game.interiors?.framework.streetExit() ?? this.game.player.position;
  }
  guide(tab = 0): void {
    this.tab = (tab + tabs.length) % tabs.length;
    const pos = this.from();
    if (this.tab === OUTINGS) this.nearby = outings(this.game, pos);
    else if (this.tab === CAMERA) this.nearby = cameraStops(this.game, pos);
    else this.nearby = this.game.world.city.places.filter(p => {
      if (this.tab === 0) return true;
      if (this.tab === 1) return !this.book.visited.has(p.id);
      const kind = p.venue === 'original' ? this.game.world.landmarks.byId(p.id)?.kind : p.venue;
      return groups[this.tab].split(' ').includes(kind ?? '');
    }).sort((a, b) => metres(a.door, pos) - metres(b.door, pos));
    this.open('guide', this.tab === CAMERA ? '海岸摄影委托' : '海岸漫游手册');
  }

  update(dt: number): void {
    if (!this.active || this.game.ui?.isModal) return;
    const input = this.game.input;
    const key = (k: string) => input.wasPressed(k);
    if (key('Escape') || key('KeyJ') || key('Backspace')) {
      input.consume('Escape');
      if (this.page === 'album' && key('Backspace')) this.guide(this.tab);
      else this.close();
      return;
    }
    if (this.activity) {
      const game = this.activity;
      game.update(input, dt);
      if (game.done) {
        const callback = this.gameOver;
        this.close();
        callback?.(game);
        return;
      }
      this.draw();
      return;
    }
    const delta = Number(key('KeyS') || key('ArrowDown')) - Number(key('KeyW') || key('ArrowUp'));
    const dx = Number(key('KeyD') || key('ArrowRight')) - Number(key('KeyA') || key('ArrowLeft'));
    if (this.page === 'guide' && dx) { this.guide(this.tab + dx); return; }
    if (this.page === 'guide' && key('KeyX')) { this.guide(this.tab === CAMERA ? 0 : CAMERA); return; }
    if (this.page === 'guide' && (key('PageUp') || key('PageDown'))) { this.step(key('PageDown') ? 7 : -7); return; }
    if (this.page === 'guide' && key('KeyY')) { this.route(HELI_TRIP); return; }
    if (this.page === 'guide' && key('KeyN')) { this.route(PLANE_TRIP); return; }
    if (this.page === 'guide' && key('KeyB')) { this.route(HARBOUR_TRIP); return; }
    if (this.page === 'guide' && key('KeyL')) { openLog(this.game, this, this.book); return; }
    if (this.page === 'guide' && key('KeyC')) { this.album(); return; }
    if (this.page === 'guide' && key('KeyF') && this.book.delivery) {
      const addr = this.game.world.city.places.find(p => p.id === this.book.delivery?.to);
      if (addr) this.route(addr);
      return;
    }
    if (this.page === 'floors') {
      if (key('KeyI')) { this.close(); return; }
      if (dx || delta) this.step(dx + 3 * delta);
    } else if (delta || (dx && this.page === 'album')) this.step(this.page === 'album' ? dx + delta : delta);
    if (key('KeyE') || key('Enter')) {
      input.consume('KeyE');
      this.confirm();
    }
  }

  private step(delta: number): void {
    if (!delta || this.activity) return;
    const length = this.page === 'album' ? 4 : this.page === 'guide' ? this.nearby.length
      : this.page === 'choice' ? this.choices.length : this.page === 'floors' ? this.stops.length : 0;
    if (!length) return;
    this.hover = -1;
    this.selected = Math.abs(delta) > 1 ? Math.max(0, Math.min(this.selected + delta, length - 1))
      : (this.selected + delta + length) % length;
    this.draw();
  }

  private confirm(): void {
    if (this.page === 'guide' && this.nearby[this.selected]) this.route(this.nearby[this.selected]);
    else if (this.page === 'choice' || this.page === 'floors') {
      const action = this.action;
      this.close();
      action?.(this.selected);
    } else this.close();
  }

  private top(): number {
    return Math.max(0, Math.min(this.nearby.length - 7, this.selected - 3));
  }

  private pointer(e: MouseEvent, click: boolean): void {
    if (!this.active || this.game.ui?.isModal) return;
    const r = this.canvas.getBoundingClientRect();
    const x = (e.clientX - r.left) * 610 / r.width;
    const y = (e.clientY - r.top) * 556 / r.height;
    const compact = this.page === 'choice' || this.page === 'note';
    const inset = compact ? this.inset() : 7;
    let row = -1, action: (() => void) | undefined;
    if (x >= 544 && x <= 595 && y > inset + 13 && y < inset + 69) action = () => this.close();
    else if (this.page === 'guide') {
      if (x >= 30 && x < 580 && y >= 103 && y < 145) {
        action = () => this.guide(Math.floor((x - 30) / 55));
      } else if (this.tab === CAMERA) {
        if (y >= 151 && y < 413 && x >= 30 && x < 579) {
          row = Math.floor((y - 151) / 131) * 4 + Math.floor((x - 30) / 137.25);
        }
      } else if (x >= 30 && x < 579 && y >= 151 && y < 452) {
        row = this.top() + Math.floor((y - 151) / 43);
      }
      if (row >= this.nearby.length) row = -1;
      if (y >= 455 && y < 500 && x >= 322 && x < 491 && this.tab !== CAMERA) {
        action = () => openLog(this.game, this, this.book);
      }
      if (y >= 455 && y < 500 && x > 30 && x < 322 && this.tab !== CAMERA) {
        action = () => {
          const target = this.game.world.city.places.find(p => p.id === this.book.delivery?.to);
          if (target) this.route(target); else this.album();
        };
      }
    } else if (this.page === 'floors' && x >= 32 && x < 578 && y >= 151 && y < 487) {
      row = Math.floor((y - 151) / 56) * 3 + Math.floor((x - 32) / 182);
      if (row >= this.stops.length) row = -1;
    } else if (this.page === 'choice' && x >= 35 && x < 570) {
      const dy = y - inset - 153 - (this.message.split('\n').length - 1) * 32;
      if (dy >= 0 && dy < this.choiceHeight * this.choices.length) row = Math.floor(dy / this.choiceHeight);
    } else if (this.page === 'album' && y > 100 && y < 485) action = () => this.step(x < 305 ? -1 : 1);
    else if (this.page === 'note' && y > 183 && y < 465) action = () => this.close();
    if (y >= 508 && y < 550 && this.page === 'album') action = () => this.guide();
    if (row >= 0) action = () => { this.selected = row; this.confirm(); };
    this.canvas.style.cursor = action ? 'pointer' : 'default';
    if (click && action) { action(); return; }
    if (this.hover !== row) { this.hover = row; this.draw(); }
  }

  private film(): void {
    const pos = this.from();
    for (const [i, p] of this.nearby.entries()) {
      const x = 30 + (i % 4) * 137.25, y = 151 + Math.floor(i / 4) * 131;
      const active = i === (this.hover >= 0 ? this.hover : this.selected);
      const image = this.book.photos.get(p.id);
      const backdrop = active ? ink : '#eeddbf';
      this.rect(x, y, 130, 124, backdrop);
      this.rect(x + 4, y + 4, 122, 69, active ? teal : '#ded1b9');
      if (image) {
        let img = this.previews.get(p.id);
        if (!img) {
          img = new Image();
          this.previews.set(p.id, img);
          img.onload = () => { if (this.active) this.draw(); };
        }
        if (img.src !== image) img.src = image;
        if (img.naturalWidth) this.g.drawImage(img, x + 4, y + 4, 122, 69);
        this.rect(x + 4, y + 4, 35, 21, teal);
        this.text('✓', x + 14, y + 20, 15, paper, 23, false, true);
      } else {
        const accent = active ? paper : teal;
        this.text('0' + (i + 1), x + 12, y + 35, 23, accent, 64, false, true);
        this.text(p.address, x + 9, y + 60, 12, accent, 113);
      }
      this.text(p.name, x + 9, y + 94, 15, active ? paper : ink, 112, false, true);
      this.text(Math.round(metres(pos, p.door)) + ' m', x + 9, y + 114, 13, active ? '#f4d099' : teal, 110);
    }
    this.text('到达后按 K 打开相机，4 取景，X 收录。再次拍摄可替换。', 34, 444, 15, ink, 538, false, true);
    this.text('首拍 $' + PHOTO_FEE + '    /    全部收录另得 $' + FILM_BONUS, 34, 481, 15, red, 393, false, true);
    this.text('已收录  ' + this.book.photos.size + ' / ' + COMMISSIONS.length, 570, 481, 15, teal, 132, true, true);
  }

  route(addr: Destination): void {
    this.close();
    this.game.navigation?.setWaypoint(addr.door, addr.arrival ?? 1.75,
      addr.roofId ? { address:addr.roofId, stop:'RF', name:'观景露台' } : undefined);
    const photo = this.tab === CAMERA && COMMISSIONS.some(c => c.id === addr.id);
    const hint = this.game.state.interior ? '，请先出门' : photo ? '    ·    到达后 K → 4 → X' : '';
    this.game.ui?.notify('路线已标记 · ' + addr.name + hint, 'info');
  }

  private text(value: string, x: number, y: number, font: number, color: string, width = 520, end = false, bold = false): void {
    this.g.fillStyle = color;
    this.g.textAlign = end ? 'right' : 'left';
    this.g.font = (bold ? 'bold ' : '') + font + 'px "Microsoft YaHei", sans-serif';
    this.g.fillText(value, x, y, width);
  }
  private rect(x: number, y: number, w: number, h: number, fill: string): void {
    this.g.fillStyle = fill;
    this.g.fillRect(x, y, w, h);
  }

  private image(i: number, x: number, y: number, w: number, h: number): void {
    if (!this.atlas.naturalWidth) return;
    this.g.drawImage(this.atlas, i % 2 * 768 + 10, Math.floor(i / 2) * 512 + 9, 744, 490, x, y, w, h);
  }

  private get choiceHeight(): number { return this.choices.length > 7 ? 35 : 40; }

  private inset(): number {
    if (this.page !== 'choice') return 90;
    const extra = this.choices.length * this.choiceHeight - 160 + (this.message.split('\n').length - 1) * 32;
    return Math.max(7,90 - Math.max(0, extra / 2));
  }

  private draw(): void {
    const g = this.g, book = this.book, total = this.game.world.city.places.length;
    g.clearRect(0, 0, 610, 556);
    const compact = this.page === 'note' || this.page === 'choice';
    const y = compact ? this.inset() : 7, bottom = 556 - y;
    this.rect(9, y, 592, bottom - y, paper);
    this.rect(9, y, 592, 82, ink);
    this.rect(9, y + 82, 592, 4, '#ed9055');
    this.text('V I C E    C O A S T      /      ' + (this.page === 'guide' ? 'F I E L D   G U I D E' : 'S O U T H    B E A C H'), 36, y + 26, 11, '#97decf', 378, false, true);
    this.text(this.title, 35, y + 62, 27, paper, 360, false, true);
    this.text('探访  ' + book.visited.size + ' / ' + total, 530, y + 36, 15, '#ffe2a2', 157, true, true);
    this.text('明信片 ' + book.prints.size + '/4     派送 ' + book.delivered, 530, y + 62, 13, '#b8dfd9', 187, true);
    this.rect(547, y + 24, 35, 35, '#24515c');
    this.text('×', 556, y + 49, 23, paper, 25);
    let foot = 'E  确认       J  收起';
    if (this.page === 'floors') {
      const here = this.stops.find(s => s.current);
      this.text('当前楼层   ' + here?.number + '   ' + here?.label, 34, 129, 16, ink, 320, false, true);
      this.text('✓  已到访     ·     选择楼层', 572, 129, 14, teal, 212, true);
      for (const [i, stop] of this.stops.entries()) {
        const x = 32 + (i % 3) * 182, y = 151 + Math.floor(i / 3) * 56;
        const selected = i === (this.hover >= 0 ? this.hover : this.selected);
        this.rect(x, y, 174, 49, selected ? ink : stop.current ? '#acdaca' : '#f3deba');
        this.rect(x, y, 4, 49, stop.current ? teal : selected ? '#f0a861' : '#dfbd8a');
        this.text(stop.number, x + 12, y + 31, 16, selected ? '#ffcd89' : red, 34, false, true);
        this.text(stop.label, x + 52, y + 31, 15, selected ? paper : ink, 95, false, true);
        if (stop.visited) this.text('✓', x + 165, y + 31, 14, selected ? paper : teal, 16, true, true);
      }
      foot = 'W A S D  选层         E  出发        I  或  J  取消';
    } else if (this.page === 'guide') {
      for (let i = 0; i < tabs.length; i++) {
        const tx = 30 + i * 55;
        if (i === this.tab) this.rect(tx, 108, 54, 32, teal);
        this.text(tabs[i], tx + (i === 1 ? 5 : 12), 130, 14, i === this.tab ? paper : i >= OUTINGS ? red : ink, 44, false, true);
      }
      if (this.tab === CAMERA) {
        this.film();
        foot = 'A D  分类       W S  选择       E  导航       J  收起';
      } else {
        const top = this.top();
        const pos = this.from();
        for (const [j, p] of this.nearby.slice(top, top + 7).entries()) {
          const r = 151 + j * 43, sel = j + top === (this.hover >= 0 ? this.hover : this.selected);
          this.rect(30, r, 548, 40, sel ? ink : j % 2 ? '#f8e6c6' : paper);
          this.text(this.tab === OUTINGS ? '✦' : book.visited.has(p.id) ? '✓' : '◆', 41, r + 26, 14, sel ? '#ffca82' : red);
          this.text(p.name, 66, r + 26, 17, sel ? paper : ink, 193, false, true);
          this.text(p.address, 269, r + 25, 13, sel ? '#a5dbd1' : '#4f6565', 184);
          this.text(Math.round(metres(pos, p.door)) + ' 米', 560, r + 26, 15, sel ? paper : teal, 95, true, true);
        }
        if (!this.nearby.length) this.text('这里的每一扇门，你都走过了。', 49, 252, 21, teal);
        const dest = this.game.world.city.places.find(p => p.id === book.delivery?.to);
        this.text(dest ? 'F   继续派送到 ' + dest.name : 'C   查看明信片册', 36, 483, 15, red, 277, false, true);
        this.text('L   末班船  ' + book.log + ' / 4', 331, 483, 15, teal, 149, false, true);
        this.text((this.nearby.length ? this.selected + 1 : 0) + '  /  ' + this.nearby.length, 568, 483, 14, ink, 140, true);
        foot = 'A D 分类  W S 选择  E 导航  Y 直升机  N 飞机  B 码头  J 收起';
      }
    } else if (this.page === 'album') {
      const i = this.selected, has = book.prints.has(i);
      if (has) this.image(i, 77, 112, 456, 304);
      else {
        this.rect(77, 112, 456, 304, '#e4d3b4');
        this.text('寻找画框上的菱形标记', 195, 248, 20, ink);
        this.text(['公寓或画廊', '酒店或画廊', '冲浪社或救生站', '舞厅或栈桥小屋'][i], 196, 294, 17, teal);
      }
      this.text('0' + (i + 1) + '    ' + PRINT_NAMES[i], 76, 461, 22, ink, 315, false, true);
      this.text(has ? '已盖章' : '待收集', 534, 461, 18, red, 150, true, true);
      foot = 'A D  翻页        退格  手册        J  收起';
    } else if (this.page === 'activity' && this.activity) {
      this.text(this.message, 36, 138, 17, ink, 535, false, true);
      g.save();
      g.translate(77, 169);
      this.activity.draw(g);
      g.restore();
      const arcade = this.activity.kind === 'arcade';
      this.text(arcade ? '击碎 ' + this.activity.score + ' / 24     剩余 ' + this.activity.arcade.life + ' 球' : '得分   ' + this.activity.score, 77, 450, 19, teal, 400, false, true);
      this.text(arcade ? '最佳  ' + book.best : 'COAST  /  01', 532, 450, 15, red, 162, true);
      foot = (arcade ? '击碎 5 块即可领取奖励       ' : '') + 'J  退出挑战';
    } else {
      const lines = this.message.split('\n');
      for (const [i, text] of lines.entries()) this.text(text, 39, y + 129 + i * 32, 18, ink, 529);
      if (this.page === 'choice') {
        for (const [i, text] of this.choices.entries()) {
          const ty = y + 153 + (lines.length - 1) * 32 + i * this.choiceHeight, chosen = i === (this.hover >= 0 ? this.hover : this.selected);
          this.rect(35, ty, 535, this.choiceHeight - 4, chosen ? teal : '#f8e6c6');
          this.text((chosen ? '▸  ' : '    ') + text, 45, ty + Math.round(this.choiceHeight / 2) + 4, 16, chosen ? paper : ink, 509, false, true);
        }
        foot = 'W S  选择          E  确认          J  取消';
      } else {
        this.rect(41, bottom - 89, 76, 3, red);
        this.text('VICE COAST   /   海湾生活', 134, bottom - 82, 14, teal);
      }
    }
    this.rect(9, bottom - 48, 592, 48, ink);
    this.text(foot, 36, bottom - 18, 15, '#ffe6b4', 540, false, true);
  }
  dispose(): void {
    this.close();
    this.atlas.onload = null;
    this.relock = false;
    for (const img of this.previews.values()) img.onload = null;
    this.previews.clear();
    this.canvas.remove();
    this.prompt.remove();
  }
}
