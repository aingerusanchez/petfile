import {
  closeSharedWalk,
  closeWalk,
  eventsForDay,
  eventsForMonths,
  replayStop,
  startWalk,
} from "../events";
import { CLOSE_SHARED_WALK_REFUSED, START_WALK_REFUSED } from "../failures";
import { supabase } from "../supabase";

jest.mock("../supabase", () => ({
  supabase: { from: jest.fn() },
}));

const mockFrom = supabase.from as unknown as jest.Mock;

beforeEach(() => mockFrom.mockReset());

describe("startWalk", () => {
  it("inserts a walk with no duration and returns its id", async () => {
    const single = jest.fn().mockResolvedValue({
      data: { id: "walk-1" },
      error: null,
    });
    const select = jest.fn(() => ({ single }));
    const insert = jest.fn(() => ({ select }));
    mockFrom.mockReturnValue({ insert });

    const result = await startWalk("pet-1");

    expect(mockFrom).toHaveBeenCalledWith("pet_events");
    expect(insert).toHaveBeenCalledWith(
      expect.objectContaining({
        pet_id: "pet-1",
        kind: "walk",
        duration_minutes: null,
      }),
    );
    expect(result).toEqual({ id: "walk-1", error: null });
  });

  it("returns a message and no id when the insert fails", async () => {
    const single = jest.fn().mockResolvedValue({
      data: null,
      error: { message: "boom" },
    });
    mockFrom.mockReturnValue({
      insert: jest.fn(() => ({ select: jest.fn(() => ({ single })) })),
    });

    const result = await startWalk("pet-1");

    expect(result.id).toBeNull();
    expect(result.error).toBeTruthy();
  });

  /**
   * **A refusal is not a fault on our side.** `0009`'s `with check` lets only
   * an owner, a tutor or a sitter insert into `pet_events`; a relative, a
   * sitter whose access lapsed (`pet_role` reads them as `relative`) or an
   * account whose access was withdrawn gets `42501` with Postgres's own RLS
   * wording — the code `e2e/sharing-policies.spec.ts` pins for that insert.
   * «Algo ha ido mal por nuestro lado… Vuelve a intentarlo» was false and was
   * advice that fails every time.
   */
  it("says the access refused it when RLS turns the insert down", async () => {
    const single = jest.fn().mockResolvedValue({
      data: null,
      error: {
        code: "42501",
        message:
          'new row violates row-level security policy for table "pet_events"',
      },
    });
    mockFrom.mockReturnValue({
      insert: jest.fn(() => ({ select: jest.fn(() => ({ single })) })),
    });

    expect(await startWalk("pet-1")).toEqual({
      id: null,
      error: START_WALK_REFUSED,
    });
  });

  /**
   * **`42501` also means "our grants are wrong".** A missing `EXECUTE` on
   * `pet_role` answers the same code — see `e2e/sharing.ts` — and that one
   * *is* our fault, so only the RLS wording reads as a refusal.
   */
  it("keeps a privilege fault on our side", async () => {
    const single = jest.fn().mockResolvedValue({
      data: null,
      error: {
        code: "42501",
        message: "permission denied for function pet_role",
      },
    });
    mockFrom.mockReturnValue({
      insert: jest.fn(() => ({ select: jest.fn(() => ({ single })) })),
    });
    const result = await startWalk("pet-1");

    expect(result.error).not.toBe(START_WALK_REFUSED);
    expect(result.error).toContain("por nuestro lado");
  });

  it("does not tell a refused tutor to try again", () => {
    expect(START_WALK_REFUSED).not.toMatch(/intentarlo|inténtalo|vuelva/i);
    expect(START_WALK_REFUSED).toMatch(/quien la abrió/i);
  });
});

describe("closeWalk", () => {
  it("writes the duration and nothing else", async () => {
    const eq = jest.fn().mockResolvedValue({ error: null });
    const update = jest.fn((_payload: Record<string, unknown>) => ({ eq }));
    mockFrom.mockReturnValue({ update });

    const result = await closeWalk("walk-1", 30);

    expect(update).toHaveBeenCalledTimes(1);
    const payload = update.mock.calls[0][0] as Record<string, unknown>;
    expect(payload.duration_minutes).toBe(30);
    expect(Object.keys(payload).sort()).toEqual([
      "duration_minutes",
      "updated_at",
    ]);
    expect(eq).toHaveBeenCalledWith("id", "walk-1");
    expect(result).toEqual({ error: null });
  });

  it("reports a failure rather than throwing", async () => {
    mockFrom.mockReturnValue({
      update: jest.fn(() => ({
        eq: jest.fn().mockResolvedValue({ error: { message: "gone" } }),
      })),
    });

    const result = await closeWalk("walk-1", 30);

    expect(result.error).toBeTruthy();
  });
});

/**
 * **The writer `flushPending` is handed**, and the place where "whichever
 * close landed first wins" stops being a sentence and becomes a condition on
 * an update. The rules about what to do with each answer are unit-tested in
 * `lib/__tests__/pending.test.ts`; what is pinned here is that a replay
 * cannot overwrite a length somebody else wrote, and that a write matching no
 * row — which is not an error anywhere in Postgrest — is read correctly.
 */
describe("replayStop", () => {
  const PRESSED = "2026-10-22T10:00:00.000Z";

  /** The conditional update, with the rows it answers with. */
  const closeReturning = (
    rows: { id: string }[] | null,
    error: { message: string } | null = null,
  ) => {
    const select = jest.fn().mockResolvedValue({ data: rows, error });
    const is = jest.fn(() => ({ select }));
    const eq = jest.fn(() => ({ is }));
    const update = jest.fn((_payload: Record<string, unknown>) => ({ eq }));
    return { update, eq, is, select };
  };

  /** The read that tells a row with a length from a row that has gone. */
  const rowReturning = (
    rows: { id: string }[] | null,
    error: { message: string } | null = null,
  ) => {
    const eq = jest.fn().mockResolvedValue({ data: rows, error });
    return { select: jest.fn(() => ({ eq })), eq };
  };

  it("only writes the length while the walk has none", async () => {
    const close = closeReturning([{ id: "walk-1" }]);
    mockFrom.mockReturnValue({ update: close.update });

    const outcome = await replayStop({
      kind: "close",
      id: "walk-1",
      minutes: 30,
      pressedAt: PRESSED,
    });

    const payload = close.update.mock.calls[0][0] as Record<string, unknown>;
    expect(payload.duration_minutes).toBe(30);
    expect(close.eq).toHaveBeenCalledWith("id", "walk-1");
    // The condition that makes the other phone's close safe from ours.
    expect(close.is).toHaveBeenCalledWith("duration_minutes", null);
    expect(outcome).toBe("done");
  });

  it("leaves the length the other phone wrote alone, and calls it done", async () => {
    // Nothing matched because the row already has a length: the walk is in
    // the diary, our intent is fulfilled by somebody else's write, and
    // retrying it for ever would be the one thing that could overwrite it.
    const close = closeReturning([]);
    const row = rowReturning([{ id: "walk-1" }]);
    mockFrom
      .mockReturnValueOnce({ update: close.update })
      .mockReturnValueOnce({ select: row.select });

    expect(
      await replayStop({
        kind: "close",
        id: "walk-1",
        minutes: 30,
        pressedAt: PRESSED,
      }),
    ).toBe("done");
  });

  it("says the row is gone when nothing matched and nothing is there", async () => {
    const close = closeReturning([]);
    const row = rowReturning([]);
    mockFrom
      .mockReturnValueOnce({ update: close.update })
      .mockReturnValueOnce({ select: row.select });

    expect(
      await replayStop({
        kind: "close",
        id: "walk-1",
        minutes: 30,
        pressedAt: PRESSED,
      }),
    ).toBe("gone");
  });

  it("keeps a close that could not be written", async () => {
    mockFrom.mockReturnValue({
      update: closeReturning(null, { message: "Network request failed" })
        .update,
    });

    expect(
      await replayStop({
        kind: "close",
        id: "walk-1",
        minutes: 30,
        pressedAt: PRESSED,
      }),
    ).toBe("failed");
  });

  it("counts a delete of a row that has already gone as done", async () => {
    // What was asked for is true: there is no row. A delete has nothing to
    // be rejected over.
    const eq = jest.fn().mockResolvedValue({ error: null });
    mockFrom.mockReturnValue({ delete: jest.fn(() => ({ eq })) });

    expect(
      await replayStop({ kind: "delete", id: "walk-1", pressedAt: PRESSED }),
    ).toBe("done");
    expect(eq).toHaveBeenCalledWith("id", "walk-1");
  });

  it("keeps a delete that could not be written", async () => {
    mockFrom.mockReturnValue({
      delete: jest.fn(() => ({
        eq: jest.fn().mockResolvedValue({ error: { message: "fetch failed" } }),
      })),
    });

    expect(
      await replayStop({ kind: "delete", id: "walk-1", pressedAt: PRESSED }),
    ).toBe("failed");
  });
});

describe("eventsForDay", () => {
  /**
   * **A walk still open from before midnight comes back with today**, but
   * apart from the day's rows. Measured on 18-12-2026: Loki went out at 23:32,
   * and after midnight the diary read only the 19th, found no open walk,
   * offered to start one and dropped the device's note. The rows of the day
   * stay the day's — a carried walk is not in its log or its minutes.
   */
  it("carries a walk still open from yesterday apart from the day's rows", async () => {
    const day = new Date(2026, 11, 19, 0, 41);
    const open = {
      id: "walk-night",
      kind: "walk",
      occurred_at: new Date(2026, 11, 18, 23, 32).toISOString(),
      duration_minutes: null,
    };
    const meal = {
      id: "meal",
      kind: "meal",
      occurred_at: new Date(2026, 11, 19, 0, 20).toISOString(),
      duration_minutes: null,
    };
    const builder: Record<string, jest.Mock> = {};
    for (const name of ["select", "eq", "lt", "or"])
      builder[name] = jest.fn(() => builder);
    builder.order = jest.fn().mockResolvedValue({
      data: [open, meal],
      error: null,
    });
    mockFrom.mockReturnValue(builder);

    const result = await eventsForDay("pet-1", day, day);

    expect(result.events.map((row) => row.id)).toEqual(["meal"]);
    expect(result.carried.map((row) => row.id)).toEqual(["walk-night"]);
    // The carry asks only for open walks, and only as far back as one can
    // still be running.
    const since = new Date(day.getTime() - 1440 * 60_000).toISOString();
    expect(builder.or.mock.calls[0][0]).toContain(
      `and(kind.eq.walk,duration_minutes.is.null,occurred_at.gte.${since})`,
    );
  });
});

describe("closeSharedWalk — cerrar el paseo que otro dejó abierto", () => {
  /** El `update` condicional, y la relectura que solo llega si no tocó nada. */
  function wire(
    updated: { data: unknown; error: unknown },
    reread?: { data: unknown; error: unknown },
  ) {
    const update = jest.fn(() => ({
      eq: jest.fn(() => ({
        is: jest.fn(() => ({
          select: jest.fn().mockResolvedValue(updated),
        })),
      })),
    }));
    const select = jest.fn(() => ({
      eq: jest.fn().mockResolvedValue(reread ?? { data: [], error: null }),
    }));
    mockFrom.mockReturnValue({ update, select });
    return { update };
  }

  it("lo cierra con sus minutos, y solo si sigue abierto", async () => {
    const { update } = wire({ data: [{ id: "w" }], error: null });

    const result = await closeSharedWalk("w", 47);

    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({ duration_minutes: 47 }),
    );
    expect(result).toEqual({ outcome: "done", error: null });
  });

  /** Caso 4: los dos confirmáis a la vez y el otro llegó antes. */
  it("si ya lo cerró otro, lo que se quería ya es verdad", async () => {
    wire(
      { data: [], error: null },
      { data: [{ id: "w", duration_minutes: 30 }], error: null },
    );

    expect(await closeSharedWalk("w", 47)).toEqual({
      outcome: "done",
      error: null,
    });
  });

  it("si lo borraron, también", async () => {
    wire({ data: [], error: null }, { data: [], error: null });

    expect((await closeSharedWalk("w", 47)).outcome).toBe("done");
  });

  /**
   * Caso 1: la RLS de un cuidador ignora el `update` sin error. Si el paseo
   * sigue abierto después, no se cerró: es un rechazo, no un éxito.
   */
  it("si sigue abierto después, es un rechazo", async () => {
    wire(
      { data: [], error: null },
      { data: [{ id: "w", duration_minutes: null }], error: null },
    );

    const result = await closeSharedWalk("w", 47);

    expect(result.outcome).toBe("refused");
    expect(result.error).toBe(CLOSE_SHARED_WALK_REFUSED);
  });

  /** Caso 3: sin conexión, falla, y quien llama lo deja en la cola. */
  it("un fallo de red es un fallo, con su frase", async () => {
    wire({ data: null, error: { message: "Failed to fetch" } });

    const result = await closeSharedWalk("w", 47);

    expect(result.outcome).toBe("failed");
    expect(result.error).toBeTruthy();
  });
});

describe("eventsForDay — la lectura de antes de empezar", () => {
  function wire() {
    const retry = jest.fn().mockResolvedValue({ data: [], error: null });
    const order = jest.fn(() => ({ retry, then: undefined }));
    const or = jest.fn(() => ({ order }));
    const lt = jest.fn(() => ({ or }));
    const eq = jest.fn(() => ({ lt }));
    mockFrom.mockReturnValue({ select: jest.fn(() => ({ eq })) });
    return { retry };
  }

  /**
   * postgrest-js reintenta un GET fallido tres veces (1, 2 y 4 s). Sin
   * conexión eso eran siete segundos entre pulsar «Empezar» y el aviso; la
   * lectura que solo decide si sale el diálogo no los vale.
   */
  it("puede pedirse sin reintentos", async () => {
    const { retry } = wire();

    const day = new Date(2026, 11, 21);
    await eventsForDay("pet-1", day, day, { retry: false });

    expect(retry).toHaveBeenCalledWith(false);
  });
});

describe("eventsForMonths", () => {
  it("pages the calendar window in a total order", async () => {
    const full = Array.from({ length: 1000 }, (_, i) => ({ id: `e${i}` }));
    const ranges: [number, number][] = [];
    const orders: [string, unknown][] = [];
    mockFrom.mockImplementation(() => {
      const builder: Record<string, unknown> = {};
      for (const name of ["select", "eq", "gte", "lt"])
        builder[name] = jest.fn(() => builder);
      builder.order = jest.fn((column: string, options: unknown) => {
        orders.push([column, options]);
        return builder;
      });
      builder.range = jest.fn((from: number, to: number) => {
        ranges.push([from, to]);
        const data = ranges.length === 1 ? full : [];
        return Promise.resolve({ data, error: null });
      });
      return builder;
    });

    const result = await eventsForMonths("pet-1", new Date(2026, 11, 1), 12);

    expect(result.error).toBeNull();
    expect(result.events).toHaveLength(1000);
    expect(ranges).toEqual([
      [0, 999],
      [1000, 1999],
    ]);
    expect(orders.slice(0, 2)).toEqual([
      ["occurred_at", { ascending: false }],
      ["id", { ascending: false }],
    ]);
  });
});
