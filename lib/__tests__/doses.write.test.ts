import {
  deleteMedicine,
  dosesFor,
  endMedicine,
  giveDose,
  medicinesFor,
  saveMedicine,
  type Dose,
  type Medicine,
  type MedicineDraft,
} from "../doses";
import { LATER_DOSE, MARK_MEAL_REFUSED, MEDICINE_GONE } from "../failures";
import { forgetReads } from "../searchCache";
import { supabase } from "../supabase";

jest.mock("../supabase", () => ({
  supabase: { from: jest.fn() },
}));
jest.mock("../searchCache", () => ({ forgetReads: jest.fn() }));

const mockFrom = supabase.from as unknown as jest.Mock;
const mockForget = forgetReads as jest.Mock;

beforeEach(() => {
  mockFrom.mockReset();
  mockForget.mockReset();
  jest
    .spyOn(Date, "now")
    .mockReturnValue(new Date(2026, 11, 22, 12, 0).getTime());
});
afterEach(() => jest.restoreAllMocks());

const today = new Date(2026, 11, 22);
const medicine: Medicine = {
  id: "med-1",
  illnessId: "i1",
  name: "Flora",
  amount: "1 sobre",
  times: ["10:00"],
  startsOn: "2026-12-21",
  endsOn: null,
  note: null,
  totalDoses: null,
  firstSlot: null,
  lastSlot: null,
  given: [],
};
const dose: Dose = {
  medicineId: "med-1",
  slot: 2,
  name: "Flora",
  amount: "1 sobre",
  day: "2026-12-21",
  at: 1320,
  given: null,
  medicineNote: null,
};
const at = new Date(2026, 11, 21, 22, 5);

/** A query that takes any chain of filters and answers `answer`. */
const query = (answer: unknown) => {
  const chain = {
    select: jest.fn(),
    insert: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
    eq: jest.fn(),
    order: jest.fn(),
    then: (resolve: (value: unknown) => void, reject: (e: unknown) => void) =>
      (answer instanceof Error
        ? Promise.reject(answer)
        : Promise.resolve(answer)
      ).then(resolve, reject),
  };
  for (const step of [
    chain.select,
    chain.insert,
    chain.update,
    chain.delete,
    chain.eq,
    chain.order,
  ]) {
    step.mockReturnValue(chain);
  }
  mockFrom.mockReturnValueOnce(chain);
  return chain;
};

const quiet = () =>
  jest.spyOn(console, "warn").mockImplementation(() => undefined);

describe("giveDose", () => {
  it("writes a dose as a medication entry that copies its words", async () => {
    const chain = query({ error: null });

    expect(await giveDose("pet-1", dose, at, "  ")).toEqual({
      error: null,
      already: null,
      conflict: false,
    });
    expect(mockFrom).toHaveBeenCalledWith("pet_events");
    expect(chain.insert).toHaveBeenCalledWith({
      pet_id: "pet-1",
      kind: "medication",
      occurred_at: at.toISOString(),
      note: null,
      details: { what: "Flora · 1 sobre" },
      medicine_id: "med-1",
      dose_slot: 2,
      dose_day: "2026-12-21",
    });
    expect(mockForget).toHaveBeenCalledTimes(1);
  });

  it("answers a dose somebody already gave with theirs", async () => {
    query({ error: { code: "23505", message: "duplicate key value" } });
    const theirs = { id: "e1" };
    const read = query({ data: [theirs], error: null });

    expect(await giveDose("pet-1", dose, at, null)).toEqual({
      error: null,
      already: theirs,
      conflict: true,
    });
    expect(read.eq.mock.calls).toEqual([
      ["medicine_id", "med-1"],
      ["dose_day", "2026-12-21"],
      ["dose_slot", 2],
    ]);
    expect(mockForget).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["answers an error", { data: null, error: { message: "boom" } }],
    ["never lands", new Error("Network request failed")],
  ])("still says so when the read of theirs %s", async (_how, answer) => {
    quiet();
    query({ error: { code: "23505", message: "duplicate key value" } });
    query(answer);

    expect(await giveDose("pet-1", dose, at, null)).toEqual({
      error: null,
      already: null,
      conflict: true,
    });
  });

  it.each([
    [{ code: "23503", message: "violates foreign key" }, MEDICINE_GONE],
    [
      { code: "42501", message: "violates row-level security policy" },
      MARK_MEAL_REFUSED,
    ],
    [
      { message: "boom" },
      "Algo ha ido mal por nuestro lado al guardar la toma. Vuelve a intentarlo.",
    ],
  ])("names a refusal: %o", async (error, sentence) => {
    quiet();
    query({ error });

    expect(await giveDose("pet-1", dose, at, null)).toEqual({
      error: sentence,
      already: null,
      conflict: false,
    });
    expect(mockForget).not.toHaveBeenCalled();
  });

  it("does not write an hour that has not come", async () => {
    const tomorrow = new Date(2026, 11, 23, 9, 0);

    expect((await giveDose("pet-1", dose, tomorrow, null)).error).toBe(
      "¿Todavía no ha pasado?",
    );
    expect(mockFrom).not.toHaveBeenCalled();
  });
});

describe("deleteMedicine", () => {
  it("deletes the pet's course and reads it back", async () => {
    const chain = query({ data: [{ id: "med-1" }], error: null });
    mockFrom.mockReturnValueOnce(chain);

    expect(await deleteMedicine("med-1", "pet-1")).toEqual({ error: null });
    expect(mockFrom).toHaveBeenCalledWith("pet_illness_medicines");
    expect(chain.delete).toHaveBeenCalled();
    expect(chain.eq.mock.calls).toEqual([
      ["id", "med-1"],
      ["pet_id", "pet-1"],
    ]);
    expect(chain.select).toHaveBeenCalledWith("id");
    expect(mockForget).toHaveBeenCalledTimes(1);
  });

  it("says the course was already gone", async () => {
    mockFrom.mockReturnValueOnce(query({ data: [], error: null }));

    expect(await deleteMedicine("med-1", "pet-1")).toEqual({
      error: MEDICINE_GONE,
    });
    expect(mockForget).not.toHaveBeenCalled();
  });

  it.each([
    ["answers an error", { data: null, error: { message: "boom" } }],
    ["never lands", new Error("Network request failed")],
  ])("fails when the database %s", async (_name, answer) => {
    mockFrom.mockReturnValueOnce(query(answer));

    expect((await deleteMedicine("med-1", "pet-1")).error).toEqual(
      expect.any(String),
    );
    expect(mockForget).not.toHaveBeenCalled();
  });
});

describe("endMedicine", () => {
  /** The doses given, read again before anything is written. */
  const doses = (...rows: { dose_day: string; dose_slot: number }[]) =>
    query({ data: rows, error: null });
  const done = () => query({ data: [{ id: "med-1" }], error: null });
  const counted: Medicine = { ...medicine, totalDoses: 8 };

  it("closes a course that had begun yesterday, with nothing given", async () => {
    const read = doses();
    const chain = done();

    expect(await endMedicine(counted, "pet-1", today)).toEqual({
      error: null,
    });
    expect(read.eq.mock.calls).toEqual([
      ["medicine_id", "med-1"],
      ["pet_id", "pet-1"],
    ]);
    expect(mockFrom).toHaveBeenLastCalledWith("pet_illness_medicines");
    expect(chain.update).toHaveBeenCalledWith({
      ends_on: "2026-12-21",
      last_slot: null,
      total_doses: null,
      updated_at: expect.any(String),
    });
    expect(chain.eq.mock.calls).toEqual([
      ["id", "med-1"],
      ["pet_id", "pet-1"],
    ]);
    expect(mockForget).toHaveBeenCalledTimes(1);
  });

  // Another phone's: what is held says none.
  it("ends at the last dose the server holds, today's included", async () => {
    doses(
      { dose_day: "2026-12-22", dose_slot: 1 },
      { dose_day: "2026-12-21", dose_slot: 1 },
    );
    const chain = done();

    await endMedicine(counted, "pet-1", today);
    expect(chain.update).toHaveBeenCalledWith({
      ends_on: "2026-12-22",
      last_slot: 1,
      total_doses: null,
      updated_at: expect.any(String),
    });
  });

  it.each(["2026-12-22", "2026-12-23"])(
    "deletes a course with no dose that begins on %s",
    async (startsOn) => {
      doses();
      const chain = done();

      expect(
        await endMedicine({ ...medicine, startsOn }, "pet-1", today),
      ).toEqual({ error: null, deleted: true });
      expect(chain.delete).toHaveBeenCalled();
      expect(chain.update).not.toHaveBeenCalled();
      expect(mockForget).toHaveBeenCalledTimes(1);
    },
  );

  // Writing yesterday would give it back the days it never had.
  it.each([
    ["ended", { startsOn: "2026-12-01", endsOn: "2026-12-05" }],
    ["ended today at a dose", { endsOn: "2026-12-22", lastSlot: 1 }],
    ["counted out", { totalDoses: 1, given: [{ day: "2026-12-21", slot: 1 }] }],
  ])("writes nothing to one already %s", async (_how, over) => {
    expect(await endMedicine({ ...medicine, ...over }, "pet-1", today)).toEqual(
      { error: null },
    );
    expect(mockFrom).not.toHaveBeenCalled();
  });

  it.each([
    ["answers an error", { data: null, error: { message: "boom" } }],
    ["never lands", new Error("Network request failed")],
  ])("writes nothing when the read of the doses %s", async (_how, answer) => {
    quiet();
    query(answer);

    expect((await endMedicine(medicine, "pet-1", today)).error).toEqual(
      expect.any(String),
    );
    expect(mockFrom).toHaveBeenCalledTimes(1);
    expect(mockForget).not.toHaveBeenCalled();
  });

  describe("with a last dose named", () => {
    const at = { day: "2026-12-22", slot: 1 };

    it("writes it over a course already over by date", async () => {
      doses({ dose_day: "2026-12-22", dose_slot: 1 });
      const chain = done();

      expect(
        await endMedicine(
          { ...medicine, endsOn: "2026-12-31", totalDoses: null },
          "pet-1",
          new Date(2027, 0, 5),
          at,
        ),
      ).toEqual({ error: null });
      expect(chain.update).toHaveBeenCalledWith({
        ends_on: "2026-12-22",
        last_slot: 1,
        total_doses: null,
        updated_at: expect.any(String),
      });
      expect(chain.delete).not.toHaveBeenCalled();
      expect(mockForget).toHaveBeenCalledTimes(1);
    });

    it.each([
      ["a later day", { dose_day: "2026-12-23", dose_slot: 1 }],
      ["a later hour", { dose_day: "2026-12-22", dose_slot: 2 }],
    ])(
      "writes nothing with a dose given %s from another phone",
      async (_when, later) => {
        doses(later, { dose_day: "2026-12-22", dose_slot: 1 });

        expect(
          await endMedicine(
            { ...medicine, times: ["10:00", "22:00"] },
            "pet-1",
            today,
            at,
          ),
        ).toEqual({ error: LATER_DOSE });
        expect(mockFrom).toHaveBeenCalledTimes(1);
        expect(mockForget).not.toHaveBeenCalled();
      },
    );

    // The read may bring it back empty: the doses are gone, not later.
    it("never deletes the course", async () => {
      doses();
      const chain = done();

      await endMedicine(
        { ...medicine, startsOn: "2026-12-22" },
        "pet-1",
        today,
        at,
      );
      expect(chain.delete).not.toHaveBeenCalled();
      expect(chain.update).toHaveBeenCalled();
    });
  });

  it("is not done when it touched no row", async () => {
    doses();
    query({ data: [], error: null });

    expect(await endMedicine(medicine, "pet-1", today)).toEqual({
      error: MEDICINE_GONE,
    });
    expect(mockForget).not.toHaveBeenCalled();
  });
});

describe("saveMedicine", () => {
  const draft: MedicineDraft = {
    name: " Flora ",
    amount: "  ",
    times: [null, "900", "2100"],
    startsOn: "2026-12-21",
    span: "days",
    count: "7",
    note: "  ",
    firstSlot: null,
  };
  const payload = {
    illness_id: "i1",
    pet_id: "pet-1",
    name: "Flora",
    amount: null,
    times: [null, "09:00", "21:00"],
    starts_on: "2026-12-21",
    ends_on: "2026-12-27",
    total_doses: null,
    note: null,
    first_slot: null,
    last_slot: null,
  };
  const saved = () => query({ data: [{ id: "med-1" }], error: null });
  const written = async (over: Partial<MedicineDraft>, stored?: Medicine) => {
    const chain = saved();
    await saveMedicine("pet-1", "i1", { ...draft, ...over }, stored);
    return (stored ? chain.update : chain.insert).mock.calls[0][0];
  };

  it("inserts, keeping the empty places", async () => {
    const chain = saved();

    expect(await saveMedicine("pet-1", "i1", draft)).toEqual({ error: null });
    expect(chain.insert).toHaveBeenCalledWith(payload);
    expect(mockForget).toHaveBeenCalledTimes(1);
  });

  it("corrects by id and by pet", async () => {
    const chain = saved();

    expect(await saveMedicine("pet-1", "i1", draft, medicine)).toEqual({
      error: null,
    });
    expect(chain.update).toHaveBeenCalledWith({
      ...payload,
      updated_at: expect.any(String),
    });
    expect(chain.eq.mock.calls).toEqual([
      ["id", "med-1"],
      ["pet_id", "pet-1"],
    ]);
  });

  it("writes one end or the other, never both", async () => {
    expect(await written({ span: "doses", count: "8" })).toMatchObject({
      ends_on: null,
      total_doses: 8,
    });
    for (const span of ["days", "doses"] as const) {
      expect(await written({ span, count: "" })).toMatchObject({
        ends_on: null,
        total_doses: null,
      });
    }
  });

  it("trims the note", async () => {
    expect((await written({ note: "  Con la comida " })).note).toBe(
      "Con la comida",
    );
  });

  it("names a first dose only when it leaves some of the day out", async () => {
    expect((await written({ firstSlot: 3 })).first_slot).toBe(3);
    // The earliest hour, a gap, and nothing: the whole day.
    expect((await written({ firstSlot: 2 })).first_slot).toBeNull();
    expect((await written({ firstSlot: 1 })).first_slot).toBeNull();
    expect((await written({ firstSlot: null })).first_slot).toBeNull();
    // The earliest by hour, whatever its position.
    const turned = { times: ["2100", "900"], firstSlot: 1 };
    expect((await written(turned)).first_slot).toBe(1);
  });

  it("keeps the last dose only while the last day does not move", async () => {
    const ended = { ...medicine, endsOn: "2026-12-27", lastSlot: 2 };
    expect((await written({ name: "Panicur" }, ended)).last_slot).toBe(2);
    for (const moved of [
      { count: "8" },
      { startsOn: "2026-12-22" },
      { count: "" },
      { span: "doses" as const, count: "8" },
    ]) {
      expect((await written(moved, ended)).last_slot).toBeNull();
    }
    expect(
      (await written({}, { ...ended, lastSlot: null })).last_slot,
    ).toBeNull();
  });

  it("a correction that touches no row is not a save", async () => {
    query({ data: [], error: null });

    expect(await saveMedicine("pet-1", "i1", draft, medicine)).toEqual({
      error: MEDICINE_GONE,
    });
    expect(mockForget).not.toHaveBeenCalled();
  });

  it("does not ask the server anything when the draft does not hold", async () => {
    expect(await saveMedicine("pet-1", "i1", { ...draft, name: "" })).toEqual({
      error: "¿Qué medicación es?",
    });
    expect(mockFrom).not.toHaveBeenCalled();
  });
});

describe("the reads", () => {
  it("reads the course with its hours cut to the minute", async () => {
    const chain = query({
      data: [
        {
          id: "med-1",
          illness_id: "i1",
          name: "Flora",
          amount: null,
          times: [null, "10:00:00"],
          starts_on: "2026-12-21",
          ends_on: null,
          note: null,
          total_doses: null,
          first_slot: null,
          last_slot: null,
          pet_events: [],
        },
        {
          id: "med-2",
          illness_id: "i1",
          name: "Flora",
          amount: null,
          times: ["10:00:00"],
          starts_on: "2026-12-21",
          ends_on: null,
          note: "Con la comida",
          total_doses: 8,
          first_slot: 1,
          last_slot: null,
          pet_events: [{ dose_day: "2026-12-21", dose_slot: 1 }],
        },
      ],
      error: null,
    });

    expect(await medicinesFor("pet-1")).toEqual({
      medicines: [
        { ...medicine, amount: null, times: [null, "10:00"] },
        {
          ...medicine,
          id: "med-2",
          amount: null,
          note: "Con la comida",
          totalDoses: 8,
          firstSlot: 1,
          given: [{ day: "2026-12-21", slot: 1 }],
        },
      ],
      error: null,
    });
    expect(chain.select).toHaveBeenCalledWith(
      "*, pet_events(dose_day, dose_slot)",
    );
    expect(chain.eq).toHaveBeenCalledWith("pet_id", "pet-1");
  });

  it("reads the doses of a day by the course's day", async () => {
    const chain = query({ data: [{ id: "e1" }], error: null });

    expect(await dosesFor("pet-1", "2026-12-21")).toEqual({
      given: [{ id: "e1" }],
      error: null,
    });
    expect(chain.eq.mock.calls).toEqual([
      ["pet_id", "pet-1"],
      ["dose_day", "2026-12-21"],
    ]);
  });

  it("names a read that failed", async () => {
    quiet();
    query({ data: null, error: { message: "boom" } });
    query(new Error("Network request failed"));

    expect((await medicinesFor("pet-1")).error).toBe(
      "Algo ha ido mal por nuestro lado al leer la pauta. Vuelve a intentarlo.",
    );
    expect((await dosesFor("pet-1", "2026-12-21")).error).toBe(
      "No hay conexión para leer las tomas. Inténtalo otra vez cuando vuelva.",
    );
  });
});
