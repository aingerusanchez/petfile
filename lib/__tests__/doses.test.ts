import type { PetEventRow } from "../events";
import {
  addTime,
  courseEnd,
  dayDoses,
  doseInstant,
  doseLabel,
  doseState,
  doseTap,
  draftFromMedicine,
  removeTime,
  settleDoses,
  validateMedicine,
  type Dose,
  type Medicine,
  type MedicineDraft,
} from "../doses";

const flora: Medicine = {
  id: "med-1",
  illnessId: "i1",
  name: "Flora",
  amount: "1 sobre",
  times: ["10:00", "22:00"],
  startsOn: "2026-12-21",
  endsOn: "2026-12-27",
};
const day = "2026-12-21";

/** A dose given at a local instant, answering a position of a course's day. */
const given = (
  id: string,
  at: Date,
  over: Partial<PetEventRow> = {},
): PetEventRow =>
  ({
    id,
    occurred_at: at.toISOString(),
    medicine_id: "med-1",
    dose_slot: 1,
    dose_day: day,
    ...over,
  }) as PetEventRow;

const entry = (id: string, at: Date): PetEventRow =>
  given(id, at, { medicine_id: null, dose_slot: null, dose_day: null });

const dose: Dose = {
  medicineId: "med-1",
  slot: 2,
  name: "Flora",
  amount: "1 sobre",
  day,
  at: 23 * 60 + 30,
  given: null,
};
const past = new Date(2026, 11, 22, 9, 0);

const draft: MedicineDraft = {
  name: "Flora",
  amount: "",
  times: ["10:00"],
  startsOn: day,
  days: "",
};

describe("the course", () => {
  it("never moves a dose to another position", () => {
    expect(addTime(["16:00"], "08:00")).toEqual(["16:00", "08:00"]);
    expect(removeTime(["10:00", "22:00"], 0)).toEqual([null, "22:00"]);
    // At the end while it fits: the gap may have been given today at its old
    // hour.
    expect(addTime([null, "22:00"], "16:00")).toEqual([null, "22:00", "16:00"]);
    expect(addTime([null, "10:00", "14:00", "22:00"], "08:00")).toEqual([
      "08:00",
      "10:00",
      "14:00",
      "22:00",
    ]);
    expect(addTime(["08:00", "10:00", "14:00", "22:00"], "23:00")).toHaveLength(
      4,
    );
  });

  it("counts the first day in the course", () => {
    expect(courseEnd("2026-12-21", "7")).toBe("2026-12-27");
    expect(courseEnd("2026-12-21", "")).toBeNull();
  });

  it("starts a new one today, with one hour to write", () => {
    expect(draftFromMedicine(null, new Date(2026, 11, 21))).toEqual({
      name: "",
      amount: "",
      times: [""],
      startsOn: day,
      days: "",
    });
  });

  it("reads a saved one back into the form, gaps and all", () => {
    expect(
      draftFromMedicine(
        { ...flora, amount: null, times: [null, "22:00"] },
        past,
      ),
    ).toEqual({
      name: "Flora",
      amount: "",
      times: [null, "22:00"],
      startsOn: day,
      days: "7",
    });
    expect(draftFromMedicine({ ...flora, endsOn: null }, past).days).toBe("");
  });

  it("says what is wrong, field by field", () => {
    expect(validateMedicine(draft)).toEqual({});
    expect(
      validateMedicine({
        name: "  ",
        amount: "",
        times: ["25:00", null, "9:00", "0900"],
        startsOn: null,
        days: "366",
      }),
    ).toEqual({
      name: "¿Qué medicación es?",
      "time-0": "Escríbela como 09:15",
      "time-3": "Ya hay otra toma a esa hora",
      startsOn: "¿Desde qué día?",
      days: "De 1 a 365 días",
    });
    for (const days of ["0", "1,5", "siete"]) {
      expect(validateMedicine({ ...draft, days }).days).toBe("De 1 a 365 días");
    }
    expect(validateMedicine({ ...draft, days: "365" })).toEqual({});
    // The table asks for at least one hour.
    expect(validateMedicine({ ...draft, times: [null] })["time-0"]).toBe(
      "Escríbela como 09:15",
    );
  });

  it("labels a dose with its amount when it has one", () => {
    expect(doseLabel(flora)).toBe("Flora · 1 sobre");
    expect(doseLabel({ name: "Flora", amount: null })).toBe("Flora");
  });
});

describe("dayDoses", () => {
  const on = (medicine: Medicine, date: string) =>
    dayDoses([medicine], [], date);

  it("asks only inside the course, both ends included", () => {
    expect(on(flora, "2026-12-21")).toHaveLength(2);
    expect(on(flora, "2026-12-27")).toHaveLength(2);
    expect(on(flora, "2026-12-20")).toEqual([]);
    expect(on(flora, "2026-12-28")).toEqual([]);
    expect(on({ ...flora, endsOn: null }, "2027-01-20")).toHaveLength(2);
  });

  it("keeps each position where it was", () => {
    expect(on({ ...flora, times: [null, "22:00"] }, day)).toEqual([
      { ...dose, at: 22 * 60 },
    ]);
  });

  it("answers the position of the mark, whatever its hour is now", () => {
    const row = given("e1", new Date(2026, 11, 21, 22, 5), { dose_slot: 2 });
    const doses = dayDoses(
      [{ ...flora, times: ["10:00", "21:00"] }],
      [row],
      day,
    );
    expect(doses.map((one) => one.given)).toEqual([null, row]);
  });

  it("is not answered by another day's mark, nor another medicine's", () => {
    const rows = [
      given("e1", past, { dose_day: "2026-12-22" }),
      given("e2", past, { medicine_id: "other" }),
      given("e3", past, { medicine_id: null }),
    ];
    expect(
      dayDoses([flora], rows, day).every((one) => one.given === null),
    ).toBe(true);
  });

  it("orders by hour, then by name", () => {
    const panicur = {
      ...flora,
      id: "med-2",
      name: "Panicur",
      times: ["22:00", "08:00"],
    };
    expect(
      dayDoses([panicur, flora], [], day).map((one) => [one.at, one.name]),
    ).toEqual([
      [480, "Panicur"],
      [600, "Flora"],
      [1320, "Flora"],
      [1320, "Panicur"],
    ]);
  });
});

describe("settleDoses", () => {
  const medicines = [{ ...flora, times: ["10:00"] }];
  const walk = entry("walk", new Date(2026, 11, 21, 9, 0));
  const later = entry("later", new Date(2026, 11, 21, 18, 0));
  const row = given("e1", new Date(2026, 11, 21, 10, 5));
  const ids = (rows: PetEventRow[]) => rows.map((one) => one.id);

  it("leaves a pending dose among the rows", () => {
    const doses = dayDoses(medicines, [], day);
    expect(settleDoses(doses, [walk], day)).toEqual({
      events: [walk],
      rows: doses,
    });
  });

  // The day's read and the doses' arrive apart.
  it.each([
    ["the day", [], [walk, row, later]],
    ["the doses", [row], [walk, later]],
    ["both", [row], [walk, row, later]],
  ])(
    "shows a dose given that day once, brought by %s",
    (_read, marks, events) => {
      const settled = settleDoses(dayDoses(medicines, marks, day), events, day);
      expect(settled.rows).toEqual([]);
      expect(ids(settled.events)).toEqual(["walk", "e1", "later"]);
    },
  );

  it("keeps a dose given past midnight on its course's day", () => {
    const night = given("e2", new Date(2026, 11, 22, 0, 20));
    const settled = settleDoses(
      dayDoses(medicines, [night], day),
      [walk, night],
      day,
    );
    expect(ids(settled.events)).toEqual(["walk"]);
    expect(settled.rows.map((one) => one.given)).toEqual([night]);
  });
});

describe("the clock", () => {
  it("reads an hour past midnight on the day after the course's", () => {
    expect(doseInstant("00:20", dose, past)).toEqual({
      at: new Date(2026, 11, 22, 0, 20),
      nextDay: true,
    });
    expect(doseInstant("23:10", dose, past)?.nextDay).toBe(false);
    // The next day has not come: a future instant is never picked.
    expect(doseInstant("08:00", dose, new Date(2026, 11, 21, 23, 40))).toEqual({
      at: new Date(2026, 11, 21, 8, 0),
      nextDay: false,
    });
    expect(doseInstant("25:00", dose, past)).toBeNull();
  });

  it("moves to the next day by the calendar when the clocks change", () => {
    // 25 October 2026 lasts 25 hours: adding 24 would land on the same day.
    const night = { ...dose, day: "2026-10-25" };
    expect(
      doseInstant("00:20", night, new Date(2026, 9, 26, 9, 0))?.at,
    ).toEqual(new Date(2026, 9, 26, 0, 20));
  });

  it("takes one tap within two hours of the planned one, whatever the page", () => {
    expect(doseTap(dose, new Date(2026, 11, 22, 0, 20))).toBe("now");
    expect(doseTap(dose, new Date(2026, 11, 21, 21, 30))).toBe("now");
    expect(doseTap(dose, new Date(2026, 11, 21, 21, 29))).toBe("sheet");
    expect(doseTap(dose, past)).toBe("sheet");
  });
});

describe("doseState", () => {
  const morning = { ...dose, at: 600 };
  const today = (nowMinutes: number) => ({ past: false, nowMinutes });

  it("says nothing until an hour after its own, except on a past day", () => {
    expect(doseState(morning, today(659), "24h")).toBeNull();
    expect(doseState(morning, today(660), "24h")).toBe("sin confirmar");
    expect(doseState(morning, { past: true, nowMinutes: 0 }, "24h")).toBe(
      "sin confirmar",
    );
  });

  it("says when it was given, if that was another day", () => {
    const at = (date: Date) => ({ ...dose, given: given("e1", date) });
    const night = at(new Date(2026, 11, 22, 0, 20));
    expect(doseState(night, today(0), "24h")).toBe(
      "dada a las 00:20 del día siguiente",
    );
    expect(doseState(night, today(0), "12h")).toBe(
      "dada a las 12:20 a.m. del día siguiente",
    );
    expect(doseState(at(new Date(2026, 11, 20, 23, 50)), today(0), "24h")).toBe(
      "dada a las 23:50 del día anterior",
    );
    expect(
      doseState(at(new Date(2026, 11, 21, 23, 40)), today(0), "24h"),
    ).toBeNull();
  });
});
