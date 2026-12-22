import {
  dosesFor,
  endMedicine,
  giveDose,
  medicinesFor,
  saveMedicine,
  type Dose,
  type Medicine,
} from "../doses";
import { MARK_MEAL_REFUSED, MEDICINE_GONE } from "../failures";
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
};
const dose: Dose = {
  medicineId: "med-1",
  slot: 2,
  name: "Flora",
  amount: "1 sobre",
  day: "2026-12-21",
  at: 1320,
  given: null,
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

describe("endMedicine", () => {
  it("closes a course that had begun yesterday", async () => {
    const chain = query({ data: [{ id: "med-1" }], error: null });

    expect(await endMedicine(medicine, "pet-1", today)).toEqual({
      error: null,
    });
    expect(mockFrom).toHaveBeenCalledWith("pet_illness_medicines");
    expect(chain.update).toHaveBeenCalledWith({
      ends_on: "2026-12-21",
      updated_at: expect.any(String),
    });
    expect(chain.eq.mock.calls).toEqual([
      ["id", "med-1"],
      ["pet_id", "pet-1"],
    ]);
    expect(mockForget).toHaveBeenCalledTimes(1);
  });

  it.each(["2026-12-22", "2026-12-23"])(
    "deletes a course that begins on %s",
    async (startsOn) => {
      const chain = query({ data: [{ id: "med-1" }], error: null });

      await endMedicine({ ...medicine, startsOn }, "pet-1", today);
      expect(chain.delete).toHaveBeenCalled();
      expect(chain.update).not.toHaveBeenCalled();
      expect(mockForget).toHaveBeenCalledTimes(1);
    },
  );

  // Writing yesterday would give it back the days it never had.
  it("does not lengthen a course that had already ended", async () => {
    expect(
      await endMedicine(
        { ...medicine, startsOn: "2026-12-01", endsOn: "2026-12-05" },
        "pet-1",
        today,
      ),
    ).toEqual({ error: null });
    expect(mockFrom).not.toHaveBeenCalled();
  });

  it("is not done when it touched no row", async () => {
    query({ data: [], error: null });

    expect(await endMedicine(medicine, "pet-1", today)).toEqual({
      error: MEDICINE_GONE,
    });
    expect(mockForget).not.toHaveBeenCalled();
  });
});

describe("saveMedicine", () => {
  const draft = {
    name: " Flora ",
    amount: "  ",
    times: [null, "900"],
    startsOn: "2026-12-21",
    days: "7",
  };
  const payload = {
    illness_id: "i1",
    pet_id: "pet-1",
    name: "Flora",
    amount: null,
    times: [null, "09:00"],
    starts_on: "2026-12-21",
    ends_on: "2026-12-27",
  };

  it("inserts, keeping the empty places", async () => {
    const chain = query({ data: [{ id: "med-1" }], error: null });

    expect(await saveMedicine("pet-1", "i1", draft)).toEqual({ error: null });
    expect(chain.insert).toHaveBeenCalledWith(payload);
    expect(mockForget).toHaveBeenCalledTimes(1);
  });

  it("corrects by id and by pet", async () => {
    const chain = query({ data: [{ id: "med-1" }], error: null });

    expect(await saveMedicine("pet-1", "i1", draft, "med-1")).toEqual({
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

  it("a correction that touches no row is not a save", async () => {
    query({ data: [], error: null });

    expect(await saveMedicine("pet-1", "i1", draft, "med-1")).toEqual({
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
        },
      ],
      error: null,
    });

    expect(await medicinesFor("pet-1")).toEqual({
      medicines: [{ ...medicine, amount: null, times: [null, "10:00"] }],
      error: null,
    });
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
