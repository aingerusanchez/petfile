import { expect, test } from "@playwright/test";
import { resetE2EPets, seedE2EPet, seedE2EWeights, seedSession } from "./auth";

/**
 * The weight, full screen.
 *
 * The miniature answers "which way"; this answers "when, and how much". What
 * the specs hold is the split — that the section hands over, and that the
 * screen carries every weighing rather than the four labels that fit above.
 */
test.beforeEach(async ({ page }) => {
  await resetE2EPets();
  const petId = await seedE2EPet();
  await seedE2EWeights(petId, [
    { measuredOn: "2025-12-26", grams: 9200 },
    { measuredOn: "2026-01-29", grams: 12400 },
    { measuredOn: "2026-03-02", grams: 15100 },
    { measuredOn: "2026-05-04", grams: 18600 },
    { measuredOn: "2026-07-14", grams: 22500 },
  ]);
  await seedSession(page);
});

test.afterEach(async () => {
  await resetE2EPets();
});

test("the chart is a door, and the weight above it is not", async ({
  page,
}) => {
  await page.goto("/health");
  await expect(page.getByTestId("weight-line")).toBeVisible();

  // Two intentions, two controls: the number corrects the day's weighing...
  await page.getByTestId("health-weight-latest").click();
  await expect(page.getByTestId("weight-sheet")).toBeVisible();

  // ...and the line opens every weighing there has been.
  await page.goto("/health");
  await page.getByTestId("health-weight-chart").click();
  await expect(page.getByTestId("weights-title")).toBeVisible();
});

test("carries every weighing, not the four labels that fit", async ({
  page,
}) => {
  await page.goto("/weights");

  await expect(page.getByTestId("weights-chart")).toBeVisible();
  await expect(page.getByTestId("weights-list")).toContainText("9,2 kg");
  await expect(page.getByTestId("weights-list")).toContainText("22,5 kg");
  await expect(page.getByTestId("weights-list")).toContainText("15,1 kg");
});

test("cancelling a weight's deletion keeps it", async ({ page }) => {
  await page.goto("/weights");
  await page.getByTestId("weight-row-0").click();
  await page.getByTestId("weight-delete").click();
  const dialog = page.getByTestId("weight-delete-dialog");
  await expect(dialog).toContainText("¿Borrar este peso?");
  await expect(dialog).toContainText("22,5 kg, el 14 de julio");
  await page.getByTestId("weight-delete-cancel").click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByTestId("weight-sheet")).toBeVisible();

  await page.goto("/weights");
  await expect(page.getByTestId("weights-list")).toContainText("22,5 kg");

  // And it does delete when asked to.
  await page.getByTestId("weight-row-0").click();
  await page.getByTestId("weight-delete").click();
  await page.getByTestId("weight-delete-confirm").click();
  await expect(page.getByText("Peso borrado")).toBeVisible();
  await expect(page.getByTestId("weights-list")).not.toContainText("22,5 kg");
});

test("says nothing rather than drawing nothing", async ({ page }) => {
  await resetE2EPets();
  await seedE2EPet();
  await page.goto("/weights");
  await expect(page.getByTestId("weights-empty")).toContainText(
    "Aquí aparecerán los pesajes de Loki",
  );
});

/**
 * El historial real de Loki, que es el mismo fixture que `lib/trend.ts`
 * prueba en Jest. Aquí responde a la otra mitad de la pregunta: que lo que
 * esa regla calcula llega a la pantalla.
 */
const LOKI: { measuredOn: string; grams: number }[] = [
  { measuredOn: "2025-12-01", grams: 6500 },
  { measuredOn: "2025-12-16", grams: 7900 },
  { measuredOn: "2025-12-22", grams: 8700 },
  { measuredOn: "2026-01-04", grams: 11300 },
  { measuredOn: "2026-03-02", grams: 14700 },
  { measuredOn: "2026-04-15", grams: 16900 },
  { measuredOn: "2026-05-04", grams: 18900 },
  { measuredOn: "2026-06-05", grams: 20900 },
  { measuredOn: "2026-07-14", grams: 22500 },
  { measuredOn: "2026-09-02", grams: 22500 },
  { measuredOn: "2026-10-02", grams: 22000 },
  { measuredOn: "2026-10-14", grams: 21600 },
  { measuredOn: "2026-10-20", grams: 21700 },
  { measuredOn: "2026-11-02", grams: 21600 },
];

test.describe("la fila cuenta la progresión", () => {
  test.beforeEach(async ({ page }) => {
    await resetE2EPets();
    const petId = await seedE2EPet();
    await seedE2EWeights(petId, LOKI);
    await seedSession(page);
    await page.goto("/weights");
    await expect(page.getByTestId("weight-row-0")).toBeVisible();
  });

  test("cada fila dice cuánto cambió y en cuánto tiempo", async ({ page }) => {
    const row = page.getByTestId("weight-row-0");
    await expect(row).toContainText("21,6 kg");
    await expect(row).toContainText("−100 g");
    await expect(row).toContainText("13 d");
    await expect(row).toContainText("2 nov");
  });

  test("la más antigua no inventa un cero", async ({ page }) => {
    // El año lo dice la cabecera de la sección, no la fila; y la lista
    // virtualiza, así que hay que bajar hasta ella.
    await page
      .getByTestId("weights-list")
      .evaluate((el: HTMLElement) => el.scrollTo(0, el.scrollHeight));
    await expect(page.getByTestId("weight-row-13")).toHaveText(
      /6,5 kg\s*1 dic$/,
    );
  });

  test("el giro ocupa el hueco del cambio", async ({ page }) => {
    const row = page.getByTestId("weight-row-4");
    await expect(row).toContainText("dejó de subir");
    await expect(row).not.toContainText("igual");
  });
});

/** Una fecha ISO a `days` días de hoy, para lo que no puede depender del calendario. */
function daysBack(days: number): string {
  const at = new Date();
  at.setDate(at.getDate() - days);
  return `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, "0")}-${String(at.getDate()).padStart(2, "0")}`;
}

test.describe("la lista agrupada, y el aviso de pesada vieja", () => {
  test("agrupa por año sin partir la lista", async ({ page }) => {
    await resetE2EPets();
    const petId = await seedE2EPet();
    await seedE2EWeights(petId, LOKI);
    await seedSession(page);
    await page.goto("/weights");

    await expect(page.getByTestId("weights-year-2026")).toBeVisible();
    await page
      .getByTestId("weights-list")
      .evaluate((el: HTMLElement) => el.scrollTo(0, el.scrollHeight));
    await expect(page.getByTestId("weights-year-2025")).toBeVisible();
    await expect(page.getByTestId("weight-row-13")).toHaveText(/1 dic$/);
  });

  /**
   * **Con fechas relativas y no con el fixture.** El aviso depende de cuánto
   * hace de la última pesada, así que un historial de fechas fijas cruza el
   * umbral solo, y la prueba se pondría roja un martes sin que nadie toque
   * el código — el mismo defecto que las del diario pagaron una vez.
   */
  test("quien pesa cada mes no ve el aviso", async ({ page }) => {
    await resetE2EPets();
    const petId = await seedE2EPet();
    await seedE2EWeights(petId, [
      { measuredOn: daysBack(90), grams: 21400 },
      { measuredOn: daysBack(60), grams: 21500 },
      { measuredOn: daysBack(30), grams: 21600 },
      { measuredOn: daysBack(4), grams: 21700 },
    ]);
    await seedSession(page);
    await page.goto("/weights");
    await expect(page.getByTestId("weight-row-0")).toBeVisible();
    await expect(page.getByTestId("weights-stale")).toHaveCount(0);
  });

  test("quien dejó de pesar sí lo ve", async ({ page }) => {
    await resetE2EPets();
    const petId = await seedE2EPet();
    await seedE2EWeights(petId, [
      { measuredOn: daysBack(400), grams: 21400 },
      { measuredOn: daysBack(370), grams: 21500 },
      { measuredOn: daysBack(340), grams: 21600 },
      { measuredOn: daysBack(310), grams: 21700 },
    ]);
    await seedSession(page);
    await page.goto("/weights");
    await expect(page.getByTestId("weights-stale")).toBeVisible();
    await expect(page.getByTestId("weights-stale")).toContainText("meses");
  });

  test("sin pesadas, el estado vacío sigue ahí", async ({ page }) => {
    await resetE2EPets();
    await seedE2EPet();
    await seedSession(page);
    await page.goto("/weights");
    await expect(page.getByTestId("weights-empty")).toBeVisible();
  });

  test("con una sola pesada, la pantalla se dibuja entera", async ({
    page,
  }) => {
    await resetE2EPets();
    const petId = await seedE2EPet();
    await seedE2EWeights(petId, [{ measuredOn: daysBack(3), grams: 21600 }]);
    await seedSession(page);
    await page.goto("/weights");
    await expect(page.getByTestId("weight-row-0")).toBeVisible();
    await expect(page.getByTestId("weights-chart")).toBeVisible();
    await expect(page.getByTestId("weights-stale")).toHaveCount(0);
  });
});

test.describe("la gráfica sigue a la lista", () => {
  test.beforeEach(async ({ page }) => {
    await resetE2EPets();
    const petId = await seedE2EPet();
    await seedE2EWeights(petId, LOKI);
    await seedSession(page);
    await page.goto("/weights");
    await expect(page.getByTestId("weight-row-0")).toBeVisible();
  });

  test("la gráfica abre por la pesada más reciente", async ({ page }) => {
    const left = await page
      .getByTestId("weights-chart")
      .evaluate((el: HTMLElement) => el.scrollLeft);
    expect(left).toBeGreaterThan(0);
  });

  test("la última pesada queda a la vista al entrar", async ({ page }) => {
    // El tramo encendido acaba en la pesada más reciente mientras la lista
    // está arriba del todo, así que su borde derecho dice dónde cae ese punto.
    // Centrar el tramo lo sacaba de la pantalla cuando no cabía entero.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.reload();
    await expect(page.getByTestId("weight-row-0")).toBeVisible();
    const lit = page.getByTestId("weights-chart-window");
    await expect(lit).toBeVisible();
    // **Con el desplazamiento ya quieto, que es lo que este test tenía mal.**
    // La gráfica abre en el tope sin animar y el acoplamiento la mueve
    // después con animación, así que la primera muestra cumplía con el
    // arreglo y sin él. Dos lecturas iguales seguidas dicen que ha parado.
    const chart = page.getByTestId("weights-chart");
    const scrolled = () => chart.evaluate((el: HTMLElement) => el.scrollLeft);
    let before = -1;
    await expect
      .poll(
        async () => {
          const now = await scrolled();
          const still = now === before;
          before = now;
          return still;
        },
        { intervals: [400] },
      )
      .toBe(true);

    const frame = await chart.boundingBox();
    const band = await lit.boundingBox();
    expect(frame).not.toBeNull();
    expect(band).not.toBeNull();
    if (!frame || !band) return;
    expect(band.x + band.width).toBeLessThanOrEqual(frame.x + frame.width + 1);
  });

  test("el tramo visible se enciende", async ({ page }) => {
    await expect(page.getByTestId("weights-chart-window")).toBeVisible();
  });
});

test.describe("las notas, y el fin del solo-lectura", () => {
  test.beforeEach(async ({ page }) => {
    await resetE2EPets();
    const petId = await seedE2EPet();
    await seedE2EWeights(petId, [
      { measuredOn: daysBack(60), grams: 21400 },
      { measuredOn: daysBack(40), grams: 21500, note: "Cambio de pienso" },
      { measuredOn: daysBack(20), grams: 21600 },
      { measuredOn: daysBack(4), grams: 21700 },
    ]);
    await seedSession(page);
    await page.goto("/weights");
    await expect(page.getByTestId("weight-row-0")).toBeVisible();
  });

  test("una fila con nota la enseña, y una sin nota no crece", async ({
    page,
  }) => {
    await expect(page.getByTestId("weight-note-2")).toContainText(
      "Cambio de pienso",
    );
    await expect(page.getByTestId("weight-note-0")).toHaveCount(0);
  });

  test("pulsar una fila antigua abre su corrección", async ({ page }) => {
    await page.getByTestId("weight-row-2").click();
    await expect(page.getByTestId("weight-sheet")).toBeVisible();
  });

  /**
   * La nota va en su propia línea **debajo** de las dos columnas, para que su
   * ancho no las empuje. Esta prueba es lo que lo fija.
   */
  test("una nota larga no desalinea las columnas", async ({ page }) => {
    // 400 caracteres: `NOTE_LIMIT` es 500, y el caso que esta prueba dice
    // cubrir es el peor, no uno de dieciséis letras.
    await page.getByTestId("weight-row-1").click();
    await page.getByTestId("weight-note").fill("Se puso malo ".repeat(31));
    await page.getByTestId("weight-save").click();
    await expect(page.getByTestId("weight-sheet")).toHaveCount(0);
    await expect(page.getByTestId("weight-note-1")).toBeVisible();

    const sin = await page
      .getByTestId("weight-row-0")
      .locator("text=/kg/")
      .first()
      .boundingBox();
    const con = await page
      .getByTestId("weight-row-2")
      .locator("text=/kg/")
      .first()
      .boundingBox();
    expect(con?.x).toBeCloseTo(sin?.x ?? -1, 0);
    expect(con?.width).toBeCloseTo(sin?.width ?? -1, 0);
  });
});

test.describe("lo que la revisión de rama encontró", () => {
  test.beforeEach(async ({ page }) => {
    await resetE2EPets();
    const petId = await seedE2EPet();
    await seedE2EWeights(petId, LOKI);
    await seedSession(page);
    await page.goto("/weights");
    await expect(page.getByTestId("weight-row-0")).toBeVisible();
  });

  /**
   * Un `Pressable` colapsa a sus hijos en los dos targets, así que su
   * etiqueta es lo único que se oye. La fila dice ahora cuatro cosas más que
   * antes y ninguna llegaba a quien no la ve.
   */
  test("la fila se anuncia entera, no solo el peso y la fecha", async ({
    page,
  }) => {
    await expect(page.getByTestId("weight-row-0")).toHaveAttribute(
      "aria-label",
      /21,6 kg.*100 g.*13 d.*2 nov/,
    );
    await expect(page.getByTestId("weight-row-4")).toHaveAttribute(
      "aria-label",
      /dejó de subir/,
    );
  });

  /** `saveWeight` escribe por `(pet_id, measured_on)`, no por id. */
  test("corregir la fecha de una pesada no deja la original detrás", async ({
    page,
  }) => {
    // **Por fechas y no por número de filas**: la lista virtualiza, así que
    // contar lo renderizado no cuenta el historial.
    await expect(page.getByTestId("weight-row-3")).toContainText("2 oct");

    await page.getByTestId("weight-row-3").click();
    await expect(page.getByTestId("weight-sheet")).toBeVisible();
    await page.getByTestId("weight-day").fill("03/10/2026");
    await page.getByTestId("weight-day").press("Tab");
    await page.getByTestId("weight-save").click();
    await expect(page.getByTestId("weight-sheet")).toHaveCount(0);

    await expect(page.getByTestId("weight-row-0")).toBeVisible();
    // La corregida está en su día nuevo, y el viejo no ha quedado detrás.
    await expect(page.getByTestId("weight-row-3")).toContainText("3 oct");
    await expect(page.getByTestId("weights-list")).not.toContainText("2 oct");
  });
});
