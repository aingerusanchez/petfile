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
    await expect(page.getByTestId("weight-row-13")).toHaveText(
      /6,5 kg\s*1 dic 2025/,
    );
  });

  test("el giro ocupa el hueco del cambio", async ({ page }) => {
    const row = page.getByTestId("weight-row-4");
    await expect(row).toContainText("dejó de subir");
    await expect(row).not.toContainText("igual");
  });
});
