import type { PetEventRow } from "../events";
import {
  groupByYear,
  noteSnippet,
  plainNote,
  searchDiary,
  type SearchHit,
} from "../search";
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
    expect(keys(searchDiary(events, [], q("VOMITO")))).toEqual(["event:a"]);
  });

  it("finds a fragment inside a word", () => {
    const events = [
      event("a", "meal", "2026-03-10T12:00:00Z", {
        details: { what: "Picart" },
      }),
    ];
    expect(keys(searchDiary(events, [], q("pic")))).toEqual(["event:a"]);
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
    expect(keys(searchDiary(events, [], q("ffj pavo")))).toEqual(["event:a"]);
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
    expect(keys(searchDiary(events, [], q("diarrea")))).toEqual([
      "event:i",
      "event:w",
    ]);
  });

  it("finds an entry by its kind word", () => {
    const events = [
      event("w", "walk", "2026-03-10T12:00:00Z"),
      event("m", "meal", "2026-03-10T13:00:00Z"),
    ];
    expect(keys(searchDiary(events, [], q("paseo")))).toEqual(["event:w"]);
  });

  it("lists a whole kind with no text", () => {
    const events = [
      event("w", "walk", "2026-03-10T12:00:00Z"),
      event("m", "meal", "2026-03-10T13:00:00Z"),
    ];
    expect(keys(searchDiary(events, [], q("", "walk")))).toEqual(["event:w"]);
    const hit = searchDiary(events, [], q("", "walk"))[0];
    expect(hit.titleMatches).toEqual([]);
    expect(hit.reason).toBeNull();
  });

  it("lists nothing for Todos with no text", () => {
    const events = [event("w", "walk", "2026-03-10T12:00:00Z")];
    expect(
      searchDiary(events, [treatment("t", "vaccine", "2026-03-10")], q("")),
    ).toEqual([]);
  });

  it("treats blank text as no text", () => {
    const events = [event("w", "walk", "2026-03-10T12:00:00Z")];
    expect(searchDiary(events, [], q("   "))).toEqual([]);
    expect(keys(searchDiary(events, [], q("  ", "walk")))).toEqual(["event:w"]);
  });

  it("finds treatments by name, note and kind", () => {
    const rows = [
      treatment("a", "vaccine", "2026-03-10", { name: "Rabia" }),
      treatment("b", "deworming", "2026-03-11", { note: "Con la comida" }),
      treatment("c", "antiparasitic", "2026-03-12"),
    ];
    expect(keys(searchDiary([], rows, q("rabia")))).toEqual(["treatment:a"]);
    expect(keys(searchDiary([], rows, q("comida")))).toEqual(["treatment:b"]);
    expect(keys(searchDiary([], rows, q("vacuna")))).toEqual(["treatment:a"]);
    expect(keys(searchDiary([], rows, q("", "treatment")))).toEqual([
      "treatment:c",
      "treatment:b",
      "treatment:a",
    ]);
    const hit = searchDiary([], rows, q("rabia"))[0];
    expect(hit).toMatchObject({
      kind: "treatment",
      treatmentKind: "vaccine",
      day: "2026-03-10",
      at: null,
      title: "Rabia",
      titleMatches: [{ start: 0, end: 5 }],
    });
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
    expect(keys(searchDiary(events, rows, q("x")))).toEqual([
      "treatment:t",
      "event:late",
      "event:early",
    ]);
  });

  it("explains a stool match with the stool words", () => {
    const events = [
      event("w", "walk", "2026-03-10T12:00:00Z", {
        details: { stools: [2, 3] },
        duration_minutes: 25,
      }),
    ];
    const [hit] = searchDiary(events, [], q("blanda"));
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
    const [hit] = searchDiary(events, [], q("pollo cocido"));
    expect(hit.reason?.text).toBe("Pauta Dale pollo cocido con arroz");
    expect(hit.reason?.matches).toEqual([
      { start: 11, end: 16 },
      { start: 17, end: 23 },
    ]);
    expect(searchDiary(events, [], q("**"))).toEqual([]);
  });
});

describe("noteSnippet", () => {
  it("keeps a short note whole", () => {
    expect(noteSnippet("hola mundo", [{ start: 5, end: 10 }])).toEqual({
      text: "hola mundo",
      matches: [{ start: 5, end: 10 }],
    });
  });

  it("centres the snippet on a match at the end of a long note", () => {
    const note = `${"a".repeat(300)} pollo`;
    const start = note.length - 5;
    const snippet = noteSnippet(note, [{ start, end: note.length }], 40);
    expect(snippet.text.startsWith("…")).toBe(true);
    expect(snippet.text.endsWith("…")).toBe(false);
    expect(snippet.text.length).toBeLessThanOrEqual(41);
    const [m] = snippet.matches;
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
