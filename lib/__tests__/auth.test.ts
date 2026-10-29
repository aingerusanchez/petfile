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
    expect(accountFromSession(session("nope")).name).toBeNull();
  });

  it("acepta name cuando no hay full_name", () => {
    expect(accountFromSession(session({ name: "Aingeru" })).name).toBe(
      "Aingeru",
    );
  });
});
