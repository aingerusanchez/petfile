import type { Session } from "@supabase/supabase-js";
import { accountFromSession } from "../auth";

const session = (meta: unknown, email?: string) =>
  ({ user: { email, user_metadata: meta } }) as unknown as Session;

describe("accountFromSession", () => {
  it("saca nombre, correo y avatar de Google", () => {
    expect(
      accountFromSession(
        session(
          { full_name: "Aingeru", avatar_url: "https://x/a.png" },
          "a@b.com",
        ),
      ),
    ).toEqual({
      name: "Aingeru",
      email: "a@b.com",
      avatarUrl: "https://x/a.png",
    });
  });

  it("sin sesión no hay cuenta", () => {
    expect(accountFromSession(null)).toEqual({
      name: null,
      email: null,
      avatarUrl: null,
    });
  });

  it("ignora lo que no sea cadena", () => {
    expect(accountFromSession(session({ full_name: 7 })).name).toBeNull();
  });

  it("un metadata que no es objeto no rompe nada", () => {
    const empty = { name: null, email: null, avatarUrl: null };
    // `null` is the case the guard exists for: reading a property off it
    // throws, where reading one off a string merely gives undefined.
    expect(accountFromSession(session(null))).toEqual(empty);
    expect(accountFromSession(session(undefined))).toEqual(empty);
    expect(accountFromSession(session("nope"))).toEqual(empty);
    expect(accountFromSession(session(["full_name"]))).toEqual(empty);
  });

  it("ningún campo acepta algo que no sea cadena", () => {
    expect(
      accountFromSession(
        session({ full_name: 7, name: {}, avatar_url: false }, undefined),
      ),
    ).toEqual({ name: null, email: null, avatarUrl: null });
  });

  it("un correo que no es cadena no se cuela", () => {
    const odd = {
      user: { email: 42, user_metadata: {} },
    } as unknown as Session;
    expect(accountFromSession(odd).email).toBeNull();
  });

  it("un full_name que no es cadena deja paso a name", () => {
    expect(
      accountFromSession(session({ full_name: 7, name: "Aingeru" })).name,
    ).toBe("Aingeru");
  });

  it("un nombre en blanco cuenta como ausente", () => {
    expect(
      accountFromSession(session({ full_name: "", name: "Aingeru" })).name,
    ).toBe("Aingeru");
    expect(accountFromSession(session({ full_name: "   " })).name).toBeNull();
  });

  it("acepta name cuando no hay full_name", () => {
    expect(accountFromSession(session({ name: "Aingeru" })).name).toBe(
      "Aingeru",
    );
  });
});
