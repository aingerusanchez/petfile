import {
  canCloseWalk,
  sharedWalkMinutes,
  sharedWalkTitle,
} from "../sharedWalk";

describe("canCloseWalk — quién puede terminar el paseo de otro", () => {
  it("quien lo empezó, sea cual sea su papel", () => {
    expect(canCloseWalk("sitter", "yo", "yo")).toBe(true);
  });

  it("un dueño o un tutor, aunque no sea suyo", () => {
    expect(canCloseWalk("owner", "ane", "yo")).toBe(true);
    expect(canCloseWalk("tutor", "ane", "yo")).toBe(true);
  });

  /** `0009`: un cuidador solo toca lo que escribió; el resto se le ignora. */
  it("un cuidador no puede con el paseo de otro", () => {
    expect(canCloseWalk("sitter", "ane", "yo")).toBe(false);
  });

  it("un familiar, o alguien sin acceso, tampoco", () => {
    expect(canCloseWalk("relative", "ane", "yo")).toBe(false);
    expect(canCloseWalk(null, "ane", "yo")).toBe(false);
  });

  it("un paseo sin autor no es de nadie, tampoco de quien no tiene sesión", () => {
    expect(canCloseWalk("sitter", null, null)).toBe(false);
  });
});

describe("sharedWalkTitle — lo que dice el diálogo", () => {
  const since = new Date(2026, 11, 21, 12, 35);

  it("con nombre dice quién lo está paseando", () => {
    expect(
      sharedWalkTitle({ name: "Ane", mine: false, petName: "Loki", since }),
    ).toBe("Ane está paseando a Loki desde las 12:35");
  });

  it("el tuyo te lo dice a ti, tengas nombre o no", () => {
    expect(
      sharedWalkTitle({ name: "Mikel", mine: true, petName: "Loki", since }),
    ).toBe("Ya tienes un paseo en marcha desde las 12:35");
  });

  it("sin nombre habla del perro", () => {
    expect(
      sharedWalkTitle({ name: null, mine: false, petName: "Loki", since }),
    ).toBe("Loki ya está de paseo desde las 12:35");
  });

  it("sigue la preferencia de doce horas", () => {
    expect(
      sharedWalkTitle({
        name: "Ane",
        mine: false,
        petName: "Loki",
        since,
        format: "12h",
      }),
    ).toBe("Ane está paseando a Loki desde las 12:35 p.m.");
  });
});

describe("sharedWalkMinutes — lo que se apunta al terminarlo", () => {
  const start = new Date(2026, 11, 21, 12, 0);

  it("el paseo entero, desde que salió hasta que se pulsa", () => {
    expect(sharedWalkMinutes(start, new Date(2026, 11, 21, 12, 47))).toBe(47);
  });

  /** Un paseo ajeno nunca se borra: como poco, un minuto. */
  it("un paseo de menos de un minuto se cierra en uno", () => {
    expect(sharedWalkMinutes(start, new Date(2026, 11, 21, 12, 0, 20))).toBe(1);
  });
});
