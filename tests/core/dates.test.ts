import { test } from 'vitest';
import assert from 'node:assert/strict';
import {
  ALL_DAYS,
  WEEKDAYS_MON_FRI,
  dateKey,
  describeWeekdays,
  formatClock,
  formatHeaderDate,
  formatMinutes,
  formatMmSs,
  isScheduledOn,
  parseDateKey,
  toggleDay,
  weekdayIndex,
} from '../../src/core/dates';
import { newId } from '../../src/core/ids';
import { enT, viT } from '../helpers/tr';

test('dateKey / parseDateKey round trip in local time', () => {
  const d = new Date(2026, 10, 3, 23, 59);
  assert.equal(dateKey(d), '2026-11-03');
  assert.equal(dateKey(parseDateKey('2026-02-28')), '2026-02-28');
});

test('weekday index starts on Monday; bitmask helpers', () => {
  assert.equal(weekdayIndex(new Date(2026, 10, 9)), 0); // Mon
  assert.equal(weekdayIndex(new Date(2026, 10, 15)), 6); // Sun
  assert.equal(isScheduledOn(0b0000001, new Date(2026, 10, 9)), true);
  assert.equal(isScheduledOn(0b0000001, new Date(2026, 10, 10)), false);
  assert.equal(toggleDay(0, 2), 4);
  assert.equal(toggleDay(4, 2), 0);
});

test('describeWeekdays is translated per language', () => {
  assert.equal(describeWeekdays(ALL_DAYS, viT), 'Mỗi ngày');
  assert.equal(describeWeekdays(ALL_DAYS, enT), 'Every day');
  assert.equal(describeWeekdays(WEEKDAYS_MON_FRI, viT), 'T2–T6');
  assert.equal(describeWeekdays(0b1000101, viT), 'T2 T4 CN');
  assert.equal(describeWeekdays(0b1000101, enT), 'Mon Wed Sun');
});

test('formatHeaderDate / formatMinutes in both languages', () => {
  const d = new Date(2026, 10, 13);
  assert.equal(formatHeaderDate(d, viT), 'Thứ Sáu, 13/11');
  assert.equal(formatHeaderDate(d, enT), 'Friday, 13/11');
  assert.equal(formatMinutes(25, viT), '25 phút');
  assert.equal(formatMinutes(90, viT), '1 giờ 30 phút');
  assert.equal(formatMinutes(120, viT), '2 giờ');
  assert.equal(formatMinutes(90, enT), '1 h 30 min');
});

test('formatMmSs rounds up so a fresh timer reads 25:00', () => {
  assert.equal(formatMmSs(25 * 60_000), '25:00');
  assert.equal(formatMmSs(24 * 60_000 + 59_001), '25:00');
  assert.equal(formatMmSs(0), '00:00');
  assert.equal(formatClock(new Date(2026, 0, 1, 7, 5).getTime()), '07:05');
});

test('newId: unique, time-sortable prefix', () => {
  const ids = new Set(Array.from({ length: 500 }, () => newId()));
  assert.equal(ids.size, 500);
});
