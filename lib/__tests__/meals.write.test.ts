import {
  allMealMarksFor,
  deleteMealMark,
  dayTomas,
  markMeal,
  saveMealPlan,
  updateMealMark,
  draftFromPlan,
  type MealPlan,
} from "../meals";
import { supabase } from "../supabase";

jest.mock("../supabase", () => ({
  supabase: { from: jest.fn(), rpc: jest.fn() },
}));

const mockFrom = supabase.from as unknown as jest.Mock;
const mockRpc = supabase.rpc as unknown as jest.Mock;

beforeEach(() => {
  mockFrom.mockReset();
  mockRpc.mockReset();
});

const plan: MealPlan = {
  id: "plan-1",
  startsOn: "2026-12-01",
  kind: "mixed",
  kibbleName: "SP salmón",
  kibbleGrams: 140,
  freshName: "FfJ",
  freshGrams: 400,
  slots: [
    { position: 1, name: "Desayuno", at: "10:00" },
    { position: 2, name: "Cena", at: "22:00" },
  ],
};
const [breakfast] = dayTomas(plan, []);
const day = "2026-12-21";
const today = new Date(2026, 11, 21);

describe("markMeal", () => {
  const inserting = (answer: unknown) => {
    const insert = jest.fn().mockResolvedValue(answer);
    mockFrom.mockReturnValue({ insert });
    return insert;
  };

  it("copies the meal's name and ration into the mark", async () => {
    const insert = inserting({ error: null });

    expect(await markMeal("pet-1", day, breakfast, "eaten", "  ")).toEqual({
      error: null,
      conflict: false,
    });
    expect(mockFrom).toHaveBeenCalledWith("pet_meal_marks");
    expect(insert).toHaveBeenCalledWith({
      pet_id: "pet-1",
      day: "2026-12-21",
      slot: 1,
      status: "eaten",
      slot_name: "Desayuno",
      ration: "200 g FfJ + 70 g SP salmón",
      note: null,
    });
  });

  it("reads the other phone's mark as a conflict, not as a failure", async () => {
    // The unique index is the whole mechanism: the second tap loses, quietly.
    inserting({ error: { code: "23505", message: "duplicate key value" } });

    expect(await markMeal("pet-1", day, breakfast, "eaten", null)).toEqual({
      error: null,
      conflict: true,
    });
  });

  it("names a refusal by the policies", async () => {
    jest.spyOn(console, "warn").mockImplementation(() => undefined);
    inserting({
      error: {
        code: "42501",
        message: "new row violates row-level security policy",
      },
    });

    const result = await markMeal("pet-1", day, breakfast, "eaten", null);
    expect(result.conflict).toBe(false);
    expect(result.error).toMatch(/^No se ha marcado: con tu acceso/);
  });

  it("will not say «no ha comido» without saying why", async () => {
    const insert = inserting({ error: null });

    expect(await markMeal("pet-1", day, breakfast, "skipped", " ")).toEqual({
      error: "Cuenta qué ha pasado",
      conflict: false,
    });
    expect(insert).not.toHaveBeenCalled();
  });
});

describe("correcting and taking back a mark", () => {
  it("reaches one mark of one pet when correcting", async () => {
    const byPet = jest.fn().mockResolvedValue({ error: null });
    const byId = jest.fn(() => ({ eq: byPet }));
    const update = jest.fn(() => ({ eq: byId }));
    mockFrom.mockReturnValue({ update });

    expect(
      await updateMealMark("m1", "pet-1", "partial", " Dos bocados "),
    ).toEqual({ error: null });
    expect(update).toHaveBeenCalledWith({
      status: "partial",
      note: "Dos bocados",
    });
    expect(byId).toHaveBeenCalledWith("id", "m1");
    expect(byPet).toHaveBeenCalledWith("pet_id", "pet-1");
  });

  it("rewrites the ration only when what was eaten changed", async () => {
    const byId = jest.fn(() => ({
      eq: jest.fn().mockResolvedValue({ error: null }),
    }));
    const update = jest.fn(() => ({ eq: byId }));
    mockFrom.mockReturnValue({ update });

    await updateMealMark("m1", "pet-1", "eaten", null, "Solo pienso: 70 g X");
    expect(update).toHaveBeenCalledWith({
      status: "eaten",
      note: null,
      ration: "Solo pienso: 70 g X",
    });
  });

  it("reaches one mark of one pet when taking it back", async () => {
    const byPet = jest.fn().mockResolvedValue({ error: null });
    const byId = jest.fn(() => ({ eq: byPet }));
    mockFrom.mockReturnValue({ delete: jest.fn(() => ({ eq: byId })) });

    expect(await deleteMealMark("m1", "pet-1")).toEqual({ error: null });
    expect(byId).toHaveBeenCalledWith("id", "m1");
    expect(byPet).toHaveBeenCalledWith("pet_id", "pet-1");
  });
});

describe("allMealMarksFor", () => {
  it("pages the marks in a total order", async () => {
    const full = Array.from({ length: 1000 }, (_, i) => ({ id: `m${i}` }));
    const ranges: [number, number][] = [];
    const orders: [string, unknown][] = [];
    mockFrom.mockImplementation(() => {
      const builder: Record<string, unknown> = {};
      for (const name of ["select", "eq"])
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

    const result = await allMealMarksFor("pet-1");

    expect(result.error).toBeNull();
    expect(result.marks).toHaveLength(1000);
    expect(mockFrom).toHaveBeenCalledWith("pet_meal_marks");
    expect(ranges).toEqual([
      [0, 999],
      [1000, 1999],
    ]);
    expect(orders.slice(0, 2)).toEqual([
      ["day", { ascending: false }],
      ["id", { ascending: false }],
    ]);
  });
});

describe("saveMealPlan", () => {
  it("does not call the database with a plan it would refuse", async () => {
    const draft = { ...draftFromPlan(plan), kibbleGrams: "" };

    expect(await saveMealPlan("pet-1", draft, today)).toEqual({
      error: "¿Cuántos gramos al día?",
    });
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it("starts the plan today", async () => {
    mockRpc.mockResolvedValue({ error: null });

    expect(await saveMealPlan("pet-1", draftFromPlan(plan), today)).toEqual({
      error: null,
    });
    expect(mockRpc).toHaveBeenCalledWith(
      "save_meal_plan",
      expect.objectContaining({ p_pet_id: "pet-1", p_starts_on: "2026-12-21" }),
    );
  });
});
