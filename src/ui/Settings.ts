import type { Game } from '../core/Game';
import { UiConfig } from '../systems/ui/config';
import { applySettings, loadSettings, saveSettings, type Settings as SettingsData } from '../systems/ui/settings';
import { el } from './dom';
import './menu.css';

type NumericKey = 'mouseSensitivity' | 'masterVolume' | 'sfxVolume' | 'musicVolume';
type BoolKey = 'aimAssist' | 'shadows';

/**
 * Settings form for the pause menu. Every change applies immediately and is persisted
 * to `localStorage['leonida.settings']` so other systems can read it.
 */
export class SettingsPanel {
  readonly el: HTMLElement;
  readonly data: SettingsData;

  constructor(private readonly game: Game) {
    this.data = loadSettings();
    applySettings(game, this.data);
    this.el = el('div', 'settings');
    const { sensitivityMin, sensitivityMax } = UiConfig.settings;
    this.el.append(
      this.slider('鼠标灵敏度', 'mouseSensitivity', sensitivityMin, sensitivityMax, (v) => `${Math.round((v / sensitivityMax) * 100)}`),
      this.slider('主音量', 'masterVolume', 0, 1, percent),
      this.slider('音效音量', 'sfxVolume', 0, 1, percent),
      this.slider('音乐音量', 'musicVolume', 0, 1, percent),
      this.toggle('辅助瞄准', 'aimAssist'),
      this.qualityPicker(),
      this.toggle('实时阴影', 'shadows'),
      el('div', 'settings-note', '设置将立即生效并自动保存。'),
    );
  }

  private qualityPicker(): HTMLElement {
    const row = el('div', 'settings-row');
    const choices = el('div', 'settings-quality');
    const render = () => {
      for (const item of choices.querySelectorAll('button')) {
        item.setAttribute('aria-pressed', String(item.value === this.data.quality));
      }
    };
    for (const [id, label] of [['performance', '流畅'], ['balanced', '均衡'], ['high', '高清']] as const) {
      const button = el('button', undefined, label);
      button.value = id;
      button.addEventListener('click', () => {
        this.data.quality = id;
        this.commit();
        render();
        button.blur();
      });
      choices.append(button);
    }
    render();
    row.append(el('span', undefined, '画面质量'), choices);
    return row;
  }

  private commit(): void {
    saveSettings(this.data);
    applySettings(this.game, this.data);
  }

  private slider(label: string, key: NumericKey, min: number, max: number, fmt: (v: number) => string): HTMLElement {
    const row = el('div', 'settings-row');
    const input = el('input');
    input.type = 'range';
    input.min = String(min);
    input.max = String(max);
    input.step = String((max - min) / 100);
    input.value = String(this.data[key]);
    const value = el('span', 'settings-value', fmt(this.data[key]));
    input.addEventListener('input', () => {
      this.data[key] = Number(input.value);
      value.textContent = fmt(this.data[key]);
      this.commit();
      this.game.audio.play('ui.blip', { volume: 0.4 });
    });
    row.append(el('span', undefined, label), input, value);
    return row;
  }

  private toggle(label: string, key: BoolKey): HTMLElement {
    const row = el('div', 'settings-row');
    const button = el('button', 'settings-toggle');
    const render = (): void => {
      button.textContent = this.data[key] ? '开启' : '关闭';
      button.classList.toggle('on', this.data[key]);
    };
    render();
    button.addEventListener('click', () => {
      this.data[key] = !this.data[key];
      render();
      this.commit();
      this.game.audio.play('ui.select');
    });
    row.append(el('span', undefined, label), button);
    return row;
  }
}

function percent(v: number): string {
  return `${Math.round(v * 100)}%`;
}
