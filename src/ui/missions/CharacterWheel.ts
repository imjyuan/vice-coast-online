import { assetUrl } from '../../gfx/assetUrl';
import type { Game } from '../../core/Game';
import type { CharacterId } from '../../core/peers';
import { PLAYER_CAST } from '../../gfx/PedBuilder';
import { CHARACTER_IDS, CharactersConfig } from '../../systems/characters/config';
import { el } from '../dom';
import './missions.css';

const W = CharactersConfig.wheel;

/**
 * Hold Q: slow-mo two-portrait picker (WeaponWheel pattern — own input blocker, own
 * slow-mo, mouse X selects, release confirms). Portraits are rendered from the same Blender models as the player.
 */
export class CharacterWheel {
  readonly el: HTMLElement;
  private readonly slots = new Map<CharacterId, HTMLElement>();
  private open = false;
  private selected: CharacterId = 'lucia';
  private selX = 0;

  constructor(
    private readonly game: Game,
    parent: HTMLElement,
    private readonly current: () => CharacterId,
    private readonly canOpen: () => boolean,
    private readonly onPick: (id: CharacterId) => void,
  ) {
    this.el = el('div', 'character-wheel');
    this.el.hidden = true;
    const ring = el('div', 'character-wheel-ring');
    for (const id of CHARACTER_IDS) {
      const slot = el('div', 'character-slot');
      slot.dataset.character = id;
      slot.append(this.portrait(id), el('span', 'cw-name', CharactersConfig.names[id]), el('span', 'cw-trait', CharactersConfig.traits[id]));
      ring.append(slot);
      this.slots.set(id, slot);
    }
    this.el.append(ring, el('div', 'character-wheel-hint', '左右移动鼠标选择  ·  松开 Q 切换角色'));
    parent.append(this.el);
  }

  get isOpen(): boolean {
    return this.open;
  }

  private portrait(id: CharacterId): HTMLImageElement {
    const image = el('img', 'cw-portrait');
    image.width = image.height = 122;
    image.alt = CharactersConfig.names[id];
    image.src = assetUrl('./models/cast/' + PLAYER_CAST[id] + '.webp');
    return image;
  }

  update(): void {
    const input = this.game.input;
    const held = input.isDown(W.key);
    if (!this.open) {
      if (held && this.canOpen()) this.show();
      return;
    }
    if (!held) {
      this.hide();
      return;
    }
    this.selX += input.mouseDeltaX;
    if (this.selX > 140) this.selX = 140;
    if (this.selX < -140) this.selX = -140;
    if (Math.abs(this.selX) > W.selectThresholdPx) {
      const pick: CharacterId = this.selX < 0 ? CHARACTER_IDS[0] : CHARACTER_IDS[1];
      if (pick !== this.selected) {
        this.selected = pick;
        this.game.audio.play('ui.wheel.tick');
        this.refresh();
      }
    }
  }

  /** Scripted selection for autotests. */
  select(id: CharacterId): void {
    this.selected = id;
    this.refresh();
  }

  private show(): void {
    this.open = true;
    this.selected = this.current();
    this.selX = 0;
    this.game.input.pushBlocker(W.blocker);
    this.game.time.scale = W.timeScale;
    this.el.hidden = false;
    this.refresh();
    this.game.audio.play('ui.wheel.open');
  }

  private hide(): void {
    this.open = false;
    this.game.input.popBlocker(W.blocker);
    if (this.game.time.scale === W.timeScale) this.game.time.scale = 1;
    this.el.hidden = true;
    if (this.selected !== this.current()) {
      this.game.audio.play('ui.wheel.select');
      this.onPick(this.selected);
    }
  }

  private refresh(): void {
    const cur = this.current();
    for (const [id, slot] of this.slots) {
      slot.classList.toggle('selected', id === this.selected);
      slot.classList.toggle('current', id === cur);
    }
  }

  dispose(): void {
    if (this.open) this.hide();
    this.el.remove();
  }
}
