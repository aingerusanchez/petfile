import {
  draftFromIllness,
  illnessesOn,
  illnessesSince,
  validateIllness,
  type PetIllnessRow,
} from "../illnesses";

const today = new Date(2026, 11, 22);
const draft = { title: "Vómitos", startedOn: "2026-12-21", description: "" };

const row = (over: Partial<PetIllnessRow> = {}): PetIllnessRow => ({
  id: "i1",
  pet_id: "pet-1",
  title: "Vómitos",
  started_on: "2026-12-21",
  description: "Dieta blanda",
  created_by: null,
  created_at: "2026-12-21T10:00:00Z",
  updated_at: "2026-12-21T10:00:00Z",
  ...over,
});

describe("validateIllness", () => {
  it("asks for a title and a day that has happened", () => {
    expect(validateIllness(draft, today)).toEqual({});
    expect(validateIllness({ ...draft, title: "   " }, today)).toEqual({
      title: "¿Qué tiene?",
    });
    expect(validateIllness({ ...draft, startedOn: null }, today)).toEqual({
      startedOn: "¿Qué día empezó?",
    });
    expect(
      validateIllness({ ...draft, startedOn: "2026-12-23" }, today),
    ).toEqual({ startedOn: "¿Todavía no ha pasado?" });
  });

  // The database's `btrim` only strips spaces, so this is the only door.
  it("does not take newlines and tabs for a title", () => {
    expect(validateIllness({ ...draft, title: "\n\t" }, today)).toEqual({
      title: "¿Qué tiene?",
    });
  });

  it("takes today", () => {
    expect(
      validateIllness({ ...draft, startedOn: "2026-12-22" }, today),
    ).toEqual({});
  });
});

describe("draftFromIllness", () => {
  it("starts a new one today and reopens a stored one as it is", () => {
    expect(draftFromIllness(null, today)).toEqual({
      title: "",
      startedOn: "2026-12-22",
      description: "",
    });
    expect(draftFromIllness(row(), today)).toEqual({
      title: "Vómitos",
      startedOn: "2026-12-21",
      description: "Dieta blanda",
    });
    expect(
      draftFromIllness(row({ description: null }), today).description,
    ).toBe("");
  });
});

describe("illnessesOn", () => {
  it("keeps the day's, in the order they were written down", () => {
    const rows = [
      row({ id: "c", created_at: "2026-12-21T12:00:00Z" }),
      row({ id: "b" }),
      row({ id: "other", started_on: "2026-12-20" }),
      row({ id: "a" }),
    ];

    expect(illnessesOn(rows, new Date(2026, 11, 21)).map((r) => r.id)).toEqual([
      "a",
      "b",
      "c",
    ]);
  });
});

describe("illnessesSince", () => {
  it("includes the first day of the window and nothing before it", () => {
    const rows = [
      row({ id: "in", started_on: "2026-01-01" }),
      row({ id: "out", started_on: "2025-12-31" }),
    ];

    expect(illnessesSince(rows, "2026-01-01").map((r) => r.id)).toEqual(["in"]);
  });
});
