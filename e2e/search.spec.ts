/**
 * El buscador del diario: encontrar un día por lo que se escribió en él.
 *
 * **Las entradas se siembran en días pasados**, a las diez de la mañana, que
 * ya han pasado sea cual sea la hora de la suite (la regla está arriba de
 * `home-helpers.ts`). La única que se escribe hoy, por la hoja, no lleva hora
 * tecleada: toma la de ahora.
 *
 * **Cada prueba abre su propia página**, así que la caché de sesión del
 * buscador empieza vacía en todas: lo que se prueba de ella (que una
 * escritura la descarta, que la búsqueda se restaura) pasa dentro de una.
 */

import { expect, test, type Page } from "@playwright/test";
import { formatDayDate, toISO } from "../lib/dates";
import {
  e2eOwner,
  eventsTableExists,
  resetE2EPets,
  seedE2EEvents,
  seedE2EIllnesses,
  seedE2EMealPlan,
  seedE2EPet,
  seedSession,
} from "./auth";
import { add, refuseReads } from "./home-helpers";
import {
  grantPetAccess,
  guestConfigured,
  guestSkipReason,
  mealsReady,
  nameAccount,
  sharingReady,
  signInGuest,
  walkAuthorNamesReady,
} from "./sharing";

let ready = false;
let petId = "";
const restore: (() => Promise<unknown>)[] = [];

test.beforeAll(async () => {
  ready = await eventsTableExists();
});

test.beforeEach(async () => {
  test.skip(!ready, "needs 0006_events_weights_treatments.sql");
  await resetE2EPets();
  petId = await seedE2EPet();
});

test.afterEach(async () => {
  while (restore.length) await restore.pop()?.();
});

test.afterAll(async () => {
  await resetE2EPets();
});

/** Hace `days` días, a las diez de la mañana. */
function daysAgo(days: number, hours = 10): Date {
  const at = new Date();
  at.setDate(at.getDate() - days);
  at.setHours(hours, 0, 0, 0);
  return at;
}

/** El diario, y el buscador por su puerta: la fila de la hoja del calendario. */
async function openSearch(page: Page) {
  await page.getByTestId("home-day").click();
  await expect(page.getByTestId("home-calendar")).toBeVisible();
  await page.getByTestId("calendar-search").click();
  await expect(page.getByTestId("search-field")).toBeVisible();
}

async function openDiary(page: Page) {
  await seedSession(page);
  await page.goto("/");
  await expect(page.getByTestId("home-day")).toBeVisible();
}

/** El diario enseña el día de `at`: su fecha, que no lleva año. */
async function expectDiaryOn(page: Page, at: Date) {
  await expect(page.getByTestId("search-field")).toBeHidden();
  await expect(page.getByTestId("home-date")).toHaveText(formatDayDate(at));
}

test("finds an entry without its accents and opens its day", async ({
  page,
}) => {
  const on = daysAgo(9);
  const [id] = await seedE2EEvents(petId, [
    {
      kind: "walk",
      occurredAt: on,
      durationMinutes: 95,
      note: "Hasta la ermita de Santa Águeda con Txiki",
    },
    {
      kind: "walk",
      occurredAt: daysAgo(3),
      durationMinutes: 20,
      note: "Vuelta a la manzana",
    },
  ]);

  await openDiary(page);
  await openSearch(page);
  await expect(page.getByTestId("search-hint")).toBeVisible();

  await page.getByTestId("search-field").fill("AGUEDA");
  const row = page.getByTestId(`search-row-event:${id}`);
  await expect(row).toContainText("Santa Águeda");
  await expect(page.getByTestId("search-list")).not.toContainText("manzana");
  await expect(page.getByTestId(`search-year-${on.getFullYear()}`)).toHaveText(
    `${on.getFullYear()} · 1`,
  );

  await row.click();
  await expectDiaryOn(page, on);
  await expect(page.getByTestId("home-log")).toContainText("Santa Águeda");
});

test("lists a whole kind with no text", async ({ page }) => {
  const walks = [daysAgo(2, 9), daysAgo(2, 18), daysAgo(6)];
  const ids = await seedE2EEvents(petId, [
    ...walks.map((occurredAt) => ({
      kind: "walk" as const,
      occurredAt,
      durationMinutes: 40,
    })),
    { kind: "meal", occurredAt: daysAgo(2, 12), what: "Pienso de salmón" },
  ]);

  await openDiary(page);
  await openSearch(page);
  await page.getByTestId("search-kind-walk").click();

  const rows = page.getByTestId(/^search-row-/);
  await expect(rows).toHaveCount(3);
  for (const id of ids.slice(0, 3)) {
    await expect(page.getByTestId(`search-row-event:${id}`)).toBeVisible();
  }
  await expect(page.getByTestId("search-list")).not.toContainText("salmón");
  // A year's header counts its own rows, wherever the three days fell.
  const year = walks[0].getFullYear();
  const inYear = walks.filter((at) => at.getFullYear() === year).length;
  await expect(page.getByTestId(`search-year-${year}`)).toHaveText(
    `${year} · ${inYear}`,
  );

  // A chip with nothing of its kind says so, and «Todos» with nothing typed
  // lists nothing: it is the hint again, not the whole diary.
  await page.getByTestId("search-kind-incident").click();
  await expect(page.getByTestId("search-empty")).toHaveText(
    "Todavía no hay ninguna incidencia.",
  );
  await page.getByTestId("search-kind-all").click();
  await expect(page.getByTestId("search-hint")).toBeVisible();
  await expect(page.getByTestId("search-list")).toHaveCount(0);
});

/**
 * **`?day=` only moves the diary when it changes**, so it is cleared once
 * applied. Without that, the second search would hand the diary the same
 * value it still held and the diary would stay on the day it was moved to.
 */
test("opens the same day twice from two searches", async ({ page }) => {
  const on = daysAgo(5);
  const [walk, meal] = await seedE2EEvents(petId, [
    {
      kind: "walk",
      occurredAt: on,
      durationMinutes: 150,
      note: "Subida al Gorbea",
    },
    { kind: "meal", occurredAt: daysAgo(5, 13), what: "Pienso de salmón" },
  ]);

  await openDiary(page);
  await openSearch(page);
  await page.getByTestId("search-field").fill("gorbea");
  await page.getByTestId(`search-row-event:${walk}`).click();
  await expectDiaryOn(page, on);

  await page.getByTestId("home-next-day").click();
  await expect(page.getByTestId("home-date")).toHaveText(
    formatDayDate(daysAgo(4)),
  );

  await openSearch(page);
  await page.getByTestId("search-field").fill("salmon");
  await page.getByTestId(`search-row-event:${meal}`).click();
  await expectDiaryOn(page, on);
  await expect(page.getByTestId("home-log")).toContainText("salmón");
});

/**
 * **The read is kept for the session, and a write from this phone forgets
 * it.** The search is opened first so that there is a read to keep; without
 * the forgetting, the entry written next would not be found until a refresh.
 */
test("finds an entry written a moment ago", async ({ page }) => {
  await seedE2EEvents(petId, [
    {
      kind: "walk",
      occurredAt: daysAgo(3),
      durationMinutes: 45,
      note: "Por el río",
    },
  ]);

  await openDiary(page);
  await openSearch(page);
  await page.getByTestId("search-kind-walk").click();
  await expect(page.getByTestId("search-list")).toContainText("Por el río");
  await page.getByTestId("search-back").click();

  await add(page, "incident");
  await page.getByTestId("entry-note").fill("Mordisqueó la zapatilla");
  await page.getByTestId("entry-save").click();
  await expect(page.getByTestId("home-log")).toContainText("zapatilla");

  await openSearch(page);
  await page.getByTestId("search-kind-all").click();
  await page.getByTestId("search-field").fill("zapatilla");
  await expect(page.getByTestId("search-list")).toContainText(
    "Mordisqueó la zapatilla",
  );
});

/**
 * The names go back in `afterEach`, as in `home-author.spec.ts`: one left
 * behind would turn the other specs' «Paseo» into «Paseo con…».
 */
test("finds the walks of whoever took him out", async ({ page }) => {
  test.skip(!guestConfigured(), guestSkipReason());
  const sharing = await sharingReady();
  test.skip(!sharing.ready, sharing.why);
  const names = await walkAuthorNamesReady();
  test.skip(!names.ready, names.why);

  const owner = await e2eOwner();
  const guest = await signInGuest();
  for (const [who, name] of [
    [owner, "Mikel Prueba"],
    [guest, "Ane Prueba"],
  ] as const) {
    const before = await nameAccount(who.client, who.userId, name);
    restore.push(() => nameAccount(who.client, who.userId, before));
  }
  expect(
    (
      await grantPetAccess(owner.client, {
        petId,
        userId: guest.userId,
        role: "tutor",
      })
    ).error,
  ).toBeNull();

  const on = daysAgo(4);
  await seedE2EEvents(petId, [
    { kind: "walk", occurredAt: daysAgo(3), durationMinutes: 40 },
    { kind: "meal", occurredAt: daysAgo(2) },
  ]);
  const written = await guest.client.from("pet_events").insert({
    pet_id: petId,
    kind: "walk",
    occurred_at: on.toISOString(),
    duration_minutes: 35,
  });
  expect(written.error).toBeNull();

  await openDiary(page);
  await openSearch(page);
  const rows = page.getByTestId(/^search-row-/);
  await page.getByTestId("search-field").fill("mikel");
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText("Paseo con Mikel");

  await page.getByTestId("search-field").fill("ane");
  await expect(rows).toHaveCount(1);
  // The title already says «Paseo», so its kind is not said again.
  await expect(rows).toHaveAccessibleName(/^Paseo con Ane, el /);
  await rows.click();
  await expectDiaryOn(page, on);
});

/**
 * **Marked from this phone, after a search that read the diary**: the mark is
 * a write like any other, so without the forgetting it would not be found.
 * The dinner nobody answered for is the other half: it claims nothing in the
 * diary, and here it is not a result.
 */
test("finds an answered meal", async ({ page }) => {
  const meals = await mealsReady();
  test.skip(!meals.ready, meals.why);
  await seedE2EMealPlan(petId);

  await openDiary(page);
  await openSearch(page);
  await page.getByTestId("search-kind-meal").click();
  await expect(page.getByTestId("search-empty")).toHaveText(
    "Todavía no hay ninguna comida.",
  );
  await page.getByTestId("search-back").click();

  const breakfast = page.getByTestId("home-toma-check-1");
  await breakfast.click();
  await expect(breakfast).toHaveAttribute("aria-checked", "true");
  // Drawn ticked before the server answers; the search needs it written.
  await expect(breakfast).not.toHaveAttribute("aria-busy", "true");

  await openSearch(page);
  const rows = page.getByTestId(/^search-row-/);
  await expect(rows).toHaveCount(1);
  await page.getByTestId("search-kind-all").click();
  await page.getByTestId("search-field").fill("ffj salmon");
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText("200 g FfJ + 70 g SP salmón");
  await expect(rows).toHaveAccessibleName(/^Desayuno, Comida, el /);

  await page.getByTestId("search-field").fill("cena");
  await expect(page.getByTestId("search-empty")).toHaveText(
    "No hay resultados para «cena».",
  );

  await page.getByTestId("search-field").fill("ffj");
  await rows.click();
  await expectDiaryOn(page, new Date());
});

/**
 * **«No hay resultados…» is a statement about the diary**, and a failed read cannot
 * make it. Refused with a 500 rather than aborted, for the reason
 * `refuseReads` gives: an aborted read goes through the client's retries
 * first, seconds a side, for a branch that ends the same way. The sentence is
 * asserted, not just its presence: it names the read that failed.
 */
test("says it could not read the diary instead of finding nothing", async ({
  page,
}) => {
  const [id] = await seedE2EEvents(petId, [
    {
      kind: "walk",
      occurredAt: daysAgo(4),
      durationMinutes: 150,
      note: "Subida al Gorbea",
    },
  ]);
  const events = "**/rest/v1/pet_events*";
  await refuseReads(page, events);

  await seedSession(page);
  await page.goto("/search");
  await page.getByTestId("search-field").fill("gorbea");

  await expect(page.getByTestId("search-error-note")).toContainText(
    "al leer el diario",
  );
  await expect(page.getByTestId("search-empty")).toHaveCount(0);

  await page.unroute(events);
  await page.getByTestId("search-retry").click();
  await expect(page.getByTestId(`search-row-event:${id}`)).toBeVisible();
});

test("finds an illness and opens the day it started", async ({ page }) => {
  const on = daysAgo(8);
  const [id] = await seedE2EIllnesses(petId, [
    {
      startedOn: toISO({
        year: on.getFullYear(),
        month: on.getMonth() + 1,
        day: on.getDate(),
      }),
      title: "Diarrea",
      description: "El veterinario dice que son **giardias**",
    },
  ]);

  await openDiary(page);
  await openSearch(page);
  await page.getByTestId("search-kind-illness").click();
  const row = page.getByTestId(`search-row-illness:${id}`);
  await expect(row).toHaveAccessibleName(/^Diarrea, Enfermedad, el /);

  await page.getByTestId("search-field").fill("giardias");
  await expect(row).toContainText("son giardias");

  await row.click();
  await expectDiaryOn(page, on);
  await expect(page.getByTestId(`home-illness-${id}`)).toContainText("Diarrea");
});

/**
 * The ficha is the guest's and this worker's account is its relative: the
 * database shows a relative no treatments and no illnesses, so either chip
 * would say «no hay» where the truth is «no se te enseñan».
 */
test("offers no treatment chip to a relative", async ({ page }) => {
  test.skip(!guestConfigured(), guestSkipReason());
  const sharing = await sharingReady();
  test.skip(!sharing.ready, sharing.why);

  const owner = await e2eOwner();
  const guest = await signInGuest();
  await resetE2EPets();
  const created = await guest.client.rpc("create_pet_with_owner", {
    pet: {
      name: "Kira",
      sex: "female",
      breed_primary: "Beagle",
      breed_secondary: null,
      is_mixed: false,
      birth_date: "2024-03-01",
      birth_date_approximate: false,
      spayed_neutered: true,
      activity_level: "moderate",
    },
  });
  expect(created.error).toBeNull();
  const kira = (created.data as { id: string }).id;
  restore.push(async () => guest.client.from("pets").delete().eq("id", kira));
  expect(
    (
      await grantPetAccess(guest.client, {
        petId: kira,
        userId: owner.userId,
        role: "relative",
      })
    ).error,
  ).toBeNull();

  await openDiary(page);
  await openSearch(page);
  await page.getByTestId("search-kind-walk").click();
  await expect(page.getByTestId("search-empty")).toHaveText(
    "Todavía no hay ningún paseo.",
  );
  await expect(page.getByTestId("search-kind-incident")).toBeVisible();
  await expect(page.getByTestId("search-kind-treatment")).toHaveCount(0);
  await expect(page.getByTestId("search-kind-illness")).toHaveCount(0);
});

/**
 * **The search is over what was downloaded**, so what another phone writes
 * is not found until the tutor pulls the list down — and «No hay resultados…» is the
 * moment they would. The gesture itself cannot be driven here:
 * react-native-web's `RefreshControl` drops `onRefresh` and draws a bare
 * `View` (see `e2e/AGENTS.md`). What can be pinned is that the control is
 * mounted on the empty result, as `offers the pull-to-refresh on the diary
 * and nowhere else` does for the diary; that a pull reads again is for the
 * device.
 */
test("refreshes from an empty result", async ({ page }) => {
  await openDiary(page);
  await openSearch(page);
  await page.getByTestId("search-field").fill("gorbea");
  await expect(page.getByTestId("search-empty")).toHaveText(
    "No hay resultados para «gorbea».",
  );

  // Written on the other phone after this one read the diary.
  await seedE2EEvents(petId, [
    {
      kind: "walk",
      occurredAt: daysAgo(4),
      durationMinutes: 150,
      note: "Subida al Gorbea",
    },
  ]);
  await page.getByTestId("search-kind-walk").click();
  await expect(page.getByTestId("search-empty")).toHaveText(
    "No hay resultados para «gorbea» en los paseos.",
  );

  await expect(page.getByTestId("search-list")).toBeAttached();
  await expect(page.getByTestId("search-refresh")).toBeAttached();
});

test("clears the search with one tap", async ({ page }) => {
  const [id] = await seedE2EEvents(petId, [
    {
      kind: "walk",
      occurredAt: daysAgo(4),
      durationMinutes: 150,
      note: "Subida al Gorbea",
    },
  ]);

  await openDiary(page);
  await openSearch(page);
  const field = page.getByTestId("search-field");
  const clear = page.getByTestId("search-clear");
  await expect(clear).toHaveCount(0);

  await field.fill("gorbea");
  await clear.click();
  await expect(field).toHaveValue("");
  await expect(field).toBeFocused();
  await expect(clear).toHaveCount(0);
  await expect(page.getByTestId("search-hint")).toBeVisible();

  // With a chip chosen, clearing leaves the chip's own list.
  await page.getByTestId("search-kind-walk").click();
  await field.fill("zapatilla");
  await expect(page.getByTestId("search-empty")).toBeVisible();
  await clear.click();
  await expect(page.getByTestId(`search-row-event:${id}`)).toBeVisible();
  await expect(page.getByTestId("search-kind-walk")).toHaveAttribute(
    "aria-checked",
    "true",
  );
});

/** A search counts when it opens a result, so the first visit offers nothing. */
test("offers what was searched before, and a tap writes it", async ({
  page,
}) => {
  const [id] = await seedE2EEvents(petId, [
    {
      kind: "walk",
      occurredAt: daysAgo(4),
      durationMinutes: 150,
      note: "Subida al Gorbea",
    },
  ]);

  await openDiary(page);
  await openSearch(page);
  await expect(page.getByTestId("search-suggestions-title")).toHaveCount(0);
  await page.getByTestId("search-field").fill("gorbea");
  await page.getByTestId(`search-row-event:${id}`).click();
  await expect(page.getByTestId("search-field")).toBeHidden();

  await openSearch(page);
  await page.getByTestId("search-clear").click();
  await expect(page.getByTestId("search-suggestions-title")).toHaveText(
    "Lo que más buscas",
  );
  // While typing they sit over the results, with no title.
  await page.getByTestId("search-field").fill("gor");
  await expect(page.getByTestId("search-suggestion-0")).toHaveText("gorbea");
  await expect(page.getByTestId("search-suggestions-title")).toHaveCount(0);

  await page.getByTestId("search-suggestion-0").click();
  await expect(page.getByTestId("search-field")).toHaveValue("gorbea");
  await expect(page.getByTestId("search-suggestion-0")).toHaveCount(0);
  await expect(page.getByTestId(`search-row-event:${id}`)).toBeVisible();
});

test("restores the last search on reopening", async ({ page }) => {
  const [id] = await seedE2EEvents(petId, [
    {
      kind: "walk",
      occurredAt: daysAgo(4),
      durationMinutes: 150,
      note: "Subida al Gorbea",
    },
  ]);

  await openDiary(page);
  await openSearch(page);
  await page.getByTestId("search-kind-walk").click();
  await page.getByTestId("search-field").fill("gorb");
  await expect(page.getByTestId(`search-row-event:${id}`)).toBeVisible();
  await page.getByTestId("search-back").click();
  await expect(page.getByTestId("search-field")).toBeHidden();

  await openSearch(page);
  await expect(page.getByTestId("search-field")).toHaveValue("gorb");
  await expect(page.getByTestId("search-kind-walk")).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await expect(page.getByTestId(`search-row-event:${id}`)).toBeVisible();
});
