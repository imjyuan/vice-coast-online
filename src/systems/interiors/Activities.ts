import type { Input } from '../../core/Input';

export type Challenge = 'coffee' | 'arcade' | 'signal' | 'dance' | 'exercise' | 'bouquet' | 'repair' | 'dispatch';
const titles: Record<Challenge, string> = {
  coffee: '海盐拿铁', arcade: '栈桥弹球', signal: '调谐电台', dance: '霓虹舞步', exercise: '节奏训练',
  bouquet: '晚霞花束', repair: '维修工单', dispatch: '沿岸巡逻电报',
};
const keys = ['W', 'A', 'S', 'D'];
const instructions: Record<Challenge, string> = {
  coffee: '指针进入金色区域时按 E，完成研磨、萃取和打奶泡。',
  arcade: '按住 A 或 D 移动挡板，击碎全部彩砖。',
  signal: '用 E 锁定三个金色频段，接通海岸电台。',
  dance: '光点经过金色区域时按 E，连续踩准节拍。',
  exercise: '在金色区域按 E，完成三组训练。',
  repair: '记住工位顺序，提示熄灭后用 W A S D 复现。',
  bouquet: '记住花材顺序，提示熄灭后用 W A S D 配花。',
  dispatch: '记住电报顺序，提示熄灭后用 W A S D 回复。',
};
const bands = ['#ff8764', '#ffcc76', '#6bdcc9'];

/** Pure, bounded arcade simulation. Physics uses substeps even on slow GPUs. */
export class Breakwater {
  x = 228;
  y = 121;
  vx = 141;
  vy = 162;
  paddle = 228;
  life = 3;
  readonly tiles = Array.from({ length: 24 }, () => true);
  get broken(): number { return this.tiles.filter(v => !v).length; }
  step(dt: number, axis: number): void {
    while (dt > 0 && this.life > 0 && this.broken < 24) {
      const step = Math.min(1 / 120, dt);
      dt -= step;
      this.paddle = Math.max(51, Math.min(405, this.paddle + axis * 370 * step));
      const beforeY = this.y;
      this.x += this.vx * step;
      this.y += this.vy * step;
      if ((this.x <= 6 && this.vx < 0) || (this.x >= 450 && this.vx > 0)) this.vx *= -1;
      if (this.y <= 6 && this.vy < 0) this.vy *= -1;
      if (this.vy > 0 && this.y >= 207 && beforeY <= 207 && Math.abs(this.x - this.paddle) < 57) {
        this.vx = (this.x - this.paddle) * 3.58;
        this.vy = -Math.sqrt(242 ** 2 - this.vx ** 2);
      }
      for (let i = 0; i < 24; i++) {
        if (!this.tiles[i]) continue;
        const x = (i % 8) * 56 + 5, y = Math.floor(i / 8) * 23 + 17;
        if (this.x < x - 6 || this.x > x + 57 || this.y < y - 6 || this.y > y + 24) continue;
        this.tiles[i] = false;
        if (beforeY <= y - 6 || beforeY >= y + 24) this.vy *= -1;
        else this.vx *= -1;
        break;
      }
      if (this.y > 236) {
        this.life--;
        this.x = this.paddle;
        this.y = 149;
        this.vy = -181;
        this.vx = this.life % 2 ? 133 : -133;
      }
    }
  }
}

export class Activity {
  readonly title: string;
  readonly instruction: string;
  readonly arcade = new Breakwater();
  private readonly sequence: string[];
  private time = 0;
  private round = 0;
  private fails = 0;
  private total = 0;
  private flash = 0;
  private readonly memory: boolean;
  private readonly target: number;
  get done(): boolean {
    return this.kind === 'arcade' ? this.arcade.life === 0 || this.arcade.broken === 24
      : this.fails >= 3 || this.round >= this.target;
  }
  get score(): number { return this.kind === 'arcade' ? this.arcade.broken : this.total; }
  get passed(): boolean { return this.kind === 'arcade' ? this.arcade.broken >= 5 : this.round >= this.target; }
  get marker(): number { return .5 + .48 * Math.sin(this.time * (2.04 + .29 * this.round) - Math.PI / 2); }
  get zone(): number { return [.63, .347, .705, .291, .585][this.round % 5]; }
  get radius(): number { return .16 - this.round * .014; }

  constructor(readonly kind: Challenge, seed: number) {
    this.title = titles[kind];
    this.instruction = instructions[kind];
    this.memory = kind === 'repair' || kind === 'bouquet' || kind === 'dispatch';
    this.target = this.memory ? 5 : kind === 'dance' ? 4 : 3;
    this.sequence = Array.from({ length: this.target }, (_, i) => keys[(seed >>> (i * 3)) & 3]);
  }

  update(input: Pick<Input, 'isDown' | 'wasPressed'>, dt: number): void {
    if (this.done) return;
    this.time += dt;
    this.flash = Math.max(0, this.flash - dt);
    if (this.kind === 'arcade') {
      if (this.time > .64) this.arcade.step(dt, Number(input.isDown('KeyD')) - Number(input.isDown('KeyA')));
    } else if (this.memory) {
      if (this.time < 2.65) return;
      const key = keys.find(k => input.wasPressed('Key' + k));
      if (!key) return;
      if (this.sequence[this.round] === key) {
        this.total += 20;
        this.round++;
      } else {
        this.fails++;
        this.total = this.round = this.time = 0;
        this.flash = .3;
      }
    } else if (input.wasPressed('KeyE') && this.time > .21) {
      const d = Math.abs(this.marker - this.zone);
      if (d <= this.radius) {
        this.round++;
        this.total += Math.round((100 - d * 160) / this.target);
      } else { this.fails++; this.flash = .3; }
      this.time = 0;
    }
  }

  draw(g: CanvasRenderingContext2D): void {
    g.fillStyle = this.flash ? '#672d38' : '#0e2c38';
    g.fillRect(0, 0, 456, 232);
    g.textAlign = 'center';
    if (this.kind === 'arcade') {
      const a = this.arcade;
      for (let i = 0; i < 24; i++) if (a.tiles[i]) {
        g.fillStyle = bands[Math.floor(i / 8)];
        g.fillRect((i % 8) * 56 + 5, Math.floor(i / 8) * 23 + 17, 51, 18);
      }
      g.fillStyle = '#ffcc76';
      g.fillRect(a.paddle - 51, 213, 102, 9);
      g.fillStyle = '#fff5d7';
      g.beginPath(); g.arc(a.x, a.y, 6, 0, 2 * Math.PI); g.fill();
    } else if (this.memory) {
      g.font = '600 17px sans-serif';
      g.fillStyle = '#ffe6c1';
      g.fillText(this.time < 2.65 ? '记住顺序' : '现在复现', 228, 54);
      for (const [i, key] of this.sequence.entries()) {
        const x = 28 + i * 82;
        g.fillStyle = i < this.round ? bands[2] : this.time < 2.65 ? bands[1] : '#32515a';
        g.fillRect(x, 82, 70, 70);
        g.fillStyle = '#122e3b';
        g.font = 'bold 34px monospace';
        g.fillText(i < this.round || this.time < 2.65 ? key : '?', x + 35, 127);
      }
      g.fillStyle = bands[2];
      if (this.time < 2.65) g.fillRect(28, 179, 398 * (1 - this.time / 2.65), 3);
    } else {
      g.fillStyle = '#fff1cf';
      g.font = '600 20px sans-serif';
      g.fillText(this.kind === 'coffee' ? ['研磨咖啡豆', '萃取浓缩', '打奶泡'][this.round] : '第 ' + (this.round + 1) + ' 轮', 228, 64);
      g.fillStyle = '#385762';
      g.fillRect(28, 105, 400, 29);
      g.fillStyle = bands[1];
      g.fillRect(28 + 400 * (this.zone - this.radius), 105, 800 * this.radius, 29);
      g.fillStyle = '#fffaf4';
      g.fillRect(25 + 400 * this.marker, 94, 6, 51);
      for (let i = 0; i < this.target; i++) {
        g.fillStyle = i < this.round ? bands[2] : '#385762';
        g.fillRect(228 + (i - this.target / 2) * 42, 172, 35, 6);
      }
    }
    if (this.kind !== 'arcade') {
      g.font = '14px sans-serif';
      g.fillStyle = '#ffd4bb';
      g.fillText('剩余机会   ' + (3 - this.fails), 228, 211);
    }
  }
}
