import { describe, expect, it } from 'vitest';
import { planCues, type CueInput } from '../../src/core/endCues';

const base: CueInput = {
  chime: true,
  vibration: true,
  notify: false,
  overlay: true,
  hidden: false,
  focused: true,
  motion: true,
};

describe('end-of-phase cues', () => {
  it('chime and vibration follow their own switches', () => {
    expect(planCues(base)).toMatchObject({ chime: true, vibrate: true });
    expect(planCues({ ...base, chime: false })).toMatchObject({ chime: false, vibrate: true });
    expect(planCues({ ...base, vibration: false })).toMatchObject({ chime: true, vibrate: false });
  });

  it('with both off a visible cue is still guaranteed while the page is visible and motion is on', () => {
    const p = planCues({ ...base, chime: false, vibration: false, overlay: false });
    expect(p).toMatchObject({ chime: false, vibrate: false, pulse: true, overlay: false });
  });

  it('with both off and motion off (reduced motion / Battery saver) the message is forced, even if the overlay is off', () => {
    const p = planCues({ ...base, chime: false, vibration: false, overlay: false, motion: false });
    expect(p).toMatchObject({ pulse: false, overlay: true });
  });

  it('with either cue on and motion off, the overlay setting decides', () => {
    expect(planCues({ ...base, motion: false, overlay: false })).toMatchObject({
      overlay: false,
      pulse: false,
    });
    expect(planCues({ ...base, motion: false, overlay: true })).toMatchObject({ overlay: true });
  });

  it('nothing visual while the page is hidden; the notification only when it is not being looked at', () => {
    const hidden = planCues({ ...base, notify: true, hidden: true });
    expect(hidden).toMatchObject({ pulse: false, overlay: false, notify: true });
    expect(planCues({ ...base, notify: true, focused: false }).notify).toBe(true);
    expect(planCues({ ...base, notify: true }).notify).toBe(false); // visible and focused: no duplicate notification
    expect(planCues({ ...base, notify: false, hidden: true }).notify).toBe(false);
  });
});
