import type { Game } from '../core/Game';
import type { GameState } from '../core/GameState';
import { UiConfig } from '../systems/ui/config';
import { CONTROLS_ON_FOOT, CONTROLS_VEHICLE, type ControlRow } from './controlsData';
import { el, setText, setVisible, type UiComponent } from './dom';
import { formatCash, formatDuration } from './format';
import './menu.css';
import { MenuNav } from './MenuNav';
import './pause-menu.css';
import { SettingsPanel } from './Settings';

export interface PauseActions {
  resume(): void;
  openMap(): void;
  quitToTitle(): void;
  notify(text: string, kind: 'info' | 'warning'): void;
  /** Re-grab the mouse; only valid from a click/Enter handler (user gesture). */
  relockPointer(): void;
}

type Panel = 'stats' | 'settings' | 'controls' | null;

interface StatRow {
  label: string;
  value: () => string;
  el?: HTMLElement;
}

/** Esc menu: left column of actions, right column for stats / settings / controls. */
export class PauseMenu implements UiComponent {
  readonly el: HTMLElement;
  readonly settings: SettingsPanel;
  visible = false;
  private readonly nav = new MenuNav();
  private readonly panels: Record<Exclude<Panel, null>, HTMLElement>;
  private readonly clockEl: HTMLElement;
  private readonly abortButton: HTMLButtonElement;
  private readonly statRows: StatRow[];
  private statsTimer = 0;
  private panel: Panel = null;

  constructor(
    private readonly game: Game,
    private readonly actions: PauseActions,
  ) {
    this.el = el('div', 'pause');
    this.el.hidden = true;
    const left = el('div', 'pause-left');
    left.append(el('h1', 'menu-heading', '莱昂尼达'), el('div', 'menu-subheading', '游戏已暂停'));
    const buttons = el('div', 'pause-buttons');
    const items: HTMLButtonElement[] = [
      this.button(buttons, '继续游戏', () => {
        actions.resume();
        actions.relockPointer();
      }),
      this.button(buttons, '城市地图', () => actions.openMap()),
      this.button(buttons, '玩家数据', () => this.showPanel('stats')),
      this.button(buttons, '系统设置', () => this.showPanel('settings')),
      this.button(buttons, '保存进度', () => this.save()),
      this.button(buttons, '读取存档', () => this.load()),
      this.button(buttons, '按键操作', () => this.showPanel('controls')),
      this.button(buttons, '放弃任务', () => {
        game.missions?.abort();
        actions.resume();
        actions.relockPointer();
      }),
      this.button(buttons, '返回主菜单', () => actions.quitToTitle()),
    ];
    this.abortButton = items[items.length - 2];
    this.refreshAbort();
    this.nav.setItems(items);
    this.nav.onMove = () => game.audio.play('ui.blip', { volume: 0.5 });
    this.clockEl = el('div', 'pause-clock');
    left.append(buttons, this.clockEl);

    const right = el('div', 'pause-right');
    this.settings = new SettingsPanel(game);
    this.statRows = [
      { label: '现金', value: () => formatCash(game.state.cash) },
      { label: '累计收入', value: () => formatCash(game.state.stats.cashEarned ?? 0) },
      { label: '累计消费', value: () => formatCash(game.state.stats.cashSpent ?? 0) },
      { label: '击杀数', value: () => `${game.state.stats.kills ?? 0}` },
      { label: '开火次数', value: () => `${game.state.stats.shotsFired ?? 0}` },
      { label: '完成任务', value: () => `${game.state.stats.missionsPassed ?? 0}` },
      { label: '通缉热度', value: () => `${Math.round(game.wanted?.heat ?? 0)} / 100` },
      { label: '游玩时长', value: () => formatDuration(game.time.realElapsed) },
      { label: '当前天数', value: () => `第 ${game.time.day} 天` },
    ];
    this.panels = {
      stats: this.panelShell('玩家数据', this.statsTable()),
      settings: this.panelShell('系统设置', this.settings.el),
      controls: this.panelShell('按键操作', this.controlsTable()),
    };
    right.append(this.panels.stats, this.panels.settings, this.panels.controls);
    this.el.append(left, right);
  }

  private button(parent: HTMLElement, label: string, onClick: () => void): HTMLButtonElement {
    const b = el('button', 'menu-button', label);
    b.addEventListener('click', () => {
      this.game.audio.play('ui.select');
      onClick();
    });
    parent.appendChild(b);
    return b;
  }

  private panelShell(title: string, body: HTMLElement): HTMLElement {
    const panel = el('div', 'pause-panel');
    panel.hidden = true;
    panel.append(el('div', 'pause-panel-title', title), body);
    return panel;
  }

  private statsTable(): HTMLElement {
    const table = el('table', 'menu-table');
    for (const row of this.statRows) {
      const tr = el('tr');
      const value = el('td', 'value', row.value());
      row.el = value;
      tr.append(el('td', undefined, row.label), value);
      table.appendChild(tr);
    }
    return table;
  }

  private controlsTable(): HTMLElement {
    const wrap = el('div');
    wrap.append(controlsSection('步行操作', CONTROLS_ON_FOOT), controlsSection('载具驾驶', CONTROLS_VEHICLE));
    return wrap;
  }

  private showPanel(panel: Panel): void {
    this.panel = panel;
    for (const key of ['stats', 'settings', 'controls'] as const) setVisible(this.panels[key], key === panel);
    if (panel === 'stats') this.refreshStats();
  }

  private refreshStats(): void {
    for (const row of this.statRows) if (row.el) setText(row.el, row.value());
  }

  /** "Abort mission" only exists while a mission runs; disabled too so MenuNav skips it. */
  private refreshAbort(): void {
    const show = (this.game.missions?.active ?? null) !== null;
    const b = this.abortButton;
    if (b.disabled === !show) return;
    b.disabled = !show;
    // `.menu-button` is `display: block`, which beats the `hidden` attribute.
    b.style.display = show ? '' : 'none';
  }

  private save(): void {
    if (!this.game.save.save()) this.actions.notify('保存失败', 'warning');
    else this.game.audio.play('ui.save');
  }

  private load(): void {
    if (!this.game.save.hasSave()) {
      this.actions.notify('没有找到存档', 'warning');
      return;
    }
    if (this.game.save.load()) {
      this.game.audio.play('ui.load');
      this.actions.notify('已读取存档', 'info');
      this.actions.resume();
    } else this.actions.notify('读取失败', 'warning');
  }

  show(): void {
    if (this.visible) return;
    this.visible = true;
    setVisible(this.el, true);
    this.refreshAbort();
    this.showPanel('stats');
    this.nav.select(0, false);
    setText(this.clockEl, `${this.game.time.clockLabel}  ·  第 ${this.game.time.day} 天`);
  }

  hide(): void {
    if (!this.visible) return;
    this.visible = false;
    setVisible(this.el, false);
  }

  /** Called by the UI system while visible and no overlay (full map) sits on top. */
  handleInput(): void {
    this.nav.handleInput(this.game.input);
  }

  update(_state: GameState, realDt: number): void {
    if (!this.visible) return;
    this.refreshAbort();
    if (this.panel !== 'stats') return;
    this.statsTimer -= realDt;
    if (this.statsTimer > 0) return;
    this.statsTimer = UiConfig.pause.statsRefreshSeconds;
    this.refreshStats();
  }

  dispose(): void {
    this.el.remove();
  }
}

function controlsSection(title: string, rows: readonly ControlRow[]): HTMLElement {
  const table = el('table', 'menu-table');
  const head = el('tr');
  const th = el('th', undefined, title);
  th.colSpan = 2;
  head.appendChild(th);
  table.appendChild(head);
  for (const row of rows) {
    const tr = el('tr');
    const keys = el('td');
    for (const k of row.keys) keys.appendChild(el('span', 'menu-key', k));
    tr.append(keys, el('td', undefined, row.action));
    table.appendChild(tr);
  }
  return table;
}
