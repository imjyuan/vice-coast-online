/** Two timed sides. The stove can be turned up while holding Space. The pan
 * moves in a fixed arc and the underside stops cooking during a toss. */
export class Skillet {
  static readonly flight = .64;
  static readonly target = .674;
  static readonly band = .128;
  private static readonly seconds = [4.91, 3.89];
  private launched = false;
  private air = 0;
  private settle = 0;
  private first = 0;
  private total = 0;
  side = 0;
  heat = 0;
  score = 0;
  done = false;
  burnt = false;
  get passed() { return this.done && this.score >= 60 && !this.burnt; }
  get flying() { return this.launched; }
  get turn() { return this.side + this.toss; }
  get toss() { return this.air / Skillet.flight; }
  get cakeY() { return 4.905 * this.air * (Skillet.flight - this.air); }
  get browning() { return this.burnt ? 1 : .068 + .799 * (this.side ? this.first : this.heat * .36); }
  get inZone() { return Math.abs(this.heat - Skillet.target) <= Skillet.band; }
  get served() { return this.side === 2 && this.score >= 60; }

  step(seconds: number, high: boolean, flip: boolean) {
    if (this.done || seconds < 0 || !Number.isFinite(seconds)) return;
    if (!this.burnt && !this.launched && this.side < 2 && flip) {
      const offset = Math.abs(this.heat - Skillet.target);
      this.total += Math.max(0, 1 - offset / (Skillet.band * 2.65));
      this.score = Math.round(50 * this.total);
      if (!this.side) this.first = this.heat;
      this.launched = true;
    }
    if (this.launched) {
      const time = Math.min(seconds, Skillet.flight - this.air);
      this.air += time;
      seconds -= time;
      if (this.air < Skillet.flight - 1e-8) return;
      this.launched = false;
      this.air = 0;
      this.heat = 0;
      this.side++;
    }
    if (this.side === 2 || this.burnt) {
      this.settle += seconds;
      if (this.settle >= .43) this.done = true;
      return;
    }
    this.heat = Math.min(1, this.heat + seconds * (high ? 1.847 : 1) / Skillet.seconds[this.side]);
    if (this.heat >= 1) this.burnt = true;
  }
}
