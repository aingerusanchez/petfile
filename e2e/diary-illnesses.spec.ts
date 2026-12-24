import { expect, test, type Page } from "@playwright/test";
import {
  resetE2EPets,
  seedE2EIllnesses,
  seedE2EPet,
  seedE2ETreatments,
  seedSession,
} from "./auth";

/**
 * What the vet said, read back on the day it started — in an ENFERMEDADES
 * section above the day's treatments — and marked on the calendar with a
 * red cross. Read-only here: Salud is where it is written.
 */

const pad = (value: number) => String(value).padStart(2, "0");
const iso = (day: Date) =>
  `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`;

const yesterday = (() => {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 12);
})();

test.beforeEach(async ({ page }) => {
  await resetE2EPets();
  await seedSession(page);
});

test.afterAll(async () => {
  await resetE2EPets();
});

/** The diary on yesterday, where a seeded illness lives. */
async function openYesterday(page: Page) {
  await page.goto("/");
  await expect(page.getByTestId("home-title")).toHaveText("Hoy");
  await page.getByTestId("home-prev-day").click();
  await expect(page.getByTestId("home-title")).toContainText("Ayer");
}

test("shows on the day it started, above the treatments, and on no other", async ({
  page,
}) => {
  const petId = await seedE2EPet();
  const [id] = await seedE2EIllnesses(petId, [
    {
      startedOn: iso(yesterday),
      title: "Giardias",
      description: "**Flora** un sobre al día",
    },
  ]);
  await seedE2ETreatments(petId, [
    {
      kind: "deworming",
      name: "Milbemax 125mg",
      administeredOn: iso(yesterday),
    },
  ]);

  await openYesterday(page);

  const section = page.getByTestId("home-illnesses");
  await expect(section).toContainText("Enfermedades");
  const row = page.getByTestId(`home-illness-${id}`);
  await expect(row).toContainText("Giardias");
  // The description renders its Markdown: the asterisks are emphasis.
  await expect(row).toContainText("Flora un sobre al día");
  await expect(row).not.toContainText("**");

  const illnesses = await section.boundingBox();
  const treatments = await page.getByTestId("home-treatments").boundingBox();
  expect(treatments!.y).toBeGreaterThanOrEqual(
    illnesses!.y + illnesses!.height,
  );

  // It marks the day it started: not the one before, nor the one after.
  await page.getByTestId("home-prev-day").click();
  await expect(page.getByTestId("home-empty")).toBeVisible();
  await expect(section).toHaveCount(0);
  await page.getByTestId("home-next-day").click();
  await expect(section).toBeVisible();
  await page.getByTestId("home-next-day").click();
  await expect(page.getByTestId("home-title")).toHaveText("Hoy");
  await expect(section).toHaveCount(0);
});

test("opens its sheet in Salud", async ({ page }) => {
  const petId = await seedE2EPet();
  const [, asked] = await seedE2EIllnesses(petId, [
    { startedOn: iso(yesterday), title: "Otitis" },
    { startedOn: iso(yesterday), title: "Giardias" },
  ]);

  await openYesterday(page);
  await page.getByTestId(`home-illness-${asked}`).click();

  await expect(page.getByTestId("illness-sheet")).toContainText("Giardias");
  await expect(page).not.toHaveURL(/illness=/);
});

test("opens one written after Salud had already read", async ({ page }) => {
  const petId = await seedE2EPet();
  await page.goto("/");
  await page.getByRole("tab", { name: /Salud/ }).click();
  await expect(page.getByTestId("health-illnesses")).toBeVisible();

  // The other phone writes it. The diary reads again as it comes back into
  // focus; Salud, mounted two tabs away, does not.
  const [id] = await seedE2EIllnesses(petId, [
    { startedOn: iso(new Date()), title: "Otitis" },
  ]);
  await page.getByRole("tab", { name: /Diario/ }).click();
  await page.getByTestId(`home-illness-${id}`).click();

  await expect(page.getByTestId("illness-sheet")).toContainText("Otitis");
  await expect(page).not.toHaveURL(/illness=/);
});

test("a failed read draws no section and leaves the log alone", async ({
  page,
}) => {
  const petId = await seedE2EPet();
  await seedE2EIllnesses(petId, [
    { startedOn: iso(yesterday), title: "Otitis" },
  ]);
  await seedE2ETreatments(petId, [
    {
      kind: "deworming",
      name: "Milbemax 125mg",
      administeredOn: iso(yesterday),
    },
  ]);
  await page.route("**/rest/v1/pet_illnesses*", (route) =>
    route.fulfill({ status: 400, json: { message: "boom" } }),
  );
  const refused = page.waitForResponse("**/rest/v1/pet_illnesses*");

  await openYesterday(page);
  await refused;

  await expect(page.getByTestId("home-treatments")).toBeVisible();
  await expect(page.getByTestId("home-empty")).toBeVisible();
  await expect(page.getByTestId("home-log-note")).toHaveCount(0);
  await expect(page.getByTestId("home-illnesses")).toHaveCount(0);
});

test("the calendar gives it the red cross and says «con enfermedad»", async ({
  page,
}) => {
  const petId = await seedE2EPet();
  await seedE2EIllnesses(petId, [
    { startedOn: iso(yesterday), title: "Otitis" },
  ]);

  // From yesterday, so the grid opens on its month whatever today is.
  await openYesterday(page);
  await page.getByTestId("home-day").click();

  await expect(page.getByTestId("calendar-mark-illness")).toHaveCount(1);
  await expect(page.getByTestId("calendar-mark-incident")).toHaveCount(0);
  await expect(page.getByLabel(/con enfermedad/)).toHaveCount(1);
  await expect(page.getByLabel(/con incidencia/)).toHaveCount(0);
});
