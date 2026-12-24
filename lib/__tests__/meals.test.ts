import type { PetEventRow } from "../events";
import {
  canUntick,
  dayTomas,
  rationLines,
  defaultSlots,
  describePlan,
  draftFromPlan,
  mergeLog,
  parseGrams,
  planArgs,
  planOn,
  parseServed,
  rationOf,
  readFoods,
  slotRation,
  tomaLine,
  validateMealPlan,
  withSlotCount,
  type MealMarkRow,
  type MealPlan,
  type Toma,
} from "../meals";

const loki: MealPlan = {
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

const mark = (over: Partial<MealMarkRow> = {}): MealMarkRow => ({
  id: "m1",
  pet_id: "p",
  day: "2026-12-21",
  slot: 1,
  status: "eaten",
  slot_name: "Desayuno",
  ration: "200 g FfJ + 70 g SP salmón",
  note: null,
  created_by: null,
  created_at: "2026-12-21T10:00:00Z",
  ...over,
});

/** An ordinary entry, no dose, at a local hour of 21-12-2026. */
const entry = (id: string, hour: number, minute = 0): PetEventRow =>
  ({
    id,
    occurred_at: new Date(2026, 11, 21, hour, minute).toISOString(),
    medicine_id: null,
    dose_slot: null,
    dose_day: null,
  }) as PetEventRow;

describe("planOn", () => {
  const older: MealPlan = { ...loki, id: "old", startsOn: "2026-09-01" };

  it("takes the latest plan that has already started", () => {
    expect(planOn([older, loki], "2026-12-21")?.id).toBe("plan-1");
    expect(planOn([loki, older], "2026-11-30")?.id).toBe("old");
  });

  it("starts on its own day and not the day before", () => {
    expect(planOn([loki], "2026-12-01")?.id).toBe("plan-1");
    expect(planOn([loki], "2026-11-30")).toBeNull();
  });

  it("reads a plan with no meals as no plan from that day on", () => {
    // «Quitar la pauta» is a plan without slots: the days after it expect
    // nothing, and the days before it keep the plan they had.
    const cleared: MealPlan = { ...loki, id: "none", slots: [] };
    cleared.startsOn = "2026-12-10";
    expect(planOn([loki, cleared], "2026-12-21")).toBeNull();
    expect(planOn([loki, cleared], "2026-12-09")?.id).toBe("plan-1");
  });
});

describe("slotRation", () => {
  it("shares the day out among the meals, food before kibble", () => {
    expect(slotRation(loki)).toBe("200 g FfJ + 70 g SP salmón");
  });

  it("rounds to the gram", () => {
    expect(
      slotRation({ ...loki, slots: defaultSlots(3), kibbleGrams: 100 }),
    ).toBe("133 g FfJ + 33 g SP salmón");
  });

  it("names the component by what it is when it has no name", () => {
    expect(slotRation({ ...loki, kibbleName: null, freshName: null })).toBe(
      "200 g de comida + 70 g de pienso",
    );
  });

  it("says only what the kind carries", () => {
    expect(
      slotRation({
        ...loki,
        kind: "kibble",
        freshName: null,
        freshGrams: null,
      }),
    ).toBe("70 g SP salmón");
  });

  it("has nothing to say for a plan with no meals", () => {
    expect(slotRation({ ...loki, slots: [] })).toBeNull();
  });
});

describe("dayTomas", () => {
  it("lists the plan's meals by hour, each with its mark", () => {
    const late = {
      ...loki,
      slots: [
        { position: 1, name: "Cena", at: "22:00" },
        { position: 2, name: "Desayuno", at: "10:00" },
      ],
    };
    const tomas = dayTomas(late, [mark({ slot: 2 })]);

    expect(tomas.map((t) => [t.name, t.at])).toEqual([
      ["Desayuno", 600],
      ["Cena", 1320],
    ]);
    expect(tomas[0].mark?.id).toBe("m1");
    expect(tomas[1].mark).toBeNull();
  });

  it("gives a marked meal what the mark copied, not what the plan says now", () => {
    const [breakfast] = dayTomas({ ...loki, freshGrams: 500 }, [
      mark({ slot_name: "Almuerzo", ration: "175 g FfJ" }),
    ]);
    expect(breakfast.name).toBe("Almuerzo");
    expect(breakfast.ration).toBe("175 g FfJ");
  });

  it("keeps a mark whose meal the plan no longer has", () => {
    // Three meals became two the same day: the third was already answered.
    const tomas = dayTomas(loki, [mark({ slot: 3, slot_name: "Merienda" })]);
    expect(tomas.map((t) => t.name)).toEqual(["Desayuno", "Cena", "Merienda"]);
    expect(tomas[2].at).toBeNull();
  });

  it("shows the marks of a day whose plan is gone", () => {
    expect(dayTomas(null, [mark()]).map((t) => t.name)).toEqual(["Desayuno"]);
    // The diet is the plan's, so a meal the plan lost has none to show.
    expect(dayTomas(null, [mark()])[0].kind).toBeNull();
    expect(dayTomas(loki, [mark()])[0].kind).toBe("mixed");
    expect(dayTomas(null, [])).toEqual([]);
  });
});

describe("mergeLog", () => {
  const tomas = dayTomas(loki, []);

  it("puts each meal before the first entry later than its hour", () => {
    const rows = mergeLog(
      [entry("walk", 9, 12), entry("later", 14, 30)],
      tomas,
    );
    expect(
      rows.map((r) =>
        r.type === "event"
          ? r.event.id
          : r.type === "toma"
            ? r.toma.name
            : r.dose.name,
      ),
    ).toEqual(["walk", "Desayuno", "later", "Cena"]);
  });

  it("keeps an entry at the meal's own minute ahead of it", () => {
    const rows = mergeLog([entry("kong", 10, 0)], tomas);
    expect(rows[0].type).toBe("event");
    expect(rows[1].type).toBe("toma");
  });

  it("puts a pending dose after the meal of the same minute", () => {
    const dose = {
      medicineId: "med-1",
      slot: 1,
      name: "Flora",
      amount: null,
      day: "2026-12-21",
      at: 600,
      given: null,
      medicineNote: null,
    };
    const types = (events: PetEventRow[]) =>
      mergeLog(events, tomas, [dose]).map((r) => r.type);

    expect(types([])).toEqual(["toma", "dose", "toma"]);
    // An entry of that minute stays ahead of both.
    expect(types([entry("kong", 10, 0)])).toEqual([
      "event",
      "toma",
      "dose",
      "toma",
    ]);
  });

  it("is the entries alone when there are no meals", () => {
    expect(mergeLog([entry("a", 9)], [])).toEqual([
      { type: "event", event: entry("a", 9) },
    ]);
  });

  it("leaves a mark without an hour for the end", () => {
    const orphan = dayTomas(null, [mark()]);
    const rows = mergeLog([entry("a", 23)], orphan);
    expect(rows.map((r) => r.type)).toEqual(["event", "toma"]);
  });
});

describe("the grams of one meal", () => {
  const [{ foods }] = dayTomas(loki, []);
  const eating = (fresh: number, kibble: number) =>
    rationOf([
      { ...foods[0], grams: fresh },
      { ...foods[1], grams: kibble },
    ]);

  it("starts from the plan's, food by food", () => {
    expect(foods).toEqual([
      { kind: "fresh", grams: 200, name: "FfJ" },
      { kind: "kibble", grams: 70, name: "SP salmón" },
    ]);
    const kibble = { ...loki, kind: "kibble" as const, freshGrams: null };
    expect(dayTomas(kibble, [])[0].foods).toHaveLength(1);
    // Kibble is all there is, so nothing was missing.
    expect(slotRation(kibble)).toBe("70 g SP salmón");
  });

  it("says «solo» when the other food is at zero", () => {
    expect(eating(100, 70)).toBe("100 g FfJ + 70 g SP salmón");
    expect(eating(0, 140)).toBe("Solo pienso: 140 g SP salmón");
    expect(eating(400, 0)).toBe("Solo comida: 400 g FfJ");
    expect(eating(0, 0)).toBeNull();
  });

  it("reads back what the mark kept, whatever the plan says by now", () => {
    const now = foods.map((one) => ({ ...one, grams: 999, name: "Otra" }));
    expect(readFoods(eating(100, 70), now)).toEqual([
      { kind: "fresh", grams: 100, name: "FfJ" },
      { kind: "kibble", grams: 70, name: "SP salmón" },
    ]);
    expect(readFoods(eating(0, 140), now)).toEqual([
      { kind: "fresh", grams: 0, name: "Otra" },
      { kind: "kibble", grams: 140, name: "SP salmón" },
    ]);
    // A name with a plus in it is still one food.
    expect(
      readFoods("200 g Pollo + arroz + 70 g SP", foods).map((f) => f.name),
    ).toEqual(["Pollo + arroz", "SP"]);
  });

  it("falls back to the plan's when the text is of another diet", () => {
    expect(readFoods("140 g SP salmón", foods)).toBe(foods);
    expect(readFoods("un puñado", foods)).toBe(foods);
    expect(readFoods(null, foods)).toBe(foods);
    expect(readFoods("Solo pienso: 70 g SP", [foods[0]])).toEqual([foods[0]]);
  });

  it("takes zero, and not an empty field", () => {
    expect(["0", "70", "", "7x", "9999"].map(parseServed)).toEqual([
      0,
      70,
      null,
      null,
      null,
    ]);
  });

  it("stands beside the name, with the food alone under it", () => {
    const line = (over: Partial<MealMarkRow>) =>
      tomaLine(dayTomas(loki, [mark({ ration: eating(0, 140), ...over })])[0], {
        past: false,
        nowMinutes: 0,
      });
    expect(line({})).toMatchObject({
      state: "solo pienso",
      ration: "140 g SP salmón",
    });
    expect(line({ status: "partial" }).state).toBe(
      "ha comido poco, solo pienso",
    );
    expect(line({ note: "Se acabó" })).toMatchObject({
      state: "solo pienso",
      ration: "140 g SP salmón",
      note: "Se acabó",
    });
  });
});

describe("rationLines", () => {
  it("gives each food of a mixed ration its own line", () => {
    expect(rationLines("200 g FfJ + 70 g SP salmón")).toEqual([
      "200 g FfJ",
      "70 g SP salmón",
    ]);
    expect(rationLines("70 g SP salmón")).toEqual(["70 g SP salmón"]);
    expect(rationLines(null)).toEqual([]);
  });
});

describe("tomaLine", () => {
  const [breakfast] = dayTomas(loki, []);
  const marked = (over: Partial<MealMarkRow>): Toma =>
    dayTomas(loki, [mark(over)])[0];
  const morning = { past: false, nowMinutes: 9 * 60 };

  it("says the ration and nothing else before its hour has passed", () => {
    expect(tomaLine(breakfast, morning)).toEqual({
      state: null,
      unconfirmed: false,
      ration: "200 g FfJ + 70 g SP salmón",
      note: null,
    });
    // 10:59 is still inside the hour of grace; 11:00 is not.
    expect(tomaLine(breakfast, { past: false, nowMinutes: 659 }).state).toBe(
      null,
    );
  });

  it("is unconfirmed an hour after its hour, and on a past day", () => {
    // The state stands apart from the ration: it goes beside the name.
    expect(tomaLine(breakfast, { past: false, nowMinutes: 660 })).toEqual({
      state: "sin confirmar",
      unconfirmed: true,
      ration: "200 g FfJ + 70 g SP salmón",
      note: null,
    });
    expect(tomaLine(breakfast, { past: true, nowMinutes: 0 }).unconfirmed).toBe(
      true,
    );
  });

  it("gives a confirmed meal no words: the check says it", () => {
    expect(tomaLine(marked({}), morning)).toEqual({
      state: null,
      unconfirmed: false,
      ration: "200 g FfJ + 70 g SP salmón",
      note: null,
    });
  });

  it("keeps the ration beside the note", () => {
    // The grams can be corrected, and a note over them hid that they were.
    expect(tomaLine(marked({ note: "Hoy tocaba pollo" }), morning)).toEqual({
      state: null,
      unconfirmed: false,
      ration: "200 g FfJ + 70 g SP salmón",
      note: "Hoy tocaba pollo",
    });
  });

  it("names the two states that are not the normal one", () => {
    expect(tomaLine(marked({ status: "partial" }), morning)).toEqual({
      state: "ha comido poco",
      unconfirmed: false,
      ration: "200 g FfJ + 70 g SP salmón",
      note: null,
    });
    expect(
      tomaLine(marked({ status: "skipped", note: "Ha vomitado" }), morning),
    ).toEqual({
      state: "no ha comido",
      unconfirmed: false,
      ration: null,
      note: "Ha vomitado",
    });
  });

  it("never calls a marked meal unconfirmed, however late", () => {
    expect(
      tomaLine(marked({}), { past: true, nowMinutes: 0 }).unconfirmed,
    ).toBe(false);
  });
});

describe("canUntick", () => {
  const untick = (
    over: Partial<MealMarkRow> = {},
    plan: MealPlan | null = loki,
  ) => canUntick(dayTomas(plan, [mark(over)])[0]);

  it("lets the circle undo only what has nothing to lose", () => {
    expect(untick()).toBe(true);
    expect(untick({ note: "  " })).toBe(true);
    expect(untick({ note: "Hoy tocaba pollo" })).toBe(false);
    expect(untick({ status: "partial" })).toBe(false);
  });

  it("does not throw corrected grams away", () => {
    expect(untick({ ration: "100 g FfJ + 70 g SP salmón" })).toBe(false);
    expect(untick({ ration: "Solo pienso: 140 g SP salmón" })).toBe(false);
    // The plan lost this meal: there is no ration to say it was corrected.
    expect(untick({}, null)).toBe(true);
  });
});

describe("the plan's form", () => {
  it("proposes meals for each count", () => {
    expect(defaultSlots(1).map((s) => s.name)).toEqual(["Comida"]);
    expect(defaultSlots(2)).toEqual([
      { position: 1, name: "Desayuno", at: "09:00" },
      { position: 2, name: "Cena", at: "21:00" },
    ]);
    expect(defaultSlots(4).map((s) => s.name)).toEqual([
      "Desayuno",
      "Comida",
      "Merienda",
      "Cena",
    ]);
  });

  it("keeps what was typed when the count changes", () => {
    const three = withSlotCount(loki.slots, 3);
    expect(three.map((s) => [s.position, s.name, s.at])).toEqual([
      [1, "Desayuno", "10:00"],
      [2, "Cena", "22:00"],
      // The proposal for a third meal is the one name the two do not use.
      [3, "Comida", "14:00"],
    ]);
    expect(withSlotCount(three, 1)).toEqual([loki.slots[0]]);
  });

  it("opens on the stored plan, or on two meals of kibble", () => {
    expect(draftFromPlan(loki)).toEqual({
      kind: "mixed",
      kibbleName: "SP salmón",
      kibbleGrams: "140",
      freshName: "FfJ",
      freshGrams: "400",
      slots: loki.slots,
    });
    const blank = draftFromPlan(null);
    expect(blank.kind).toBe("kibble");
    expect(blank.slots).toHaveLength(2);
  });

  it("reads grams as a whole number within the table's bounds", () => {
    expect(parseGrams("140")).toBe(140);
    expect(parseGrams(" 140 ")).toBe(140);
    expect(parseGrams("")).toBeNull();
    expect(parseGrams("0")).toBeNull();
    expect(parseGrams("12,5")).toBeNull();
    expect(parseGrams("5001")).toBeNull();
  });

  it("asks for the grams of what the kind carries, and of nothing else", () => {
    const draft = { ...draftFromPlan(loki), kibbleGrams: "", freshGrams: "" };
    expect(Object.keys(validateMealPlan(draft)).sort()).toEqual([
      "freshGrams",
      "kibbleGrams",
    ]);
    expect(Object.keys(validateMealPlan({ ...draft, kind: "kibble" }))).toEqual(
      ["kibbleGrams"],
    );
  });

  it("asks for each meal's name and hour", () => {
    const draft = {
      ...draftFromPlan(loki),
      slots: [
        { position: 1, name: " ", at: "10:00" },
        { position: 2, name: "Cena", at: "25:00" },
      ],
    };
    expect(validateMealPlan(draft)).toEqual({
      "slot-1-name": "¿Cómo se llama esta toma?",
      "slot-2-at": "Escríbela como 09:15",
    });
  });

  it("accepts Loki's plan", () => {
    expect(validateMealPlan(draftFromPlan(loki))).toEqual({});
  });

  it("sends the meals in the order of the day, and only the kind's parts", () => {
    const draft = {
      ...draftFromPlan(loki),
      kind: "fresh" as const,
      freshName: "  FfJ pollo ",
      slots: [
        { position: 1, name: "Cena", at: "2200" },
        { position: 2, name: " Desayuno ", at: "9:30" },
      ],
    };
    expect(planArgs("pet-1", draft, new Date(2026, 11, 21))).toEqual({
      p_pet_id: "pet-1",
      p_starts_on: "2026-12-21",
      p_kind: "fresh",
      p_kibble_name: null,
      p_kibble_grams: null,
      p_fresh_name: "FfJ pollo",
      p_fresh_grams: 400,
      p_slots: [
        { name: "Desayuno", at: "09:30" },
        { name: "Cena", at: "22:00" },
      ],
    });
  });

  it("describes the plan for the profile, in the reader's clock", () => {
    expect(describePlan(loki, "24h")).toEqual({
      kind: "Mezcla",
      kibble: "140 g al día · SP salmón",
      fresh: "400 g al día · FfJ",
      slots: ["Desayuno · 10:00", "Cena · 22:00"],
    });
    expect(describePlan(loki, "12h").slots).toEqual([
      "Desayuno · 10:00 a.m.",
      "Cena · 10:00 p.m.",
    ]);
    expect(
      describePlan(
        { ...loki, kind: "kibble", kibbleName: null, freshGrams: null },
        "24h",
      ),
    ).toMatchObject({ kibble: "140 g al día", fresh: null });
  });
});
