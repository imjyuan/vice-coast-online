import type { Game } from '../core/Game';
import type { GameState } from '../core/GameState';
import { UiConfig } from '../systems/ui/config';
import { BLIP_STYLES, LEGEND_KINDS } from './blipStyles';
import { el, setText, toggleClass, type UiComponent } from './dom';
import './fullmap.css';
import {
  drawBlips,
  drawPlayerArrow,
  drawRoute,
  drawStaticLayer,
  drawWantedAreas,
  toScreen,
  toWorld,
  UnitDots,
  type MapView,
} from './MapDraw';
import { chartFurniture } from './CoastChart';
import { MapFinder } from './MapFinder';
import type { MapLayer } from './MapLayer';

const F = UiConfig.map;

/**
 * Full-screen pannable map (M). Left click places a waypoint, clicking the existing
 * waypoint clears it. Input blocking and pointer lock are handled by the UI system.
 */
export class FullMap implements UiComponent {
  readonly el: HTMLElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly finder: MapFinder;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly legend: HTMLElement;
  private readonly coords: HTMLElement;
  private readonly units: UnitDots;
  private readonly view: MapView = { cx: 0, cy: 0, wx: 0, wz: 0, zoom: F.startZoom, cos: 1, sin: 0 };
  private readonly world = { x: 0, z: 0 };
  private dpr = 1;
  private dragging = false;
  private dragMoved = 0;
  private readonly pointers = new Map<number, {x:number; y:number}>();
  private readonly home = {x:0,z:0};
  private legendCount = -1;
  private lastCoords = '';
  visible = false;
  /** Set by the UI system so Esc/M and the close path share one implementation. */
  onClose: (() => void) | null = null;

  constructor(
    private readonly game: Game,
    private readonly layer: MapLayer,
  ) {
    this.el = el('div', 'fullmap');
    this.el.hidden = true;
    this.canvas = el('canvas');
    const side = el('div', 'fullmap-side');
    this.legend = el('div', 'fullmap-legend');
    this.finder = new MapFinder(game, side, this.legend, p => {
      this.view.wx = p.x;
      this.view.wz = p.z;
    }, () => this.close());
    const hints = el('div', 'fullmap-hints');
    hints.textContent = '点击导航　拖动平移　滚轮缩放　M 关闭';
    side.appendChild(hints);
    this.coords = el('div', 'fullmap-coords');
    const tools = el('div','map-tools');
    const action = (symbol:string, title:string, run:()=>void) => {
      const button = el('button',undefined,symbol);
      button.type = 'button';
      button.title = title;
      button.setAttribute('aria-label',title);
      button.onclick = run;
      tools.append(button);
    };
    action('+','放大',()=>this.scaleBy(1.45));
    action('−','缩小',()=>this.scaleBy(1/1.45));
    action('定位','回到我的位置',()=>{
      this.view.wx=this.home.x;
      this.view.wz=this.home.z;
      this.view.zoom=1.85*this.dpr;
    });
    action('全岛','查看全岛',()=>this.overview());
    this.el.append(this.canvas, side, this.coords, tools);
    const ctx = this.canvas.getContext('2d');
    if (!ctx) throw new Error('2d canvas unavailable for the full map');
    this.ctx = ctx;
    this.units = new UnitDots(game);
    this.bind();
    window.addEventListener('resize', this.resize);
  }

  private bind(): void {
    const c = this.canvas;
    c.addEventListener('pointerdown', e => {
      if (e.button!==0 || this.pointers.size>=2) return;
      c.setPointerCapture(e.pointerId);
      this.pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
      this.dragging=true;
      this.dragMoved=this.pointers.size>1 ? F.clickSlop+1 : 0;
      toggleClass(this.el,'dragging',true);
    });
    c.addEventListener('pointermove', e => {
      if (!this.visible) return;
      this.updateCoords(e.clientX,e.clientY);
      const prev=this.pointers.get(e.pointerId);
      if (!prev) return;
      let dx=e.clientX-prev.x, dy=e.clientY-prev.y;
      this.dragMoved+=Math.abs(dx)+Math.abs(dy);
      if (this.pointers.size===2) {
        for (const p of this.pointers.values()) {
          if (p===prev) continue;
          const before=Math.hypot(prev.x-p.x,prev.y-p.y);
          const after=Math.hypot(e.clientX-p.x,e.clientY-p.y);
          if (before>3 && after>3) this.zoomAt((p.x+prev.x)/2,(p.y+prev.y)/2,after/before);
          dx*=.5;
          dy*=.5;
        }
      }
      prev.x=e.clientX;
      prev.y=e.clientY;
      this.view.wx-=dx*this.dpr/this.view.zoom;
      this.view.wz-=dy*this.dpr/this.view.zoom;
    });
    const release = (e:PointerEvent) => {
      if (!this.pointers.delete(e.pointerId) || this.pointers.size) return;
      this.dragging=false;
      toggleClass(this.el,'dragging',false);
      if (e.type==='pointerup' && this.dragMoved<=F.clickSlop) this.click(e.clientX,e.clientY);
    };
    c.addEventListener('pointerup',release);
    c.addEventListener('pointercancel',release);
    c.addEventListener('lostpointercapture',release);
    c.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const factor = e.deltaY > 0 ? 1 / F.wheelZoomFactor : F.wheelZoomFactor;
        this.zoomAt(e.clientX, e.clientY, factor);
      },
      { passive: false },
    );
    c.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  private readonly resize = (): void => {
    if (!this.visible) return;
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    const rect = this.canvas.getBoundingClientRect();
    this.canvas.width = Math.max(1, Math.round(rect.width * this.dpr));
    this.canvas.height = Math.max(1, Math.round(rect.height * this.dpr));
  };

  open(): void {
    if (this.visible) return;
    this.visible = true;
    this.el.hidden = false;
    this.resize();
    const indoorLandmark = this.game.state.interior ? this.game.interiors?.framework.landmarkFor(this.game.state.interior) : undefined;
    const p = indoorLandmark ? indoorLandmark.door : this.game.state.playerPos;
    this.view.wx = p.x;
    this.view.wz = p.z;
    this.view.zoom = F.startZoom * this.dpr;
    this.legendCount = -1;
    this.home.x = p.x;
    this.home.z = p.z;
    this.finder.open(p);
    if (this.canvas.height / this.dpr >= 540 && this.canvas.width / this.dpr >= 660 &&
      p.x>=480 && p.x<=1020 && Math.abs(p.z)<435) this.overview();
    this.coords.textContent = this.lastCoords = '';
    this.game.audio.play('ui.map.open');
  }

  close(): void {
    if (!this.visible) return;
    this.visible = false;
    this.el.hidden = true;
    this.finder.clear();
    this.pointers.clear();
    toggleClass(this.el, 'dragging', false);
    this.dragging = false;
    this.game.audio.play('ui.close');
    this.onClose?.();
  }

  toggle(): void {
    if (this.visible) this.close();
    else this.open();
  }

  private overview(): void {
    const v=this.view;
    v.wx=755;
    v.wz=0;
    v.zoom=Math.max(F.minZoom*this.dpr,Math.min(this.canvas.width/750,this.canvas.height/940));
  }

  private scaleBy(factor: number): void {
    this.view.zoom=Math.max(F.minZoom*this.dpr, Math.min(this.view.zoom*factor,F.maxZoom*this.dpr));
  }

  private zoomAt(clientX: number, clientY: number, factor: number): void {
    const rect = this.canvas.getBoundingClientRect();
    const sx = (clientX - rect.left) * this.dpr;
    const sy = (clientY - rect.top) * this.dpr;
    const before = toWorld(this.view, sx, sy, this.world);
    const bx = before.x;
    const bz = before.z;
    this.scaleBy(factor);
    // Keep the world point under the cursor fixed while zooming.
    const after = toWorld(this.view, sx, sy, this.world);
    this.view.wx += bx - after.x;
    this.view.wz += bz - after.z;
  }

  private click(clientX: number, clientY: number): void {
    const nav = this.game.navigation;
    if (!nav) return;
    const rect = this.canvas.getBoundingClientRect();
    const w = toWorld(this.view, (clientX - rect.left) * this.dpr, (clientY - rect.top) * this.dpr, this.world);
    const radius = 9 * this.dpr / this.view.zoom;
    if (this.finder.hover(w.x, w.z, radius, true)) return;
    const current = nav.waypoint;
    if (current && Math.hypot(current.x - w.x, current.z - w.z) < Math.min(F.clearRadius, radius)) {
      nav.setWaypoint(null);
      this.game.audio.play('ui.back');
      return;
    }
    nav.setWaypoint({ x: w.x, y: 0, z: w.z });
    this.game.audio.play('ui.map.pin');
  }

  private updateCoords(clientX: number, clientY: number): void {
    const rect = this.canvas.getBoundingClientRect();
    const w = toWorld(this.view, (clientX - rect.left) * this.dpr, (clientY - rect.top) * this.dpr, this.world);
    if (clientX > rect.right || clientY > rect.bottom || this.dragging) return;
    const hit = this.finder.hover(w.x, w.z, 9 * this.dpr / this.view.zoom);
    toggleClass(this.el, 'over-place', hit);
    const district = this.game.systems.has('world') ? this.game.world.districtAt({ x: w.x, y: 0, z: w.z }) : null;
    const text = `${Math.round(w.x)}, ${Math.round(w.z)}  ${district ? district.name : '海湾'}`;
    if (text !== this.lastCoords) {
      this.lastCoords = text;
      setText(this.coords, text);
    }
  }

  update(state: GameState): void {
    if (!this.visible) return;
    if (state.blips.length !== this.legendCount) this.rebuildLegend(state);
    const ctx = this.ctx;
    const w = this.canvas.width;
    const h = this.canvas.height;
    const view = this.view;
    view.cx = w / 2;
    view.cy = h / 2;
    view.cos = 1;
    view.sin = 0;
    ctx.fillStyle = F.colors.water;
    ctx.fillRect(0, 0, w, h);
    drawStaticLayer(ctx, view, this.layer);
    drawWantedAreas(ctx, view, state.wanted, this.game.time.realElapsed);
    drawRoute(ctx, view, state.route, F.routeWidth * this.dpr, F.colors.route);
    this.finder.pins(ctx,view,this.dpr);
    drawBlips(ctx, view, state.blips, (F.blipSize + 4) * this.dpr, null, 0, view.zoom >= this.dpr * 1.55);
    this.units.draw(ctx, view, 4000, 3 * this.dpr, 200);
    const indoorLandmark = state.interior ? this.game.interiors?.framework.landmarkFor(state.interior) : undefined;
    const p = toScreen(view, indoorLandmark ? indoorLandmark.door.x : state.playerPos.x, indoorLandmark ? indoorLandmark.door.z : state.playerPos.z);
    // Heading 0 faces +Z (screen down): the screen angle of the forward vector (sin h, cos h).
    drawPlayerArrow(ctx, p.x, p.y, Math.atan2(Math.cos(state.playerHeading), Math.sin(state.playerHeading)), 9 * this.dpr);
    chartFurniture(ctx,view,this.dpr);
    this.finder.sync();
    this.finder.draw(ctx,view,this.dpr);
  }

  private rebuildLegend(state: GameState): void {
    this.legendCount = state.blips.length;
    this.legend.replaceChildren();
    const present = new Set(state.blips.map((b) => b.kind));
    for (const kind of LEGEND_KINDS) {
      const style = BLIP_STYLES[kind];
      const row = el('div', 'fullmap-legend-row');
      if (!present.has(kind)) row.classList.add('dim');
      const glyph = el('span', `fullmap-legend-glyph${style.shape === 'dot' ? ' dot' : ''}`);
      glyph.style.background = style.color;
      glyph.style.color = style.glyphColor;
      if (style.shape === 'square') glyph.textContent = style.glyph === 'label' ? 'A' : style.glyph;
      if (style.shape === 'pin') glyph.textContent = '\u25BC';
      row.append(glyph, el('span', undefined, style.legend));
      this.legend.appendChild(row);
    }
    for (const b of state.blips) {
      if (b.kind !== 'mission' && b.kind !== 'contact') continue;
      const style = BLIP_STYLES[b.kind];
      const row = el('div', 'fullmap-legend-row');
      const glyph = el('span', 'fullmap-legend-glyph', b.label ? b.label.charAt(0).toUpperCase() : '!');
      glyph.style.background = style.color;
      row.append(glyph, el('span', undefined, b.label ?? b.id));
      this.legend.appendChild(row);
    }
  }

  dispose(): void {
    window.removeEventListener('resize', this.resize);
    this.el.remove();
  }
}
