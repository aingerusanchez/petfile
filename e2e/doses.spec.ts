/**
 * Las tomas de la medicación en el día: se ven, se marcan y se corrigen.
 *
 * Necesita `0019_illness_doses.sql`; sin ella el fichero se salta entero. Y la
 * `0021_illness_medicine_ends.sql`, sin la que la siembra falla. Las
 * horas salen de un «ahora» de cada prueba, o de ayer, donde una hora fija ya
 * ha pasado a cualquier hora a la que corra la suite.
 */
import { expect, test, type Page } from "@playwright/test";
import {
  e2eOwner,
  localDayKey,
  resetE2EPets,
  seedE2EEvents,
  seedE2EIllnesses,
  seedE2EMedicines,
  seedE2EPet,
  seedSession,
} from "./auth";
import { clockTime, lastMonthAt, openLastMonth } from "./home-helpers";
import { dosesReady } from "./sharing";

let doses = { ready: false, why: "probe did not run" };

test.beforeAll(async () => {
  doses = await dosesReady();
});

test.beforeEach(async ({ page }) => {
  test.skip(!doses.ready, doses.why);
  await resetE2EPets();
  await seedSession(page);
});

test.afterAll(async () => {
  await resetE2EPets();
});

/** Today at `hours:minutes`, `back` days ago. */
function at(back: number, hours: number, minutes = 0): Date {
  const day = new Date();
  day.setDate(day.getDate() - back);
  day.setHours(hours, minutes, 0, 0);
  return day;
}

const yesterday = () => localDayKey(at(1, 12));

/** A spec on today's page must not have midnight turn under it. */
function skipAtMidnight() {
  const now = new Date();
  test.skip(
    now.getHours() === 23 && now.getMinutes() >= 57,
    "midnight would turn mid-test",
  );
}

/** A pet with one course of «Flora · 1 sobre», from yesterday unless said. */
async function seedCourse(
  times: string[],
  course: Partial<Parameters<typeof seedE2EMedicines>[2][number]> = {},
) {
  const petId = await seedE2EPet({ name: "Loki" });
  const [illnessId] = await seedE2EIllnesses(petId, [
    { startedOn: yesterday(), title: "Giardias" },
  ]);
  const [medicineId] = await seedE2EMedicines(petId, illnessId, [
    {
      name: "Flora",
      amount: "1 sobre",
      times,
      startsOn: yesterday(),
      ...course,
    },
  ]);
  return { petId, medicineId };
}

/** What the table holds of this pet's doses, not what the screen says. */
async function given(petId: string) {
  const { client } = await e2eOwner();
  const { data, error } = await client
    .from("pet_events")
    .select("id, occurred_at, note, medicine_id, dose_slot, dose_day")
    .eq("pet_id", petId)
    .order("occurred_at");
  if (error) throw new Error(error.message);
  return data;
}

const rows = (page: Page) => page.locator('[data-testid^="home-dose-"]');
const entries = (page: Page) => page.locator('[data-testid^="home-entry-"]');

async function openYesterday(page: Page) {
  await page.goto("/");
  await expect(page.getByTestId("home-title")).toHaveText("Hoy");
  await page.getByTestId("home-prev-day").click();
  await expect(page.getByTestId("home-title")).toContainText("Ayer");
}

test("gives a dose with one tap, at the hour it was tapped", async ({
  page,
}) => {
  skipAtMidnight();
  const { petId, medicineId } = await seedCourse([clockTime(new Date())]);
  await page.goto("/");

  const check = page.getByTestId(`home-dose-check-${medicineId}-1`);
  await expect(check).toHaveAttribute("aria-checked", "false");
  await expect(check).toHaveAccessibleName("Flora · 1 sobre, sin marcar");

  const before = Date.now();
  await check.click();
  await expect(rows(page)).toHaveCount(0);
  await expect(entries(page)).toHaveCount(1);
  const after = Date.now();

  const [row] = await given(petId);
  const when = new Date(row.occurred_at).getTime();
  expect(when).toBeGreaterThanOrEqual(before);
  expect(when).toBeLessThanOrEqual(after);
  expect(row).toMatchObject({
    medicine_id: medicineId,
    dose_slot: 1,
    dose_day: localDayKey(),
  });
  await expect(entries(page)).toContainText("Flora · 1 sobre");
  await expect(entries(page)).toContainText(clockTime(new Date(when)));
  await expect(entries(page)).toHaveAccessibleName(/, dada$/);
});

test("asks for the hour when it is not the time", async ({ page }) => {
  const { petId, medicineId } = await seedCourse(["10:00"]);
  await openYesterday(page);

  await page.getByTestId(`home-dose-check-${medicineId}-1`).click();
  await expect(page.getByTestId("dose-sheet")).toContainText("Flora · 1 sobre");
  await expect(page.getByTestId("dose-time")).toHaveValue("10:00");
  await expect(page.getByTestId("dose-next-day")).toHaveCount(0);
  expect(await given(petId)).toHaveLength(0);

  await page.getByTestId("dose-note").fill("Con la comida");
  await page.getByTestId("dose-save").click();
  await expect(page.getByTestId("dose-sheet")).toBeHidden();
  await expect(entries(page)).toContainText("10:00");
  await expect(entries(page)).toContainText("Con la comida");
  await expect(rows(page)).toHaveCount(0);

  const [row] = await given(petId);
  expect(new Date(row.occurred_at)).toEqual(at(1, 10));
  expect(row.dose_day).toBe(yesterday());
});

test("reads an hour past midnight as the next day's, and says so", async ({
  page,
}) => {
  const { petId, medicineId } = await seedCourse(["23:30"]);
  await openYesterday(page);

  await page.getByTestId(`home-dose-row-${medicineId}-1`).click();
  await page.getByTestId("dose-time").fill("00:00");
  await expect(page.getByTestId("dose-next-day")).toHaveText(
    "Del día siguiente",
  );
  await page.getByTestId("dose-save").click();

  await expect(
    page.getByTestId(`home-dose-state-${medicineId}-1`),
  ).toContainText("dada a las 00:00 del día siguiente");
  const [row] = await given(petId);
  expect(new Date(row.occurred_at)).toEqual(at(0, 0));
  expect(row.dose_day).toBe(yesterday());
});

test("proposes now for an hour still to come, and refuses a future one", async ({
  page,
}) => {
  skipAtMidnight();
  const { petId, medicineId } = await seedCourse(["23:59"]);
  await page.goto("/");

  const before = new Date();
  await page.getByTestId(`home-dose-row-${medicineId}-1`).click();
  const proposed = await page.getByTestId("dose-time").inputValue();
  expect([clockTime(before), clockTime(new Date())]).toContain(proposed);

  await page.getByTestId("dose-time").fill("23:59");
  await page.getByTestId("dose-save").click();
  await expect(page.getByTestId("dose-sheet")).toContainText(
    "¿Todavía no ha pasado?",
  );
  expect(await given(petId)).toHaveLength(0);
});

test("a second tap never takes a dose back", async ({ page }) => {
  const { petId, medicineId } = await seedCourse(["10:00"]);
  const [id] = await seedE2EEvents(petId, [
    {
      kind: "medication",
      occurredAt: at(1, 10, 5),
      what: "Flora · 1 sobre",
      dose: { medicineId, slot: 1, day: yesterday() },
    },
  ]);
  await openYesterday(page);

  await page.getByTestId(`log-given-${id}`).click();
  await expect(page.getByTestId("entry-title")).toHaveText("Editar medicación");
  await page.getByTestId("entry-cancel").click();

  await expect(page.getByTestId(`home-entry-${id}`)).toBeVisible();
  await expect(rows(page)).toHaveCount(0);
  expect(await given(petId)).toHaveLength(1);
});

test("deleting a dose makes it pending again", async ({ page }) => {
  const { petId, medicineId } = await seedCourse(["10:00"]);
  const [id] = await seedE2EEvents(petId, [
    {
      kind: "medication",
      occurredAt: at(1, 10, 5),
      what: "Flora · 1 sobre",
      dose: { medicineId, slot: 1, day: yesterday() },
    },
  ]);
  await openYesterday(page);

  await page.getByTestId(`home-entry-${id}`).click();
  await page.getByTestId("entry-delete").click();
  await page.getByTestId("entry-delete-confirm").click();

  await expect(
    page.getByTestId(`home-dose-state-${medicineId}-1`),
  ).toContainText("sin confirmar");
  await expect(entries(page)).toHaveCount(0);
  expect(await given(petId)).toHaveLength(0);
});

test("says a dose was not saved when there is no connection", async ({
  page,
}) => {
  skipAtMidnight();
  const { petId, medicineId } = await seedCourse([clockTime(new Date())]);
  await page.goto("/");
  const check = page.getByTestId(`home-dose-check-${medicineId}-1`);
  await expect(check).toBeVisible();

  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  let writes = 0;
  await page.route("**/rest/v1/pet_events*", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    writes += 1;
    await held;
    await route.abort();
  });

  await check.click();
  // On its way: busy, and claiming nothing. A second press is not taken.
  await expect(check).toHaveAttribute("aria-busy", "true");
  await expect(check).toHaveAttribute("aria-checked", "false");
  await check.click();
  release();

  await expect(page.getByTestId("toast-error")).toBeVisible();
  await expect(check).not.toHaveAttribute("aria-busy", "true");
  await expect(check).toHaveAccessibleName("Flora · 1 sobre, sin marcar");
  expect(writes).toBe(1);
  expect(await given(petId)).toHaveLength(0);
});

test("says who got there first", async ({ page }) => {
  skipAtMidnight();
  const { petId, medicineId } = await seedCourse([clockTime(new Date())]);
  await page.goto("/");
  const check = page.getByTestId(`home-dose-check-${medicineId}-1`);
  await expect(check).toBeVisible();

  const first = new Date();
  await seedE2EEvents(petId, [
    {
      kind: "medication",
      occurredAt: first,
      what: "Flora · 1 sobre",
      dose: { medicineId, slot: 1, day: localDayKey() },
    },
  ]);
  await check.click();

  await expect(page.getByTestId("toast-warning")).toContainText(
    `Ya estaba apuntada a las ${clockTime(first)}`,
  );
  await expect(entries(page)).toHaveCount(1);
  await expect(rows(page)).toHaveCount(0);
  expect(await given(petId)).toHaveLength(1);
});

test("a dose given after midnight answers for the day before", async ({
  page,
}) => {
  const late = at(0, 0, 1);
  test.skip(late.getTime() > Date.now(), "00:01 has not happened yet");
  const { petId, medicineId } = await seedCourse(["23:30"]);
  const [id] = await seedE2EEvents(petId, [
    {
      kind: "medication",
      occurredAt: late,
      what: "Flora · 1 sobre",
      dose: { medicineId, slot: 1, day: yesterday() },
    },
  ]);
  await openYesterday(page);

  await expect(
    page.getByTestId(`home-dose-state-${medicineId}-1`),
  ).toContainText("dada a las 00:01 del día siguiente");
  const check = page.getByTestId(`home-dose-check-${medicineId}-1`);
  await expect(check).toHaveAttribute("aria-checked", "true");
  await expect(entries(page)).toHaveCount(0);

  // Corrected from yesterday's page, on its own day: it stays where it was
  // and still answers that dose.
  await check.click();
  await expect(page.getByTestId("entry-day")).toContainText("Hoy");
  await expect(page.getByTestId("entry-time")).toHaveValue("00:01");
  await page.getByTestId("entry-note").fill("Tarde");
  await page.getByTestId("entry-save").click();
  await expect(page.getByTestId("entry-title")).toBeHidden();
  await expect.poll(async () => (await given(petId))[0].note).toBe("Tarde");
  expect((await given(petId))[0]).toMatchObject({
    medicine_id: medicineId,
    dose_slot: 1,
    dose_day: yesterday(),
  });
  expect(new Date((await given(petId))[0].occurred_at)).toEqual(late);

  await page.getByTestId("home-next-day").click();
  await expect(page.getByTestId(`home-entry-${id}`)).toContainText("00:01");
  // Today's own dose is another one, and is still to be given.
  await expect(
    page.getByTestId(`home-dose-check-${medicineId}-1`),
  ).toHaveAttribute("aria-checked", "false");
});

test("shows no empty circle until it knows what was given, nor when that read fails", async ({
  page,
}) => {
  const { petId, medicineId } = await seedCourse(["10:00", "16:00"]);
  const [id] = await seedE2EEvents(petId, [
    {
      kind: "medication",
      occurredAt: at(1, 10, 5),
      what: "Flora · 1 sobre",
      dose: { medicineId, slot: 1, day: yesterday() },
    },
  ]);
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route(
    (url) => url.href.includes("dose_day=eq."),
    async (route) => {
      await held;
      await route.abort();
    },
  );

  await openYesterday(page);
  await expect(page.getByTestId("home-log-skeleton")).toBeVisible();
  await expect(rows(page)).toHaveCount(0);
  release();

  // postgrest retries an aborted read three times before it gives up.
  await expect(page.getByTestId(`home-entry-${id}`)).toBeVisible({
    timeout: 20_000,
  });
  await expect(rows(page)).toHaveCount(0);
  await expect(page.getByTestId("home-log-note")).toHaveCount(0);
});

test("a day with only pending doses is not an empty day", async ({ page }) => {
  const { medicineId } = await seedCourse(["10:00"]);
  await openYesterday(page);

  await expect(page.getByTestId(`home-dose-${medicineId}-1`)).toBeVisible();
  await expect(page.getByTestId("home-empty")).toHaveCount(0);
});

test("the calendar says how much of each day's medication was given", async ({
  page,
}) => {
  const day = (date: number) => localDayKey(lastMonthAt(date));
  const { petId, medicineId } = await seedCourse(["10:00", "16:00"], {
    startsOn: day(3),
    endsOn: day(5),
  });
  await seedE2EEvents(petId, [
    ...[
      [3, 1],
      [3, 2],
      [4, 1],
    ].map(([date, slot]) => ({
      kind: "medication" as const,
      occurredAt: lastMonthAt(date),
      what: "Flora · 1 sobre",
      dose: { medicineId, slot, day: day(date) },
    })),
    { kind: "incident", occurredAt: lastMonthAt(5), what: "Cojeaba" },
  ]);
  await seedE2EIllnesses(petId, [{ startedOn: day(5), title: "Otitis" }]);
  await page.goto("/");
  await openLastMonth(page);
  const calendar = page.getByTestId("home-calendar");
  await page.waitForTimeout(600);

  for (const state of ["full", "partial", "none"]) {
    await expect(
      page.getByTestId(`calendar-mark-medication-${state}`),
    ).toHaveCount(1);
  }
  await expect(
    calendar
      .getByLabel(
        "5, objetivo sin conseguir, con incidencia, con enfermedad, sin dar la medicación",
      )
      .first(),
  ).toBeVisible();
  await expect(
    calendar.getByLabel(/^4, .*medicación a medias/).first(),
  ).toBeVisible();

  // The cross on top and the dot under it, neither over the other.
  const cross = await page.getByTestId("calendar-mark-illness").boundingBox();
  const dot = await page.getByTestId("calendar-mark-incident").boundingBox();
  expect(cross && dot && cross.y + cross.height <= dot.y).toBe(true);
});

test("the calendar follows a dose given, taken back and a course ended", async ({
  page,
}) => {
  const { medicineId } = await seedCourse(["10:00"]);
  const date = at(1, 12).getDate();
  const cell = (said: string, on = date) =>
    page
      .getByTestId("home-calendar")
      .getByLabel(new RegExp(`^${on}, ${said}`))
      .first();
  const open = () => page.getByTestId("home-day").click();
  const close = () => cell("").click();
  await openYesterday(page);

  // The illness started yesterday, so that day is logged; today only asks.
  const unanswered =
    "objetivo sin conseguir, con enfermedad, sin dar la medicación";
  await open();
  await expect(cell(unanswered)).toBeVisible();
  // Not on the first of a month, whose grid is today's alone.
  if (date > 1 && new Date().getDate() > 1) {
    await expect(
      cell("sin registros, sin dar la medicación", new Date().getDate()),
    ).toBeVisible();
  }
  await close();

  await page.getByTestId(`home-dose-check-${medicineId}-1`).click();
  await page.getByTestId("dose-save").click();
  await expect(entries(page)).toHaveCount(1);
  await open();
  await expect(
    cell("objetivo sin conseguir, con enfermedad, con medicación dada"),
  ).toBeVisible();
  await close();

  await entries(page).click();
  await page.getByTestId("dose-end").click();
  await page.getByTestId("dose-end-confirm").click();
  await expect(page.getByTestId("entry-title")).toHaveCount(0);
  await open();
  // Today's, pending a moment ago, is no longer asked for.
  await expect(page.getByTestId("calendar-mark-medication-none")).toHaveCount(
    0,
  );
  await close();

  await entries(page).click();
  await page.getByTestId("entry-delete").click();
  await page.getByTestId("entry-delete-confirm").click();
  await expect(entries(page)).toHaveCount(0);
  await open();
  await expect(cell(unanswered)).toBeVisible();
});

test("starts at the chosen dose, and says how to give it until it is given", async ({
  page,
}) => {
  const { medicineId } = await seedCourse(["10:00", "16:00"], {
    firstSlot: 2,
    note: "Con la comida",
  });
  await openYesterday(page);

  const row = page.getByTestId(`home-dose-row-${medicineId}-2`);
  await expect(row).toContainText("Con la comida");
  await expect(row).toHaveAccessibleName(/, Con la comida$/);
  // The morning before the first dose was never anybody's to give.
  await expect(page.getByTestId(`home-dose-${medicineId}-1`)).toHaveCount(0);

  await row.click();
  await expect(page.getByTestId("dose-medicine-note")).toHaveText(
    "Con la comida",
  );
  await page.getByTestId("dose-save").click();
  await expect(entries(page)).toHaveCount(1);
  // The course's note is not the dose's.
  await expect(entries(page)).not.toContainText("Con la comida");
});

test("stops asking once the counted doses are given, and again if one goes", async ({
  page,
}) => {
  const before = localDayKey(at(2, 12));
  const { petId, medicineId } = await seedCourse(["10:00", "16:00"], {
    startsOn: before,
    totalDoses: 2,
  });
  await seedE2EEvents(petId, [
    {
      kind: "medication",
      occurredAt: at(2, 10, 5),
      what: "Flora · 1 sobre",
      dose: { medicineId, slot: 1, day: before },
    },
  ]);
  await openYesterday(page);
  await expect(rows(page).first()).toBeVisible();

  // The second of two: the afternoon's goes, and so do today's.
  await page.getByTestId(`home-dose-check-${medicineId}-1`).click();
  await page.getByTestId("dose-save").click();
  await expect(entries(page)).toHaveCount(1);
  await expect(rows(page)).toHaveCount(0);

  await page.getByTestId("home-next-day").click();
  await expect(page.getByTestId("home-title")).toHaveText("Hoy");
  await expect(page.getByTestId("home-empty")).toBeVisible();
  await expect(rows(page)).toHaveCount(0);

  await page.getByTestId("home-prev-day").click();
  await entries(page).click();
  await page.getByTestId("entry-delete").click();
  await page.getByTestId("entry-delete-confirm").click();
  await expect(
    page.getByTestId(`home-dose-check-${medicineId}-2`),
  ).toBeVisible();
  await page.getByTestId("home-next-day").click();
  await expect(
    page.getByTestId(`home-dose-check-${medicineId}-1`),
  ).toBeVisible();
});

/** Yesterday's first and second dose, both given. */
async function seedGiven(slots: number[]) {
  const seeded = await seedCourse(["10:00", "16:00"]);
  const ids = await seedE2EEvents(
    seeded.petId,
    slots.map((slot) => ({
      kind: "medication" as const,
      occurredAt: at(1, slot === 1 ? 10 : 16, 5),
      what: "Flora · 1 sobre",
      dose: { medicineId: seeded.medicineId, slot, day: yesterday() },
    })),
  );
  return { ...seeded, ids };
}

test("ends the course with a given dose, and asks for no later one", async ({
  page,
}) => {
  const { medicineId, ids } = await seedGiven([1]);
  await openYesterday(page);
  await expect(page.getByTestId(`home-dose-${medicineId}-2`)).toBeVisible();

  await page.getByTestId(`home-entry-${ids[0]}`).click();
  // Both above the footer and to the left, away from Guardar.
  await page.setViewportSize({ width: 390, height: 780 });
  const save = (await page.getByTestId("entry-save").boundingBox())!;
  for (const id of ["entry-delete", "dose-end"]) {
    const box = (await page.getByTestId(id).boundingBox())!;
    expect(box.y + box.height).toBeLessThanOrEqual(save.y - 16);
    expect(box.x).toBeLessThan(save.x);
  }

  await page.getByTestId("dose-end").click();
  const dialog = page.getByTestId("dose-end-dialog");
  await expect(dialog).toContainText("¿Terminar Flora con esta toma?");
  await expect(dialog).toContainText("El diario deja de pedir las siguientes.");
  await page.getByTestId("dose-end-confirm").click();

  await expect(page.getByTestId("entry-title")).toHaveCount(0);
  await expect(page.getByText("Medicación terminada")).toBeVisible();
  await expect(rows(page)).toHaveCount(0);
  await expect(entries(page)).toHaveCount(1);
  await page.getByTestId("home-next-day").click();
  await expect(page.getByTestId("home-title")).toHaveText("Hoy");
  await expect(page.getByTestId("home-empty")).toBeVisible();
  await expect(rows(page)).toHaveCount(0);
});

test("offers ending on the last dose given alone, and never over unsaved changes", async ({
  page,
}) => {
  const { ids } = await seedGiven([1, 2]);
  await openYesterday(page);

  await page.getByTestId(`home-entry-${ids[0]}`).click();
  await expect(page.getByTestId("entry-delete")).toBeVisible();
  await expect(page.getByTestId("dose-end")).toHaveCount(0);
  await page.getByTestId("entry-cancel").click();

  await page.getByTestId(`home-entry-${ids[1]}`).click();
  await expect(page.getByTestId("dose-end")).toBeVisible();
  await page.getByTestId("entry-note").fill("Con pan");
  await expect(page.getByTestId("dose-end")).toHaveCount(0);
});

test("deleting a medicine from «Editar» keeps its given dose in the diary", async ({
  page,
}) => {
  const { medicineId, ids } = await seedGiven([1]);
  await page.goto("/health");

  await page.getByTestId(/^health-illness-/).click();
  await page.getByTestId(`medicine-edit-${medicineId}`).click();
  await page.getByTestId("medicine-delete").click();
  const dialog = page.getByTestId("medicine-delete-dialog");
  await expect(dialog).toContainText("¿Borrar Flora?");
  await expect(dialog).toContainText(
    "Las tomas dadas se quedan en el diario. No se puede deshacer.",
  );
  await page.getByTestId("medicine-delete-confirm").click();

  // Back on the illness's reading face.
  await expect(page.getByText("Medicación borrada")).toBeVisible();
  await expect(page.getByTestId("illness-edit")).toBeVisible();
  await expect(page.getByTestId(`illness-medicine-${medicineId}`)).toHaveCount(
    0,
  );

  await openYesterday(page);
  await expect(page.getByTestId(`home-entry-${ids[0]}`)).toContainText(
    "Flora · 1 sobre",
  );
  await expect(rows(page)).toHaveCount(0);
});

test("does not offer ending a course to a sitter", async ({ page }) => {
  const { ids } = await seedGiven([1]);
  // The screen's side alone: the database's refusals are `sharing-policies`'.
  await page.route("**/rest/v1/rpc/pet_role", (route) =>
    route.fulfill({ json: "sitter" }),
  );
  await openYesterday(page);

  const asked = page.waitForResponse("**/rest/v1/rpc/pet_role");
  await page.getByTestId(`home-entry-${ids[0]}`).click();
  await asked;
  await expect(page.getByTestId("entry-delete")).toBeVisible();
  await expect(page.getByTestId("dose-end")).toHaveCount(0);
});
