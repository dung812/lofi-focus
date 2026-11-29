import { describe, expect, it } from 'vitest';
import { DAY_START_HOUR, NIGHT_START_HOUR, msUntilSwitch, timeOfDayAt } from '../../src/core/dayNight';
import { DEFAULT_SETTINGS, parseSettings } from '../../src/core/settingsStorage';

const at = (h: number, m = 0, s = 0) => new Date(2026, 10, 29, h, m, s);

describe('automatic day / night', () => {
  it('day is 06:00 to 17:59, night is the rest', () => {
    expect(DAY_START_HOUR).toBe(6);
    expect(NIGHT_START_HOUR).toBe(18);
    const cases: [number, number, 'day' | 'night'][] = [
      [0, 0, 'night'],
      [5, 59, 'night'],
      [6, 0, 'day'],
      [12, 30, 'day'],
      [17, 59, 'day'],
      [18, 0, 'night'],
      [23, 59, 'night'],
    ];
    for (const [h, m, want] of cases) expect(timeOfDayAt(at(h, m)), `${h}:${m}`).toBe(want);
  });

  it('the next switch is the next 06:00 or 18:00, never zero', () => {
    const hours = (ms: number) => ms / 3_600_000;
    expect(hours(msUntilSwitch(at(3)))).toBe(3);
    expect(hours(msUntilSwitch(at(6)))).toBe(12);
    expect(hours(msUntilSwitch(at(10, 30)))).toBe(7.5);
    expect(hours(msUntilSwitch(at(18)))).toBe(12);
    expect(hours(msUntilSwitch(at(23, 0)))).toBe(7);
    expect(msUntilSwitch(at(5, 59, 59))).toBe(1000);
    for (let h = 0; h < 24; h++) expect(msUntilSwitch(at(h, 0, 0))).toBeGreaterThan(0);
  });

  it('crossing a day boundary lands on 06:00 of the next day', () => {
    const now = new Date(2026, 11, 31, 20, 0, 0); // 31 Dec 20:00
    const next = new Date(now.getTime() + msUntilSwitch(now));
    expect([next.getFullYear(), next.getMonth(), next.getDate(), next.getHours()]).toEqual([2027, 0, 1, 6]);
  });

  it('the setting is off by default and old saved settings read as off', () => {
    expect(DEFAULT_SETTINGS.autoDayNight).toBe(false);
    expect(parseSettings({ v: 3, timeOfDay: 'day' }).autoDayNight).toBe(false);
    expect(parseSettings(null).autoDayNight).toBe(false);
    expect(parseSettings({ autoDayNight: true }).autoDayNight).toBe(true);
    expect(parseSettings({ autoDayNight: 'yes' }).autoDayNight).toBe(false);
  });
});
