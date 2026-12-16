import { readHistory, stale, type Reading } from "../trend";

/**
 * El historial real de Loki, de más reciente a más antigua, que es el orden
 * en que `weightsFor` devuelve.
 *
 * **Es el fixture y no un ejemplo inventado**, y ésa es la razón de que
 * exista: los números de la regla —cuántas pesadas hacen una banda, cuánto
 * recorrido cabe en ella— se eligieron contra este historial y solo contra
 * éste se puede saber si están bien. Va de 6,5 a 22,5 kg, con el techo del
 * crecimiento el 14 de julio, la pesada que lo reveló el 2 de septiembre, y
 * el kilo que perdió después al cambiar de pienso.
 */
const LOKI: Reading[] = [
  { measuredOn: "2026-12-03", grams: 21500 },
  { measuredOn: "2026-11-02", grams: 21600 },
  { measuredOn: "2026-10-20", grams: 21700 },
  { measuredOn: "2026-10-14", grams: 21600 },
  { measuredOn: "2026-10-02", grams: 22000 },
  { measuredOn: "2026-09-02", grams: 22500 },
  { measuredOn: "2026-07-14", grams: 22500 },
  { measuredOn: "2026-06-05", grams: 20900 },
  { measuredOn: "2026-05-04", grams: 18900 },
  { measuredOn: "2026-04-15", grams: 16900 },
  { measuredOn: "2026-03-02", grams: 14700 },
  { measuredOn: "2026-01-04", grams: 11300 },
  { measuredOn: "2025-12-22", grams: 8700 },
  { measuredOn: "2025-12-16", grams: 7900 },
  { measuredOn: "2025-12-01", grams: 6500 },
];

describe("readHistory — el cambio y el lapso", () => {
  it("da el cambio contra la pesada anterior y los días que pasaron", () => {
    const { rows } = readHistory(LOKI);
    expect(rows[0].change).toEqual({ grams: -100, days: 31 });
    expect(rows[1].change).toEqual({ grams: -100, days: 13 });
    expect(rows[5].change).toEqual({ grams: 0, days: 50 });
  });

  it("la pesada más antigua no tiene cambio ni lapso", () => {
    const { rows } = readHistory(LOKI);
    expect(rows[LOKI.length - 1].change).toBeNull();
  });

  it("un historial de una sola pesada no tiene nada que decir", () => {
    const { rows, band } = readHistory([LOKI[0]]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toEqual({ change: null, turn: null, settled: false });
    expect(band).toBeNull();
  });

  it("acepta dos pesadas del mismo día", () => {
    const same: Reading[] = [
      { measuredOn: "2026-11-02", grams: 21600 },
      { measuredOn: "2026-11-02", grams: 21500 },
    ];
    expect(readHistory(same).rows[0].change).toEqual({ grams: 100, days: 0 });
  });
});

describe("readHistory — la banda", () => {
  it("abre la banda el 14 de julio y no antes", () => {
    const { band } = readHistory(LOKI);
    expect(band).toEqual({ low: 21500, high: 22500, fromIndex: 6 });
  });

  it("marca settled solo las pesadas del tramo", () => {
    const { rows } = readHistory(LOKI);
    expect(rows.slice(0, 7).every((r) => r.settled)).toBe(true);
    expect(rows.slice(7).some((r) => r.settled)).toBe(false);
  });

  it("un cachorro que solo crece no tiene banda", () => {
    expect(readHistory(LOKI.slice(9)).band).toBeNull();
  });

  it("un adulto dado de alta hoy tiene banda desde la primera", () => {
    const adulto: Reading[] = [
      { measuredOn: "2026-11-02", grams: 21600 },
      { measuredOn: "2026-10-02", grams: 21800 },
      { measuredOn: "2026-09-02", grams: 21700 },
      { measuredOn: "2026-08-02", grams: 21900 },
    ];
    const { rows, band } = readHistory(adulto);
    expect(band?.fromIndex).toBe(3);
    expect(rows.every((r) => r.settled)).toBe(true);
    expect(rows.every((r) => r.turn === null)).toBe(true);
  });
});

describe("readHistory — el giro", () => {
  it("marca el 2 de septiembre como el día que dejó de subir", () => {
    const { rows } = readHistory(LOKI);
    expect(rows[5].turn).toBe("stopped-rising");
    expect(rows.filter((r) => r.turn !== null)).toHaveLength(1);
  });

  /**
   * Medido en el teléfono el 16-12-2026 y no en esta suite, porque el
   * fixture se quedaba una pesada corta: la del 3 de diciembre es la segunda
   * confirmación que hacía aparecer el giro. La lista decía «dejó de bajar»
   * el 20 de octubre con −100 g y −100 g escritos encima.
   */
  it("una bajada que se frena pero no para no es un giro", () => {
    const { rows } = readHistory(LOKI);
    expect(rows[2].change).toEqual({ grams: 100, days: 6 });
    expect(rows[2].turn).toBeNull();
  });

  it("las dos últimas pesadas nunca llevan marca", () => {
    const { rows } = readHistory(LOKI);
    expect(rows[0].turn).toBeNull();
    expect(rows[1].turn).toBeNull();
  });

  /** El escenario que el tutor planteó: una semana mala no es un techo. */
  it("una bajada que el crecimiento retoma no es un giro", () => {
    const enfermo: Reading[] = [
      { measuredOn: "2026-03-02", grams: 14700 },
      { measuredOn: "2026-02-08", grams: 12600 },
      { measuredOn: "2026-01-25", grams: 11100 },
      { measuredOn: "2026-01-18", grams: 10400 },
      { measuredOn: "2026-01-04", grams: 11300 },
      { measuredOn: "2025-12-22", grams: 8700 },
    ];
    expect(readHistory(enfermo).rows.every((r) => r.turn === null)).toBe(true);
  });
});

describe("stale", () => {
  it("no llama vieja a la última pesada de quien pesa cada mes", () => {
    expect(stale(LOKI, new Date(2026, 10, 20))).toBeNull();
  });

  it("la llama vieja cuando pasa de tres veces el ritmo y de 60 días", () => {
    expect(stale(LOKI, new Date(2027, 6, 2))).toBeGreaterThan(200);
  });

  it("sin historial no hay nada que llamar viejo", () => {
    expect(stale([], new Date(2027, 6, 2))).toBeNull();
  });

  it("con una sola pesada juzga por el suelo de días", () => {
    const una = [LOKI[0]];
    expect(stale(una, new Date(2026, 10, 20))).toBeNull();
    expect(stale(una, new Date(2027, 6, 2))).toBeGreaterThan(200);
  });
});

/**
 * **Los umbrales se afinaron contra un perro de 22 kg, y eso no basta.**
 * Estas cuatro pruebas son perros que el primer intento leía al revés.
 */
describe("readHistory — perros que no son Loki", () => {
  /** La §4 de la spec: una sola pesada fuera no cierra la banda. */
  it("una semana mala no rompe la banda de un adulto asentado", () => {
    const enfermo: Reading[] = [
      { measuredOn: "2026-11-02", grams: 22100 },
      { measuredOn: "2026-10-02", grams: 22000 },
      { measuredOn: "2026-09-02", grams: 22050 },
      { measuredOn: "2026-08-02", grams: 20500 },
      { measuredOn: "2026-07-02", grams: 22000 },
      { measuredOn: "2026-06-02", grams: 22100 },
      { measuredOn: "2026-05-02", grams: 21950 },
      { measuredOn: "2026-04-02", grams: 22050 },
      { measuredOn: "2026-03-02", grams: 22000 },
    ];
    const { band, rows } = readHistory(enfermo);
    expect(band).not.toBeNull();
    expect(band?.fromIndex).toBe(8);
    expect(rows[0].settled).toBe(true);
  });

  it("un chihuahua que crece un 30% no está asentado", () => {
    const cachorro: Reading[] = [
      { measuredOn: "2026-11-22", grams: 1950 },
      { measuredOn: "2026-11-15", grams: 1800 },
      { measuredOn: "2026-11-08", grams: 1650 },
      { measuredOn: "2026-11-01", grams: 1500 },
    ];
    expect(readHistory(cachorro).band).toBeNull();
  });

  it("el ruido de la báscula de un mastín no inventa un giro", () => {
    const mastin: Reading[] = [
      70000, 70400, 70100, 69700, 70200, 70000, 69800, 70300,
    ].map((grams, i) => ({
      measuredOn: `2026-${String(11 - i).padStart(2, "0")}-02`,
      grams,
    }));
    expect(readHistory(mastin).rows.every((r) => r.turn === null)).toBe(true);
  });

  it("un perro pequeño que deja de crecer sí tiene giro", () => {
    const pequeno: Reading[] = [2400, 2400, 2400, 2400, 2250, 2100, 1950].map(
      (grams, i) => ({
        measuredOn: `2026-${String(11 - i).padStart(2, "0")}-02`,
        grams,
      }),
    );
    const { rows } = readHistory(pequeno);
    expect(rows.filter((r) => r.turn !== null)).toHaveLength(1);
    expect(rows[2].turn).toBe("stopped-rising");
  });
});
