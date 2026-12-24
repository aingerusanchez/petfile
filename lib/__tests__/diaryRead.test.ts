import type { Session } from "@supabase/supabase-js";
import { forgetOnAccountChange, signOut } from "../auth";
import { readDiary } from "../diaryRead";
import { logEvent, replayStop } from "../events";
import { deleteMealMark, markMeal, updateMealMark } from "../meals";
import {
  cachedRead,
  forgetReads,
  lastSearch,
  rememberSearch,
} from "../searchCache";
import { supabase } from "../supabase";
import { deleteTreatment } from "../treatments";

/**
 * **The client is mocked, not the three readers**, so the writers under test
 * (`logEvent`, `deleteTreatment`) are the real ones: what has to be proved is
 * that the function a screen calls forgets the read, and a mocked writer would
 * only prove that the mock does.
 */
jest.mock("../supabase", () => ({
  supabase: { from: jest.fn(), rpc: jest.fn(), auth: { signOut: jest.fn() } },
}));

const mockFrom = supabase.from as unknown as jest.Mock;
const mockRpc = supabase.rpc as unknown as jest.Mock;
const mockSignOut = supabase.auth.signOut as unknown as jest.Mock;

type Answer = { data: unknown; error: unknown };

/**
 * A query builder whose every method returns itself and which answers, when
 * awaited, what its table was told to. A paged read gets its rows on the
 * first page and nothing after, which is where `readAllPages` stops.
 */
function builder(answer: Answer) {
  let from = 0;
  const query: Record<string, unknown> = {};
  for (const method of [
    "select",
    "insert",
    "update",
    "delete",
    "eq",
    "is",
    "order",
  ]) {
    query[method] = jest.fn(() => query);
  }
  query.range = jest.fn((start: number) => {
    from = start;
    return query;
  });
  query.then = (resolve: (value: Answer) => unknown) =>
    resolve(
      from > 0 && Array.isArray(answer.data) ? { ...answer, data: [] } : answer,
    );
  return query;
}

let answers: Record<string, Answer>;
let rpcAnswers: Record<string, Answer>;

beforeEach(() => {
  forgetReads();
  answers = {
    pet_events: { data: [{ id: "e1" }], error: null },
    pet_treatments: { data: [{ id: "t1" }], error: null },
    pet_illnesses: { data: [{ id: "i1" }], error: null },
    pet_illness_medicines: {
      data: [
        {
          id: "med1",
          illness_id: "i1",
          name: "Flora",
          amount: null,
          times: ["10:00:00"],
          starts_on: "2026-12-21",
          ends_on: null,
          note: null,
          total_doses: null,
          first_slot: null,
          last_slot: null,
          pet_events: [],
        },
      ],
      error: null,
    },
    pet_meal_marks: { data: [{ id: "m1" }], error: null },
  };
  mockFrom.mockReset();
  mockFrom.mockImplementation((table: string) => builder(answers[table]));
  mockRpc.mockReset();
  rpcAnswers = {
    pet_role: { data: "owner", error: null },
    walk_author_names: {
      data: [{ user_id: "u1", name: "Mikel" }],
      error: null,
    },
  };
  mockRpc.mockImplementation((name: string) =>
    Promise.resolve(rpcAnswers[name]),
  );
  mockSignOut.mockReset();
});

const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
afterAll(() => warn.mockRestore());

/** Requests to the diary's own table, writes included (a read is two pages). */
const eventReads = () =>
  mockFrom.mock.calls.filter(([table]) => table === "pet_events").length;

/** Whole reads: the role is asked for once in each. */
const wholeReads = () =>
  mockRpc.mock.calls.filter(([name]) => name === "pet_role").length;

describe("readDiary", () => {
  it("serves a second read from the cache", async () => {
    const first = await readDiary("pet-1");
    expect(first).toEqual({
      read: {
        petId: "pet-1",
        events: [{ id: "e1" }],
        treatments: [{ id: "t1" }],
        illnesses: [{ id: "i1" }],
        medicines: [
          {
            id: "med1",
            illnessId: "i1",
            name: "Flora",
            amount: null,
            times: ["10:00"],
            startsOn: "2026-12-21",
            endsOn: null,
            note: null,
            totalDoses: null,
            firstSlot: null,
            lastSlot: null,
            given: [],
          },
        ],
        marks: [{ id: "m1" }],
        names: { u1: "Mikel" },
        role: "owner",
      },
      error: null,
    });
    const calls = mockFrom.mock.calls.length;

    const second = await readDiary("pet-1");

    expect(second).toEqual(first);
    expect(mockFrom.mock.calls.length).toBe(calls);
    expect(wholeReads()).toBe(1);
  });

  it("reads again when fresh", async () => {
    await readDiary("pet-1");
    answers.pet_events = { data: [{ id: "e2" }], error: null };

    const { read } = await readDiary("pet-1", { fresh: true });

    expect(read?.events).toEqual([{ id: "e2" }]);
    expect(wholeReads()).toBe(2);
    // …and what it read is what the next plain read serves.
    expect(cachedRead("pet-1")?.events).toEqual([{ id: "e2" }]);
  });

  it("does not cache a failed read", async () => {
    answers.pet_treatments = { data: null, error: { message: "boom" } };

    const failed = await readDiary("pet-1");

    expect(failed.read).toBeNull();
    expect(failed.error).toBe(
      "Algo ha ido mal por nuestro lado al leer los tratamientos. Vuelve a intentarlo.",
    );
    expect(cachedRead("pet-1")).toBeNull();

    answers.pet_treatments = { data: [{ id: "t1" }], error: null };
    const retried = await readDiary("pet-1");
    expect(retried.error).toBeNull();
    expect(retried.read?.treatments).toEqual([{ id: "t1" }]);
  });

  it("returns the diary's error before the others", async () => {
    answers.pet_events = { data: null, error: { message: "boom" } };
    answers.pet_treatments = { data: null, error: { message: "boom" } };
    answers.pet_illnesses = { data: null, error: { message: "boom" } };
    answers.pet_illness_medicines = { data: null, error: { message: "boom" } };
    answers.pet_meal_marks = { data: null, error: { message: "boom" } };
    rpcAnswers.pet_role = { data: null, error: { message: "boom" } };
    rpcAnswers.walk_author_names = { data: null, error: { message: "boom" } };

    expect(await readDiary("pet-1")).toEqual({
      read: null,
      error:
        "Algo ha ido mal por nuestro lado al leer el diario. Vuelve a intentarlo.",
    });

    // Then the treatments', the illnesses', the course's and the meals', each
    // with its own sentence…
    answers.pet_events = { data: [], error: null };
    expect((await readDiary("pet-1")).error).toBe(
      "Algo ha ido mal por nuestro lado al leer los tratamientos. Vuelve a intentarlo.",
    );
    answers.pet_treatments = { data: [], error: null };
    expect((await readDiary("pet-1")).error).toBe(
      "Algo ha ido mal por nuestro lado al leer las enfermedades. Vuelve a intentarlo.",
    );
    answers.pet_illnesses = { data: [], error: null };
    expect((await readDiary("pet-1")).error).toBe(
      "Algo ha ido mal por nuestro lado al leer la pauta. Vuelve a intentarlo.",
    );
    answers.pet_illness_medicines = { data: [], error: null };
    expect((await readDiary("pet-1")).error).toBe(
      "Algo ha ido mal por nuestro lado al leer las tomas. Vuelve a intentarlo.",
    );
    answers.pet_meal_marks = { data: [], error: null };

    // …then the names', which the diary lives without and this screen cannot:
    // «no hay resultados para mikel» would be false.
    expect((await readDiary("pet-1")).error).toBe(
      "Algo ha ido mal por nuestro lado al leer quién pasea. Vuelve a intentarlo.",
    );
    rpcAnswers.walk_author_names = { data: [], error: null };

    // With the diary read, the role's failure is the one that shows — and it
    // names what it was doing, because this screen now enseña su frase.
    expect((await readDiary("pet-1")).error).toBe(
      "Algo ha ido mal por nuestro lado al comprobar tu acceso. Vuelve a intentarlo.",
    );
  });

  it("keeps one pet's read apart from another's", async () => {
    answers.pet_events = { data: [{ id: "loki" }], error: null };
    await readDiary("pet-1");
    answers.pet_events = { data: [{ id: "nala" }], error: null };
    const nala = await readDiary("pet-2");

    expect(nala.read?.petId).toBe("pet-2");
    expect(nala.read?.events).toEqual([{ id: "nala" }]);
    const loki = await readDiary("pet-1");
    expect(loki.read?.events).toEqual([{ id: "loki" }]);
    expect(wholeReads()).toBe(2);
  });

  it("does not cache a read that a write overtook", async () => {
    let answerRole: (value: Answer) => void = () => {};
    const role = new Promise<Answer>((resolve) => {
      answerRole = resolve;
    });
    mockRpc.mockImplementation((name: string) =>
      name === "pet_role" ? role : Promise.resolve(rpcAnswers[name]),
    );
    const pending = readDiary("pet-1");

    expect(
      await logEvent("pet-1", {
        kind: "medication",
        occurredAt: new Date(Date.now() - 60_000),
        details: { medication: "Apoquel" },
      }),
    ).toEqual({ error: null });
    answerRole({ data: "owner", error: null });

    // The caller still gets what it read…
    expect((await pending).read?.events).toEqual([{ id: "e1" }]);
    // …but it is not kept, so the next read asks the server again.
    expect(cachedRead("pet-1")).toBeNull();
    await readDiary("pet-1");
    expect(wholeReads()).toBe(2);
  });

  it("forgets the read when this phone writes", async () => {
    await readDiary("pet-1");
    answers.pet_events = { data: null, error: null };
    expect(
      await logEvent("pet-1", {
        kind: "medication",
        occurredAt: new Date(Date.now() - 60_000),
        details: { medication: "Apoquel" },
      }),
    ).toEqual({ error: null });
    expect(cachedRead("pet-1")).toBeNull();

    answers.pet_events = { data: [{ id: "e1" }], error: null };
    const before = eventReads();
    await readDiary("pet-1");
    expect(eventReads()).toBeGreaterThan(before);

    answers.pet_treatments = { data: null, error: null };
    expect(await deleteTreatment("t1")).toEqual({ error: null });
    expect(cachedRead("pet-1")).toBeNull();
  });

  it("keeps the read when a write fails", async () => {
    await readDiary("pet-1");
    answers.pet_events = { data: null, error: { message: "boom" } };

    const { error } = await logEvent("pet-1", {
      kind: "medication",
      occurredAt: new Date(Date.now() - 60_000),
      details: { medication: "Apoquel" },
    });

    expect(error).toBeTruthy();
    expect(cachedRead("pet-1")).not.toBeNull();
    const before = eventReads();
    await readDiary("pet-1");
    expect(eventReads()).toBe(before);
  });
});

describe("a meal answered from this phone", () => {
  const cena = {
    slot: 2,
    name: "Cena",
    at: null,
    ration: null,
    kind: null,
    foods: [],
    mark: null,
  };
  const writes: [string, () => Promise<{ error: string | null }>][] = [
    ["marking", () => markMeal("pet-1", "2026-12-21", cena, "eaten", null)],
    ["correcting", () => updateMealMark("m1", "pet-1", "partial", null)],
    ["taking back", () => deleteMealMark("m1", "pet-1")],
  ];

  it.each(writes)("forgets the read after %s it", async (_name, write) => {
    await readDiary("pet-1");
    answers.pet_meal_marks = { data: null, error: null };
    expect((await write()).error).toBeNull();
    expect(cachedRead("pet-1")).toBeNull();
  });

  it.each(writes)("keeps the read when %s it fails", async (_name, write) => {
    await readDiary("pet-1");
    answers.pet_meal_marks = { data: null, error: { message: "boom" } };
    expect((await write()).error).toBeTruthy();
    expect(cachedRead("pet-1")).not.toBeNull();
  });

  it("forgets the read on a conflict: the other phone answered first", async () => {
    await readDiary("pet-1");
    answers.pet_meal_marks = {
      data: null,
      error: { code: "23505", message: "duplicate key value" },
    };
    expect(await markMeal("pet-1", "2026-12-21", cena, "eaten", null)).toEqual({
      error: null,
      conflict: true,
    });
    expect(cachedRead("pet-1")).toBeNull();
  });
});

describe("a queued stop, replayed", () => {
  /**
   * Only `done` says the server holds the change now. `gone` is a row another
   * phone deleted and `failed` changed nothing, so neither is a write of ours.
   */
  const close = {
    kind: "close",
    id: "w1",
    minutes: 30,
    pressedAt: "2026-12-21T10:00:00.000Z",
  } as const;

  it("forgets the read only when the server took it", async () => {
    await readDiary("pet-1");
    answers.pet_events = { data: null, error: { message: "boom" } };
    expect(await replayStop(close)).toBe("failed");
    expect(cachedRead("pet-1")).not.toBeNull();

    answers.pet_events = { data: [], error: null };
    expect(await replayStop(close)).toBe("gone");
    expect(cachedRead("pet-1")).not.toBeNull();

    answers.pet_events = { data: [{ id: "w1" }], error: null };
    expect(await replayStop(close)).toBe("done");
    expect(cachedRead("pet-1")).toBeNull();
  });
});

describe("the last search", () => {
  // Runs before anything in this file remembers a search, so this is the
  // module's own starting value.
  it("starts empty and remembers what it is told", () => {
    expect(lastSearch()).toEqual({ text: "", kind: null });
    rememberSearch({ text: "gorbea", kind: "walk" });
    expect(lastSearch()).toEqual({ text: "gorbea", kind: "walk" });
  });
});

describe("a session that ends or changes hands without signOut", () => {
  const as = (id: string) => ({ user: { id } }) as unknown as Session;

  /** A read and a search to lose, then whether this change lost them. */
  async function forgets(change: () => void): Promise<boolean> {
    await readDiary("pet-1");
    rememberSearch({ text: "gorbea", kind: "walk" });
    change();
    const forgotten = cachedRead("pet-1") === null;
    expect(lastSearch()).toEqual(
      forgotten ? { text: "", kind: null } : { text: "gorbea", kind: "walk" },
    );
    return forgotten;
  }

  it("keeps the memory while the account stays the same", async () => {
    expect(
      await forgets(() =>
        expect(forgetOnAccountChange("TOKEN_REFRESHED", as("a"), "a")).toBe(
          "a",
        ),
      ),
    ).toBe(false);
  });

  it("forgets on SIGNED_OUT, which is how expiry and revocation arrive", async () => {
    expect(
      await forgets(() =>
        expect(forgetOnAccountChange("SIGNED_OUT", null, "a")).toBeNull(),
      ),
    ).toBe(true);
  });

  it("forgets when another account signs in with no sign-out between", async () => {
    expect(
      await forgets(() =>
        expect(forgetOnAccountChange("SIGNED_IN", as("b"), "a")).toBe("b"),
      ),
    ).toBe(true);
  });
});

describe("signOut", () => {
  it("forgets the reads and the search, so another account never sees them", async () => {
    await readDiary("pet-1");
    rememberSearch({ text: "gorbea", kind: "walk" });
    mockSignOut.mockResolvedValue({ error: null });

    expect(await signOut()).toBe(true);

    expect(cachedRead("pet-1")).toBeNull();
    expect(lastSearch()).toEqual({ text: "", kind: null });
  });

  it("keeps them when Supabase refused, because the account is still here", async () => {
    await readDiary("pet-1");
    rememberSearch({ text: "gorbea", kind: "walk" });
    mockSignOut.mockResolvedValue({ error: { message: "boom" } });

    expect(await signOut()).toBe(false);

    expect(cachedRead("pet-1")).not.toBeNull();
    expect(lastSearch()).toEqual({ text: "gorbea", kind: "walk" });
  });
});
