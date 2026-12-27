/** Five variable-speed intervals. Only time in the target zone counts.
 * Each change has a reaction period; the runner controls speed, not position. */
export class Intervals {
  static readonly goals = [8, 13, 10, 16, 11];
  static readonly duration = 3.65;
  static readonly settle = 1.45;
  static readonly tolerance = 1.1;
  static readonly min = 4;
  static readonly max = 19;
  speed = 5;
  elapsed = 0;
  distance = 0;
  private aligned = 0;
  get stage() { return Math.min(Intervals.goals.length - 1, Math.floor(this.elapsed / Intervals.duration)); }
  get inStep() { return this.elapsed - this.stage * Intervals.duration; }
  get goal() { return Intervals.goals[this.stage]; }
  get onTarget() { return Math.abs(this.speed - this.goal) <= Intervals.tolerance; }
  get score() { return Math.min(100, Math.round(100 * this.aligned / ((Intervals.duration - Intervals.settle) * Intervals.goals.length))); }
  get done() { return this.elapsed >= Intervals.goals.length * Intervals.duration; }
  get passed() { return this.done && this.score >= 60; }

  step(seconds: number, input: number): void {
    while (seconds > 0 && !this.done) {
      const dt = Math.min(seconds, 1 / 120, Intervals.duration * Intervals.goals.length - this.elapsed);
      const t = this.inStep;
      this.speed = Math.min(Intervals.max, Math.max(Intervals.min, this.speed + dt * input * 6.8));
      if (this.onTarget && t >= Intervals.settle) this.aligned += dt;
      this.distance += dt * this.speed / 3.6;
      this.elapsed += dt;
      seconds -= dt;
    }
  }
}
