/**
 * Las comidas por tomas: la pauta en el perfil y sus checks en el diario.
 *
 * Todo lo de aquí necesita `0016_meal_plans.sql`; sin ella el fichero se
 * salta entero, con el motivo. La pauta se siembra por la misma RPC que usa
 * el perfil y empieza hoy, así que **«ayer» es siempre un día sin pauta** —
 * que es justo lo que varias pruebas necesitan para comparar.
 *
 * Las horas de las tomas sembradas no son las de Loki a propósito: una toma
 * a las 00:00 lleva más de una hora pasada a cualquier hora del día menos la
 * primera, y una a las 23:59 no lo está nunca, así que lo que dice cada fila
 * no depende de cuándo corra la suite.
 */
import { expect, test, type Page } from "@playwright/test";
import {
  e2eOwner,
  localDayKey,
  resetE2EPets,
  seedE2EEvents,
  seedE2EMealPlan,
  seedE2EPet,
  seedSession,
} from "./auth";
import { mealsReady } from "./sharing";

const RATION = "200 g FfJ + 70 g SP salmón";
/** As the row shows it: one food a line, which a text match reads as a space. */
const RATION_SHOWN = "200 g FfJ 70 g SP salmón";
const EARLY_AND_LATE = [
  { name: "Desayuno", at: "00:00" },
  { name: "Cena", at: "23:59" },
];

let meals = { ready: false, why: "probe did not run" };

test.beforeAll(async () => {
  meals = await mealsReady();
});

test.beforeEach(async () => {
  test.skip(!meals.ready, meals.why);
  await resetE2EPets();
});

test.afterAll(async () => {
  await resetE2EPets();
});

const check = (page: Page, slot: number) =>
  page.getByTestId(`home-toma-check-${slot}`);

/** Cuántas marcas tiene hoy la ficha, leído de la tabla y no de la pantalla. */
async function marksToday(petId: string) {
  const { client } = await e2eOwner();
  const { data, error } = await client
    .from("pet_meal_marks")
    .select("slot, status, note, slot_name, ration")
    .eq("pet_id", petId)
    .eq("day", localDayKey())
    .order("slot");
  if (error) throw new Error(error.message);
  return data;
}

test("defines the plan on the profile, corrects it and takes it away", async ({
  page,
}) => {
  await seedE2EPet({ name: "Loki" });
  await seedSession(page);
  await page.goto("/profile");

  await expect(page.getByTestId("profile-meals-none")).toHaveText("Sin dieta");
  await page.getByTestId("profile-edit-meals").click();

  // Nothing to save until something is typed, and the grams are asked for.
  await expect(page.getByTestId("meal-plan-save")).toBeDisabled();
  await page.getByTestId("meal-kind-mixed").click();
  await page.getByTestId("meal-plan-save").click();
  await expect(page.getByTestId("meal-kibble-grams-error")).toHaveText(
    "¿Cuántos gramos al día?",
  );

  await page.getByTestId("meal-kibble-name").fill("SP salmón");
  await page.getByTestId("meal-kibble-grams").fill("140");
  await page.getByTestId("meal-fresh-name").fill("FfJ");
  await page.getByTestId("meal-fresh-grams").fill("400");
  // Typed out of order on purpose: the plan sorts its meals by hour.
  await page.getByTestId("meal-slot-1-name").fill("Cena");
  await page.getByTestId("meal-slot-1-at").fill("22:00");
  await page.getByTestId("meal-slot-2-name").fill("Desayuno");
  await page.getByTestId("meal-slot-2-at").fill("10:00");
  await page.getByTestId("meal-plan-save").click();

  await expect(page.getByTestId("profile-meals-kind")).toHaveText("Mezcla");
  await expect(page.getByTestId("profile-meals-kibble")).toHaveText(
    "140 g al día · SP salmón",
  );
  await expect(page.getByTestId("profile-meals-fresh")).toHaveText(
    "400 g al día · FfJ",
  );
  await expect(page.getByTestId("profile-meals-slots")).toHaveText(
    "Desayuno · 10:00 Cena · 22:00",
  );

  // Saving again the same day corrects the plan: three meals, not a second plan.
  await page.getByTestId("profile-edit-meals").click();
  await page.getByTestId("meal-count-3").click();
  await expect(page.getByTestId("meal-slot-3-name")).toHaveValue("Comida");
  await page.getByTestId("meal-plan-save").click();
  await expect(page.getByTestId("profile-meals-slots")).toHaveText(
    "Desayuno · 10:00 Comida · 14:00 Cena · 22:00",
  );

  await page.getByTestId("profile-edit-meals").click();
  await page.getByTestId("meal-plan-clear").click();
  await page.getByTestId("meal-plan-clear-confirm").click();
  await expect(page.getByTestId("profile-meals-none")).toHaveText("Sin dieta");
});

test("shows the plan's meals on an empty day and nothing on a day before it", async ({
  page,
}) => {
  test.skip(new Date().getHours() < 1, "the 00:00 meal is not overdue yet");

  const petId = await seedE2EPet({ name: "Loki" });
  await seedE2EMealPlan(petId, EARLY_AND_LATE);
  await seedSession(page);
  await page.goto("/");

  // A day with a plan is not an empty day: it has a check per meal.
  await expect(page.getByTestId("home-log")).toBeVisible();
  await expect(page.getByTestId("home-empty")).toHaveCount(0);
  await expect(check(page, 1)).toHaveAttribute("aria-checked", "false");

  // More than an hour past its own, a meal nobody answered for says so beside
  // its name, and its circle asks; one whose hour has not come is only named.
  // Under both, what goes in the bowl, with no state in its line.
  await expect(page.getByTestId("home-toma-title-1")).toHaveText(
    "Desayuno (sin confirmar)",
  );
  await expect(check(page, 1)).toHaveAccessibleName("Desayuno, Sin confirmar");
  await expect(page.getByTestId("home-toma-title-2")).toHaveText("Cena");
  await expect(check(page, 2)).toHaveAccessibleName("Cena, Sin marcar");
  await expect(page.getByTestId("home-toma-says-1")).toHaveText(RATION_SHOWN);
  await expect(page.getByTestId("home-toma-says-2")).toHaveText(RATION_SHOWN);

  // The plan started today, so yesterday expects nothing — and today's meals
  // do not ride along under yesterday's header.
  await page.getByTestId("home-prev-day").click();
  await expect(page.getByTestId("home-empty")).toContainText(
    "Ese día no se apuntó nada",
  );
  await expect(page.getByTestId("home-toma-1")).toHaveCount(0);
});

test("confirms a meal with one tap and takes it back with another", async ({
  page,
}) => {
  const petId = await seedE2EPet({ name: "Loki" });
  await seedE2EMealPlan(petId, EARLY_AND_LATE);
  await seedSession(page);
  await page.goto("/");

  await check(page, 1).click();
  await expect(check(page, 1)).toHaveAttribute("aria-checked", "true");
  // A confirmed meal needs no words: the ration, and no «Ha comido».
  await expect(page.getByTestId("home-toma-says-1")).toHaveText(RATION_SHOWN);
  await expect
    .poll(() => marksToday(petId))
    .toEqual([
      {
        slot: 1,
        status: "eaten",
        note: null,
        slot_name: "Desayuno",
        ration: RATION,
      },
    ]);

  // It is in the table and not only on this screen.
  await page.reload();
  await expect(check(page, 1)).toHaveAttribute("aria-checked", "true");
  await expect(check(page, 2)).toHaveAttribute("aria-checked", "false");

  await check(page, 1).click();
  await expect(check(page, 1)).toHaveAttribute("aria-checked", "false");
  await expect.poll(() => marksToday(petId)).toEqual([]);

  // And straight after one another, with no reload in between: the circle
  // answers for itself and never opens the sheet over a bare «sí».
  await check(page, 2).click();
  await expect(check(page, 2)).toHaveAttribute("aria-checked", "true");
  // The circle is drawn ticked before the server answers, and does not take
  // a second press until it has.
  await expect(check(page, 2)).not.toHaveAttribute("aria-busy", "true");
  await check(page, 2).click();
  await expect.poll(() => marksToday(petId)).toEqual([]);
  await expect(page.getByTestId("toma-sheet")).toHaveCount(0);
});

test("puts each meal among the day's entries by its hour", async ({ page }) => {
  const now = new Date();
  test.skip(
    now.getHours() < 1 || (now.getHours() === 23 && now.getMinutes() >= 59),
    "needs a moment strictly between the two meals",
  );

  const petId = await seedE2EPet({ name: "Loki" });
  await seedE2EMealPlan(petId, EARLY_AND_LATE);
  const [walkId] = await seedE2EEvents(petId, [
    { kind: "walk", occurredAt: now, durationMinutes: 30 },
  ]);
  await seedSession(page);
  await page.goto("/");

  await expect(page.getByTestId("home-toma-1")).toBeVisible();
  const order = await page
    .getByTestId("home-log")
    .locator(
      '[data-testid="home-toma-1"], [data-testid="home-toma-2"], [data-testid^="home-entry-"]:not([data-testid^="home-entry-pending"])',
    )
    .evaluateAll((rows) => rows.map((row) => row.getAttribute("data-testid")));
  expect(order).toEqual(["home-toma-1", `home-entry-${walkId}`, "home-toma-2"]);
});

test("asks why before saving «no ha comido», and says it on the row", async ({
  page,
}) => {
  const petId = await seedE2EPet({ name: "Loki" });
  await seedE2EMealPlan(petId, EARLY_AND_LATE);
  await seedSession(page);
  await page.goto("/");

  await page.getByTestId("home-toma-row-2").click();
  await expect(page.getByTestId("toma-title")).toHaveText("Cena");
  // Opened from a meal nobody answered for, it proposes nothing.
  for (const status of ["eaten", "partial", "skipped"]) {
    await expect(page.getByTestId(`toma-status-${status}`)).toHaveAttribute(
      "aria-checked",
      "false",
    );
  }
  await expect(page.getByTestId("toma-save")).toBeDisabled();

  await page.getByTestId("toma-status-skipped").click();
  await page.getByTestId("toma-save").click();
  await expect(page.getByTestId("toma-note-error")).toHaveText(
    "Cuenta qué ha pasado",
  );
  await expect(page.getByTestId("toma-sheet")).toBeVisible();

  await page.getByTestId("toma-note").fill("Ha vomitado después del paseo");
  await page.getByTestId("toma-save").click();

  await expect(page.getByTestId("toma-sheet")).toBeHidden();
  await expect(page.getByTestId("home-toma-title-2")).toHaveText(
    "Cena (no ha comido)",
  );
  // The note stands where the ration was.
  await expect(page.getByTestId("home-toma-says-2")).toHaveCount(0);
  await expect(page.getByTestId("home-toma-row-2")).toContainText(
    "Ha vomitado después del paseo",
  );
  await expect(check(page, 2)).toHaveAttribute("aria-checked", "true");

  // A mark with a note is not thrown away by a tap on the circle: it opens
  // the sheet on what was said.
  await check(page, 2).click();
  await expect(page.getByTestId("toma-status-skipped")).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await expect(page.getByTestId("toma-note")).toHaveValue(
    "Ha vomitado después del paseo",
  );

  // Releasing the chosen answer and saving is how the mark is taken away.
  await page.getByTestId("toma-status-skipped").click();
  await page.getByTestId("toma-save").click();
  await expect(page.getByTestId("toma-sheet")).toBeHidden();
  await expect(check(page, 2)).toHaveAttribute("aria-checked", "false");
  await expect.poll(() => marksToday(petId)).toEqual([]);
});

test("says «ha comido poco» with the ration, or with the note in its place", async ({
  page,
}) => {
  const petId = await seedE2EPet({ name: "Loki" });
  await seedE2EMealPlan(petId, EARLY_AND_LATE);
  await seedSession(page);
  await page.goto("/");

  await page.getByTestId("home-toma-row-2").click();
  await page.getByTestId("toma-status-partial").click();
  await page.getByTestId("toma-save").click();
  await expect(page.getByTestId("home-toma-title-2")).toHaveText(
    "Cena (ha comido poco)",
  );
  await expect(page.getByTestId("home-toma-says-2")).toHaveText(RATION_SHOWN);

  await page.getByTestId("home-toma-row-2").click();
  await page.getByTestId("toma-note").fill("Dos bocados");
  await page.getByTestId("toma-save").click();
  await expect(page.getByTestId("home-toma-title-2")).toHaveText(
    "Cena (ha comido poco)",
  );
  await expect(page.getByTestId("home-toma-says-2")).toHaveCount(0);
  await expect(page.getByTestId("home-toma-row-2")).toContainText(
    "Dos bocados",
  );
});

test("keeps one mark when two phones confirm the same meal", async ({
  page,
  browser,
}) => {
  const petId = await seedE2EPet({ name: "Loki" });
  await seedE2EMealPlan(petId, EARLY_AND_LATE);
  await seedSession(page);
  await page.goto("/");
  await expect(check(page, 1)).toHaveAttribute("aria-checked", "false");

  // The second phone, with the same day already on screen.
  const context = await browser.newContext();
  const other = await context.newPage();
  await seedSession(other);
  await other.goto("/");
  await expect(check(other, 1)).toHaveAttribute("aria-checked", "false");

  await check(page, 1).click();
  await expect.poll(async () => (await marksToday(petId)).length).toBe(1);

  // Its screen is stale: it still shows the meal unanswered. The tap loses to
  // the first one, says nothing about it and catches up.
  await check(other, 1).click();
  await expect(check(other, 1)).toHaveAttribute("aria-checked", "true");
  await expect(other.getByTestId("toast-error")).toHaveCount(0);
  expect(await marksToday(petId)).toHaveLength(1);

  await context.close();
});

test("keeps what was typed when another phone answered first", async ({
  page,
  browser,
}) => {
  const petId = await seedE2EPet({ name: "Loki" });
  await seedE2EMealPlan(petId, EARLY_AND_LATE);
  await seedSession(page);
  await page.goto("/");

  await page.getByTestId("home-toma-row-1").click();
  await page.getByTestId("toma-status-partial").click();
  await page.getByTestId("toma-note").fill("Solo el pienso");

  const context = await browser.newContext();
  const other = await context.newPage();
  await seedSession(other);
  await other.goto("/");
  await check(other, 1).click();
  await expect.poll(async () => (await marksToday(petId)).length).toBe(1);
  await context.close();

  await page.getByTestId("toma-save").click();
  // The sheet stays, says what was already there, and keeps the note.
  await expect(page.getByTestId("toma-conflict")).toContainText(
    "Ya estaba marcada: Ha comido",
  );
  await expect(page.getByTestId("toma-note")).toHaveValue("Solo el pienso");

  // Saving now corrects that mark instead of losing this one.
  await page.getByTestId("toma-save").click();
  await expect(page.getByTestId("toma-sheet")).toBeHidden();
  await expect
    .poll(() => marksToday(petId))
    .toEqual([
      {
        slot: 1,
        status: "partial",
        note: "Solo el pienso",
        slot_name: "Desayuno",
        ration: RATION,
      },
    ]);
});

test("opens the log's box with the birthday, with a plan and without one", async ({
  page,
}) => {
  const born = new Date();
  born.setFullYear(born.getFullYear() - 3);

  const petId = await seedE2EPet({
    name: "Loki",
    birth_date: localDayKey(born),
  });
  await seedSession(page);
  await page.goto("/");

  // Without a plan it is the empty state's own line, as before.
  const empty = page.getByTestId("home-empty");
  await expect(empty.getByTestId("home-birthday")).toHaveText(
    "Loki cumple 3 años",
  );

  // With one, the empty state never shows — and the day keeps its line.
  await seedE2EMealPlan(petId, EARLY_AND_LATE);
  await page.reload();
  const log = page.getByTestId("home-log");
  await expect(log.getByTestId("home-toma-1")).toBeVisible();
  await expect(log.getByTestId("home-birthday")).toHaveText(
    "Loki cumple 3 años",
  );
});

test("on a mixed diet, says which of the two foods it ate", async ({
  page,
}) => {
  const petId = await seedE2EPet({ name: "Loki" });
  await seedE2EMealPlan(petId, EARLY_AND_LATE);
  await seedSession(page);
  await page.goto("/");

  await page.getByTestId("home-toma-row-1").click();
  // Nothing to ask until something was eaten.
  await expect(page.getByTestId("toma-status-eaten")).toBeVisible();
  await expect(page.getByTestId("toma-bowl-mixed")).toHaveCount(0);
  await page.getByTestId("toma-status-eaten").click();
  await expect(page.getByTestId("toma-bowl-mixed")).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await page.getByTestId("toma-status-skipped").click();
  await expect(page.getByTestId("toma-bowl-mixed")).toHaveCount(0);
  await page.getByTestId("toma-status-eaten").click();
  await expect(page.getByTestId("toma-grams")).toHaveCount(0);
  await page.getByTestId("toma-bowl-kibble").click();
  // Twice the usual 70, to make up for the food that is missing.
  await expect(page.getByTestId("toma-grams")).toHaveValue("140");
  await page.getByTestId("toma-save").click();

  await expect(page.getByTestId("toma-sheet")).toBeHidden();
  await expect(page.getByTestId("home-toma-title-1")).toHaveText(
    "Desayuno (solo pienso)",
  );
  await expect(page.getByTestId("home-toma-says-1")).toHaveText(
    "140 g SP salmón",
  );
  expect(await marksToday(petId)).toMatchObject([
    { slot: 1, status: "eaten", ration: "Solo pienso: 140 g SP salmón" },
  ]);

  // The circle does not throw that away: it opens the sheet, as said.
  await check(page, 1).click();
  await expect(page.getByTestId("toma-bowl-kibble")).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await expect(page.getByTestId("toma-save")).toBeDisabled();

  // The day it left the other food in the bowl, it ate the usual 70.
  await page.getByTestId("toma-grams").fill("");
  await page.getByTestId("toma-save").click();
  await expect(page.getByTestId("toma-grams-error")).toHaveText(
    "¿Cuántos gramos?",
  );
  await page.getByTestId("toma-grams").fill("70");
  await page.getByTestId("toma-save").click();
  await expect(page.getByTestId("toma-sheet")).toBeHidden();
  await expect(page.getByTestId("home-toma-says-1")).toHaveText(
    "70 g SP salmón",
  );

  await check(page, 1).click();
  await expect(page.getByTestId("toma-grams")).toHaveValue("70");
  await page.getByTestId("toma-bowl-mixed").click();
  await page.getByTestId("toma-save").click();

  await expect(page.getByTestId("toma-sheet")).toBeHidden();
  await expect(page.getByTestId("home-toma-title-1")).toHaveText("Desayuno");
  await expect(page.getByTestId("home-toma-says-1")).toHaveText(RATION_SHOWN);
});
