import type { Game } from '../core/Game';
import { UiConfig } from '../systems/ui/config';
import { el, setVisible, type UiComponent } from './dom';
import './menu.css';
import { MenuNav } from './MenuNav';
import './title-screen.css';

export interface TitleActions {
  newGame(): void;
  continueGame(): void;
  onlineMode(): void;
}

/**
 * Boot screen. While shown the camera drifts over Vice Beach in cinematic mode and the
 * simulation keeps running underneath; input is blocked by the UI system.
 */
export class TitleScreen implements UiComponent {
  readonly el: HTMLElement;
  visible = false;
  private readonly nav = new MenuNav();
  private readonly continueButton: HTMLButtonElement;

  constructor(
    private readonly game: Game,
    actions: TitleActions,
  ) {
    this.el = el('div', 'title');
    this.el.hidden = true;
    this.el.append(el('div', 'title-logo', '罪恶海岸 Online'), el('div', 'title-sub', 'VICE COAST ONLINE · 开放世界联机沙盒'));
    const enterPrompt = el('button', 'title-enter-cta');
    enterPrompt.type = 'button';
    enterPrompt.append('按 ', key('Enter'), ' 键快速开始游戏');
    enterPrompt.addEventListener('click', () => {
      if (this.game.save.hasSave()) actions.continueGame();
      else actions.newGame();
    });
    const buttons = el('div', 'title-buttons');
    const newGame = el('button', 'menu-button', '开始新游戏');
    newGame.addEventListener('click', () => actions.newGame());
    this.continueButton = el('button', 'menu-button', '继续游戏');
    this.continueButton.addEventListener('click', () => actions.continueGame());
    const onlineBtn = el('button', 'menu-button', '在线联机模式');
    onlineBtn.addEventListener('click', () => actions.onlineMode());
    buttons.append(newGame, this.continueButton, onlineBtn);
    this.nav.setItems([newGame, this.continueButton, onlineBtn]);
    this.nav.onMove = () => game.audio.play('ui.blip', { volume: 0.5 });
    const footer = el('div', 'title-footer');
    const left = el('span');
    left.append(key('Enter'), '开始  ', key('W A S D'), '移动  ', key('F'), '上/下车  ', key('O'), '联机大厅  ', key('T'), '聊天  ', key('M'), '地图  ', key('Esc'), '暂停');
    footer.append(left, el('span', undefined, 'WebGL 开放世界'));
    this.el.append(enterPrompt, buttons, footer);
  }

  show(): void {
    if (this.visible) return;
    this.visible = true;
    this.continueButton.disabled = !this.game.save.hasSave();
    setVisible(this.el, true);
    this.nav.select(0, false);
    if (this.game.systems.has('camera')) {
      const t = UiConfig.title;
      this.game.camera.setMode('cinematic');
      this.game.camera.cinematic.orbit(t.orbitCenter, t.orbitRadius, t.orbitHeight, t.orbitSpeed);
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

  update(): void {
    /* static while shown; the camera system animates the backdrop */
  }

  dispose(): void {
    this.el.remove();
  }
}

function key(label: string): HTMLElement {
  return el('span', 'menu-key', label);
}
