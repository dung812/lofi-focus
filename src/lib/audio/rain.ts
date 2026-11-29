import { initialRain, nextRainCheck, stepRain, type RainState } from '$core/rainLogic';

/**
 * Runs the pure rain hysteresis against real time. `update(volume)` is called on every change of the rain-driving
 * volume; a timer completes a pending change after the debounce even if the slider then stays still.
 */
export class RainDriver {
  private state: RainState;
  private volume: number;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    initialVolume: number,
    private readonly onChange: (raining: boolean) => void,
    private readonly now: () => number = () => performance.now(),
  ) {
    this.volume = initialVolume;
    this.state = initialRain(initialVolume);
  }

  get raining(): boolean {
    return this.state.raining;
  }

  update(volume: number): void {
    this.volume = volume;
    this.step();
  }

  /** Jump straight to the state `volume` asks for, with no debounce (resetting the mix, restoring on load). */
  snap(volume: number): void {
    clearTimeout(this.timer);
    this.volume = volume;
    const before = this.state.raining;
    this.state = initialRain(volume);
    if (this.state.raining !== before) this.onChange(this.state.raining);
  }

  dispose(): void {
    clearTimeout(this.timer);
  }

  private step(): void {
    clearTimeout(this.timer);
    const before = this.state.raining;
    this.state = stepRain(this.state, this.volume, this.now());
    if (this.state.raining !== before) this.onChange(this.state.raining);
    const due = nextRainCheck(this.state);
    if (due !== null) this.timer = setTimeout(() => this.step(), Math.max(0, due - this.now()));
  }
}
