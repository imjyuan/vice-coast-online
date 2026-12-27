import type { V3 } from '../../core/entities';
import { CEILING, shortest, type FlightModel } from './FlightModel';
import { GATES, type Tour } from './Tour';
import './flight.css';

const modes = ['追尾', '座舱', '侧拍'];
const compass = ['北','东北','东','东南','南','西南','西','西北'];
const text = (node: HTMLElement, value: string) => {
  if (node.textContent !== value) node.textContent = value;
};

export class Instruments {
  readonly root = document.createElement('section');
  private readonly name = document.createElement('span');
  private readonly speed = document.createElement('b');
  private readonly altitude = document.createElement('b');
  private readonly direction = document.createElement('span');
  private readonly arrow = document.createElement('i');
  private readonly bearing = document.createElement('span');
  private readonly tip = document.createElement('div');
  private readonly help = document.createElement('div');
  private readonly horizon = document.createElement('div');

  constructor() {
    const layout = this.root;
    layout.id = 'flight';
    layout.hidden = true;
    layout.setAttribute('aria-label', '飞行仪表');
    const panel = document.createElement('div');
    panel.className = 'flight-bar';
    this.arrow.textContent = '↑';
    this.horizon.className = 'flight-horizon';
    this.tip.className = 'flight-tip';
    this.help.className = 'flight-help';
    panel.append(this.name, this.speed, this.altitude, this.direction, this.arrow, this.bearing);
    layout.append(panel, this.horizon, this.tip, this.help);
    document.body.append(layout);
  }

  show(model: FlightModel, tour: Tour, base: V3, camera: number): void {
    const { x, y, z, speed, climb, heading, helicopter, stopped, onSurface } = model;
    const target = tour.goal ?? base;
    const dx = target.x - x, dz = target.z - z;
    const turn = shortest(Math.atan2(dx, dz) - heading);
    const distance = Math.round(Math.hypot(dx, dz));
    const degrees = Math.round((540 - heading * 180 / Math.PI) % 360) % 360;
    const vertical = climb > .46 ? ' ↗' : climb < -.46 ? ' ↘' : '';
    text(this.name, helicopter ? '红鹭  01' : '海燕  02');
    text(this.speed, Math.round(speed * 3.6) + ' km/h');
    text(this.altitude, Math.round(Math.max(y, 0)) + ' m' + vertical);
    text(this.direction, compass[Math.round(degrees / 45) % 8] + ' ' + String(degrees).padStart(3, '0') + '°');
    text(this.arrow, distance < 9 ? '·' : '↑');
    this.arrow.style.transform = 'rotate(' + (-turn) + 'rad)';
    text(this.bearing, (tour.goal ? (tour.passed + 1) + '/' + GATES.length : '空港') + '  ' + distance + ' m');
    const mode = camera === 1 ? 'cockpit' : 'active';
    if (document.body.dataset.flying !== mode) document.body.dataset.flying = mode;
    this.horizon.hidden = camera !== 1;
    this.horizon.style.transform = 'translate(-50%, -50%) rotate(' + model.roll + 'rad)';
    const tip = model.returning ? '已到外海边界，正在转回海岸'
      : model.assist > 0 ? helicopter ? '地形保护  ·  在开阔地悬停后下降' : '地形保护  ·  水上飞机请降落在开阔海面'
      : y > CEILING - 1 ? '已到飞行高度上限'
      : stopped ? helicopter ? '空格  垂直起飞      E  下机' : '按住 W 滑跑起飞      E  返回栈桥'
      : onSurface ? 'W  加速至 80 km/h 起飞     S  水面刹车'
      : tour.goal ? '目标高度  ' + target.y + ' m     ·     ' + tour.elapsed.toFixed(1) + ' s     ·     R  结束挑战'
      : y < 9 ? helicopter ? '松开 W 悬停  ·  按住 Shift 降落' : '空格抬头爬升  ·  S 减速后在水面降落'
      : '离地  ' + Math.round(model.height) + ' m      ·      R  环岛穿环';
    text(this.tip, tip);
    text(this.help, (helicopter ? 'W S  前后' : 'W S  油门') +
      '     A D  转向     空格  上升     Shift  下降     C  ' + modes[camera] + '     J  返航');
  }

  visible(value: boolean): void {
    this.root.hidden = !value;
    if (value) document.body.dataset.flying = 'active';
    else delete document.body.dataset.flying;
  }

  dispose(): void { this.visible(false); this.root.remove(); }
}
