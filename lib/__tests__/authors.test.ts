import { unknownWalkAuthors, walkAuthorNames, walkTitle } from "../authors";
import { supabase } from "../supabase";

jest.mock("../supabase", () => ({
  supabase: {
    rpc: jest.fn(),
  },
}));

const mockRpc = supabase.rpc as unknown as jest.Mock;

beforeEach(() => mockRpc.mockReset());

const walk = (created_by: string | null) => ({ kind: "walk", created_by });
const meal = (created_by: string | null) => ({ kind: "meal", created_by });
const names = { mikel: "Mikel" };

describe("walkTitle", () => {
  it("says who is out while the walk is running", () => {
    expect(walkTitle(walk("mikel"), names, true)).toBe("De paseo con Mikel");
  });

  it("says who gave it once it is over", () => {
    expect(walkTitle(walk("mikel"), names, false)).toBe("Paseo con Mikel");
  });

  it("stays «Paseo» when the author has no name, running or not", () => {
    expect(walkTitle(walk("ane"), names, true)).toBe("Paseo");
    expect(walkTitle(walk("ane"), names, false)).toBe("Paseo");
  });

  it("stays «Paseo» when the walk has no author", () => {
    expect(walkTitle(walk(null), names, false)).toBe("Paseo");
  });

  it("leaves every other kind to its own label", () => {
    expect(walkTitle(meal("mikel"), names, false)).toBeNull();
  });
});

describe("unknownWalkAuthors", () => {
  it("lists each walk author once, sorted, and nobody else", () => {
    const events = [
      walk("b"),
      meal("c"),
      walk("a"),
      walk("b"),
      walk(null),
      meal(null),
    ];
    expect(unknownWalkAuthors(events, new Set())).toEqual(["a", "b"]);
  });

  it("leaves out whoever has already been asked about, named or not", () => {
    // `b` was asked about and came back with no name: asking again on every
    // render or every day change would be a request loop for an answer that
    // cannot change.
    const events = [walk("a"), walk("b"), walk("c")];
    expect(unknownWalkAuthors(events, new Set(["a", "b"]))).toEqual(["c"]);
  });
});

describe("walkAuthorNames", () => {
  it("asks for one pet and maps each author to a first name", async () => {
    mockRpc.mockResolvedValue({
      data: [
        { user_id: "mikel", name: "Mikel" },
        { user_id: "ane", name: "Ane" },
      ],
      error: null,
    });

    const result = await walkAuthorNames("pet-1");

    expect(mockRpc).toHaveBeenCalledWith("walk_author_names", {
      p_pet_id: "pet-1",
    });
    expect(result).toEqual({
      names: { mikel: "Mikel", ane: "Ane" },
      error: null,
    });
  });

  it("hands back no names and the error when the read fails", async () => {
    mockRpc.mockResolvedValue({ data: null, error: { message: "boom" } });

    const result = await walkAuthorNames("pet-1");

    expect(result.names).toEqual({});
    expect(result.error).not.toBeNull();
  });
});
