import { marksForMonths, type PetEventRow } from "../events";
import type { PetTreatmentRow } from "../treatments";
import {
  addTime,
  courseEnd,
  canEndAt,
  courseDays,
  courseEnding,
  courseLine,
  dayDoses,
  doseInstant,
  doseLabel,
  doseState,
  doseTap,
  draftFromMedicine,
  endingWords,
  isCourseOver,
  lastCountedDose,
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
  note: null,
  totalDoses: null,
  firstSlot: null,
  lastSlot: null,
  given: [],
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
  medicineNote: null,
};
const past = new Date(2026, 11, 22, 9, 0);

const draft: MedicineDraft = {
  name: "Flora",
  amount: "",
  times: ["10:00"],
  startsOn: day,
  span: "days",
  count: "",
  note: "",
  firstSlot: null,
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

  it("starts a new one on the illness's day, with one hour to write", () => {
    expect(draftFromMedicine(null, "2026-09-29")).toEqual({
      name: "",
      amount: "",
      times: [""],
      startsOn: "2026-09-29",
      span: "days",
      count: "",
      note: "",
      firstSlot: null,
    });
  });

  it("reads a saved one back into the form, gaps and all", () => {
    expect(
      draftFromMedicine(
        {
          ...flora,
          amount: null,
          times: [null, "22:00"],
          note: "Con la comida",
          firstSlot: 2,
        },
        "2026-01-01",
      ),
    ).toEqual({
      name: "Flora",
      amount: "",
      times: [null, "22:00"],
      startsOn: day,
      span: "days",
      count: "7",
      note: "Con la comida",
      firstSlot: 2,
    });
    expect(draftFromMedicine({ ...flora, endsOn: null }, day).count).toBe("");
    expect(
      draftFromMedicine({ ...flora, endsOn: null, totalDoses: 8 }, day),
    ).toMatchObject({ span: "doses", count: "8" });
    // A first hour taken away since is nothing chosen: the form must not
    // hand it to whichever hour takes the place next.
    expect(
      draftFromMedicine({ ...flora, times: [null, "22:00"], firstSlot: 1 }, day)
        .firstSlot,
    ).toBeNull();
  });

  it("says what is wrong, field by field", () => {
    expect(validateMedicine(draft)).toEqual({});
    expect(
      validateMedicine({
        name: "  ",
        amount: "",
        times: ["25:00", null, "9:00", "0900"],
        startsOn: null,
        span: "days",
        count: "366",
        note: "",
        firstSlot: null,
      }),
    ).toEqual({
      name: "¿Qué medicación es?",
      "time-0": "Escríbela como 09:15",
      "time-3": "Ya hay otra toma a esa hora",
      startsOn: "¿Desde qué día?",
      count: "De 1 a 365 días",
    });
    for (const count of ["0", "1,5", "siete"]) {
      expect(validateMedicine({ ...draft, count }).count).toBe(
        "De 1 a 365 días",
      );
    }
    expect(validateMedicine({ ...draft, count: "365" })).toEqual({});
    const doses = { ...draft, span: "doses" as const };
    for (const count of ["0", "1000", "ocho"]) {
      expect(validateMedicine({ ...doses, count }).count).toBe(
        "De 1 a 999 tomas",
      );
    }
    expect(validateMedicine({ ...doses, count: "999" })).toEqual({});
    expect(validateMedicine({ ...doses, count: " " })).toEqual({});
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

/** Two pills: a quarter every eight hours, from the afternoon dose. */
const quarter: Medicine = {
  ...flora,
  times: ["00:00", "08:00", "16:00"],
  startsOn: "2026-12-21",
  endsOn: null,
  totalDoses: 8,
  firstSlot: 3,
};
/** Seven of the eight, the 00:00 of the 23rd forgotten. */
const seven = [
  { day: "2026-12-21", slot: 3 },
  { day: "2026-12-22", slot: 1 },
  { day: "2026-12-22", slot: 2 },
  { day: "2026-12-22", slot: 3 },
  { day: "2026-12-23", slot: 2 },
  { day: "2026-12-23", slot: 3 },
  { day: "2026-12-24", slot: 1 },
];
const slotsOn = (medicine: Medicine, date: string, rows: PetEventRow[] = []) =>
  dayDoses([medicine], rows, date).map((one) => one.slot);
/** The day's own read, as `dosesFor` answers it. */
const marks = (date: string, ...slots: number[]) =>
  slots.map((slot) =>
    given(`${date}-${slot}`, past, { dose_day: date, dose_slot: slot }),
  );

describe("where a course starts and stops", () => {
  it("leaves out the hours before the first dose, on the first day only", () => {
    expect(slotsOn(quarter, "2026-12-21")).toEqual([3]);
    expect(slotsOn(quarter, "2026-12-22")).toEqual([1, 2, 3]);
    // By the hour each position holds, not by the position.
    const turned = { ...quarter, times: ["16:00", "08:00"], firstSlot: 1 };
    expect(slotsOn(turned, "2026-12-21")).toEqual([1]);
  });

  it("leaves out the hours after the last dose, on the last day only", () => {
    const ended = {
      ...flora,
      times: ["16:00", "08:00"],
      endsOn: "2026-12-23",
      lastSlot: 2,
    };
    expect(slotsOn(ended, "2026-12-22")).toEqual([2, 1]);
    expect(slotsOn(ended, "2026-12-23")).toEqual([2]);
  });

  it.each([
    ["names a gap", [null, "10:00", "22:00"], 1],
    ["is out of the hours", ["10:00", "22:00"], 4],
  ])("hides nothing when the slot %s", (_how, times, slot) => {
    const odd = {
      ...flora,
      times,
      endsOn: day,
      firstSlot: slot,
      lastSlot: slot,
    };
    expect(dayDoses([odd], [], day)).toHaveLength(2);
  });

  it("never hides a given dose", () => {
    expect(slotsOn(quarter, "2026-12-21", marks("2026-12-21", 1))).toEqual([
      1, 3,
    ]);
    const full = { ...quarter, totalDoses: 1, given: [seven[0]] };
    expect(slotsOn(full, "2026-12-22", marks("2026-12-22", 2))).toEqual([2]);
  });

  it("asks until the eighth has been given, a missed one moving the end", () => {
    const running = { ...quarter, given: seven };
    expect(lastCountedDose(running)).toBeNull();
    expect(slotsOn(running, "2026-12-24", marks("2026-12-24", 1))).toEqual([
      1, 2, 3,
    ]);
    // The eighth, marked on the page: the day's read says so first.
    expect(slotsOn(running, "2026-12-24", marks("2026-12-24", 1, 2))).toEqual([
      1, 2,
    ]);

    const done = {
      ...quarter,
      given: [...seven, { day: "2026-12-24", slot: 2 }],
    };
    expect(lastCountedDose(done)).toMatchObject({
      day: "2026-12-24",
      at: 8 * 60,
    });
    expect(slotsOn(done, "2026-12-24", marks("2026-12-24", 1, 2))).toEqual([
      1, 2,
    ]);
    expect(slotsOn(done, "2026-12-25")).toEqual([]);
    // The one forgotten before the eighth is still asked for.
    expect(slotsOn(done, "2026-12-23", marks("2026-12-23", 2, 3))).toEqual([
      1, 2, 3,
    ]);
  });

  it("asks again when one of the eight is deleted", () => {
    const done = {
      ...quarter,
      given: [...seven, { day: "2026-12-24", slot: 2 }],
    };
    // The courses read is behind: the day's own says the 08:00 is gone.
    expect(slotsOn(done, "2026-12-24", marks("2026-12-24", 1))).toEqual([
      1, 2, 3,
    ]);
  });

  it("counts a dose given at an hour since taken away", () => {
    const gone = {
      ...flora,
      times: [null, "10:00", "22:00"],
      endsOn: null,
      totalDoses: 1,
      given: [{ day, slot: 1 }],
    };
    expect(slotsOn(gone, day, marks(day, 1))).toEqual([]);
    expect(slotsOn(gone, "2026-12-22")).toEqual([]);
  });

  it("treats a course with none of the four as before", () => {
    const old = { ...flora, endsOn: null, given: seven };
    expect(slotsOn(old, day)).toEqual([1, 2]);
    expect(slotsOn(old, "2027-03-01")).toEqual([1, 2]);
    expect(isCourseOver(old, "2027-03-01")).toBe(false);
    expect(isCourseOver(flora, "2026-12-27")).toBe(false);
    expect(isCourseOver(flora, "2026-12-28")).toBe(true);
  });

  it("carries the course's note on each dose", () => {
    expect(
      dayDoses([{ ...flora, note: "Con la comida" }], [], day)[0].medicineNote,
    ).toBe("Con la comida");
  });

  it("is over today once its last dose is named, or its count reached", () => {
    const today = "2026-12-24";
    expect(isCourseOver({ ...flora, endsOn: today }, today)).toBe(false);
    expect(isCourseOver({ ...flora, endsOn: today, lastSlot: 1 }, today)).toBe(
      true,
    );
    expect(
      isCourseOver({ ...flora, endsOn: "2026-12-25", lastSlot: 1 }, today),
    ).toBe(false);
    expect(isCourseOver({ ...quarter, given: seven }, today)).toBe(false);
    expect(
      isCourseOver(
        { ...quarter, given: [...seven, { day: today, slot: 2 }] },
        today,
      ),
    ).toBe(true);
  });
});

describe("ending a course", () => {
  const today = new Date(2026, 11, 24);
  const open = { ...quarter, totalDoses: null };

  it("ends at the last dose given, by day and then hour", () => {
    const medicine = {
      ...open,
      // Out of order, and the later hour written first.
      given: [
        { day: "2026-12-22", slot: 3 },
        { day: "2026-12-22", slot: 1 },
        { day: "2026-12-21", slot: 3 },
      ],
    };
    expect(courseEnding(medicine, today)).toEqual({
      kind: "last-dose",
      day: "2026-12-22",
      slot: 3,
      at: 16 * 60,
    });
    expect(endingWords(medicine, today, "24h")).toBe(
      "La última toma será la del 22 de diciembre a las 16:00. Si le diste alguna después, márcala antes en el diario.",
    );
    expect(endingWords(medicine, today, "12h")).toBe(
      "La última toma será la del 22 de diciembre a las 4:00 p.m. Si le diste alguna después, márcala antes en el diario.",
    );
  });

  it("falls back to yesterday, or to deleting, with nothing that counts", () => {
    // Before the course began, and at an hour since taken away.
    const medicine = {
      ...open,
      times: [null, "08:00"],
      given: [
        { day: "2026-12-20", slot: 2 },
        { day: "2026-12-22", slot: 1 },
      ],
    };
    expect(courseEnding(medicine, today)).toEqual({ kind: "yesterday" });
    expect(endingWords(medicine, today, "24h")).toBe(
      "Su último día habrá sido ayer. Las tomas dadas se quedan en el diario.",
    );
    const fresh = { ...open, startsOn: "2026-12-24" };
    expect(courseEnding(fresh, today)).toEqual({ kind: "delete" });
    expect(endingWords(fresh, today, "24h")).toBe(
      "Todavía no le has dado ninguna toma, así que se borra. No se puede deshacer.",
    );
    // Given at an hour since taken away: it is not «ninguna toma».
    const moved = {
      ...fresh,
      times: [null, "08:00"],
      given: [{ day: "2026-12-24", slot: 0 }],
    };
    expect(courseEnding(moved, today)).toEqual({ kind: "delete" });
    expect(endingWords(moved, today, "24h")).toBe(
      "Se borra de la enfermedad. Las tomas dadas se quedan en el diario. No se puede deshacer.",
    );
  });
});

describe("canEndAt", () => {
  const course: Medicine = {
    ...quarter,
    times: ["10:00", "16:00", null],
    startsOn: "2026-12-21",
    endsOn: null,
    totalDoses: null,
    lastSlot: null,
    given: [
      { day: "2026-12-22", slot: 1 },
      { day: "2026-12-21", slot: 2 },
    ],
  };
  const last = { day: "2026-12-22", slot: 1 };

  it("offers the last dose given, and no earlier one", () => {
    expect(canEndAt(course, last)).toBe(true);
    expect(canEndAt(course, { day: "2026-12-21", slot: 2 })).toBe(false);
    // Not given at all.
    expect(canEndAt(course, { day: "2026-12-22", slot: 2 })).toBe(false);
  });

  it.each([
    ["an hour since taken away", { day: "2026-12-23", slot: 3 }],
    ["a day before the course", { day: "2026-12-20", slot: 1 }],
  ])("does not offer %s", (_what, one) => {
    expect(canEndAt({ ...course, given: [one] }, one)).toBe(false);
  });

  it.each<[string, Partial<Medicine>, boolean]>([
    ["a course over by date, days left", { endsOn: "2026-12-31" }, true],
    ["its last day, an hour left", { endsOn: "2026-12-22" }, true],
    ["its last day, ending later", { endsOn: "2026-12-22", lastSlot: 2 }, true],
    ["ending there already", { endsOn: "2026-12-22", lastSlot: 1 }, false],
    ["ended before that day", { endsOn: "2026-12-21" }, false],
    ["completed by this dose", { totalDoses: 2 }, false],
    ["counted out before it", { totalDoses: 1 }, false],
    ["a count still open", { totalDoses: 8 }, true],
  ])("with %s", (_how, over, offered) => {
    expect(canEndAt({ ...course, ...over }, last)).toBe(offered);
  });

  it("has nothing to leave out after the day's last hour", () => {
    const evening = { day: "2026-12-22", slot: 2 };
    const ending = { ...course, endsOn: "2026-12-22", given: [evening] };
    expect(canEndAt(ending, evening)).toBe(false);
  });
});

describe("courseLine", () => {
  const today = "2026-12-24";

  it("says the hours in the order of the day, and the end", () => {
    const line = (over: Partial<Medicine>) =>
      courseLine(
        { ...flora, times: ["22:00", null, "10:00"], ...over },
        today,
        "24h",
      );
    expect(line({ endsOn: null })).toBe("10:00, 22:00 · sin fecha de fin");
    expect(line({})).toBe("10:00, 22:00 · hasta el 27 de diciembre");
    expect(line({ endsOn: "2026-12-23" })).toBe(
      "10:00, 22:00 · terminó el 23 de diciembre",
    );
    expect(line({ endsOn: today, lastSlot: 1 })).toBe(
      "10:00, 22:00 · terminó el 24 de diciembre",
    );
  });

  it("counts a counted one", () => {
    const line = (totalDoses: number, taken: number) =>
      courseLine(
        { ...quarter, totalDoses, given: seven.slice(0, taken) },
        today,
        "24h",
      );
    expect(line(8, 3)).toBe("00:00, 08:00, 16:00 · 8 tomas, van 3");
    expect(line(7, 7)).toBe("00:00, 08:00, 16:00 · 7 tomas, terminada");
    expect(line(1, 0)).toBe("00:00, 08:00, 16:00 · 1 toma, van 0");
  });
});

describe("the calendar's medication", () => {
  const today = new Date(2026, 11, 24, 15, 0);
  const course: Medicine = { ...flora, endsOn: null };

  /** The dose of `day` at `slot`, given at that day's `hour`. */
  const taken = (day: string, slot: number, at?: Date) =>
    given(
      `${day}-${slot}`,
      at ?? new Date(`${day}T${slot === 1 ? "10:05" : "22:05"}:00`),
      { kind: "medication", dose_day: day, dose_slot: slot },
    );
  const loose = (day: string) =>
    ({
      ...entry(`loose-${day}`, new Date(`${day}T12:00:00`)),
      kind: "medication",
    }) as PetEventRow;

  const marks = (
    events: PetEventRow[],
    medicines: Medicine[] | null = [course],
    treatments: string[] = [],
  ) =>
    marksForMonths(
      events,
      treatments.map(
        (administered_on) => ({ administered_on }) as PetTreatmentRow,
      ),
      [],
      today,
      12,
      medicines && courseDays(medicines),
    );
  const of = (day: string, ...args: Parameters<typeof marks>) =>
    marks(...args).get(day)?.medication;

  it("says whether a day's doses were all given, some or none", () => {
    const events = [
      taken("2026-12-22", 1),
      taken("2026-12-22", 2),
      taken("2026-12-23", 1),
    ];
    expect(of("2026-12-21", events)).toBe("none");
    expect(of("2026-12-22", events)).toBe("full");
    expect(of("2026-12-23", events)).toBe("partial");
  });

  it("is partial today with a later dose still to come", () => {
    expect(of("2026-12-24", [taken("2026-12-24", 1)])).toBe("partial");
    expect(of("2026-12-24", [])).toBe("none");
  });

  it("has a day with only pending doses, and does not call it logged", () => {
    expect(marks([]).get("2026-12-21")).toEqual({
      day: "2026-12-21",
      walkedMinutes: 0,
      hasIncident: false,
      hasIllness: false,
      medication: "none",
      logged: false,
    });
  });

  it("counts a dose given past midnight on its course's day", () => {
    const night = taken("2026-12-22", 2, new Date(2026, 11, 23, 0, 20));
    const days = marks([taken("2026-12-22", 1), night]);
    expect(days.get("2026-12-22")?.medication).toBe("full");
    // The clock's day has something logged, and its own doses unanswered.
    expect(days.get("2026-12-23")).toMatchObject({
      medication: "none",
      logged: true,
    });
    // Past the course's last day, the clock's day has no medication at all.
    const over = { ...course, endsOn: "2026-12-22" };
    expect(marks([night], [over]).get("2026-12-23")).toMatchObject({
      medication: null,
      logged: true,
    });
  });

  it("is full where a counted course finished, and nothing after", () => {
    const counted = { ...course, totalDoses: 3 };
    const events = [
      taken("2026-12-21", 1),
      taken("2026-12-21", 2),
      taken("2026-12-22", 1),
    ];
    expect(of("2026-12-22", events, [counted])).toBe("full");
    expect(marks(events, [counted]).has("2026-12-23")).toBe(false);
  });

  it("fills half a day that has a treatment and a pending dose", () => {
    expect(of("2026-12-23", [], [course], ["2026-12-23"])).toBe("partial");
    expect(of("2026-12-20", [], [course], ["2026-12-20"])).toBe("full");
  });

  it("counts an entry of no known course as given on its own day", () => {
    expect(of("2026-12-20", [loose("2026-12-20")])).toBe("full");
    expect(of("2026-12-21", [loose("2026-12-21")])).toBe("partial");
    // A failed read of the courses, with none held: the events alone.
    const events = [taken("2026-12-22", 1)];
    expect(of("2026-12-22", events, [])).toBe("full");
    expect(marks(events, []).size).toBe(1);
  });

  it("says nothing of a day still to come", () => {
    expect(marks([]).has("2026-12-25")).toBe(false);
    expect(of("2026-12-25", [], [], ["2026-12-25"])).toBeNull();
  });

  it("starts where the events do", () => {
    const old = { ...course, startsOn: "2025-01-01" };
    const days = marks([], [old]);
    expect(days.has("2025-11-30")).toBe(false);
    expect(days.get("2025-12-01")?.medication).toBe("none");
  });

  it("marks nothing until the courses are known", () => {
    expect(marks([loose("2026-12-20")], null).size).toBe(0);
  });
});
