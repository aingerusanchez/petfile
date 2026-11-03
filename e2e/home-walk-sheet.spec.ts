/**
 * La hoja del paseo: horas, reloj y edición.
 *
 * Una de las nueve piezas en que se partió `home.spec.ts`, que con sus 128
 * pruebas era el suelo de la suite entera: un fichero no se reparte entre
 * workers. Lo que comparten vive en `home-helpers.ts`, incluida la nota
 * sobre por qué ninguna de estas pruebas puede fijar una hora del reloj.
 */

import { expect, test } from "@playwright/test";
import {
  eventsTableExists,
  resetE2EPets,
  seedE2EEvents,
  seedE2EPet,
  seedSession,
} from "./auth";
import {
  add,
  clearDayViewPets,
  clockTime,
  seedDayViewPet,
  seedRunningWalk,
} from "./home-helpers";

/** El registro del día necesita `0006_events_weights_treatments.sql`. */
let ready = false;

test.beforeAll(async () => {
  ready = await eventsTableExists();
});

test.beforeEach(seedDayViewPet);

test.afterAll(clearDayViewPets);

test("does not let a walk in progress have its times changed", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  await seedSession(page);
  await page.goto("/");

  await page.getByTestId("home-goal-control").click();
  const row = page.locator('[data-testid^="home-entry-"]').first();
  await expect(row).toContainText("En marcha");
  await row.click();

  // The start is the app's own measurement of the moment the tutor left, and
  // nothing in the sheet may move it while the walk is still going: DESDE,
  // HASTA and the duration are all locked, and so are the clocks beside them.
  const start = await page.getByTestId("entry-from").inputValue();
  expect(start).toMatch(/^\d{2}:\d{2}$/);
  await expect(page.getByTestId("entry-from")).not.toBeEditable();
  await expect(page.getByTestId("entry-to")).not.toBeEditable();
  await expect(page.getByTestId("entry-duration")).not.toBeEditable();
  await expect(page.getByTestId("entry-from-picker")).toBeDisabled();
  await expect(page.getByTestId("entry-to-picker")).toBeDisabled();

  // **A disabled field whose clock still opens is no disabling at all.** The
  // click is forced past Playwright's own refusal to press a disabled control,
  // because the thing under test is what the app does with a press that does
  // arrive.
  await page.getByTestId("entry-from-picker").click({ force: true });
  await page.getByTestId("entry-to-picker").click({ force: true });
  await expect(page.getByTestId("timepicker")).toHaveCount(0);

  // What the row is opened mid-walk for is untouched: the note and the stool.
  await expect(page.getByTestId("entry-note")).toBeEditable();
  await page.getByTestId("entry-note").fill("Ha olido a otro perro");
  await page.getByTestId("stool-toggle").click();
  await page.getByTestId("stool-add-2").click();
  await expect(page.getByTestId("stool-token-0")).toContainText("Perfecta");
  await page.getByTestId("entry-save").click();
  await expect(page.getByTestId("entry-title")).toHaveCount(0);

  // The walk is exactly as it was found, plus what was written: still running,
  // with the same start.
  await expect(page.getByTestId("home-goal-measure")).toContainText("De paseo");
  await expect(row).toContainText("En marcha");
  await expect(row).toContainText("Ha olido a otro perro");
  await row.click();
  await expect(page.getByTestId("entry-from")).toHaveValue(start);
  await expect(page.getByTestId("entry-to")).toHaveValue("");
});

test("lets the times of a walk that has ended be changed again", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  // The lock belongs to the walk running on this device and to no other row:
  // a stored walk, opened the same way, keeps its two times editable.
  await resetE2EPets();
  const petId = await seedE2EPet({ exercise_goal_minutes: 60 });
  const start = new Date();
  start.setDate(start.getDate() - 1);
  start.setHours(10, 0, 0, 0);
  await seedE2EEvents(petId, [
    { kind: "walk", occurredAt: start, durationMinutes: 45 },
  ]);

  await seedSession(page);
  await page.goto("/");
  await page.getByTestId("home-prev-day").click();
  await page.locator('[data-testid^="home-entry-"]').first().click();

  await expect(page.getByTestId("entry-from")).toBeEditable();
  await expect(page.getByTestId("entry-to")).toBeEditable();
  await expect(page.getByTestId("entry-from-picker")).toBeEnabled();
  await expect(page.getByTestId("entry-to-picker")).toBeEnabled();
  // The length is a reading of the two, for a stored walk as for a new one.
  await expect(page.getByTestId("entry-duration")).not.toBeEditable();
});

test("annotates a walk in progress, then closes it with its length", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  // A walk that began an hour behind a "now" this test owns, rather than a
  // fixed morning time: the sheet refuses a start in the future, and the live
  // walk's own start can no longer be backdated from the sheet, so the row is
  // seeded already an hour old. Within the first hour of the day that hour is
  // yesterday, which this day view cannot hold.
  const now = new Date();
  const hourAgo = new Date(now.getTime() - 60 * 60_000);
  test.skip(
    hourAgo.getDate() !== now.getDate(),
    "an hour ago is still yesterday",
  );

  await resetE2EPets();
  const petId = await seedE2EPet({ exercise_goal_minutes: 60 });
  await seedRunningWalk(page, petId, hourAgo);

  await seedSession(page);
  await page.goto("/");
  await expect(page.getByTestId("home-goal-measure")).toContainText("De paseo");
  // A walk that is already an hour old shows the dot too, and a bar segment
  // wide enough to see: the two say different things, how long and how much.
  await expect(page.getByTestId("home-goal-dot")).toBeVisible();

  const row = page.locator('[data-testid^="home-entry-"]').first();
  await expect(row).toContainText("En marcha");

  // **The live row opens as a start, not as a return.** Every other row with
  // one time and no length means "I got back at this hour"; this one means
  // the opposite, and the day view is the only thing that knows which.
  await row.click();
  // The shape is the assertion for HASTA, not the digits; the start is the
  // hour the walk was seeded at.
  await expect(page.getByTestId("entry-to")).toHaveValue("");
  await expect(page.getByTestId("entry-from")).toHaveValue(clockTime(hourAgo));

  // The mid-walk annotation the feature exists for: the kaka and the note are
  // written while the dog is still out.
  await page.getByTestId("stool-toggle").click();
  await page.getByTestId("stool-add-2").click();
  await page.getByTestId("entry-note").fill("Ha bebido en la fuente");
  await page.getByTestId("entry-save").click();
  await expect(page.getByTestId("entry-title")).toHaveCount(0);

  // Still running: the row has a start and no length, which is the whole
  // shape of a walk in progress, so the device's flag still points at it.
  await expect(page.getByTestId("home-goal-measure")).toContainText("De paseo");
  await expect(page.getByTestId("home-goal-measure")).toContainText("1h");
  await expect(row).toContainText("En marcha");

  await page.getByTestId("home-goal-control").click();
  await expect(page.getByTestId("home-goal-measure")).not.toContainText(
    "De paseo",
  );

  // The length lands — the clause the spec's Testing section asks for, and
  // the only one that writes a number into a real animal's activity record.
  await expect(row).toContainText("1h");
  await expect(page.getByTestId("home-goal-met")).toBeVisible();

  // **And the note and the kaka survived it.** This is the regression test
  // for `closeWalk` touching the duration and nothing else: a full update,
  // with its nulls, would wipe exactly what was written mid-walk.
  await expect(row).toContainText("Ha bebido en la fuente");
  await expect(row).toHaveAttribute("aria-label", /una kaka: perfecta/);
});

test("keeps a walk that was written on a moment ago, even stopped before the day reloads", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  await seedSession(page);
  await page.goto("/");

  await page.getByTestId("home-goal-control").click();
  const row = page.locator('[data-testid^="home-entry-"]').first();
  await expect(row).toContainText("En marcha");
  await row.click();
  await page.getByTestId("entry-note").fill("Ha bebido en la fuente");

  // **Hold the day's reload back, so the window is wide enough to stop in.**
  // Normally the log lands in well under a second and the row `stop` reads
  // already has the note; here the read is parked for a few seconds, which is
  // the same state a slow connection produces. Writes go through untouched —
  // only the day's list is delayed.
  await page.route("**/rest/v1/pet_events?*", async (route) => {
    if (route.request().method() === "GET") {
      await new Promise((resolve) => setTimeout(resolve, 2500));
    }
    await route.continue();
  });

  await page.getByTestId("entry-save").click();
  await expect(page.getByTestId("entry-title")).toHaveCount(0);

  // Stopped inside the first minute, before the row on screen can know about
  // the note. An untouched walk this young is deleted as a mis-tap; this one
  // was written on, so it is closed at the one minute the column accepts.
  await page.getByTestId("home-goal-control").click();
  await page.unroute("**/rest/v1/pet_events?*");

  await expect(page.getByTestId("home-goal-measure")).not.toContainText(
    "De paseo",
  );
  const entries = page.locator('[data-testid^="home-entry-"]');
  await expect(entries).toHaveCount(1);
  await expect(entries.first()).toContainText("1 min");
  await expect(entries.first()).toContainText("Ha bebido en la fuente");
});

test("saves a stored walk that crossed midnight, and saves it again after an edit", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  // **The sheet cannot make this walk any more — the duration is not typed —
  // so it is stored.** Yesterday at 23:40 for half an hour, which ends at 00:10
  // *today*: exactly the walk no HASTA can say. Rows like this exist already,
  // and they have to keep opening and saving.
  await resetE2EPets();
  const petId = await seedE2EPet({ exercise_goal_minutes: 60 });
  const start = new Date();
  start.setDate(start.getDate() - 1);
  start.setHours(23, 40, 0, 0);
  await seedE2EEvents(petId, [
    { kind: "walk", occurredAt: start, durationMinutes: 30 },
  ]);

  await seedSession(page);
  await page.goto("/");
  await page.getByTestId("home-prev-day").click();
  await expect(page.getByTestId("home-title")).toContainText("Ayer");
  await expect(page.getByTestId("home-log")).toContainText("23:40");
  await expect(page.getByTestId("home-log")).toContainText("30 min");

  // Open it and edit anything else. The sheet recovers DESDE and leaves HASTA
  // empty, since a walk that crossed midnight has no HASTA this form can hold
  // — and it used to refuse to save that, whatever had been changed. (Guardar
  // stays disabled on a reopened entry nobody touched, so the note is the
  // smallest real edit.)
  await page.locator('[data-testid^="home-entry-"]').first().click();
  await expect(page.getByTestId("entry-from")).toHaveValue("23:40");
  await expect(page.getByTestId("entry-to")).toHaveValue("");
  await expect(page.getByTestId("entry-duration")).toHaveValue("30 min");
  await page.getByTestId("entry-note").fill("Cruzó la medianoche");
  await page.getByTestId("entry-save").click();
  await expect(page.getByTestId("entry-title")).toHaveCount(0);
  await expect(page.getByTestId("home-log")).toContainText("23:40");
  await expect(page.getByTestId("home-log")).toContainText("30 min");
  await expect(page.getByTestId("home-log")).toContainText(
    "Cruzó la medianoche",
  );

  // **And its start can be retyped without losing its length.** Clearing DESDE
  // to type another used to wipe the duration — on a real keyboard, which
  // passes through "23:4" and "2" on the way to empty. HASTA is empty here, so
  // there are not two times to read a duration from and the length is the
  // fact: it has to stand through the whole of it, backspaced one key at a
  // time as a phone does.
  await page.locator('[data-testid^="home-entry-"]').first().click();
  const from = page.getByTestId("entry-from");
  await from.click();
  for (let i = 0; i < 5; i++) {
    await page.keyboard.press("Backspace");
    await expect(page.getByTestId("entry-duration")).toHaveValue("30 min");
  }
  await expect(from).toHaveValue("");
  await from.fill("23:30");
  await expect(page.getByTestId("entry-to")).toHaveValue("");
  await expect(page.getByTestId("entry-duration")).toHaveValue("30 min");
  await page.getByTestId("entry-save").click();
  await expect(page.getByTestId("entry-title")).toHaveCount(0);
  await expect(page.getByTestId("home-log")).toContainText("23:30");
  await expect(page.getByTestId("home-log")).toContainText("30 min");
  await expect(page.getByTestId("home-goal")).toContainText(
    "30 min en 1 paseo",
  );
});

test("saves a stored walk with both its times, changing only its note", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  await resetE2EPets();
  const petId = await seedE2EPet({ exercise_goal_minutes: 60 });
  const start = new Date();
  start.setDate(start.getDate() - 1);
  start.setHours(10, 0, 0, 0);
  await seedE2EEvents(petId, [
    { kind: "walk", occurredAt: start, durationMinutes: 45 },
  ]);

  await seedSession(page);
  await page.goto("/");
  await page.getByTestId("home-prev-day").click();
  await page.locator('[data-testid^="home-entry-"]').first().click();

  // The sheet gives back the two times the row was entered from, and the
  // length it reads from them is the length that was stored.
  await expect(page.getByTestId("entry-from")).toHaveValue("10:00");
  await expect(page.getByTestId("entry-to")).toHaveValue("10:45");
  await expect(page.getByTestId("entry-duration")).toHaveValue("45 min");

  await page.getByTestId("entry-note").fill("Con el perro del vecino");
  await page.getByTestId("entry-save").click();
  await expect(page.getByTestId("entry-title")).toHaveCount(0);

  await expect(page.getByTestId("home-log")).toContainText("10:00");
  await expect(page.getByTestId("home-log")).toContainText("45 min");
  await expect(page.getByTestId("home-log")).toContainText(
    "Con el perro del vecino",
  );
  await expect(page.getByTestId("home-goal")).toContainText(
    "45 min en 1 paseo",
  );
});

test("re-reads the duration when a time is set on the clock face", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  // **The dial is a second way into the same field, and it used to skip the
  // reading.** The clock wrote the time straight in, so only the keyboard
  // recomputed the duration: this walk moved to 11:00 went on showing "45
  // min" while `save` stored 60. A read-only field makes that a wrong number
  // the tutor can see and cannot correct.
  await resetE2EPets();
  const petId = await seedE2EPet({ exercise_goal_minutes: 60 });
  const start = new Date();
  start.setDate(start.getDate() - 1);
  start.setHours(10, 0, 0, 0);
  await seedE2EEvents(petId, [
    { kind: "walk", occurredAt: start, durationMinutes: 45 },
  ]);

  await seedSession(page);
  await page.goto("/");
  await page.getByTestId("home-prev-day").click();
  await expect(page.getByTestId("home-title")).toContainText("Ayer");
  await page.locator('[data-testid^="home-entry-"]').first().click();
  await expect(page.getByTestId("entry-duration")).toHaveValue("45 min");

  await page.getByTestId("entry-to-picker").click();
  await page.getByTestId("timepicker-hour-11").click();
  await page.getByTestId("timepicker-minute-00").click();
  await page.getByTestId("timepicker-confirm").click();
  await expect(page.getByTestId("entry-to")).toHaveValue("11:00");

  // What the field says and what the row gets have to be the same hour's
  // worth, which is the whole of the finding.
  await expect(page.getByTestId("entry-duration")).toHaveValue("1h");
  await page.getByTestId("entry-save").click();
  await expect(page.getByTestId("entry-title")).toHaveCount(0);
  await expect(page.getByTestId("home-log")).toContainText("10:00");
  await expect(page.getByTestId("home-log")).toContainText("1h");
  await expect(page.getByTestId("home-goal")).toContainText("1h en 1 paseo");

  // And DESDE's own dial reads the same way round.
  await page.locator('[data-testid^="home-entry-"]').first().click();
  await page.getByTestId("entry-from-picker").click();
  await page.getByTestId("timepicker-hour-10").click();
  await page.getByTestId("timepicker-minute-30").click();
  await page.getByTestId("timepicker-confirm").click();
  await expect(page.getByTestId("entry-from")).toHaveValue("10:30");
  await expect(page.getByTestId("entry-duration")).toHaveValue("30 min");
});

test("keeps a crossed walk's length while its real end is tried in HASTA", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  // **A HASTA before its DESDE is mid-typing, not an error.** This walk ended
  // at 00:10 the next day, which no HASTA on this form can say — so typing
  // that real end is the obvious thing to try, and it used to empty the
  // duration on the way. Clearing HASTA again then left the field blank, and
  // `save` wrote `duration_minutes = null`: half an hour of a real walk gone,
  // with Guardar live throughout.
  await resetE2EPets();
  const petId = await seedE2EPet({ exercise_goal_minutes: 60 });
  const start = new Date();
  start.setDate(start.getDate() - 1);
  start.setHours(23, 40, 0, 0);
  await seedE2EEvents(petId, [
    { kind: "walk", occurredAt: start, durationMinutes: 30 },
  ]);

  await seedSession(page);
  await page.goto("/");
  await page.getByTestId("home-prev-day").click();
  await expect(page.getByTestId("home-title")).toContainText("Ayer");
  await page.locator('[data-testid^="home-entry-"]').first().click();
  await expect(page.getByTestId("entry-from")).toHaveValue("23:40");
  await expect(page.getByTestId("entry-to")).toHaveValue("");
  await expect(page.getByTestId("entry-duration")).toHaveValue("30 min");

  const to = page.getByTestId("entry-to");
  await to.click();
  // Key by key, the way the phone delivers it: every intermediate value is a
  // pair that does not read as a length either.
  for (const key of ["0", "0", ":", "1", "0"]) {
    await page.keyboard.press(key);
    await expect(page.getByTestId("entry-duration")).toHaveValue("30 min");
  }
  await expect(to).toHaveValue("00:10");

  // Backing it out again leaves the row exactly as it was stored.
  for (let i = 0; i < 5; i++) {
    await page.keyboard.press("Backspace");
    await expect(page.getByTestId("entry-duration")).toHaveValue("30 min");
  }
  await expect(to).toHaveValue("");

  await page.getByTestId("entry-note").fill("Volvimos pasada la medianoche");
  await page.getByTestId("entry-save").click();
  await expect(page.getByTestId("entry-title")).toHaveCount(0);
  await expect(page.getByTestId("home-log")).toContainText("23:40");
  await expect(page.getByTestId("home-log")).toContainText("30 min");
  await expect(page.getByTestId("home-goal")).toContainText(
    "30 min en 1 paseo",
  );
});

test("refuses a typed return time that does not parse, instead of dropping it", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  await seedSession(page);
  await page.goto("/");

  // Yesterday, so the start is a valid, past time and the only thing wrong is
  // the HASTA.
  await page.getByTestId("home-prev-day").click();
  await expect(page.getByTestId("home-title")).toContainText("Ayer");

  await add(page, "walk");
  await page.getByTestId("entry-from").fill("09:15");
  await page.getByTestId("entry-to").fill("99:99");
  await page.getByTestId("entry-save").click();

  // Only an *empty* HASTA can be stood in for by DESDE. A typed one is a
  // value somebody meant, and saving the walk without it would lose it.
  await expect(page.getByTestId("entry-to-error")).toHaveText(
    "Escríbela como 09:15",
  );
  await expect(page.getByTestId("entry-title")).toBeVisible();
  await expect(page.getByTestId("home-log")).toBeHidden();
});

test("refuses a start in the future when there is no return time", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  // A start ten minutes ahead of a "now" this test owns. Within ten minutes of
  // midnight that clock time wraps to the early hours, which today has already
  // had, so there would be nothing to refuse.
  const now = new Date();
  const soon = new Date(now.getTime() + 10 * 60_000);
  test.skip(
    soon.getDate() !== now.getDate(),
    "ten minutes ahead is already tomorrow",
  );

  await seedSession(page);
  await page.goto("/");

  await add(page, "walk");
  await page.getByTestId("entry-to").fill("");
  await page.getByTestId("entry-from").fill(clockTime(soon));
  await page.getByTestId("entry-save").click();

  // With HASTA empty the start is what gets stored, so it gets HASTA's check,
  // on its own field.
  await expect(page.getByTestId("entry-from-error")).toHaveText(
    "¿Todavía no ha salido?",
  );
  await expect(page.getByTestId("entry-title")).toBeVisible();
});

test("shows the goal block for a pet with no goal, and still starts a walk", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  // The activity question is optional, so this is an ordinary pet.
  await resetE2EPets();
  await seedE2EPet();

  await seedSession(page);
  await page.goto("/");

  // The day with nothing in it yet, and nothing saying "hoy": a tutor with
  // no goal reads the same sentence as everybody else, and the block renders
  // on past days too, where the header names the day.
  await expect(page.getByTestId("home-goal-measure")).toHaveText(
    "Loki aún no ha salido",
  );
  await expect(page.getByTestId("home-goal")).not.toContainText("hoy");
  // No goal, so no bar and nothing to have met.
  await expect(page.getByTestId("home-goal-bar")).toHaveCount(0);
  await expect(page.getByTestId("home-goal-met")).toHaveCount(0);

  await page.getByTestId("home-goal-control").click();
  await expect(page.getByTestId("home-goal-measure")).toContainText("De paseo");
  await expect(
    page.locator('[data-testid^="home-entry-"]').first(),
  ).toContainText("En marcha");
  // The dot says the walk is live; a cut marks a junction on a bar, and
  // there is no bar to have one.
  await expect(page.getByTestId("home-goal-dot")).toBeVisible();
  await expect(page.getByTestId("home-goal-cut")).toHaveCount(0);

  // Stopped inside a minute, so nothing is left behind in the log.
  await page.getByTestId("home-goal-control").click();
  await expect(page.getByTestId("home-goal-measure")).not.toContainText(
    "De paseo",
  );
});

test("offers the clock beside a time field, for a thumb that would rather point", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  await seedSession(page);
  await page.goto("/");
  await page.getByTestId("home-prev-day").click();
  await expect(page.getByTestId("home-title")).toContainText("Ayer");

  await add(page, "meal");

  // **The field stays typed and the picker is the alternative.** "915" is two
  // seconds on a number pad; the clock is for the thumb that would rather
  // point at one.
  await page.getByTestId("entry-time").fill("0915");
  await page.getByTestId("entry-time-picker").click();
  await expect(page.getByTestId("timepicker-preview")).toContainText("09:15");

  // The face opens on the half of the day the field was in, so 14 is not on
  // it yet — one ring cannot carry twenty-four hours, and the switch is how
  // the other twelve are reached.
  await expect(page.getByTestId("timepicker-hour-14")).toHaveCount(0);
  await page.getByTestId("timepicker-half-afternoon").click();
  await expect(page.getByTestId("timepicker-preview")).toContainText("21:15");

  // Choosing an hour hands over to the minutes, the way every clock picker
  // does: the hour ring is gone and the minutes are there in its place.
  await page.getByTestId("timepicker-hour-14").click();
  await expect(page.getByTestId("timepicker-hour-14")).toHaveCount(0);
  await page.getByTestId("timepicker-minute-30").click();
  await expect(page.getByTestId("timepicker-preview")).toContainText("14:30");

  // Nothing commits until Confirmar, the contract every sheet here keeps —
  // and the field kept the tidying that opening the picker gave it, because
  // reaching for the picker took focus off the field.
  await page.getByTestId("timepicker-cancel").click();
  await expect(page.getByTestId("entry-time")).toHaveValue("09:15");

  await page.getByTestId("entry-time-picker").click();
  await page.getByTestId("timepicker-half-afternoon").click();
  await page.getByTestId("timepicker-hour-14").click();
  await page.getByTestId("timepicker-minute-30").click();
  await page.getByTestId("timepicker-confirm").click();
  await expect(page.getByTestId("entry-time")).toHaveValue("14:30");
});

test("keeps the clock's own controls on the 48dp floor", async ({ page }) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  await seedSession(page);
  await page.goto("/");
  await page.getByTestId("home-prev-day").click();

  await add(page, "meal");
  // A fixed hour, so the face is on a known half of the day: a sheet that
  // opens on the clock would put the suite on 00-11 or on 12-23 depending on
  // when it ran, which is the shape of failure this file has had before.
  await page.getByTestId("entry-time").fill("0600");
  await page.getByTestId("entry-time-picker").click();

  // The numbers on the face are the reason the dial carries twelve marks and
  // a switch instead of two rings: a second ring inside this one would put
  // them 38dp apart.
  for (const id of [
    "entry-time-picker",
    "timepicker-set-hour",
    "timepicker-set-minute",
    "timepicker-half-morning",
    "timepicker-half-afternoon",
    "timepicker-hour-00",
    "timepicker-hour-06",
  ]) {
    const box = await page.getByTestId(id).boundingBox();
    expect(
      box?.height,
      `${id} is under the touch floor`,
    ).toBeGreaterThanOrEqual(48);
    expect(box?.width, `${id} is under the touch floor`).toBeGreaterThanOrEqual(
      48,
    );
  }
});

test("keeps a minute the clock has no number for", async ({ page }) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  await seedSession(page);
  await page.goto("/");
  await page.getByTestId("home-prev-day").click();

  await add(page, "meal");

  // **Opening on 09:47 must not round to 09:45.** The face labels every fifth
  // minute; rounding the other 55 on open would be the picker editing a value
  // nobody asked it to touch.
  await page.getByTestId("entry-time").fill("0947");
  await page.getByTestId("entry-time-picker").click();
  await expect(page.getByTestId("timepicker-preview")).toContainText("09:47");
  await page.getByTestId("timepicker-confirm").click();
  await expect(page.getByTestId("entry-time")).toHaveValue("09:47");
});

/**
 * **Five characters is not five widths.** Outfit's digits are proportional, so
 * the time column sized to its content was wider for `09:40` — no narrow `1`
 * in it — than for `10:20` or `13:51`, and pushed its title right. Measured on
 * the device: titles at x=288, 280 and 280. The hours are yesterday's, so the
 * spec holds at any hour it runs.
 */
test("starts every entry's title at the same place whatever the hour", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  await resetE2EPets();
  const petId = await seedE2EPet({ exercise_goal_minutes: 60 });
  const at = (hours: number, minutes: number) => {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    d.setHours(hours, minutes, 0, 0);
    return d;
  };
  await seedE2EEvents(petId, [
    { kind: "walk", occurredAt: at(9, 40), durationMinutes: 20 },
    { kind: "walk", occurredAt: at(10, 20), durationMinutes: 20 },
    { kind: "walk", occurredAt: at(13, 51), durationMinutes: 20 },
  ]);

  await seedSession(page);
  await page.goto("/");
  await page.getByTestId("home-prev-day").click();

  const entries = page.locator('[data-testid^="home-entry-"]');
  await expect(entries).toHaveCount(3);
  // The read side is 24-hour by default, which is what makes the three times
  // the ones named above rather than whatever the locale would print.
  await expect(entries.nth(0)).toContainText("09:40");
  await expect(entries.nth(1)).toContainText("10:20");
  await expect(entries.nth(2)).toContainText("13:51");

  const xs: number[] = [];
  for (let i = 0; i < 3; i++) {
    const box = await entries
      .nth(i)
      .getByText("Paseo", { exact: true })
      .boundingBox();
    expect(box, `entry ${i}'s title should be drawn`).not.toBeNull();
    xs.push(box!.x);
  }
  expect(
    Math.max(...xs) - Math.min(...xs),
    `titles start at ${xs.join(", ")}`,
  ).toBeLessThan(0.5);
});
