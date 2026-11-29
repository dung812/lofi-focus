import { test } from 'vitest';
import assert from 'node:assert/strict';
import {
  applyConfigWhenIdle,
  idleState,
  isDue,
  nextAfterComplete,
  nextAfterSkip,
  parseStoredState,
  pauseTimer,
  phaseMs,
  remainingAt,
  startTimer,
  type Phase,
  type TimerConfig,
} from '../../src/core/timerLogic';

const CFG: TimerConfig = { focusMin: 25, shortMin: 5, longMin: 15, longEvery: 4 };

test('phaseMs: minutes to ms, at least 1 minute', () => {
  assert.equal(phaseMs('focus', CFG), 25 * 60_000);
  assert.equal(phaseMs('short', CFG), 5 * 60_000);
  assert.equal(phaseMs('long', CFG), 15 * 60_000);
  assert.equal(phaseMs('focus', { ...CFG, focusMin: 0 }), 60_000);
});

test('start / pause / resume keep the remaining time via an absolute end time (no interval drift)', () => {
  let s = idleState('focus', 0, CFG);
  s = startTimer(s, 1_000);
  assert.equal(s.endAt, 1_000 + 25 * 60_000);
  assert.equal(s.startedAt, 1_000);
  // two minutes later, even if no tick ran in between
  assert.equal(remainingAt(s, 1_000 + 120_000), 23 * 60_000);
  s = pauseTimer(s, 1_000 + 120_000);
  assert.equal(s.status, 'paused');
  assert.equal(s.remainingMs, 23 * 60_000);
  // resume much later: the pause did not consume time, startedAt is kept for the history record
  s = startTimer(s, 900_000);
  assert.equal(s.endAt, 900_000 + 23 * 60_000);
  assert.equal(s.startedAt, 1_000);
});

test('isDue: only when running and past the end (with optional slack)', () => {
  const s = startTimer(idleState('short', 0, CFG), 0);
  assert.equal(isDue(s, 5 * 60_000 - 1), false);
  assert.equal(isDue(s, 5 * 60_000), true);
  assert.equal(isDue(s, 5 * 60_000 - 500, 500), true);
  assert.equal(isDue(idleState('short', 0, CFG), 10 ** 12), false);
});

test('a backgrounded tab cannot lose time: remaining is derived from now, never decremented', () => {
  const s = startTimer(idleState('focus', 0, CFG), 0);
  assert.equal(remainingAt(s, 40 * 60_000), 0); // clamped at 0 after a long suspension
});

test('cycle: 4th focus leads to the long break, then a fresh cycle', () => {
  let phase: Phase = 'focus';
  let cycle = 0;
  const seen: string[] = [];
  for (let i = 0; i < 8; i++) {
    const n = nextAfterComplete(phase, cycle, CFG.longEvery);
    phase = n.phase;
    cycle = n.cycle;
    seen.push(`${phase}${cycle}`);
  }
  assert.deepEqual(seen, ['short1', 'focus1', 'short2', 'focus2', 'short3', 'focus3', 'long4', 'focus0']);
});

test('skipping a focus phase is not a completion: the cycle does not advance', () => {
  assert.deepEqual(nextAfterSkip('focus', 2, 4), { phase: 'short', cycle: 2 });
  assert.deepEqual(nextAfterSkip('short', 2, 4), { phase: 'focus', cycle: 2 });
  assert.deepEqual(nextAfterSkip('long', 4, 4), { phase: 'focus', cycle: 0 });
});

test('applyConfigWhenIdle only touches an idle timer', () => {
  const idle = idleState('focus', 1, CFG);
  assert.equal(applyConfigWhenIdle(idle, { ...CFG, focusMin: 50 }).durationMs, 50 * 60_000);
  const running = startTimer(idle, 0);
  assert.equal(applyConfigWhenIdle(running, { ...CFG, focusMin: 50 }), running);
});

test('parseStoredState rejects corrupt data and normalises the rest', () => {
  assert.equal(parseStoredState(null), null);
  assert.equal(parseStoredState({ phase: 'nope' }), null);
  assert.equal(
    parseStoredState({ phase: 'focus', status: 'running', durationMs: 1, remainingMs: 1, cycle: 0 }),
    null,
    'running needs endAt',
  );
  const ok = parseStoredState({
    phase: 'long',
    status: 'paused',
    durationMs: 900000,
    remainingMs: 5,
    cycle: 2.9,
    endAt: null,
  });
  assert.deepEqual(ok, {
    phase: 'long',
    status: 'paused',
    durationMs: 900000,
    remainingMs: 5,
    endAt: null,
    startedAt: null,
    cycle: 2,
  });
});
