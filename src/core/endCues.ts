/**
 * What to do when a pomodoro phase ends: which cues fire, given the settings and the state of the page. Pure.
 *
 * Rules: the chime and the vibration follow their own switches; a system notification only when the user is not looking at
 * the page; and a **visible cue always exists** while the page is visible — a screen flash / pulse (motion), or, when motion
 * is switched off (reduced motion / Battery saver) and neither chime nor vibration is on, the end-of-phase message, so the
 * end of a phase can never pass unnoticed.
 */

export interface CueInput {
  chime: boolean;
  vibration: boolean;
  notify: boolean;
  /** the "phase finished" overlay setting */
  overlay: boolean;
  /** the page is hidden (another tab, locked screen) */
  hidden: boolean;
  /** the window has focus */
  focused: boolean;
  /** animations are allowed (not reduced motion / Battery saver) */
  motion: boolean;
}

export interface CuePlan {
  chime: boolean;
  vibrate: boolean;
  notify: boolean;
  /** show the end-of-phase message */
  overlay: boolean;
  /** play the on-screen flash / pulse */
  pulse: boolean;
}

export function planCues(i: CueInput): CuePlan {
  const silent = !i.chime && !i.vibration;
  return {
    chime: i.chime,
    vibrate: i.vibration,
    notify: i.notify && (i.hidden || !i.focused),
    overlay: !i.hidden && (i.overlay || (silent && !i.motion)),
    pulse: !i.hidden && i.motion,
  };
}
