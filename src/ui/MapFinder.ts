import type { Game } from '../core/Game';
import type { V3 } from '../core/entities';
import { outings } from '../systems/interiors/Destinations';
import { el, setText, toggleClass } from './dom';
import { mapDirectory, searchMap, type MapPlace, type MapResult, type MapFilter } from './MapDirectory';
import { toScreen, type MapView } from './MapDraw';

type Tab = MapFilter | 'legend';
const tabs = [['near','地点'], ['new','未探访'], ['trips','玩乐'], ['legend','图例']] as const;

/** The address book is built only while the map is open. Street pins, the
 * sidebar and the elevator use the same filtered set of destinations. */
export class MapFinder {
  private readonly field = el('input', 'map-search');
  private readonly tabs = el('div', 'map-tabs');
  private readonly quick = el('div', 'map-shortcuts');
  private readonly list = el('div', 'map-results');
  private readonly summary = el('div', 'map-summary');
  private readonly caption = el('span', 'fullmap-sub');
  private readonly cancel = el('button', 'map-cancel', '清除导航');
  private tab: Tab = 'near';
  private index: MapPlace[] = [];
  private results: MapResult[] = [];
  private active = -1;
  private origin: V3 = {x:0,y:0,z:0};
  private visited: ReadonlySet<string> = new Set();
  private readonly legend: HTMLElement;

  constructor(
    private readonly game: Game,
    side: HTMLElement,
    legend: HTMLElement,
    private readonly center: (pos: V3) => void,
    private readonly close: () => void,
  ) {
    this.legend = legend;
    const top = el('div','map-top');
    const head = el('div');
    head.append(el('h2', 'fullmap-title', '海岸地图'), this.caption);
    const end = el('button','map-end','×');
    end.setAttribute('aria-label','关闭地图');
    end.onclick = close;
    top.append(head,end);
    this.field.placeholder = '搜索门牌、店名或楼上活动';
    this.field.type = 'search';
    this.field.maxLength = 64;
    this.field.autocomplete = 'off';
    this.field.spellcheck = false;
    this.field.setAttribute('aria-label',this.field.placeholder);
    this.field.addEventListener('input', () => {
      if (this.tab === 'legend') this.tab = 'near';
      this.refresh();
    });
    this.field.addEventListener('keydown', e => {
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        if (this.field.value) { this.field.value = ''; this.refresh(); }
        else this.close();
      } else if (e.key === 'Enter' && this.results.length) {
        e.preventDefault();
        this.go(this.results[Math.max(0,this.active)]);
      } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        e.preventDefault();
        if (!this.results.length) return;
        const i = Math.max(0, Math.min(this.results.length-1,this.active + (e.key === 'ArrowUp' ? -1 : 1)));
        this.select(i,true);
        this.list.children[i].scrollIntoView({block:'nearest'});
      }
    });
    for (const [id,name] of tabs) {
      const button = el('button',undefined,name);
      button.onclick = () => {
        this.tab = id;
        this.field.value = '';
        this.center(this.origin);
        this.refresh();
      };
      this.tabs.append(button);
    }
    for (const term of ['空港','武器','台球','水族','影院','天台','公寓']) {
      const button = el('button',undefined,term);
      button.onclick = () => {
        this.tab = 'near';
        this.field.value = this.field.value === term ? '' : term;
        this.refresh();
      };
      this.quick.append(button);
    }
    this.cancel.onclick = () => {
      this.game.navigation?.setWaypoint(null);
      this.game.audio.play('ui.back');
      this.cancel.hidden = true;
    };
    this.summary.setAttribute('aria-live','polite');
    const status = el('div','map-status');
    status.append(this.summary,this.cancel);
    side.append(top,this.field,this.tabs,this.quick,status,this.list,this.legend);
  }

  open(from: V3): void {
    this.origin = { x:from.x, y:from.y, z:from.z };
    this.tab = 'near';
    this.field.value = '';
    const places = this.game.world.city.places;
    const book = this.game.interiors?.life.journal;
    this.visited = book?.visited ?? new Set();
    this.index = mapDirectory(places, outings(this.game, from));
    setText(this.caption, '探访 ' + this.visited.size + ' / ' + places.length + '　楼层 ' + (book?.floors.size ?? 0) + ' / ' +
      this.index.reduce((n,p) => n + p.levels.filter(l => l.floor.stop !== 'RF').length,0));
    this.refresh();
  }

  clear(): void {
    this.field.blur();
    this.results = [];
    this.index = [];
    this.list.replaceChildren();
  }

  private refresh(): void {
    this.legend.hidden = this.tab !== 'legend';
    this.list.hidden = this.tab === 'legend';
    this.quick.hidden = this.tab === 'legend' || this.tab === 'trips';
    this.cancel.hidden = !this.game.navigation?.waypoint;
    for (let i=0; i<tabs.length; i++) {
      this.tabs.children[i].setAttribute('aria-pressed', String(tabs[i][0] === this.tab));
    }
    for (const b of Array.from(this.quick.children)) b.setAttribute('aria-pressed', String(this.field.value === b.textContent));
    this.active = -1;
    this.results = this.tab === 'legend' ? [] : searchMap(this.index, this.origin, this.visited, this.field.value, this.tab);
    this.list.replaceChildren();
    this.list.scrollTop = 0;
    setText(this.summary,this.tab === 'legend' ? '城市标记' : this.results.length + ' 处 · 由近到远');
    if (this.tab === 'legend') return;
    const fragment = document.createDocumentFragment();
    for (const [i, hit] of this.results.entries()) {
      const row = el('button','map-place');
      row.dataset.address = hit.destination.id;
      if (hit.floor) row.dataset.stop = hit.floor.stop;
      row.title = hit.destination.name + ' · ' + hit.detail + ' · 点击导航';
      const text = el('span','map-copy');
      text.append(el('strong',undefined,hit.destination.name), el('small',undefined,hit.detail));
      const dot = el('span','map-dot',hit.visited ? '✓' : hit.venue ? '◇' : '✦');
      if (hit.visited) dot.classList.add('seen');
      const metres = Math.round(hit.distance);
      row.append(dot, text, el('span','map-metres',metres < 1000 ? metres+' m' : (metres/1000).toFixed(1)+' km'));
      row.onpointerenter = () => this.select(i,true);
      row.onfocus = () => this.select(i,true);
      row.onclick = () => this.go(hit);
      fragment.append(row);
    }
    if (!this.results.length) {
      fragment.append(el('div','map-none', this.field.value ? '没有匹配的地点，试试其他关键词。' : '这一页的地点都已探访。'));
    }
    this.list.append(fragment);
    const search = !!this.field.value.trim();
    if (search && this.results.length) this.select(0,true);
    else if (!search) this.center(this.origin);
  }

  private go(hit: MapResult): void {
    const { destination:p, floor } = hit;
    const room = this.game.interiors?.life.visit;
    if (room?.place.id === p.id && ((!floor && !room.floor) || (floor && floor.stop === room.floor?.number + 'F'))) {
      this.game.navigation?.setWaypoint(null);
      this.close();
      this.game.ui?.notify('已在目的地 · ' + p.name, 'info');
      return;
    }
    this.game.navigation?.setWaypoint(p.door, p.arrival ?? 1.75, floor);
    this.game.audio.play('ui.map.pin');
    this.close();
    const hint = this.game.state.interior && room?.place.id !== p.id ? '请先出门　' : '';
    this.game.ui?.notify(hint + '前往 ' + p.name + (floor ? ' · ' + hit.detail : ''),'info');
  }

  private select(i: number, recenter: boolean): void {
    if (i === this.active) return;
    if (this.active >= 0) toggleClass(this.list.children[this.active] as HTMLElement,'active',false);
    this.active = i;
    if (i < 0) return;
    const row = this.list.children[i] as HTMLElement;
    toggleClass(row,'active',true);
    if (recenter) this.center(this.results[i].destination.door);
  }

  hover(x: number, z: number, radius: number, click = false): boolean {
    let best = radius ** 2, i = -1;
    for (let k=0; k<this.results.length; k++) {
      const p = this.results[k].destination.door;
      const d = (p.x-x)**2 + (p.z-z)**2;
      if (d < best) { best = d; i = k; }
    }
    if (i >= 0 && click) {
      const hit = this.results[i];
      const nav = this.game.navigation;
      const current = nav?.waypoint;
      const p = hit.destination.door;
      if (current && Math.hypot(current.x-p.x,current.z-p.z) < .05 && nav.floorTarget?.stop === hit.floor?.stop) {
        nav.setWaypoint(null);
        this.game.audio.play('ui.back');
      } else this.go(hit);
    } else if (i !== this.active) {
      this.select(i,false);
      if (i >= 0) this.list.children[i].scrollIntoView({block:'nearest'});
    }
    return i >= 0;
  }

  sync(): void {
    const hidden = !this.game.navigation?.waypoint;
    if (this.cancel.hidden !== hidden) this.cancel.hidden = hidden;
  }

  pins(ctx: CanvasRenderingContext2D, view: MapView, dpr: number): void {
    const scale = view.zoom / dpr;
    const w = ctx.canvas.width, h = ctx.canvas.height;
    const size = (scale < .65 ? 2.7 : scale < 1.5 ? 4.2 : 5.2) * dpr;
    ctx.save();
    ctx.lineWidth = dpr * 1.35;
    for (const hit of this.results) {
      const {x,z} = hit.destination.door;
      const at = toScreen(view,x,z);
      if (at.x < -size || at.x > w+size || at.y < -size || at.y > h+size) continue;
      ctx.beginPath();
      ctx.arc(at.x,at.y,size,0,Math.PI*2);
      ctx.fillStyle = hit.visited ? '#4ee3bf' : hit.venue ? '#fff5d6' : '#faaf59';
      ctx.fill();
      ctx.strokeStyle = '#10464c';
      ctx.stroke();
    }
    ctx.restore();
  }

  draw(ctx: CanvasRenderingContext2D, view: MapView, dpr: number): void {
    const focused = this.results[this.active];
    const w = ctx.canvas.width, h = ctx.canvas.height;
    ctx.save();
    if (focused) {
      const dest = focused.destination;
      const {x,y} = toScreen(view,dest.door.x,dest.door.z);
      if (x >= 0 && x <= w && y >= 0 && y <= h) {
        ctx.strokeStyle = '#04343a';
        ctx.lineWidth = 3.4*dpr;
        ctx.beginPath();
        ctx.arc(x,y,12*dpr,0,Math.PI*2);
        ctx.stroke();
        ctx.lineWidth = 1.8*dpr;
        ctx.strokeStyle = '#ffca70';
        ctx.stroke();
        const extra = focused.floor ? '  ·  ' + focused.detail : '';
        const line = dest.name + extra;
        ctx.font = 'bold '+14*dpr+'px "Microsoft YaHei", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const width = Math.min(w-12*dpr,ctx.measureText(line).width + 28*dpr);
        const left = Math.max(6*dpr,Math.min(x-width/2,w-width-6*dpr)), top = y < 63*dpr ? y+21*dpr : y-55*dpr;
        ctx.beginPath();
        ctx.roundRect(left,top,width,33*dpr,7*dpr);
        ctx.fillStyle = '#0e3639';
        ctx.fill();
        ctx.fillStyle = '#ffdd99';
        ctx.fillText(line,left+width/2,top+17*dpr,Math.max(1,width-16*dpr));
      }
    }
    ctx.restore();
  }
}
