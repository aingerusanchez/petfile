import { settledBefore } from "../dayMeals";

jest.mock("expo-router", () => ({ useFocusEffect: jest.fn() }));
jest.mock("../supabase", () => ({ supabase: {} }));

describe("settledBefore", () => {
  it("keeps a press the server has not answered, whatever read lands", () => {
    const held = { cena: { to: "on" as const, settledAt: null } };
    expect(settledBefore(held, 9)).toEqual(held);
  });

  it("drops a press once a read sent after its answer lands", () => {
    // Answered when two reads had been sent: the third is the first to see it.
    const held = { desayuno: { to: "on" as const, settledAt: 2 } };
    expect(settledBefore(held, 2)).toEqual(held);
    expect(settledBefore(held, 3)).toEqual({});
  });

  it("does not take a second meal's press with the first one's read", () => {
    const held = {
      desayuno: { to: "off" as const, settledAt: 1 },
      cena: { to: "on" as const, settledAt: null },
    };
    expect(settledBefore(held, 2)).toEqual({ cena: held.cena });
  });
});
