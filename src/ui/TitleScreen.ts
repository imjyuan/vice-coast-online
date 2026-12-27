import type { Game } from '../core/Game';
import { el, setVisible, type UiComponent } from './dom';
import './menu.css';
import { MenuNav } from './MenuNav';
import './title-screen.css';

export interface TitleActions {
  newGame(): void;
  roam(): void;
  continueGame(): void;
  onlineMode(): void;
}

export class TitleScreen implements UiComponent {
  readonly el = el('div', 'title');
  visible = false;
  private readonly nav = new MenuNav();
  private readonly continueButton: HTMLButtonElement;
  private readonly roamButton: HTMLButtonElement;

  constructor(private readonly game: Game, actions: TitleActions) {
    this.el.hidden = true;
    const mark = el('div', 'title-mark');
    mark.append(el('span', 'title-sun'), 'VICE COAST ', el('b', undefined, 'ONLINE'));
    const buttons = el('div', 'title-buttons');
    const button = (label: string, action: () => void) => {
      const item = el('button', 'menu-button');
      item.type = 'button';
      item.append(el('span', undefined, label), el('kbd', undefined, 'Enter ↵'));
      item.addEventListener('click', action);
      buttons.append(item);
      return item;
    };
    this.continueButton = button('继续剧情', () => actions.continueGame());
    const newGame = button('开始新游戏', () => actions.newGame());
    this.roamButton = button('自由漫游', () => actions.roam());
    this.roamButton.classList.add('title-roam');
    const online = button('在线联机模式', () => actions.onlineMode());
    this.nav.setItems([this.continueButton, newGame, this.roamButton, online]);
    this.nav.onMove = () => game.audio.play('ui.blip', { volume: 0.5 });

    const footer = el('div', 'title-footer');
    for (const [key, label] of [['WASD','移动'],['E','进门 / 互动'],['J','漫游手册'],['I','室内电梯'],['K','拍照'],['F','驾车 / 骑行'],['M','地图搜索'],['O','联机大厅'],['Esc','暂停与设置']]) {
      const shortcut = el('span');
      shortcut.append(el('kbd', undefined, key), label);
      footer.append(shortcut);
    }
    this.el.append(mark, el('h1', 'title-logo', '罪恶海岸'), buttons, footer);
  }

  show(): void {
    if (this.visible) return;
    this.visible = true;
    const hasSave = this.game.save.hasSave('main');
    const roaming = this.game.save.hasSave('roam');
    this.roamButton.firstElementChild!.textContent = roaming ? '继续漫游' : '自由漫游';
    this.continueButton.disabled = this.continueButton.hidden = !hasSave;
    setVisible(this.el, true);
    this.nav.select(hasSave ? 0 : roaming ? 2 : 1, false);
    if (this.game.systems.has('camera')) {
      this.game.camera.cinematic.coast(matchMedia('(prefers-reduced-motion: reduce)').matches);
    }
  }

  hide(): void {
    if (!this.visible) return;
    this.visible = false;
    setVisible(this.el, false);
  }

  handleInput(): void {
    this.nav.handleInput(this.game.input);
  }

  update(): void { /* The camera controller animates the backdrop. */ }

  dispose(): void {
    this.el.remove();
  }
}
