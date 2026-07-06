// tests/slotService.test.js
//
// Tests for getAvailableSlots() — the core availability engine. The database
// layer is mocked (jest.mock), so these tests run instantly with no real
// Postgres connection needed, and control exactly what "existing bookings"
// look like for each scenario.

jest.mock('../src/config/db', () => ({ query: jest.fn() }));
const { query } = require('../src/config/db');
const { getAvailableSlots, MIN_LEAD_MINUTES, OPEN_MINUTES, CLOSE_MINUTES, INTERVAL } = require('../src/services/slotService');

// A safely-future, non-Thursday, non-holiday date used across most tests —
// far enough ahead that "is this in the past?" is never in question.
const FUTURE_DATE = '2030-03-04'; // a Monday

beforeEach(() => {
  query.mockReset();
});

describe('getAvailableSlots — closed-day short-circuits', () => {
  test('returns closed for a Thursday, without touching the database', async () => {
    const result = await getAvailableSlots('2026-07-02', 1); // known Thursday
    expect(result.open).toBe(false);
    expect(result.reason).toMatch(/thursday/i);
    expect(query).not.toHaveBeenCalled();
  });

  test('returns closed for a date in the past, without touching the database', async () => {
    const result = await getAvailableSlots('2020-01-01', 1);
    expect(result.open).toBe(false);
    expect(result.reason).toMatch(/past/i);
    expect(query).not.toHaveBeenCalled();
  });

  test('returns closed for a holiday, and stops before checking the service', async () => {
    query.mockResolvedValueOnce({ rows: [{ reason: 'Diwali' }] }); // holiday query
    const result = await getAvailableSlots(FUTURE_DATE, 1);
    expect(result.open).toBe(false);
    expect(result.reason).toBe('Salon closed: Diwali');
    expect(query).toHaveBeenCalledTimes(1); // never reached the service lookup
  });
});

describe('getAvailableSlots — service validation', () => {
  test('throws if the service does not exist or is inactive', async () => {
    query
      .mockResolvedValueOnce({ rows: [] }) // holiday: none
      .mockResolvedValueOnce({ rows: [] }); // service: not found
    await expect(getAvailableSlots(FUTURE_DATE, 999)).rejects.toThrow(/service not found/i);
  });
});

describe('getAvailableSlots — slot generation range', () => {
  test('generates slots from opening time up to the last valid start for the service duration', async () => {
    query
      .mockResolvedValueOnce({ rows: [] }) // holiday
      .mockResolvedValueOnce({ rows: [{ id: 1, name: 'Haircut', duration_minutes: 60 }] }) // service
      .mockResolvedValueOnce({ rows: [] }) // bookings
      .mockResolvedValueOnce({ rows: [] }); // blocked slots

    const result = await getAvailableSlots(FUTURE_DATE, 1);
    expect(result.open).toBe(true);

    const expectedLastStart = CLOSE_MINUTES - 60 - 15; // duration + BUFFER
    const expectedSlotCount = Math.floor((expectedLastStart - OPEN_MINUTES) / INTERVAL) + 1;

    expect(result.slots.length).toBe(expectedSlotCount);
    expect(result.slots[0].time).toBe('11:00'); // OPEN_MINUTES
    expect(result.slots.every(s => s.available)).toBe(true); // future date, nothing booked
  });
});

describe('getAvailableSlots — conflict detection', () => {
  test('marks a slot unavailable when it overlaps an existing booking', async () => {
    query
      .mockResolvedValueOnce({ rows: [] }) // holiday
      .mockResolvedValueOnce({ rows: [{ id: 1, name: 'Haircut', duration_minutes: 60 }] }) // service
      .mockResolvedValueOnce({ rows: [{ start_time: '12:00:00', end_time: '13:00:00' }] }) // existing booking
      .mockResolvedValueOnce({ rows: [] }); // blocked slots

    const result = await getAvailableSlots(FUTURE_DATE, 1);
    const noon = result.slots.find(s => s.time === '12:00');
    const evening = result.slots.find(s => s.time === '17:00');

    expect(noon.available).toBe(false);
    expect(evening.available).toBe(true); // well clear of the conflict, even with duration + buffer
  });

  test('marks a slot unavailable when it falls inside an owner-blocked range', async () => {
    query
      .mockResolvedValueOnce({ rows: [] }) // holiday
      .mockResolvedValueOnce({ rows: [{ id: 1, name: 'Haircut', duration_minutes: 30 }] }) // service
      .mockResolvedValueOnce({ rows: [] }) // bookings
      .mockResolvedValueOnce({ rows: [{ start_time: '15:00:00', end_time: '16:00:00' }] }); // blocked (e.g. walk-in)

    const result = await getAvailableSlots(FUTURE_DATE, 1);
    expect(result.slots.find(s => s.time === '15:00').available).toBe(false);
    expect(result.slots.find(s => s.time === '11:00').available).toBe(true);
  });
});

describe('getAvailableSlots — excludeBookingId (used by reschedule)', () => {
  test('adds an exclusion clause and extra param when excludeBookingId is given', async () => {
    query
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [{ id: 1, name: 'Haircut', duration_minutes: 30 }] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] });

    await getAvailableSlots(FUTURE_DATE, 1, { excludeBookingId: 'abc-123' });

    const bookingsCall = query.mock.calls[2]; // 3rd query() call = the bookings lookup
    expect(bookingsCall[0]).toMatch(/AND id != \$2/);
    expect(bookingsCall[1]).toEqual([FUTURE_DATE, 'abc-123']);
  });

  test('does not add the exclusion clause when excludeBookingId is omitted', async () => {
    query
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [{ id: 1, name: 'Haircut', duration_minutes: 30 }] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] });

    await getAvailableSlots(FUTURE_DATE, 1);

    const bookingsCall = query.mock.calls[2];
    expect(bookingsCall[0]).not.toMatch(/AND id !=/);
    expect(bookingsCall[1]).toEqual([FUTURE_DATE]);
  });
});

describe('getAvailableSlots — minimum lead time (today only)', () => {
  const REAL_NOW_IST = '2026-07-06T10:00:00+05:30'; // a Monday, 10:00 AM IST — deterministic, frozen
  const TODAY_IST_DATE = '2026-07-06';

  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ['nextTick'] });
    jest.setSystemTime(new Date(REAL_NOW_IST));
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  test('blocks a slot inside the 2-hour lead window by default', async () => {
    query
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [{ id: 1, name: 'Haircut', duration_minutes: 30 }] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] });

    const result = await getAvailableSlots(TODAY_IST_DATE, 1);
    // It's 10:00 AM — an 11:00 AM slot is only 1 hour away, inside the 2-hour buffer
    expect(result.slots.find(s => s.time === '11:00').available).toBe(false);
    // 1:00 PM is 3 hours away — clear of the buffer
    expect(result.slots.find(s => s.time === '13:00').available).toBe(true);
  });

  test('skipLeadTime allows booking right up to the current moment (still blocks truly past times)', async () => {
    query
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [{ id: 1, name: 'Haircut', duration_minutes: 30 }] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] });

    const result = await getAvailableSlots(TODAY_IST_DATE, 1, { skipLeadTime: true });
    // 11:00 AM is now available — it's in the future, just not 2 hours away
    expect(result.slots.find(s => s.time === '11:00').available).toBe(true);
  });
});

describe('MIN_LEAD_MINUTES constant', () => {
  test('is 120 (2 hours) — pinned so an accidental edit is caught', () => {
    expect(MIN_LEAD_MINUTES).toBe(120);
  });
});
