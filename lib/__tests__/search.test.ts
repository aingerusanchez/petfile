import type { PetEventRow } from "../events";
import type { Medicine } from "../doses";
import type { PetIllnessRow } from "../illnesses";
import type { MealMarkRow } from "../meals";
import {
  groupByYear,
  noteSnippet,
  plainNote,
  searchDiary,
  type SearchHit,
} from "../search";
import { findMatches } from "../text";
import type { PetTreatmentRow } from "../treatments";

const event = (
  id: string,
  kind: string,
  occurred_at: string,
  extra: Partial<PetEventRow> = {},
): PetEventRow => ({
  id,
  pet_id: "p",
  kind,
  occurred_at,
  duration_minutes: null,
  note: null,
  details: {},
  medicine_id: null,
  dose_slot: null,
  dose_day: null,
  created_at: occurred_at,
  created_by: null,
  updated_at: occurred_at,
  ...extra,
});

const treatment = (
  id: string,
  kind: string,
  administered_on: string,
  extra: Partial<PetTreatmentRow> = {},
): PetTreatmentRow => ({
  id,
  pet_id: "p",
  kind,
  administered_on,
  name: null,
  next_due_on: null,
  note: null,
  created_at: administered_on,
  created_by: null,
  updated_at: administered_on,
  ...extra,
});

const illness = (
  id: string,
  started_on: string,
  extra: Partial<PetIllnessRow> = {},
): PetIllnessRow => ({
  id,
  pet_id: "p",
  started_on,
  title: "Otitis",
  description: null,
  created_at: started_on,
  created_by: null,
  updated_at: started_on,
  ...extra,
});

const medicine = (
  illnessId: string,
  name: string,
  amount: string | null = null,
): Medicine => ({
  id: `${illnessId}-${name}`,
  illnessId,
  name,
  amount,
  times: ["10:00"],
  startsOn: "2026-03-10",
  endsOn: null,
  note: null,
  totalDoses: null,
  firstSlot: null,
  lastSlot: null,
  given: [],
});

const mark = (
  id: string,
  day: string,
  extra: Partial<MealMarkRow> = {},
): MealMarkRow => ({
  id,
  pet_id: "p",
  day,
  slot: 2,
  status: "eaten",
  slot_name: "Cena",
  ration: "200 g Food for Joe + 70 g Select Picart",
  note: null,
  created_at: day,
  created_by: null,
  ...extra,
});

type Searched = Parameters<typeof searchDiary>[0];
/** A read with only what the test is about in it. */
const read = (parts: Partial<Searched>): Searched => ({
  events: [],
  treatments: [],
  illnesses: [],
  medicines: [],
  marks: [],
  names: {},
  ...parts,
});

const q = (text: string, kind: SearchHit["kind"] | null = null) => ({
  text,
  kind,
});
const keys = (hits: SearchHit[]) => hits.map((h) => h.key);

describe("searchDiary", () => {
  it("ignores accents and case", () => {
    const events = [
      event("a", "incident", "2026-03-10T12:00:00Z", {
        details: { what: "Vómito" },
      }),
    ];
    expect(keys(searchDiary(read({ events }), q("VOMITO")))).toEqual([
      "event:a",
    ]);
  });

  it("finds a fragment inside a word", () => {
    const events = [
      event("a", "meal", "2026-03-10T12:00:00Z", {
        details: { what: "Picart" },
      }),
    ];
    expect(keys(searchDiary(read({ events }), q("pic")))).toEqual(["event:a"]);
  });

  it("needs every word, in any field", () => {
    const events = [
      event("a", "meal", "2026-03-10T12:00:00Z", {
        details: { what: "Pavo" },
        note: "FFJ de la nevera",
      }),
      event("b", "meal", "2026-03-11T12:00:00Z", {
        details: { what: "Pavo" },
      }),
    ];
    expect(keys(searchDiary(read({ events }), q("ffj pavo")))).toEqual([
      "event:a",
    ]);
  });

  it("finds walks by their stools", () => {
    const events = [
      event("w", "walk", "2026-03-10T12:00:00Z", {
        details: { stools: [2, 5] },
      }),
      event("w2", "walk", "2026-03-11T12:00:00Z", {
        details: { stools: [2] },
      }),
      event("i", "incident", "2026-03-12T12:00:00Z", {
        details: { what: "Diarrea" },
      }),
    ];
    expect(keys(searchDiary(read({ events }), q("diarrea")))).toEqual([
      "event:i",
      "event:w",
    ]);
  });

  it("finds an entry by its kind word", () => {
    const events = [
      event("w", "walk", "2026-03-10T12:00:00Z"),
      event("m", "meal", "2026-03-10T13:00:00Z"),
    ];
    expect(keys(searchDiary(read({ events }), q("paseo")))).toEqual([
      "event:w",
    ]);
  });

  it("finds a person's walks by their name", () => {
    const names = { m: "Mikel", l: "Laura" };
    const events = [
      event("his", "walk", "2026-03-10T12:00:00Z", {
        created_by: "m",
        duration_minutes: 30,
      }),
      event("hers", "walk", "2026-03-11T12:00:00Z", {
        created_by: "l",
        duration_minutes: 30,
      }),
      // Only a walk says who logged it, in the diary and so here.
      event("meal", "meal", "2026-03-12T12:00:00Z", { created_by: "m" }),
    ];
    const hits = searchDiary(read({ events, names }), q("mikel"));
    expect(keys(hits)).toEqual(["event:his"]);
    expect(hits[0].title).toBe("Paseo con Mikel");
    expect(hits[0].titleMatches).toEqual([{ start: 10, end: 15 }]);
  });

  it("titles a walk with no known author just Paseo", () => {
    const events = [
      event("gone", "walk", "2026-03-10T12:00:00Z", { duration_minutes: 30 }),
      event("unnamed", "walk", "2026-03-11T12:00:00Z", {
        created_by: "x",
        duration_minutes: 30,
      }),
    ];
    const hits = searchDiary(
      read({ events, names: { m: "Mikel" } }),
      q("paseo"),
    );
    expect(hits.map((hit) => hit.title)).toEqual(["Paseo", "Paseo"]);
  });

  it("titles the walk in progress as the diary does", () => {
    const ago = (minutes: number) =>
      new Date(Date.now() - minutes * 60_000).toISOString();
    const names = { m: "Mikel" };
    const events = [
      event("now", "walk", ago(5), { created_by: "m" }),
      // No length either, and not in progress: nobody ever stopped it.
      event("left", "walk", ago(60 * 24 * 3), { created_by: "m" }),
    ];
    const hits = searchDiary(read({ events, names }), q("mikel"));
    expect(hits.map((hit) => hit.title)).toEqual([
      "De paseo con Mikel",
      "Paseo con Mikel",
    ]);
  });

  it("lists a whole kind with no text", () => {
    const events = [
      event("w", "walk", "2026-03-10T12:00:00Z"),
      event("m", "meal", "2026-03-10T13:00:00Z"),
    ];
    expect(keys(searchDiary(read({ events }), q("", "walk")))).toEqual([
      "event:w",
    ]);
    const hit = searchDiary(read({ events }), q("", "walk"))[0];
    expect(hit.titleMatches).toEqual([]);
    expect(hit.reason).toBeNull();
  });

  it("lists nothing for Todos with no text", () => {
    const events = [event("w", "walk", "2026-03-10T12:00:00Z")];
    expect(
      searchDiary(
        read({
          events,
          treatments: [treatment("t", "vaccine", "2026-03-10")],
          illnesses: [illness("i", "2026-03-10")],
          marks: [mark("m", "2026-03-10")],
        }),
        q(""),
      ),
    ).toEqual([]);
  });

  it("treats blank text as no text", () => {
    const events = [event("w", "walk", "2026-03-10T12:00:00Z")];
    expect(searchDiary(read({ events }), q("   "))).toEqual([]);
    expect(keys(searchDiary(read({ events }), q("  ", "walk")))).toEqual([
      "event:w",
    ]);
  });

  it("finds treatments by name, note and kind", () => {
    const rows = [
      treatment("a", "vaccine", "2026-03-10", { name: "Rabia" }),
      treatment("b", "deworming", "2026-03-11", { note: "Con la comida" }),
      treatment("c", "antiparasitic", "2026-03-12"),
    ];
    expect(keys(searchDiary(read({ treatments: rows }), q("rabia")))).toEqual([
      "treatment:a",
    ]);
    expect(keys(searchDiary(read({ treatments: rows }), q("comida")))).toEqual([
      "treatment:b",
    ]);
    expect(keys(searchDiary(read({ treatments: rows }), q("vacuna")))).toEqual([
      "treatment:a",
    ]);
    expect(
      keys(searchDiary(read({ treatments: rows }), q("", "treatment"))),
    ).toEqual(["treatment:c", "treatment:b", "treatment:a"]);
    const hit = searchDiary(read({ treatments: rows }), q("rabia"))[0];
    expect(hit).toMatchObject({
      kind: "treatment",
      treatmentKind: "vaccine",
      day: "2026-03-10",
      at: null,
      title: "Rabia",
      titleMatches: [{ start: 0, end: 5 }],
    });
  });

  it("finds an illness by its title and by its description", () => {
    const illnesses = [
      illness("a", "2026-03-10", {
        title: "Diarrea",
        description: "Son **giardias**",
      }),
      illness("b", "2026-03-11"),
    ];

    expect(searchDiary(read({ illnesses }), q("giardias"))).toEqual([
      {
        key: "illness:a",
        kind: "illness",
        treatmentKind: null,
        day: "2026-03-10",
        at: null,
        title: "Diarrea",
        titleMatches: [],
        reason: { text: "Son giardias", matches: [{ start: 4, end: 12 }] },
        durationMinutes: null,
      },
    ]);

    const [byTitle] = searchDiary(read({ illnesses }), q("otitis"));
    expect(byTitle).toMatchObject({
      key: "illness:b",
      titleMatches: [{ start: 0, end: 6 }],
      reason: null,
    });
    expect(keys(searchDiary(read({ illnesses }), q("enfermedad")))).toEqual([
      "illness:b",
      "illness:a",
    ]);
  });

  it("finds an illness by a medicine of its course", () => {
    const illnesses = [
      illness("a", "2026-03-10", { description: "Son giardias" }),
      illness("b", "2026-03-11"),
    ];
    const medicines = [
      medicine("a", "Flora", "1 sobre"),
      medicine("a", "Panicur"),
    ];
    const parts = read({ illnesses, medicines });

    // Only the course holds the word, so its line is what explains the row.
    const hits = searchDiary(parts, q("flora"));
    expect(keys(hits)).toEqual(["illness:a"]);
    expect(hits[0].reason).toEqual({
      text: "Flora · 1 sobre",
      matches: [{ start: 0, end: 5 }],
    });
    // Both that matched are on the line, and words split between the title
    // and the course still find it.
    expect(searchDiary(parts, q("flora panicur"))[0].reason?.text).toBe(
      "Flora · 1 sobre, Panicur",
    );
    expect(searchDiary(parts, q("otitis panicur"))[0].reason?.text).toBe(
      "Panicur",
    );
    // What the title or the description finds by itself reads as before.
    expect(searchDiary(parts, q("giardias"))[0].reason?.text).toBe(
      "Son giardias",
    );
    // The amount is not a name.
    expect(searchDiary(parts, q("sobre"))).toEqual([]);
  });

  it("does not search a medicine's note", () => {
    const illnesses = [illness("a", "2026-03-10")];
    const medicines = [
      { ...medicine("a", "Flora"), note: "Separada del desparasitante" },
    ];

    expect(
      searchDiary(read({ illnesses, medicines }), q("desparasitante")),
    ).toEqual([]);
  });

  it("the illness chip lists them all, and only them", () => {
    const parts = read({
      events: [event("w", "walk", "2026-03-10T12:00:00Z")],
      treatments: [treatment("t", "vaccine", "2026-03-10")],
      illnesses: [illness("a", "2026-03-09"), illness("b", "2026-03-11")],
      marks: [mark("m", "2026-03-10")],
    });

    expect(keys(searchDiary(parts, q("", "illness")))).toEqual([
      "illness:b",
      "illness:a",
    ]);
    // …and no other chip lists one.
    for (const kind of ["walk", "meal", "treatment"] as const) {
      expect(keys(searchDiary(parts, q("", kind)))).not.toContain("illness:a");
    }
  });

  it("within a day: illnesses, treatments, meals, then the timed entries", () => {
    // Noon UTC is the same local day in every zone the suite runs in.
    const parts = read({
      events: [event("e", "meal", "2026-03-10T12:00:00Z", { note: "x" })],
      treatments: [treatment("t", "vaccine", "2026-03-10", { note: "x" })],
      illnesses: [illness("i", "2026-03-10", { description: "x" })],
      marks: [mark("m", "2026-03-10", { note: "x" })],
    });

    expect(keys(searchDiary(parts, q("x")))).toEqual([
      "illness:i",
      "treatment:t",
      "mark:m",
      "event:e",
    ]);
  });

  it("puts a day's treatment above its timed entries", () => {
    const at = "2026-03-10T12:00:00Z";
    const day = new Date(at);
    const key = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}`;
    const events = [
      event("early", "meal", "2026-03-10T10:00:00Z", { note: "x" }),
      event("late", "meal", "2026-03-10T14:00:00Z", { note: "x" }),
    ];
    const rows = [treatment("t", "vaccine", key, { note: "x" })];
    expect(
      keys(searchDiary(read({ events, treatments: rows }), q("x"))),
    ).toEqual(["treatment:t", "event:late", "event:early"]);
  });

  it("puts a day's meals after its treatments and before its timed entries", () => {
    // Noon UTC is the same local day in every zone the suite runs in.
    const events = [
      event("early", "meal", "2026-03-10T11:00:00Z", { note: "x" }),
      event("late", "meal", "2026-03-10T13:00:00Z", { note: "x" }),
    ];
    const treatments = [treatment("t", "vaccine", "2026-03-10", { note: "x" })];
    const marks = [
      mark("breakfast", "2026-03-10", { slot: 1, note: "x" }),
      mark("dinner", "2026-03-10", { slot: 2, note: "x" }),
      mark("next", "2026-03-11", { slot: 1, note: "x" }),
    ];
    expect(
      keys(searchDiary(read({ events, treatments, marks }), q("x"))),
    ).toEqual([
      "mark:next",
      "treatment:t",
      "mark:dinner",
      "mark:breakfast",
      "event:late",
      "event:early",
    ]);
  });

  it("finds an answered meal by its ration", () => {
    const marks = [
      mark("a", "2026-03-10"),
      mark("b", "2026-03-11", { ration: "140 g SP salmón" }),
    ];
    const hits = searchDiary(read({ marks }), q("joe"));
    expect(hits).toEqual([
      {
        key: "mark:a",
        kind: "meal",
        treatmentKind: null,
        day: "2026-03-10",
        at: null,
        title: "Cena",
        titleMatches: [],
        reason: {
          text: "200 g Food for Joe + 70 g Select Picart",
          matches: [{ start: 15, end: 18 }],
        },
        durationMinutes: null,
      },
    ]);
  });

  it("does not find a food that was not eaten that day", () => {
    const marks = [
      mark("a", "2026-03-10", { ration: "Solo pienso: 70 g Select Picart" }),
    ];
    expect(searchDiary(read({ marks }), q("joe"))).toEqual([]);
    const [hit] = searchDiary(read({ marks }), q("solo pienso"));
    expect(hit.title).toBe("Cena (solo pienso)");
    expect(hit.reason?.text).toBe("70 g Select Picart");
  });

  it("shows a long ration from where it matches", () => {
    // The row draws two lines: a name past them would be highlighted unseen.
    const ration = `200 g ${"Guiso ".repeat(9)}+ 70 g ${"Pienso ".repeat(7)}Picart`;
    const [hit] = searchDiary(
      read({ marks: [mark("a", "2026-03-10", { ration })] }),
      q("picart"),
    );
    const { text, matches } = hit.reason!;
    expect(text.startsWith("…")).toBe(true);
    expect(text.slice(matches[0].start, matches[0].end)).toBe("Picart");
  });

  it("says a skipped meal was not eaten", () => {
    const marks = [
      mark("no", "2026-03-10", { status: "skipped", note: "Ha **vomitado**" }),
      mark("poco", "2026-03-11", { status: "partial" }),
      mark("si", "2026-03-12"),
    ];
    const [hit, ...others] = searchDiary(read({ marks }), q("no ha comido"));
    expect(others).toEqual([]);
    expect(hit.title).toBe("Cena (no ha comido)");
    expect(hit.titleMatches).toEqual([
      { start: 6, end: 8 },
      { start: 9, end: 11 },
      { start: 12, end: 18 },
    ]);

    expect(searchDiary(read({ marks }), q("poco"))[0].title).toBe(
      "Cena (ha comido poco)",
    );
    // Its note, as the reader sees it, when that is what matched.
    expect(searchDiary(read({ marks }), q("vomitado"))[0].reason).toEqual({
      text: "Ha vomitado",
      matches: [{ start: 3, end: 11 }],
    });
  });

  it("lists answered meals under Comida, with the loose ones", () => {
    const events = [
      event("m", "meal", "2026-03-10T12:00:00Z"),
      event("w", "walk", "2026-03-10T13:00:00Z"),
    ];
    // Nothing in the bowl to show: the start of its note says it instead.
    const marks = [mark("a", "2026-03-10", { ration: null, note: "Con agua" })];
    const hits = searchDiary(read({ events, marks }), q("", "meal"));
    expect(keys(hits)).toEqual(["mark:a", "event:m"]);
    expect(hits[0].reason).toEqual({ text: "Con agua", matches: [] });
    expect(keys(searchDiary(read({ events, marks }), q("comida")))).toEqual([
      "mark:a",
      "event:m",
    ]);
    expect(keys(searchDiary(read({ events, marks }), q("", "walk")))).toEqual([
      "event:w",
    ]);
  });

  it("explains a stool match with the stool words", () => {
    const events = [
      event("w", "walk", "2026-03-10T12:00:00Z", {
        details: { stools: [2, 3] },
        duration_minutes: 25,
      }),
    ];
    const [hit] = searchDiary(read({ events }), q("blanda"));
    expect(hit.reason?.text).toBe("Perfecta · Blanda");
    expect(hit.reason?.matches).toEqual([{ start: 11, end: 17 }]);
    expect(hit.durationMinutes).toBe(25);
  });

  it("finds and shows a note through its markdown", () => {
    const events = [
      event("a", "meal", "2026-03-10T12:00:00Z", {
        note: "## Pauta\n\nDale **pollo cocido** con `arroz`",
      }),
    ];
    const [hit] = searchDiary(read({ events }), q("pollo cocido"));
    expect(hit.reason?.text).toBe("Pauta Dale pollo cocido con arroz");
    expect(hit.reason?.matches).toEqual([
      { start: 11, end: 16 },
      { start: 17, end: 23 },
    ]);
    expect(searchDiary(read({ events }), q("**"))).toEqual([]);
  });
});

describe("noteSnippet", () => {
  it("keeps a short note whole", () => {
    expect(noteSnippet("hola mundo", [{ start: 5, end: 10 }])).toEqual({
      text: "hola mundo",
      matches: [{ start: 5, end: 10 }],
    });
  });

  it("reaches a match at the end of a long note", () => {
    const note = `${"a".repeat(300)} pollo`;
    const start = note.length - 5;
    const snippet = noteSnippet(note, [{ start, end: note.length }], 40);
    expect(snippet.text.startsWith("…")).toBe(true);
    expect(snippet.text.endsWith("…")).toBe(false);
    expect(snippet.text.length).toBeLessThanOrEqual(41);
    const [m] = snippet.matches;
    expect(snippet.text.slice(m.start, m.end)).toBe("pollo");
  });

  /** The first match of `term`, as the search would hand it to the snippet. */
  const snippetOf = (note: string, term: string) =>
    noteSnippet(note, findMatches(note, [term]));

  it("keeps the match within the first two lines", () => {
    // Shorter than the window, and the row still cut the word off.
    const note =
      "Ha jugado con Kai suelto. Se ha dado un golpe subiendo las gradas del campo de fútbol.";
    const snippet = snippetOf(note, "futbol");
    const [m] = snippet.matches;
    expect(snippet.text.startsWith("…")).toBe(true);
    expect(snippet.text.slice(m.start, m.end)).toBe("fútbol");
    expect(m.end).toBeLessThanOrEqual(60);
  });

  it("does not trim a match that already shows", () => {
    const note = `Hemos jugado al fútbol en el parque. ${"Luego a casa. ".repeat(12)}`;
    const snippet = snippetOf(note, "futbol");
    expect(snippet.text.startsWith("Hemos jugado")).toBe(true);
    expect(snippet.matches).toEqual([{ start: 16, end: 22 }]);
  });

  it("starts a trimmed snippet on a whole word", () => {
    const note = `${"Hemos jugado ".repeat(10)}al fútbol.`;
    const { text } = snippetOf(note, "futbol");
    expect(text.startsWith("…")).toBe(true);
    expect(note).toContain(` ${text.slice(1)}`);
  });

  it("cuts a very long word without splitting an emoji", () => {
    // The cut 30 characters before the match falls inside a surrogate pair.
    const note = `${"🐶".repeat(60)}a pollo`.replace(" ", "");
    const snippet = snippetOf(note, "pollo");
    const [m] = snippet.matches;
    expect(snippet.text.slice(1).codePointAt(0)).toBe("🐶".codePointAt(0));
    expect(snippet.text.slice(m.start, m.end)).toBe("pollo");
  });

  it("marks a trimmed tail", () => {
    const note = `pollo ${"a".repeat(300)}`;
    const snippet = noteSnippet(note, [{ start: 0, end: 5 }], 40);
    expect(snippet.text.startsWith("…")).toBe(false);
    expect(snippet.text.endsWith("…")).toBe(true);
    expect(snippet.matches).toEqual([{ start: 0, end: 5 }]);
  });
});

describe("plainNote", () => {
  it("strips block and inline markers", () => {
    expect(plainNote("- uno **dos**\n- `tres`")).toBe("uno dos tres");
  });
});

describe("groupByYear", () => {
  it("groups by year with a count", () => {
    const hit = (day: string): SearchHit => ({
      key: day,
      kind: "meal",
      treatmentKind: null,
      day,
      at: null,
      title: "",
      titleMatches: [],
      reason: null,
      durationMinutes: null,
    });
    const hits = [hit("2026-05-01"), hit("2026-01-01"), hit("2025-12-31")];
    expect(groupByYear(hits)).toEqual([
      { year: 2026, count: 2, data: [hits[0], hits[1]] },
      { year: 2025, count: 1, data: [hits[2]] },
    ]);
  });
});
