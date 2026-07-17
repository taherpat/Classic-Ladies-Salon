// tests/slotService.utils.test.js
//
// Tests for the pure, no-database utility functions in slotService.js —
// time conversions, input parsing, and day-of-week checks. These don't
// touch the database at all, so no mocking is needed.

const {
  parseTimeInput,
  minutesToTime,
  timeToMinutes,
  isThursday,
  validateWithinOperatingHours,
} = require('../src/services/slotService');

describe('timeToMinutes', () => {
  test('converts HH:MM to minutes since midnight', () => {
    expect(timeToMinutes('11:00')).toBe(660);
    expect(timeToMinutes('00:00')).toBe(0);
    expect(timeToMinutes('23:59')).toBe(1439);
  });

  test('handles HH:MM:SS by ignoring seconds', () => {
    expect(timeToMinutes('11:30:00')).toBe(690);
  });
});

describe('minutesToTime', () => {
  test('converts minutes since midnight back to HH:MM', () => {
    expect(minutesToTime(660)).toBe('11:00');
    expect(minutesToTime(0)).toBe('00:00');
    expect(minutesToTime(1439)).toBe('23:59');
  });

  test('pads single-digit hours and minutes with a leading zero', () => {
    expect(minutesToTime(65)).toBe('01:05');
  });

  test('round-trips with timeToMinutes for a range of values', () => {
    for (let m = 0; m < 1440; m += 37) {
      expect(timeToMinutes(minutesToTime(m))).toBe(m);
    }
  });
});

describe('parseTimeInput', () => {
  test('parses 12-hour AM/PM format', () => {
    expect(parseTimeInput('11:00 AM')).toBe('11:00');
    expect(parseTimeInput('1:30 PM')).toBe('13:30');
  });

  test('handles the 12 AM / 12 PM edge cases correctly', () => {
    // These are the classic off-by-12-hours bugs — worth pinning down explicitly
    expect(parseTimeInput('12:00 AM')).toBe('00:00'); // midnight
    expect(parseTimeInput('12:00 PM')).toBe('12:00'); // noon
    expect(parseTimeInput('12:30 AM')).toBe('00:30');
    expect(parseTimeInput('12:30 PM')).toBe('12:30');
  });

  test('passes through already-24-hour input unchanged', () => {
    expect(parseTimeInput('13:30')).toBe('13:30');
    expect(parseTimeInput('13:30:00')).toBe('13:30');
  });
});

describe('isThursday', () => {
  test('correctly identifies a known Thursday', () => {
    // 2 July 2026 is a Thursday
    expect(isThursday('2026-07-02')).toBe(true);
  });

  test('correctly identifies a known non-Thursday', () => {
    // 3 July 2026 is a Friday
    expect(isThursday('2026-07-03')).toBe(false);
  });

  test('every day in a full week is only true once', () => {
    const days = ['2026-06-29', '2026-06-30', '2026-07-01', '2026-07-02', '2026-07-03', '2026-07-04', '2026-07-05'];
    const thursdays = days.filter(isThursday);
    expect(thursdays).toEqual(['2026-07-02']);
  });
});

describe('validateWithinOperatingHours', () => {
  test('accepts a valid mid-day slot', () => {
    expect(validateWithinOperatingHours('13:00', 60)).toEqual({ ok: true });
  });

  test('rejects a start before salon opening', () => {
    expect(validateWithinOperatingHours('10:30', 60)).toEqual({
      ok: false,
      reason: 'That time is outside salon operating hours (11:00 AM – 8:30 PM).',
    });
  });

  test('rejects a slot that runs past salon closing', () => {
    expect(validateWithinOperatingHours('20:00', 60)).toEqual({
      ok: false,
      reason: 'That time is outside salon operating hours (11:00 AM – 8:30 PM).',
    });
  });

  test('rejects a start that is not on the half-hour grid', () => {
    expect(validateWithinOperatingHours('11:15', 60)).toEqual({
      ok: false,
      reason: 'Appointments must start on a 30-minute mark (e.g. 11:00, 11:30).',
    });
  });

  test('accepts a slot that exactly fits through closing', () => {
    expect(validateWithinOperatingHours('19:30', 45)).toEqual({ ok: true });
  });
});
