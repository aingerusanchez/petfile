import { ILLNESS_NOT_SAVED } from "../failures";
import { deleteIllness, illnessesFor, saveIllness } from "../illnesses";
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
});
afterEach(() => jest.restoreAllMocks());

const today = new Date(2026, 11, 22);
const draft = {
  title: "  Vómitos \n",
  startedOn: "2026-12-21",
  description: "  \n ",
};
const stored = { id: "i1", title: "Vómitos" };

const inserting = (answer: unknown) => {
  const select = jest.fn().mockResolvedValue(answer);
  const insert = jest.fn(() => ({ select }));
  mockFrom.mockReturnValue({ insert });
  return { insert, select };
};

const updating = (answer: unknown) => {
  const select = jest.fn().mockResolvedValue(answer);
  const byPet = jest.fn(() => ({ select }));
  const byId = jest.fn(() => ({ eq: byPet }));
  const update = jest.fn(() => ({ eq: byId }));
  mockFrom.mockReturnValue({ update });
  return { update, byId, byPet };
};

const deleting = (answer: unknown) => {
  const byId = jest.fn().mockResolvedValue(answer);
  mockFrom.mockReturnValue({ delete: jest.fn(() => ({ eq: byId })) });
  return byId;
};

describe("saveIllness", () => {
  it("inserts trimmed, and an empty description as null", async () => {
    const { insert, select } = inserting({ data: [stored], error: null });

    expect(await saveIllness("pet-1", draft, today)).toEqual({
      illness: stored,
      error: null,
    });
    expect(mockFrom).toHaveBeenCalledWith("pet_illnesses");
    expect(insert).toHaveBeenCalledWith({
      pet_id: "pet-1",
      title: "Vómitos",
      started_on: "2026-12-21",
      description: null,
    });
    expect(select).toHaveBeenCalledWith("*");
  });

  it("corrects by id and by pet", async () => {
    const { update, byId, byPet } = updating({ data: [stored], error: null });

    expect(
      await saveIllness(
        "pet-1",
        { ...draft, description: " Dieta blanda " },
        today,
        "i1",
      ),
    ).toEqual({ illness: stored, error: null });
    expect(update).toHaveBeenCalledWith({
      pet_id: "pet-1",
      title: "Vómitos",
      started_on: "2026-12-21",
      description: "Dieta blanda",
      updated_at: expect.any(String),
    });
    expect(byId).toHaveBeenCalledWith("id", "i1");
    expect(byPet).toHaveBeenCalledWith("pet_id", "pet-1");
  });

  // A refused `update` matches nothing and PostgREST calls that success.
  it("a correction that touches no row is not a save", async () => {
    updating({ data: [], error: null });

    expect(await saveIllness("pet-1", draft, today, "i1")).toEqual({
      illness: null,
      error: ILLNESS_NOT_SAVED,
    });
    expect(mockForget).not.toHaveBeenCalled();
  });

  it("forgets the search's reads after a write that landed", async () => {
    inserting({ data: [stored], error: null });
    await saveIllness("pet-1", draft, today);

    expect(mockForget).toHaveBeenCalledTimes(1);
  });

  it("does not ask the server anything when the draft does not hold", async () => {
    expect(
      await saveIllness("pet-1", { ...draft, title: "\n\t" }, today),
    ).toEqual({ illness: null, error: "¿Qué tiene?" });
    expect(mockFrom).not.toHaveBeenCalled();
  });

  it("names a failed save, answered or thrown", async () => {
    jest.spyOn(console, "warn").mockImplementation(() => undefined);
    inserting({ data: null, error: { message: "boom" } });

    expect(await saveIllness("pet-1", draft, today)).toEqual({
      illness: null,
      error:
        "Algo ha ido mal por nuestro lado al guardar la enfermedad. Vuelve a intentarlo.",
    });

    mockFrom.mockReturnValue({
      insert: () => ({
        select: () => Promise.reject(new Error("Network request failed")),
      }),
    });
    expect(await saveIllness("pet-1", draft, today)).toEqual({
      illness: null,
      error:
        "No hay conexión para guardar la enfermedad. Inténtalo otra vez cuando vuelva.",
    });
    expect(mockForget).not.toHaveBeenCalled();
  });
});

describe("illnessesFor", () => {
  const reading = (answer: unknown) => {
    const byCreation = jest.fn().mockResolvedValue(answer);
    const byStart = jest.fn(() => ({ order: byCreation }));
    const eq = jest.fn(() => ({ order: byStart }));
    mockFrom.mockReturnValue({ select: jest.fn(() => ({ eq })) });
    return { eq, byStart, byCreation };
  };

  it("reads one pet's, newest first", async () => {
    const { eq, byStart, byCreation } = reading({
      data: [stored],
      error: null,
    });

    expect(await illnessesFor("pet-1")).toEqual({
      illnesses: [stored],
      error: null,
    });
    expect(eq).toHaveBeenCalledWith("pet_id", "pet-1");
    expect(byStart).toHaveBeenCalledWith("started_on", { ascending: false });
    expect(byCreation).toHaveBeenCalledWith("created_at", { ascending: false });
  });

  it("names a read that failed", async () => {
    jest.spyOn(console, "warn").mockImplementation(() => undefined);
    reading({ data: null, error: { message: "boom" } });

    expect(await illnessesFor("pet-1")).toEqual({
      illnesses: [],
      error:
        "Algo ha ido mal por nuestro lado al leer las enfermedades. Vuelve a intentarlo.",
    });
  });
});

describe("deleteIllness", () => {
  it("removes one row and forgets the search's reads", async () => {
    const byId = deleting({ error: null });

    expect(await deleteIllness("i1")).toEqual({ error: null });
    expect(byId).toHaveBeenCalledWith("id", "i1");
    expect(mockForget).toHaveBeenCalledTimes(1);
  });

  it("names a delete that failed, and forgets nothing", async () => {
    jest.spyOn(console, "warn").mockImplementation(() => undefined);
    deleting({ error: { message: "boom" } });

    expect(await deleteIllness("i1")).toEqual({
      error:
        "Algo ha ido mal por nuestro lado al borrar la enfermedad. Vuelve a intentarlo.",
    });
    expect(mockForget).not.toHaveBeenCalled();
  });
});
