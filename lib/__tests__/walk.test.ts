import {
  elapsedMinutes,
  midnightCut,
  openWalkIn,
  NO_RUNNING_WALKS,
  parseRunningWalk,
  walkOutcome,
  walkReminder,
  walkTurn,
  withoutRunningWalk,
  withRunningWalk,
} from "../walk";

const at = (iso: string) => new Date(iso);
const after = (from: Date, ms: number) => new Date(from.getTime() + ms);
const MINUTE = 60_000;

describe("parseRunningWalk", () => {
  it("reads back what it wrote", () => {
    expect(parseRunningWalk(withRunningWalk(null, "p1", "walk-1"), "p1")).toBe(
      "walk-1",
    );
  });

  it("returns null for nothing stored", () => {
    expect(parseRunningWalk(null, "p1")).toBeNull();
  });

  it("returns null for a corrupt blob rather than throwing", () => {
    expect(parseRunningWalk("{not json", "p1")).toBeNull();
  });

  it("returns null when the id is not a string", () => {
    expect(parseRunningWalk(JSON.stringify({ id: 7 }), "p1")).toBeNull();
  });

  it("guarda un paseo por mascota sin pisar el de la otra", () => {
    const a = withRunningWalk(null, "p1", "w1");
    const b = withRunningWalk(a, "p2", "w2");
    expect(parseRunningWalk(b, "p1")).toBe("w1");
    expect(parseRunningWalk(b, "p2")).toBe("w2");
  });

  it("una mascota sin paseo abierto no tiene paseo", () => {
    expect(
      parseRunningWalk(withRunningWalk(null, "p1", "w1"), "p2"),
    ).toBeNull();
  });

  it("quitar el de una deja el de la otra", () => {
    const two = withRunningWalk(withRunningWalk(null, "p1", "w1"), "p2", "w2");
    const left = withoutRunningWalk(two, "p1");
    expect(parseRunningWalk(left, "p1")).toBeNull();
    expect(parseRunningWalk(left, "p2")).toBe("w2");
  });

  it("quitar la última deja el blob que dice que no hay ninguna", () => {
    const one = withRunningWalk(null, "p1", "w1");
    expect(withoutRunningWalk(one, "p1")).toBe(NO_RUNNING_WALKS);
    expect(withoutRunningWalk(null, "p1")).toBe(NO_RUNNING_WALKS);
    expect(withoutRunningWalk(one, "p2")).not.toBe(NO_RUNNING_WALKS);
  });

  // Review Focus 2: se actualiza la app con un paseo abierto.
  it("adopta el blob viejo de una sola ranura", () => {
    expect(parseRunningWalk(JSON.stringify({ id: "w1" }), "p1")).toBe("w1");
  });

  it("la primera escritura reescribe el blob viejo en la forma nueva", () => {
    const next = withRunningWalk(JSON.stringify({ id: "w1" }), "p2", "w2");
    expect(parseRunningWalk(next, "p2")).toBe("w2");
    expect(parseRunningWalk(next, "p1")).toBeNull();
  });

  it("lo que no se entiende es nada", () => {
    expect(parseRunningWalk("{not json", "p1")).toBeNull();
    expect(
      parseRunningWalk(JSON.stringify({ walks: { p1: 7 } }), "p1"),
    ).toBeNull();
  });
});

describe("elapsedMinutes", () => {
  const start = at("2026-10-15T11:02:00");

  it("counts whole minutes only", () => {
    expect(elapsedMinutes(start, after(start, 18 * MINUTE + 59_000))).toBe(18);
  });

  it("never goes negative", () => {
    expect(elapsedMinutes(start, after(start, -5 * MINUTE))).toBe(0);
  });
});

describe("midnightCut", () => {
  it("cuts the 18-12 walk at midnight: 28 minutes on Friday, the rest on Saturday", () => {
    expect(
      midnightCut(at("2026-12-18T23:32:00"), at("2026-12-19T00:41:20")),
    ).toEqual({ at: at("2026-12-19T00:00:00"), before: 28, after: 41 });
  });

  it("does not cut a walk that stayed inside one day", () => {
    expect(
      midnightCut(at("2026-12-18T22:10:00"), at("2026-12-18T23:59:00")),
    ).toBeNull();
  });

  // A side of under a minute would be a row the column refuses (it takes 1 as
  // its smallest length), so the walk stays whole on the day it mostly is.
  it("does not cut when one side would be under a minute", () => {
    expect(
      midnightCut(at("2026-12-18T23:32:00"), at("2026-12-19T00:00:40")),
    ).toBeNull();
    expect(
      midnightCut(at("2026-12-18T23:59:30"), at("2026-12-19T00:30:00")),
    ).toBeNull();
  });
});

describe("walkOutcome", () => {
  const start = at("2026-10-15T11:02:00");

  it("discards a walk under a minute", () => {
    expect(walkOutcome(start, after(start, 59_000))).toEqual({
      action: "discard",
    });
  });

  it("closes a walk at exactly one minute", () => {
    expect(walkOutcome(start, after(start, MINUTE))).toEqual({
      action: "close",
      minutes: 1,
    });
  });

  it("stores the same number the counter was showing", () => {
    const now = after(start, 29 * MINUTE + 45_000);
    expect(elapsedMinutes(start, now)).toBe(29);
    expect(walkOutcome(start, now)).toEqual({ action: "close", minutes: 29 });
  });

  it("closes a walk that crossed midnight", () => {
    const night = at("2026-10-15T23:40:00");
    expect(walkOutcome(night, at("2026-10-16T00:10:00"))).toEqual({
      action: "close",
      minutes: 30,
    });
  });

  it("abandons a walk past the column's ceiling", () => {
    expect(walkOutcome(start, after(start, 1441 * MINUTE))).toEqual({
      action: "abandon",
    });
  });

  it("abandons rather than discards when the clock went backwards", () => {
    expect(walkOutcome(start, after(start, -MINUTE))).toEqual({
      action: "abandon",
    });
  });
});

/**
 * **El paseo abierto es un hecho del servidor, y durante quince versiones la
 * pantalla se lo preguntó al dispositivo.**
 *
 * Medido en el teléfono el 16-12-2026: la pareja sacó a Loki a las 10:02 desde
 * su móvil, y el otro teléfono mostraba la fila en el registro del día —porque
 * `startWalk` la escribe al pulsar— mientras el titular decía «Loki aún no ha
 * salido» y el botón ofrecía empezar. Pulsarlo habría abierto un segundo
 * paseo, y al cerrarse los dos los minutos se habrían contado dos veces.
 */
describe("openWalkIn — el paseo que está pasando ahora", () => {
  const AT = (iso: string, duration: number | null = null) => ({
    id: iso,
    kind: "walk" as const,
    occurred_at: iso,
    duration_minutes: duration,
  });
  const DIEZ_Y_MEDIA = new Date("2026-12-16T10:30:00.000Z");

  it("encuentra el paseo que otro teléfono abrió", () => {
    const abierto = AT("2026-12-16T10:02:00.000Z");
    expect(openWalkIn([abierto], DIEZ_Y_MEDIA)).toBe(abierto);
  });

  it("un paseo con duración ya no está pasando", () => {
    expect(openWalkIn([AT("2026-12-16T10:02:00.000Z", 32)], DIEZ_Y_MEDIA)).toBe(
      null,
    );
  });

  /**
   * **Un paseo apuntado a mano solo con HASTA no está pasando.** Se guarda con
   * la hora de vuelta y sin duración, la misma forma que uno en marcha; la
   * hoja lo marca con `details.ended` y eso es lo único que los separa.
   */
  it("un paseo apuntado a mano sin duración no está pasando", () => {
    const aMano = {
      ...AT("2026-12-16T10:02:00.000Z"),
      details: { ended: true },
    };
    expect(openWalkIn([aMano], DIEZ_Y_MEDIA)).toBe(null);
  });

  it("unos detalles sin la marca no lo cierran", () => {
    const conNota = {
      ...AT("2026-12-16T10:02:00.000Z"),
      details: { stool: "ok" },
    };
    expect(openWalkIn([conNota], DIEZ_Y_MEDIA)).toBe(conNota);
  });

  it("no mira nada que no sea un paseo", () => {
    const comida = { ...AT("2026-12-16T10:02:00.000Z"), kind: "meal" as const };
    expect(openWalkIn([comida], DIEZ_Y_MEDIA)).toBe(null);
  });

  /**
   * El mismo techo que `walkOutcome`, y por eso lo llama en vez de repetirlo:
   * dos reglas sobre cuándo un paseo deja de estar vivo acabarían discrepando,
   * y la discrepancia sería un botón de parar sobre un paseo de ayer.
   */
  it("un paseo olvidado pasado el techo no está pasando", () => {
    const olvidado = AT("2026-12-15T09:00:00.000Z");
    expect(openWalkIn([olvidado], DIEZ_Y_MEDIA)).toBe(null);
  });

  it("un reloj que fue hacia atrás no abre un paseo", () => {
    const futuro = AT("2026-12-16T11:00:00.000Z");
    expect(openWalkIn([futuro], DIEZ_Y_MEDIA)).toBe(null);
  });

  it("recién empezado, antes del minuto, sí está pasando", () => {
    const ahora = AT("2026-12-16T10:29:50.000Z");
    expect(openWalkIn([ahora], DIEZ_Y_MEDIA)).toBe(ahora);
  });

  /**
   * Los datos del tutor ya pueden tener dos: el defecto los permitía. Con dos
   * abiertos manda el que empezó más tarde, que es el que alguien está
   * paseando de verdad —el otro quedó huérfano al pulsar el botón que no
   * debía ofrecerse.
   */
  it("con dos abiertos manda el que empezó más tarde", () => {
    const viejo = AT("2026-12-16T10:02:00.000Z");
    const nuevo = AT("2026-12-16T10:15:00.000Z");
    expect(openWalkIn([viejo, nuevo], DIEZ_Y_MEDIA)).toBe(nuevo);
  });

  it("sin eventos no hay paseo", () => {
    expect(openWalkIn([], DIEZ_Y_MEDIA)).toBe(null);
  });
});

describe("walkReminder", () => {
  it("names the animal in every sentence", () => {
    for (let turn = 0; turn < 6; turn += 1) {
      expect(walkReminder("Loki", turn)).toContain("Loki");
    }
  });

  it("rotates, so two walks in a row do not read the same", () => {
    expect(walkReminder("Loki", 0)).not.toBe(walkReminder("Loki", 1));
  });

  it("wraps instead of running out, in both directions", () => {
    const seen = new Set(
      Array.from({ length: 12 }, (_, turn) => walkReminder("Loki", turn)),
    );
    expect(seen.size).toBeGreaterThan(1);
    expect(walkReminder("Loki", seen.size)).toBe(walkReminder("Loki", 0));
    expect(walkReminder("Loki", -1)).toBe(walkReminder("Loki", seen.size - 1));
  });
});

describe("walkTurn", () => {
  const said = (y: number, m: number, d: number, h: number) =>
    walkReminder("Loki", walkTurn(new Date(y, m, d, h, 0)));

  it("gives the morning and the evening walk different sentences", () => {
    expect(said(2026, 11, 17, 8)).not.toBe(said(2026, 11, 17, 20));
  });

  it("gives the evening and the next morning different sentences", () => {
    expect(said(2026, 11, 17, 20)).not.toBe(said(2026, 11, 18, 8));
  });

  it("does not repeat across the end of a month", () => {
    expect(said(2026, 11, 31, 20)).not.toBe(said(2027, 0, 1, 8));
  });
});
