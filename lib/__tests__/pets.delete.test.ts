import { deletePet } from "../pets";
import { DELETE_PET_REFUSED } from "../failures";
import { supabase } from "../supabase";

// The builder is a thenable ending in `.select(...)`, because that is the
// whole point of this call: without a representation asked for, a delete
// that moved nothing and a delete that moved the row are the same answer.
jest.mock("../supabase", () => ({
  supabase: { from: jest.fn() },
}));

const mockFrom = supabase.from as unknown as jest.Mock;
const mockSelect = jest.fn();
const mockEq = jest.fn(() => ({ select: mockSelect }));
const mockDelete = jest.fn(() => ({ eq: mockEq }));

beforeEach(() => {
  mockSelect.mockReset();
  mockEq.mockClear();
  mockDelete.mockClear();
  mockFrom.mockReset();
  mockFrom.mockReturnValue({ delete: mockDelete });
  // describeFailure logs the raw text for the console; keep the run quiet.
  jest.spyOn(console, "warn").mockImplementation(() => undefined);
});

afterEach(() => jest.restoreAllMocks());

describe("deletePet", () => {
  it("asks for the deleted row back, and says yes when it comes", async () => {
    mockSelect.mockResolvedValue({ data: [{ id: "p1" }], error: null });

    expect(await deletePet("p1")).toEqual({ error: null });
    expect(mockFrom).toHaveBeenCalledWith("pets");
    expect(mockEq).toHaveBeenCalledWith("id", "p1");
    // The representation is the fix: a `delete()` with no `select()` cannot
    // tell a refusal from a deletion, which is how the second tutor was told
    // «Borrada» over a ficha that was still there.
    expect(mockSelect).toHaveBeenCalledWith("id");
  });

  /**
   * **The defect this test exists for.** Since `0009_role_aware_policies.sql`
   * deleting the ficha is `pet_role(id) = 'owner'`, so a tutor's delete
   * matches no row. RLS does not raise: PostgREST answers 204 and `error` is
   * null. Reading only `error` called that a success, the screen cleared
   * itself, and the photo the screen had already removed from the bucket was
   * gone for nothing.
   */
  it("reads a delete that moved no rows as a refusal, not as a success", async () => {
    mockSelect.mockResolvedValue({ data: [], error: null });

    expect(await deletePet("p1")).toEqual({ error: DELETE_PET_REFUSED });
  });

  it("treats a missing representation the same way", async () => {
    // Belt and braces: `data` is typed as an array, but a null here would
    // otherwise fall through to "deleted" on the strength of `error` alone,
    // which is the exact shape of the bug.
    mockSelect.mockResolvedValue({ data: null, error: null });

    expect(await deletePet("p1")).toEqual({ error: DELETE_PET_REFUSED });
  });

  it("says what a refusal is instead of asking for a retry", async () => {
    // The two sentences `describeFailure` can produce both end in "vuelve a
    // intentarlo", which is the worst advice available here: the rule will
    // say no again, every time.
    expect(DELETE_PET_REFUSED).not.toMatch(/intentarlo|intentalo|vuelva/i);
    expect(DELETE_PET_REFUSED).toContain("quien la abrió");
  });

  it("still names a rejected delete after the ficha", async () => {
    mockSelect.mockResolvedValue({ data: null, error: { message: "boom" } });

    expect(await deletePet("p1")).toEqual({
      error:
        "Algo ha ido mal por nuestro lado al borrar la ficha. Vuelve a intentarlo.",
    });
  });

  it("names a request that never lands as a lost connection", async () => {
    mockSelect.mockRejectedValue(new Error("Network request failed"));

    expect(await deletePet("p1")).toEqual({
      error:
        "No hay conexión para borrar la ficha. Inténtalo otra vez cuando vuelva.",
    });
  });
});
