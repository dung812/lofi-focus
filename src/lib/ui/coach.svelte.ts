import { readStorage, writeStorage } from '../data/storage';

const KEY = 'lofi.coach';
export const COACH_STEPS = ['mixer', 'focus', 'daynight'] as const;
export type CoachStep = (typeof COACH_STEPS)[number];

/**
 * First-run hints: three short cards, one per dock button (mixer, focus, day / night), shown once. `active` means the
 * hints still have to be shown (the card component is only loaded then); `dismiss` saves that they were seen.
 */
class Coach {
  active = $state(readStorage(KEY) !== '1');
  step = $state(0);

  next(): void {
    if (this.step < COACH_STEPS.length - 1) this.step++;
    else this.dismiss();
  }

  dismiss(): void {
    this.active = false;
    writeStorage(KEY, '1');
  }

  /** Settings → "show the hints again". */
  replay(): void {
    writeStorage(KEY, '0');
    this.step = 0;
    this.active = true;
  }
}

export const coach = new Coach();
