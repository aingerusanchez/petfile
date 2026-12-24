import {
  dayBounds,
  dayKey,
  endWithinDay,
  formatTimeOfDay,
  parseTimeOfDay,
  MAX_WALK_MINUTES,
  minutesBetween,
  monthBounds,
  marksForMonths,
  marksWindowRows,
  monthsBackStart,
  shiftMinutes,
  startWithinDay,
  summariseMonth,
  validateEvent,
  walkCount,
  walkedMinutes,
  walkLengths,
  type NewEvent,
  type PetEventRow,
} from "../events";
import { courseDays } from "../doses";
import type { PetIllnessRow } from "../illnesses";
import type { PetTreatmentRow } from "../treatments";

const walk = (minutes: number | null): PetEventRow => ({
  id: "e",
  pet_id: "p",
  kind: "walk",
  occurred_at: "2026-09-10T10:00:00Z",
  duration_minutes: minutes,
  note: null,
  details: {},
  medicine_id: null,
  dose_slot: null,
  dose_day: null,
  created_by: null,
  created_at: "2026-09-10T10:00:00Z",
  updated_at: "2026-09-10T10:00:00Z",
});

describe("walkedMinutes", () => {
  it("adds up the walks and ignores everything else", () => {
    const events: PetEventRow[] = [
      walk(30),
      { ...walk(null), kind: "meal" },
      walk(45),
      { ...walk(999), kind: "medication" },
    ];
    // The 999 belongs to a medication row, which has no business carrying a
    // duration — and the sum must not pick it up if one ever does.
    expect(walkedMinutes(events)).toBe(75);
  });

  it("counts a walk with no duration as zero rather than as nothing", () => {
    expect(walkedMinutes([walk(null), walk(20)])).toBe(20);
  });

  it("is zero for a day with nothing in it", () => {
    expect(walkedMinutes([])).toBe(0);
  });
});

describe("walkCount", () => {
  it("counts the walks, and nothing else in the day", () => {
    const events: PetEventRow[] = [
      walk(30),
      { ...walk(null), kind: "meal" },
      walk(45),
      { ...walk(999), kind: "medication" },
    ];
    expect(walkCount(events)).toBe(2);
  });

  it("counts exactly the walks whose minutes are counted", () => {
    // **A walk with no length contributes to neither.** The measure says
    // "these minutes, in this many walks", so the count has to be the walks
    // those minutes came from — a running walk, an abandoned one and a walk
    // nobody timed all add no minutes and no count. Paired here rather than
    // trusted to stay paired: two functions that disagree about what a walk
    // is would put a number on screen that nothing adds up to.
    const events: PetEventRow[] = [walk(null), walk(20), walk(null), walk(25)];
    expect(walkCount(events)).toBe(2);
    expect(walkedMinutes(events)).toBe(45);
  });

  it("is zero for a day with nothing in it", () => {
    expect(walkCount([])).toBe(0);
  });
});

describe("walkLengths", () => {
  it("lists the walks in the order the day holds them", () => {
    const events: PetEventRow[] = [
      walk(30),
      { ...walk(null), kind: "meal" },
      walk(45),
      { ...walk(999), kind: "medication" },
    ];
    // In order, and not sorted: the bar's cuts are read against the day, so a
    // list that put the long walk first would mark the morning in the
    // afternoon's place.
    expect(walkLengths(events)).toEqual([30, 45]);
  });

  it("holds exactly the walks the other two count", () => {
    // **The three readings of one day, pinned together.** The measure says
    // "these minutes, in this many walks" and the bar cuts those minutes into
    // those walks; a list that disagreed with either would draw a mark the
    // sentence above it does not account for.
    const events: PetEventRow[] = [walk(null), walk(20), walk(null), walk(25)];
    const lengths = walkLengths(events);
    expect(lengths.reduce((sum, n) => sum + n, 0)).toBe(walkedMinutes(events));
    expect(lengths).toHaveLength(walkCount(events));
  });

  it("keeps a queued stop in its own row's place", () => {
    // The middle walk was closed on a phone with no signal: the row is there
    // with no length, and the minutes are only in the queue. Appended on the
    // end — the way a *total* may add them — it would say the dog's long walk
    // was the last of the day.
    const events: PetEventRow[] = [
      { ...walk(30), id: "a" },
      { ...walk(null), id: "b" },
      { ...walk(25), id: "c" },
    ];
    expect(walkLengths(events, new Map([["b", 90]]))).toEqual([30, 90, 25]);
  });

  it("drops a running walk, which is a walk with no minutes yet", () => {
    expect(walkLengths([walk(20), walk(null)], new Map())).toEqual([20]);
  });

  it("is empty for a day with nothing in it", () => {
    expect(walkLengths([])).toEqual([]);
  });
});

describe("dayBounds", () => {
  it("spans one local day, from midnight to midnight", () => {
    const { from, to } = dayBounds(new Date(2026, 8, 10, 14, 30));
    const start = new Date(from);
    const end = new Date(to);

    expect(start.getHours()).toBe(0);
    expect(start.getMinutes()).toBe(0);
    expect(start.getDate()).toBe(10);
    expect(end.getDate()).toBe(11);
    expect(end.getTime() - start.getTime()).toBe(24 * 60 * 60 * 1000);
  });

  it("puts a small-hours entry in the day the device shows", () => {
    // A walk logged at 00:30 belongs to that calendar day, not to the previous
    // one — which is what building the range in local time buys.
    const day = new Date(2026, 8, 10, 0, 30);
    const { from, to } = dayBounds(day);
    expect(day.getTime()).toBeGreaterThanOrEqual(new Date(from).getTime());
    expect(day.getTime()).toBeLessThan(new Date(to).getTime());
  });
});

describe("validateEvent", () => {
  const now = () => new Date(Date.now() - 60 * 1000);
  const event = (over: Partial<NewEvent> = {}): NewEvent => ({
    kind: "walk",
    occurredAt: now(),
    ...over,
  });

  it("accepts a walk with no duration: it still happened", () => {
    expect(validateEvent(event())).toEqual({});
  });

  it("accepts a real duration", () => {
    expect(validateEvent(event({ durationMinutes: 45 }))).toEqual({});
  });

  it("asks again for a duration nobody walked", () => {
    for (const minutes of [0, -10, 12.5]) {
      expect(validateEvent(event({ durationMinutes: minutes }))).toHaveProperty(
        "durationMinutes",
        "¿Cuánto duró?",
      );
    }
  });

  it("refuses a walk longer than a day", () => {
    expect(
      validateEvent(event({ durationMinutes: MAX_WALK_MINUTES + 1 })),
    ).toHaveProperty("durationMinutes", "Eso son más de 24 horas");
  });

  it("treats a future entry as a mistyped time", () => {
    const later = new Date(Date.now() + 2 * 60 * 60 * 1000);
    expect(validateEvent(event({ occurredAt: later }))).toHaveProperty(
      "occurredAt",
      "¿Todavía no ha pasado?",
    );
  });

  it("allows the clock to be a minute ahead of itself", () => {
    // Logging "now" must never fail because a device's clock rounds up.
    const almostNow = new Date(Date.now() + 30 * 1000);
    expect(validateEvent(event({ occurredAt: almostNow }))).toEqual({});
  });

  it("leaves duration alone for the kinds that have none", () => {
    // A meal with a stray duration is the caller's bug, not the tutor's, and
    // the column tolerates it: this validator only speaks about walks.
    expect(validateEvent(event({ kind: "meal", durationMinutes: 0 }))).toEqual(
      {},
    );
  });
});

describe("parseTimeOfDay", () => {
  const day = new Date(2026, 8, 10, 18, 0);

  it("reads the shapes a tutor actually types", () => {
    // "915" and "0915" are advertised now — in both time placeholders and in
    // Ajustes — so the shorthand is a promise rather than a coincidence.
    for (const text of ["09:15", "9:15", "09.15", " 09:15 ", "0915", "915"]) {
      const at = parseTimeOfDay(text, day);
      expect(at).not.toBeNull();
      expect(at!.getHours()).toBe(9);
      expect(at!.getMinutes()).toBe(15);
    }
  });

  it("keeps the day it was given and drops the seconds", () => {
    const at = parseTimeOfDay("21:00", day)!;
    expect(at.getDate()).toBe(10);
    expect(at.getMonth()).toBe(8);
    expect(at.getSeconds()).toBe(0);
    expect(at.getMilliseconds()).toBe(0);
  });

  it("refuses what is not a time", () => {
    for (const text of ["", "abc", "25:00", "12:60", "1:2", "12:345"]) {
      expect(parseTimeOfDay(text, day)).toBeNull();
    }
  });

  it("round-trips through the formatter", () => {
    expect(formatTimeOfDay(parseTimeOfDay("07:05", day)!)).toBe("07:05");
    expect(formatTimeOfDay(new Date(2026, 8, 10, 0, 0))).toBe("00:00");
  });
});

describe("minutesBetween", () => {
  const at = (h: number, m: number) => new Date(2026, 8, 10, h, m);

  it("measures a walk from its ends", () => {
    expect(minutesBetween(at(9, 15), at(9, 45))).toBe(30);
    expect(minutesBetween(at(9, 0), at(10, 30))).toBe(90);
  });

  it("has no answer when the end is not after the start", () => {
    // A mistyped digit, not a walk that ran past midnight: guessing would file
    // the entry on a day the tutor did not choose.
    expect(minutesBetween(at(10, 0), at(9, 0))).toBeNull();
    expect(minutesBetween(at(10, 0), at(10, 0))).toBeNull();
  });

  it("counts a one-minute walk", () => {
    expect(minutesBetween(at(10, 0), at(10, 1))).toBe(1);
  });
});

describe("shiftMinutes", () => {
  it("moves the end when the duration is what changed", () => {
    const from = new Date(2026, 8, 10, 9, 15);
    expect(formatTimeOfDay(shiftMinutes(from, 30))).toBe("09:45");
    expect(formatTimeOfDay(shiftMinutes(from, 90))).toBe("10:45");
  });

  it("round-trips against minutesBetween", () => {
    const from = new Date(2026, 8, 10, 7, 5);
    for (const minutes of [1, 30, 137]) {
      expect(minutesBetween(from, shiftMinutes(from, minutes))).toBe(minutes);
    }
  });
});

describe("formatTimeOfDay in 12h", () => {
  const at = (h: number, m = 0) => new Date(2026, 8, 10, h, m);

  it("reads the way a 12-hour clock does", () => {
    expect(formatTimeOfDay(at(9, 15), "12h")).toBe("9:15 a.m.");
    expect(formatTimeOfDay(at(15, 0), "12h")).toBe("3:00 p.m.");
    expect(formatTimeOfDay(at(23, 59), "12h")).toBe("11:59 p.m.");
  });

  it("calls midnight and noon twelve, not zero", () => {
    expect(formatTimeOfDay(at(0, 5), "12h")).toBe("12:05 a.m.");
    expect(formatTimeOfDay(at(12, 5), "12h")).toBe("12:05 p.m.");
  });

  it("defaults to 24h, so an unqualified call is unchanged", () => {
    expect(formatTimeOfDay(at(15, 0))).toBe("15:00");
  });

  it("stays parseable in 24h, which is the only form a field takes", () => {
    const day = new Date(2026, 8, 10);
    expect(parseTimeOfDay(formatTimeOfDay(at(15, 0)), day)?.getHours()).toBe(
      15,
    );
  });
});

describe("monthBounds", () => {
  it("spans one local month, from the 1st to the 1st", () => {
    const { from, to } = monthBounds(new Date(2026, 8, 17, 14, 30));
    const start = new Date(from);
    const end = new Date(to);

    expect(start.getDate()).toBe(1);
    expect(start.getMonth()).toBe(8);
    expect(start.getHours()).toBe(0);
    expect(end.getDate()).toBe(1);
    expect(end.getMonth()).toBe(9);
  });

  it("does not roll forward when asked from a 31st", () => {
    // Incrementing the month from the 31st of March lands on a date April
    // does not have, and the runtime rolls it into May — so the range would
    // have started in March and ended in May.
    const { from, to } = monthBounds(new Date(2026, 2, 31, 9, 0));
    expect(new Date(from).getMonth()).toBe(2);
    expect(new Date(to).getMonth()).toBe(3);
    expect(new Date(to).getDate()).toBe(1);
  });

  it("crosses a year end", () => {
    const { to } = monthBounds(new Date(2026, 11, 15));
    expect(new Date(to).getFullYear()).toBe(2027);
    expect(new Date(to).getMonth()).toBe(0);
  });
});

describe("summariseMonth", () => {
  const at = (day: number, hour: number, over: Partial<PetEventRow> = {}) =>
    ({
      ...walk(null),
      id: `${day}-${hour}-${over.kind ?? "walk"}`,
      occurred_at: new Date(2026, 8, day, hour).toISOString(),
      ...over,
    }) as PetEventRow;

  it("adds up a day's walks and flags what it carried", () => {
    const days = summariseMonth([
      at(3, 9, { duration_minutes: 40 }),
      at(3, 18, { duration_minutes: 35 }),
      at(3, 20, { kind: "medication" }),
      at(7, 11, { kind: "incident" }),
    ]);

    expect(days.get("2026-09-03")).toEqual({
      day: "2026-09-03",
      walkedMinutes: 75,
      hasIncident: false,
      medication: "full",
      logged: true,
      hasIllness: false,
    });
    expect(days.get("2026-09-07")).toEqual({
      day: "2026-09-07",
      walkedMinutes: 0,
      hasIncident: true,
      medication: null,
      logged: true,
      hasIllness: false,
    });
  });

  it("leaves a day with no entries out of the map entirely", () => {
    // Absent, not zero: "nothing was logged" and "logged, and he did not walk
    // enough" are different marks, and a zero would collapse them.
    const days = summariseMonth([at(3, 9, { duration_minutes: 40 })]);
    expect(days.has("2026-09-04")).toBe(false);
    expect(days.size).toBe(1);
  });

  it("ignores meals, which carry no mark", () => {
    const days = summariseMonth([at(5, 8, { kind: "meal" })]);
    // The day is still present — something was logged — but nothing is
    // flagged: eating is assumed, and not eating is an incident.
    expect(days.get("2026-09-05")).toEqual({
      day: "2026-09-05",
      walkedMinutes: 0,
      hasIncident: false,
      medication: null,
      logged: true,
      hasIllness: false,
    });
  });

  it("puts a small-hours entry on the day the device shows", () => {
    const days = summariseMonth([at(9, 0, { duration_minutes: 20 })]);
    expect(days.has("2026-09-09")).toBe(true);
  });

  it("has nothing to say about an empty month", () => {
    expect(summariseMonth([]).size).toBe(0);
  });

  it("an illness marks the day it started, and only that one", () => {
    const days = summariseMonth([], [], [{ started_on: "2026-09-12" }]);
    // On its own field, apart from an incident: it draws the cross.
    expect(days.get("2026-09-12")).toEqual({
      day: "2026-09-12",
      walkedMinutes: 0,
      hasIncident: false,
      medication: null,
      logged: true,
      hasIllness: true,
    });
    expect(days.size).toBe(1);
  });

  describe("with treatments", () => {
    const treated = (administered_on: string) => ({ administered_on });

    it("folds a treatment into the medication mark, and nothing else", () => {
      const days = summariseMonth([], [treated("2026-09-12")]);
      // The same mark a Medicación entry draws: one mark, one meaning. No
      // new field, so the calendar needs no new element and the legend no
      // new word.
      expect(days.get("2026-09-12")).toEqual({
        day: "2026-09-12",
        walkedMinutes: 0,
        hasIncident: false,
        medication: "full",
        logged: true,
        hasIllness: false,
      });
    });

    it("makes the day present, so a lone treatment is not 'sin registros'", () => {
      const days = summariseMonth([], [treated("2026-09-12")]);
      expect(days.has("2026-09-12")).toBe(true);
      expect(days.has("2026-09-13")).toBe(false);
    });

    it("keeps what the day's events carried", () => {
      const days = summariseMonth(
        [at(12, 9, { duration_minutes: 40 }), at(12, 20, { kind: "incident" })],
        [treated("2026-09-12")],
      );
      expect(days.get("2026-09-12")).toEqual({
        day: "2026-09-12",
        walkedMinutes: 40,
        hasIncident: true,
        medication: "full",
        logged: true,
        hasIllness: false,
      });
    });

    it("does not count a day twice for two treatments, or for both sources", () => {
      const days = summariseMonth(
        [at(12, 9, { kind: "medication" })],
        [treated("2026-09-12"), treated("2026-09-12")],
      );
      expect(days.size).toBe(1);
      expect(days.get("2026-09-12")?.medication).toBe("full");
    });

    it("is unchanged when there are none, which is every existing caller", () => {
      const events = [at(3, 9, { duration_minutes: 40 })];
      expect(summariseMonth(events, [])).toEqual(summariseMonth(events));
    });
  });
});

describe("marksForMonths", () => {
  const at = (day: number, hour: number, over: Partial<PetEventRow> = {}) =>
    ({
      ...walk(null),
      id: `${day}-${hour}-${over.kind ?? "walk"}`,
      occurred_at: new Date(2026, 8, day, hour).toISOString(),
      ...over,
    }) as PetEventRow;
  const treated = (administered_on: string) =>
    ({ administered_on }) as PetTreatmentRow;
  // Twelve months back from 16 October 2026: the window opens 1 October 2025.
  const today = new Date(2026, 9, 16);

  it("marks nothing at all while the window has not answered", () => {
    // Null is "not read yet", and the treatments are usually in hand first.
    // An empty map draws a clean grid; folding the treatments in here would
    // draw their days as "objetivo sin conseguir" before a single walk had
    // been read.
    expect(
      marksForMonths(
        null,
        [treated("2026-09-12")],
        [],
        today,
        12,
        courseDays([]),
      ).size,
    ).toBe(0);
  });

  it("drops a treatment older than the window the events came from", () => {
    const days = marksForMonths(
      [],
      [treated("2025-09-30"), treated("2025-10-01")],
      [],
      today,
      12,
      courseDays([]),
    );
    // The edge is in: 1 October 2025 is the first day the events were read
    // from, so the grid can say what was walked on it. The day before it
    // cannot be marked without claiming something nobody looked at.
    expect(days.has("2025-09-30")).toBe(false);
    expect(days.get("2025-10-01")?.medication).toBe("full");
  });

  it("folds the events and the treatments inside the window into one day", () => {
    const days = marksForMonths(
      [at(12, 9, { duration_minutes: 40 })],
      [treated("2026-09-12")],
      [],
      today,
      12,
      courseDays([]),
    );
    expect(days.get("2026-09-12")).toEqual({
      day: "2026-09-12",
      walkedMinutes: 40,
      hasIncident: false,
      medication: "full",
      logged: true,
      hasIllness: false,
    });
  });
});

describe("marksForMonths and the illnesses", () => {
  // Twelve months back from 16 October 2026: the window opens 1 October 2025.
  const today = new Date(2026, 9, 16);
  const ill = (started_on: string) => ({ started_on }) as PetIllnessRow;

  it("an illness before the window marks nothing", () => {
    const days = marksForMonths(
      [],
      [],
      [ill("2025-09-30"), ill("2025-10-01")],
      today,
      12,
      courseDays([]),
    );
    expect(days.has("2025-09-30")).toBe(false);
    expect(days.get("2025-10-01")?.hasIllness).toBe(true);
  });

  it("nothing is marked until the events have been read", () => {
    expect(
      marksForMonths(null, [], [ill("2026-09-12")], today, 12, courseDays([]))
        .size,
    ).toBe(0);
  });
});

describe("marksWindowRows", () => {
  const row = { id: "a" } as PetEventRow;

  it("is the rows when the read worked", () => {
    expect(marksWindowRows({ events: [row], error: null })).toEqual([row]);
    // An empty window that was read is an answer: nothing was logged.
    expect(marksWindowRows({ events: [], error: null })).toEqual([]);
  });

  it("is null when the read failed, so nothing is marked at all", () => {
    // `eventsForMonths` resolves with [] on failure. Stored as it came, that
    // empty list would have `marksForMonths` fold the treatments in.
    const failed = marksWindowRows({ events: [], error: "sin conexión" });
    expect(failed).toBeNull();
    expect(
      marksForMonths(
        failed,
        [{ administered_on: "2026-09-12" } as PetTreatmentRow],
        [],
        new Date(2026, 9, 16),
        12,
        courseDays([]),
      ).size,
    ).toBe(0);
  });
});

describe("monthsBackStart", () => {
  it("is the first day of the first month the window reaches", () => {
    // Twelve months back from any day of October 2026 starts on 1 October
    // 2025 — the same edge `monthsBackBounds` reads events from.
    expect(monthsBackStart(new Date(2026, 9, 16), 12)).toBe("2025-10-01");
    expect(monthsBackStart(new Date(2026, 0, 31), 1)).toBe("2025-12-01");
  });
});

describe("dayKey", () => {
  it("pads to YYYY-MM-DD", () => {
    expect(dayKey(new Date(2026, 0, 5, 23, 59))).toBe("2026-01-05");
    expect(dayKey(new Date(2026, 11, 31, 0, 0))).toBe("2026-12-31");
  });
});

describe("startWithinDay", () => {
  const at = (iso: string) => new Date(iso);

  it("counts back to a start on the same day", () => {
    const start = startWithinDay(at("2026-09-11T10:00:00"), 45);
    expect(start?.getHours()).toBe(9);
    expect(start?.getMinutes()).toBe(15);
    expect(start?.getDate()).toBe(11);
  });

  it("refuses a start that lands on the day before", () => {
    // The walk that broke the sheet: home at 00:20, out for 45 minutes.
    expect(startWithinDay(at("2026-09-11T00:20:00"), 45)).toBeNull();
  });

  it("allows a start at the very first minute of the day", () => {
    const start = startWithinDay(at("2026-09-11T00:45:00"), 45);
    expect(start?.getHours()).toBe(0);
    expect(start?.getMinutes()).toBe(0);
    expect(start?.getDate()).toBe(11);
  });

  it("refuses the minute before that", () => {
    expect(startWithinDay(at("2026-09-11T00:45:00"), 46)).toBeNull();
  });

  it("treats a zero-minute walk as starting when it ended", () => {
    const start = startWithinDay(at("2026-09-11T10:00:00"), 0);
    expect(start?.getHours()).toBe(10);
  });

  it("refuses a whole day counted back, which is another date", () => {
    expect(startWithinDay(at("2026-09-11T10:00:00"), 24 * 60)).toBeNull();
  });
});

describe("endWithinDay", () => {
  const at = (iso: string) => new Date(iso);

  it("returns the end when it falls on the start's day", () => {
    const end = endWithinDay(at("2026-09-11T10:00:00"), 45);
    expect(end?.getHours()).toBe(10);
    expect(end?.getMinutes()).toBe(45);
  });

  it("returns null when the end lands on the next day", () => {
    expect(endWithinDay(at("2026-09-11T23:40:00"), 45)).toBeNull();
  });

  it("keeps an end that lands exactly on 23:59", () => {
    const end = endWithinDay(at("2026-09-11T23:14:00"), 45);
    expect(end?.getHours()).toBe(23);
    expect(end?.getMinutes()).toBe(59);
  });

  it("returns null at exactly midnight, which belongs to the next day", () => {
    expect(endWithinDay(at("2026-09-11T23:15:00"), 45)).toBeNull();
  });

  it("returns null for a full day, which always crosses", () => {
    expect(endWithinDay(at("2026-09-11T10:00:00"), 24 * 60)).toBeNull();
  });
});
