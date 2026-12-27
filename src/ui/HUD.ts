import { Config } from '../core/Config';
import type { Game } from '../core/Game';
import type { GameState, WantedState } from '../core/GameState';
import { UiConfig } from '../systems/ui/config';
import { clamp01, el, setText, setVisible, toggleClass, type UiComponent } from './dom';
import { formatCash, formatCashDelta, weaponLabel } from './format';
import './hud.css';

const H = UiConfig.hud;
const STAR_SLOTS = 6;

/**
 * Top-right cluster: cash (ticking), wanted stars, weapon/ammo, clock, casino chips.
 * Every DOM write is guarded by a cached last value; nothing is rebuilt per frame.
 */
export class HUD implements UiComponent {
  readonly el: HTMLElement;
  private readonly speedometer = el('div', 'hud-speed');
  private readonly speed = el('strong');
  private readonly direction = el('span');
  private readonly cashEl: HTMLElement;
  private readonly deltaEl: HTMLElement;
  private readonly chipsEl: HTMLElement;
  private readonly starsRow = el('div', 'hud-stars');
  private readonly stars: HTMLElement[] = [];
  private readonly armorRow = el('div', 'hud-armor');
  private readonly armorFill = el('div', 'hud-armor-fill');
  private readonly armorText = el('span', 'hud-armor-val');
  private readonly staminaText = el('span', 'hud-ability-val');
  private lastArmor = -1;
  private readonly weaponRow: HTMLElement;
  private readonly weaponName: HTMLElement;
  private readonly ammoEl: HTMLElement;
  private readonly ammoMag: HTMLElement;
  private readonly ammoReserve: HTMLElement;
  private readonly clockEl: HTMLElement;
  private readonly healthRow: HTMLElement;
  private readonly healthFill: HTMLElement;
  private readonly healthText: HTMLElement;
  private readonly medkitRow: HTMLElement;
  private readonly medkitText: HTMLElement;
  private readonly hitFlashEl: HTMLElement;
  private readonly underwaterEl: HTMLElement;
  private readonly abilityRow: HTMLElement | null;
  private readonly abilityFill: HTMLElement | null;
  private readonly breathRow: HTMLElement;
  private readonly breathFill: HTMLElement;
  private readonly breathText: HTMLElement;
  private readonly swimHintEl: HTMLElement;

  private shownCash = 0;
  private cashInitialised = false;
  private lastCashText = '';
  private deltaTimer = 0;
  private deltaAccum = 0;
  private lastStarLevel = 0;
  private lastStarState: WantedState = 'none';
  private flashTimer = 0;
  private flashLevel = 0;
  private lastChips = -1;
  private lastClock = '';
  private lastWeaponKey = '';
  private lastHealth = -1;
  private lastMedkitKey = '';
  private hitFlashTimer = 0;
  private lastAbilityPct = -1;
  private lastBreathPct = -1;
  private lastBreathVisible = false;
  private lastUnderwater = false;
  private readonly offs: (() => void)[] = [];

  constructor(private readonly game: Game) {
    this.el = el('div', 'hud');
    this.speedometer.hidden = true;
    this.speedometer.append(this.direction, this.speed, el('small', undefined, 'km/h'));
    this.el.append(this.speedometer);
    const cashRow = el('div', 'hud-cash-row');
    this.cashEl = el('div', 'hud-cash', '$0');
    this.deltaEl = el('div', 'hud-cash-delta');
    cashRow.append(this.cashEl, this.deltaEl);
    this.chipsEl = el('div', 'hud-chips');
    this.chipsEl.hidden = true;
    this.starsRow.hidden = true;
    for (let i = 0; i < STAR_SLOTS; i++) {
      const s = el('span', 'hud-star', '\u2605');
      this.stars.push(s);
      this.starsRow.appendChild(s);
    }
    this.weaponRow = el('div', 'hud-weapon');
    this.weaponRow.hidden = true;
    this.weaponName = el('span', 'hud-weapon-name');
    this.ammoEl = el('span', 'hud-ammo');
    this.ammoMag = el('span', 'mag');
    this.ammoReserve = el('span', 'reserve');
    this.ammoEl.append(this.ammoMag, this.ammoReserve);
    this.weaponRow.append(this.weaponName, this.ammoEl);
    this.clockEl = el('div', 'hud-clock');
    this.healthRow = el('div', 'hud-health');
    this.healthFill = el('div', 'hud-health-fill');
    const healthBar = el('div', 'hud-health-bar');
    healthBar.appendChild(this.healthFill);
    this.healthText = el('span', 'hud-health-val', '100');
    const armorBar = el('div', 'hud-armor-bar');
    armorBar.append(this.armorFill);
    this.armorRow.append(el('span', 'hud-armor-label', '护甲'), armorBar, this.armorText);
    this.armorRow.hidden = true;
    this.healthRow.append(el('span', 'hud-health-label', '生命'), healthBar, this.healthText);
    this.medkitRow = el('div', 'hud-medkit');
    this.medkitText = el('span', 'hud-medkit-text');
    this.medkitRow.hidden = true;
    this.medkitRow.append(el('span', 'hud-medkit-icon', '+'), this.medkitText);
    this.hitFlashEl = el('div', 'hud-hit-flash');
    document.body.appendChild(this.hitFlashEl);
    this.underwaterEl = el('div', 'hud-underwater');
    document.body.appendChild(this.underwaterEl);
    cashRow.prepend(this.clockEl);
    this.el.append(cashRow, this.healthRow, this.armorRow);
    // Stamina bar (耐力值)
    this.abilityRow = el('div', 'hud-ability');
    this.abilityFill = el('div', 'hud-ability-fill');
    const bar = el('div', 'hud-ability-bar');
    bar.appendChild(this.abilityFill);
    this.abilityRow.append(el('span', 'hud-ability-label', '耐力'), bar, this.staminaText);
    this.el.appendChild(this.abilityRow);
    // Breath bar (呼吸值) - visible in water or while recovering breath
    this.breathRow = el('div', 'hud-breath');
    this.breathRow.hidden = true;
    this.breathFill = el('div', 'hud-breath-fill');
    const breathBar = el('div', 'hud-breath-bar');
    breathBar.appendChild(this.breathFill);
    this.breathText = el('span', 'hud-breath-val', '100%');
    this.breathRow.append(el('span', 'hud-breath-label', '氧气'), breathBar, this.breathText);
    this.swimHintEl = el('div', 'hud-swim-hint', 'C 下潜   空格上浮   Shift 加速');
    this.swimHintEl.hidden = true;
    this.el.append(this.breathRow, this.medkitRow, this.swimHintEl, this.chipsEl, this.weaponRow, this.starsRow);

    this.offs.push(
      game.events.on('economy:cashChanged', (e) => this.onCashChanged(e.delta)),
      game.events.on('wanted:cleared', () => this.startFlash()),
      game.events.on('player:damaged', () => {
        this.hitFlashTimer = 0.32;
        this.hitFlashEl.style.opacity = '0.65';
      }),
    );
  }

  private onCashChanged(delta: number): void {
    if (delta === 0) return;
    // Rapid same-sign changes (robbery ticks, casino payouts) merge into one floating number.
    if (this.deltaTimer > 0 && Math.sign(this.deltaAccum) === Math.sign(delta)) this.deltaAccum += delta;
    else this.deltaAccum = delta;
    this.deltaTimer = H.cashDeltaSeconds;
    setText(this.deltaEl, formatCashDelta(this.deltaAccum));
    toggleClass(this.deltaEl, 'gain', this.deltaAccum > 0);
    toggleClass(this.deltaEl, 'loss', this.deltaAccum < 0);
  }

  private startFlash(): void {
    setVisible(this.starsRow, true);
    this.flashLevel = Math.max(1, this.lastStarLevel);
    this.flashTimer = H.starFlashSeconds;
    for (let i = 0; i < this.flashLevel; i++) {
      this.stars[i].className = 'hud-star searching flash';
    }
  }

  update(state: GameState, realDt: number): void {
    setVisible(this.speedometer, !!state.vehicle);
    if (state.vehicle) {
      setText(this.speed, String(state.vehicle.speedKmh));
      setText(this.direction, state.vehicle.direction);
    }
    this.updateCash(state, realDt);
    this.updateStars(state, realDt);
    this.updateWeapon(state);
    this.updateChips(state);
    this.updateHealth(state, realDt);
    this.updateMedkits(state);
    this.updateAbility(state);
    this.updateBreath(state);
    const clock = this.game.time.clockLabel;
    if (clock !== this.lastClock) {
      this.lastClock = clock;
      setText(this.clockEl, clock);
    }
  }

  private updateCash(state: GameState, dt: number): void {
    const target = state.cash;
    if (!this.cashInitialised) {
      this.cashInitialised = true;
      this.shownCash = target;
    } else if (this.shownCash !== target) {
      const diff = target - this.shownCash;
      const rate = Math.max(H.cashTickMinRate, Math.abs(diff) / H.cashTickSeconds);
      const step = rate * dt;
      this.shownCash = Math.abs(diff) <= step ? target : this.shownCash + Math.sign(diff) * step;
    }
    const text = formatCash(Math.round(this.shownCash));
    if (text !== this.lastCashText) {
      this.lastCashText = text;
      setText(this.cashEl, text);
    }
    if (this.deltaTimer > 0) {
      this.deltaTimer -= dt;
      const t = Math.max(0, this.deltaTimer / H.cashDeltaSeconds);
      // Ease out: fully visible for the first half, then fade and drift down.
      const alpha = Math.min(1, t * 2);
      this.deltaEl.style.opacity = alpha.toFixed(2);
      this.deltaEl.style.transform = `translateY(${((1 - t) * 10).toFixed(1)}px)`;
    } else if (this.deltaEl.style.opacity !== '0') {
      this.deltaEl.style.opacity = '0';
      this.deltaAccum = 0;
    }
  }

  private updateStars(state: GameState, dt: number): void {
    if (this.flashTimer > 0) {
      this.flashTimer -= dt;
      if (this.flashTimer > 0) return;
      // Force a class rebuild once the flash ends.
      this.lastStarLevel = -1;
    }
    const level = Math.max(0, Math.min(STAR_SLOTS, Math.round(state.wanted.level)));
    const wantedState = state.wanted.state;
    if (level === this.lastStarLevel && wantedState === this.lastStarState) return;
    setVisible(this.starsRow, level > 0);
    this.lastStarLevel = level;
    this.lastStarState = wantedState;
    const cls = level === 0 || wantedState === 'none' ? 'active' : wantedState;
    for (let i = 0; i < STAR_SLOTS; i++) {
      this.stars[i].className = i < level ? `hud-star ${cls}` : 'hud-star';
    }
  }

  private updateWeapon(state: GameState): void {
    const w = state.weapon;
    if (!w || w.id === 'fists') {
      if (this.lastWeaponKey !== '') {
        this.lastWeaponKey = '';
        setVisible(this.weaponRow, false);
      }
      return;
    }
    const key = `${w.id}|${w.ammoInMag}|${w.ammoReserve}|${w.isReloading ? 1 : 0}`;
    if (key === this.lastWeaponKey) return;
    this.lastWeaponKey = key;
    setVisible(this.weaponRow, true);
    setText(this.weaponName, weaponLabel(w.id));
    setText(this.ammoMag, `${w.ammoInMag}`);
    setText(this.ammoReserve, ` / ${w.ammoReserve}`);
    toggleClass(this.ammoEl, 'reloading', w.isReloading);
  }

  private updateChips(state: GameState): void {
    const show = state.interior === 'casino';
    const chips = show ? Math.round(state.chips) : -1;
    if (chips === this.lastChips) return;
    this.lastChips = chips;
    setVisible(this.chipsEl, show);
    if (show) setText(this.chipsEl, `${chips.toLocaleString('en-US')} CHIPS`);
  }

  private updateHealth(state: GameState, dt: number): void {
    if (this.hitFlashTimer > 0) {
      this.hitFlashTimer = Math.max(0, this.hitFlashTimer - dt);
      this.hitFlashEl.style.opacity = ((this.hitFlashTimer / 0.32) * 0.65).toFixed(2);
    }
    const armor = Math.max(0, Math.round(state.armor));
    if (armor !== this.lastArmor) {
      this.lastArmor = armor;
      setVisible(this.armorRow, armor > 0);
      this.armorFill.style.transform = `scaleX(${clamp01(armor / Config.player.maxArmor)})`;
      setText(this.armorText, String(armor));
    }
    const maxHp = Config.player.maxHealth;
    const hp = Math.max(0, Math.round(state.health));
    if (hp === this.lastHealth) return;
    this.lastHealth = hp;
    const pct = clamp01(hp / maxHp);
    this.healthFill.style.transform = `scaleX(${pct})`;
    setText(this.healthText, String(hp));
    toggleClass(this.healthRow, 'mid', pct <= 0.5 && pct > 0.25);
    toggleClass(this.healthRow, 'low', pct <= 0.25);
  }

  private updateMedkits(state: GameState): void {
    const count = Math.max(0, Math.round(state.medkits));
    const hurt = state.health <= 55;
    const wounded = state.health < Config.player.maxHealth;
    const key = `${count}|${hurt ? 2 : wounded ? 1 : 0}`;
    if (key === this.lastMedkitKey) return;
    this.lastMedkitKey = key;
    setVisible(this.medkitRow, wounded && (hurt || count > 0));
    if (count > 0) {
      setText(this.medkitText, `H 用药    余 ${count}/5`);
    } else {
      setText(this.medkitText, '药品用尽 · 医院补给');
    }
    toggleClass(this.medkitRow, 'has', count > 0);
    toggleClass(this.medkitRow, 'warn', count === 0 && hurt);
  }

  private updateAbility(state: GameState): void {
    if (!this.abilityRow || !this.abilityFill) return;
    const pct = Math.round(clamp01(state.abilityCharge) * 100);
    if (pct === this.lastAbilityPct) return;
    this.lastAbilityPct = pct;
    setText(this.staminaText, String(pct));
    this.abilityFill.style.transform = `scaleX(${pct / 100})`;
    toggleClass(this.abilityRow, 'low', pct <= 25);
  }

  private updateBreath(state: GameState): void {
    const show = state.inWater || state.breath < 0.995;
    if (show !== this.lastBreathVisible) {
      this.lastBreathVisible = show;
      setVisible(this.breathRow, show);
      setVisible(this.swimHintEl, state.inWater);
    } else if (show) {
      setVisible(this.swimHintEl, state.inWater);
    }
    const pct = Math.round(clamp01(state.breath) * 100);
    if (pct !== this.lastBreathPct) {
      this.lastBreathPct = pct;
      this.breathFill.style.transform = `scaleX(${pct / 100})`;
      setText(this.breathText, `${pct}%`);
      toggleClass(this.breathRow, 'low', pct <= 25);
      toggleClass(this.underwaterEl, 'low', pct <= 25);
    }
    if (state.underwater !== this.lastUnderwater) {
      this.lastUnderwater = state.underwater;
      toggleClass(this.underwaterEl, 'active', state.underwater);
    }
  }

  dispose(): void {
    for (const off of this.offs) off();
    this.hitFlashEl.remove();
    this.underwaterEl.remove();
    this.el.remove();
  }
}
