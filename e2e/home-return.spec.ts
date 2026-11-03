/**
 * Volver a la app, el tirón de recarga, y la barra que retrocede.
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
  seedE2ETreatments,
  seedSession,
} from "./auth";
import {
  add,
  barFrames,
  clearDayViewPets,
  comeBackToTheApp,
  failedReads,
  movedAtAll,
  pageBackOneMonth,
  refuseReads,
  seedDayViewPet,
  widthOf,
} from "./home-helpers";

/** El registro del día necesita `0006_events_weights_treatments.sql`. */
let ready = false;

test.beforeAll(async () => {
  ready = await eventsTableExists();
});

test.beforeEach(seedDayViewPet);

test.afterAll(clearDayViewPets);

/**
 * Las dos mitades de la lectura del día, por separado: la ficha del animal y
 * sus entradas. `pets*` no alcanza a `pet_events`, que es lo que permite
 * tumbar una sin tocar la otra.
 */
const petReads = "**/rest/v1/pets*";
const eventReads = "**/rest/v1/pet_events*";

test("re-reads the day when the app comes back to the foreground", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  await resetE2EPets();
  const petId = await seedE2EPet({ exercise_goal_minutes: 60 });

  await seedSession(page);
  await page.goto("/");
  await expect(page.getByTestId("home-empty")).toBeVisible();

  // The other tutor's phone writes while this one has the app in the
  // background. The seed in the middle is what makes this test say anything:
  // without it a re-read and a screen that did nothing look identical.
  await seedE2EEvents(petId, [
    { kind: "meal", occurredAt: new Date(), what: "Pienso del otro móvil" },
  ]);

  // And nothing on this screen has changed, which is the whole bug: a stale
  // diary looks exactly like one that is up to date.
  await expect(page.getByTestId("home-empty")).toBeVisible();

  await comeBackToTheApp(page);

  await expect(page.getByTestId("home-log")).toContainText(
    "Pienso del otro móvil",
  );
});

/**
 * **La relectura al volver alcanza también a los tratamientos.**
 *
 * v0.22.0 lo arregló para las entradas del día y los dejó fuera: cuelgan de
 * `useFocusEffect`, que responde a cambiar de pestaña y no al ciclo de vida
 * de la app. Es el mismo fallo que el tutor reportó, para otra clase de fila
 * — uno apunta la vacuna desde su móvil y el otro no la ve al volver.
 *
 * La siembra va **entre** dos comprobaciones, igual que en la prueba de las
 * entradas: sin ella, «releyó» y «no hizo nada» se ven exactamente igual.
 */
test("relee los tratamientos al volver a la app, no solo las entradas", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  await resetE2EPets();
  const petId = await seedE2EPet({ exercise_goal_minutes: 60 });
  const today = new Date();
  const administeredOn = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;

  await seedSession(page);
  await page.goto("/");
  // El día ya ha contestado. Sin esperar aquí, la siembra correría contra la
  // primera lectura y la sección aparecería sin que nadie hubiera releído.
  await expect(page.getByTestId("home-empty")).toBeVisible();
  await expect(page.getByTestId("home-treatments")).toHaveCount(0);

  // El otro móvil apunta la vacuna mientras éste tiene la app detrás.
  await seedE2ETreatments(petId, [
    { kind: "vaccine", name: "Rabia", administeredOn, nextDueOn: null },
  ]);
  // Y en esta pantalla no ha cambiado nada, que es justo el fallo.
  await expect(page.getByTestId("home-treatments")).toHaveCount(0);

  await comeBackToTheApp(page);

  await expect(page.getByTestId("home-treatments")).toContainText("Rabia");
});

/**
 * **El calendario se queda en el mes al que el tutor fue.**
 *
 * `react-native-ui-datepicker` guarda el mes que muestra en `currentDate`, y
 * su reducer lo reescribe entero en `CHANGE_SELECTED_DATE`:
 * `{ ...prev, date: selectedDate, currentDate: selectedDate }`. El efecto que
 * despacha eso lleva `onChange` en sus dependencias — así que cualquier
 * render que le pase un manejador nuevo tira la navegación y vuelve al mes
 * del día seleccionado, que nunca se movió.
 *
 * Volver a la app es el disparador que lo provoca de verdad: relee el día,
 * el bloque se renderiza y el calendario se va al mes de hoy mientras el
 * tutor está mirando septiembre.
 */
test("se queda en el mes al que fuiste cuando llega una lectura", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  await resetE2EPets();
  await seedE2EPet({ exercise_goal_minutes: 60 });
  await seedSession(page);
  await page.goto("/");
  await page.getByTestId("home-day").click();
  await expect(page.getByTestId("home-calendar")).toBeVisible();

  await pageBackOneMonth(page);
  const header = page.getByTestId("btn-month");
  const month = ((await header.textContent()) ?? "").trim();

  // Una lectura que nadie pidió, que es como pasa en la calle: el móvil sale
  // del bolsillo con el calendario abierto.
  await comeBackToTheApp(page);

  await expect(header).toHaveText(month);
  await expect(page.getByTestId("home-calendar")).toBeVisible();
});

test("stays on the day it was left on when the app comes back", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  await resetE2EPets();
  const petId = await seedE2EPet({ exercise_goal_minutes: 60 });
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  yesterday.setHours(10, 0, 0, 0);

  await seedSession(page);
  await page.goto("/");
  await page.getByTestId("home-prev-day").click();
  await expect(page.getByTestId("home-title")).toHaveText("Ayer");
  // The read of yesterday has answered before the other phone writes, or the
  // seed would race it and the assertion below would pass without a re-read.
  await expect(page.getByTestId("home-empty")).toBeVisible();

  await seedE2EEvents(petId, [
    { kind: "meal", occurredAt: yesterday, what: "Pienso de ayer" },
  ]);
  await comeBackToTheApp(page);

  // A re-read, not a navigation: somebody who left the app reading yesterday
  // comes back to yesterday, with yesterday's entries read again.
  await expect(page.getByTestId("home-title")).toHaveText("Ayer");
  await expect(page.getByTestId("home-log")).toContainText("Pienso de ayer");
});

test("keeps the diary on screen when the re-read on return fails", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  await resetE2EPets();
  const petId = await seedE2EPet({ exercise_goal_minutes: 60 });
  await seedE2EEvents(petId, [
    { kind: "meal", occurredAt: new Date(), what: "Pienso de la mañana" },
  ]);

  await seedSession(page);
  await page.goto("/");
  await expect(page.getByTestId("home-log")).toContainText(
    "Pienso de la mañana",
  );

  const supabase = /\/(rest|auth|storage)\/v1\//;
  const petReadGaveUp = failedReads(page, /\/rest\/v1\/pets\b/, 4);
  await page.route(supabase, (route) => route.abort());
  await comeBackToTheApp(page);
  await petReadGaveUp;
  // `failedReads` resolves on the `requestfailed` event, which is ahead of
  // the rejection reaching React. Two of the three assertions below are
  // absences, and an absence passes trivially against a screen that has not
  // re-rendered yet — so settle first, as every sibling asserting an absence
  // after a failed read does.
  await page.waitForTimeout(750);

  // **Nobody pressed anything.** The tutor opened their phone, and what was
  // already loaded is still true: a read they did not ask for coming back
  // empty-handed is no reason to take the day away from them. A failed
  // *navigation* still shows the error — `says the day could not be loaded
  // when ‹ is pressed offline, and recovers` — and so does the gesture,
  // because that one was asked for.
  await expect(page.getByTestId("home-log")).toContainText(
    "Pienso de la mañana",
  );
  await expect(page.getByTestId("home-log-error")).toHaveCount(0);
  await expect(page.getByTestId("home-goal-measure")).not.toHaveText(
    "Sin datos del día",
  );
  await page.unroute(supabase);
});

/**
 * **An unasked read may not weaken a read somebody asked for.**
 *
 * The overlap, which is the whole of the precedence rule: a walk is started,
 * the server accepts it, the reload that has to confirm it is in flight — and
 * the phone comes out of a pocket in the middle of it, which re-reads the day
 * on its own. The run doing the confirming is cancelled and another takes its
 * place; if that one counted as "nobody asked", the diary would be kept over
 * a walk the screen does not know about: no row, no message, no Reintentar,
 * and the control disabled over `En marcha…` for a walk nobody can stop.
 *
 * The control arm of this is `offers Reintentar when a walk was started and
 * the reload cannot confirm it`, which is the same test without the return.
 * The return has to land **after** the write is accepted — hence the wait on
 * the reload's own first failed read — or it precedes the reload entirely and
 * proves nothing.
 */
test("keeps the unconfirmed write's error when the app returns mid-reload", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  await seedSession(page);
  await page.goto("/");
  await expect(page.getByTestId("home-goal-control")).toBeEnabled();

  const pets = /\/rest\/v1\/pets\b/;
  await page.route(pets, (route) => route.abort());
  const reloadStarted = failedReads(page, pets, 1);
  const gaveUp = failedReads(page, pets, 8);
  await page.getByTestId("home-goal-control").click();
  await reloadStarted;
  await comeBackToTheApp(page);
  await gaveUp;
  await page.waitForTimeout(750);

  await expect(page.getByTestId("home-log-error")).toBeVisible();
  await expect(page.getByTestId("home-log-retry")).toBeVisible();
  await expect(page.getByTestId("home-goal-measure")).toHaveText(
    "Sin datos del día",
  );

  // And the way out still works, with the walk the server has been holding.
  await page.unroute(pets);
  await page.getByTestId("home-log-retry").click();
  await expect(page.getByTestId("home-log-error")).toHaveCount(0);
  await expect(page.getByTestId("home-goal-control")).toBeEnabled();
  await expect(page.locator('[data-testid^="home-entry-"]')).toHaveCount(1);
});

/**
 * The same keep on the other half of the read: the pet answers and the day
 * does not. It is a separate branch in the code and it needs its own test,
 * because the spec above cuts everything and never reaches it — the pet read
 * fails first. Shaped on `says the day could not be loaded going back
 * offline, when the first failure was only the log`, which cuts the entries
 * alone.
 */
test("keeps the diary when only the entries fail on the return", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  await resetE2EPets();
  const petId = await seedE2EPet({ exercise_goal_minutes: 60 });
  await seedE2EEvents(petId, [
    { kind: "meal", occurredAt: new Date(), what: "Pienso de la tarde" },
  ]);

  await seedSession(page);
  await page.goto("/");
  await expect(page.getByTestId("home-log")).toContainText(
    "Pienso de la tarde",
  );

  const events = /\/rest\/v1\/pet_events\b/;
  const eventsGaveUp = failedReads(page, events, 4);
  await page.route(events, (route) => route.abort());
  await comeBackToTheApp(page);
  await eventsGaveUp;
  await page.waitForTimeout(750);

  await expect(page.getByTestId("home-log")).toContainText(
    "Pienso de la tarde",
  );
  await expect(page.getByTestId("home-log-error")).toHaveCount(0);
  await page.unroute(events);
});

/**
 * **A kept diary must not keep a sentence that is no longer true.**
 *
 * Both keeps above hand the previous log straight back, and that object
 * carries the previous failure's message with it. So a day already saying it
 * could not read the entries, re-read on the return and failing on the
 * *file* this time, would go on blaming the entries: a real error over a
 * false reason, with a Reintentar that works and a tutor told the wrong
 * thing about what is wrong. `!prev.error` in each branch of the day's
 * `setLog` is the whole of what stops it.
 *
 * **Nothing else in the suite crosses from one failure to another** — every
 * other offline spec breaks one thing and keeps it broken, or breaks
 * everything — so these two are the only cover either clause has. Measured
 * on 03-11-2026: with either clause removed the other 251 stay green, and
 * the matching test here turns red with the stale sentence on screen.
 *
 * This one is the branch where the file is what fails second.
 */
test("says the file failed when the entries had failed before", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  await resetE2EPets();
  const petId = await seedE2EPet({ exercise_goal_minutes: 60 });
  await seedE2EEvents(petId, [
    { kind: "meal", occurredAt: new Date(), what: "Pienso de la tarde" },
  ]);

  await seedSession(page);
  await page.goto("/");
  await expect(page.getByTestId("home-log")).toContainText(
    "Pienso de la tarde",
  );

  // A read somebody asked for — ‹ is a navigation — so the entries' failure
  // reaches the screen instead of being kept quiet.
  await refuseReads(page, eventReads);
  await page.getByTestId("home-prev-day").click();
  await expect(page.getByTestId("home-log-note")).toContainText(
    "al leer el día",
  );

  // And now the other half fails, with nobody asking: the phone comes out of
  // a pocket over a day that is already showing an error.
  await page.unroute(eventReads);
  await refuseReads(page, petReads);
  await comeBackToTheApp(page);
  // A 500 is an answer, so there are no retries to wait out — but the keep
  // is decided inside a `setLog`, and an assertion on text that did not
  // change cannot tell "not yet" from "never".
  await page.waitForTimeout(1500);

  await expect(page.getByTestId("home-log-note")).toContainText(
    "al leer la ficha",
  );
  await page.unroute(petReads);
});

/** The same, on the other branch: the file fails first and the entries second. */
test("says the entries failed when the file had failed before", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  await resetE2EPets();
  const petId = await seedE2EPet({ exercise_goal_minutes: 60 });
  await seedE2EEvents(petId, [
    { kind: "meal", occurredAt: new Date(), what: "Pienso de la tarde" },
  ]);

  await seedSession(page);
  await page.goto("/");
  await expect(page.getByTestId("home-log")).toContainText(
    "Pienso de la tarde",
  );

  await refuseReads(page, petReads);
  await page.getByTestId("home-prev-day").click();
  await expect(page.getByTestId("home-log-note")).toContainText(
    "al leer la ficha",
  );

  await page.unroute(petReads);
  await refuseReads(page, eventReads);
  await comeBackToTheApp(page);
  await page.waitForTimeout(1500);

  await expect(page.getByTestId("home-log-note")).toContainText(
    "al leer el día",
  );
  await page.unroute(eventReads);
});

test("offers the pull-to-refresh on the diary and nowhere else", async ({
  page,
}) => {
  await seedSession(page);
  await page.goto("/");
  await expect(page.getByTestId("home-title")).toBeVisible();

  // The gesture serves the moment you already suspect the diary is behind,
  // which is the diary's moment and not Salud's or the file's.
  await expect(page.getByTestId("home-refresh")).toBeAttached();

  await page.goto("/health");
  await expect(page.getByTestId("health-title")).toBeVisible();
  await expect(page.getByTestId("home-refresh")).toHaveCount(0);

  await page.goto("/profile");
  await expect(page.getByTestId("profile-title")).toBeVisible();
  await expect(page.getByTestId("home-refresh")).toHaveCount(0);
});

/**
 * **The bar moves for a hand edit too, and which way it moves is the sign of
 * the change.**
 *
 * Up — a forgotten walk written in, a duration lengthened — is the close's
 * own ceremony, because the dog walked and what was wrong was the record.
 * Down — a duplicate deleted, a duration shortened — is the journey back and
 * nothing else: removing a walk is removing something that never happened,
 * and giving it the gesture that marks reaching the goal would dramatise the
 * bookkeeping.
 *
 * **What these pin is that the movement exists**, not how long it lasts. An
 * assertion against a clock cost this suite a whole run and two rounds of
 * wrong diagnosis; what makes the drawing undeletable is the same thing that
 * does it for the close — `waitForSelector` armed before the press, because
 * a settled assertion would retry straight past 700 ms, and the samplers
 * further up for the shape of it.
 *
 * **They work on yesterday**, where a fixed morning hour has already
 * happened whatever time the suite runs at. The whole of this file's header
 * is about why.
 */
test("walks the bar back when a walk is deleted by hand", async ({ page }) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  await seedSession(page);
  await page.goto("/");
  await page.getByTestId("home-prev-day").click();
  // **Waited for, and not out of caution.** The bar animates only what this
  // tutor did to minutes the screen actually knows, so the gate is "the rows
  // on screen answer the current request" — and until yesterday's read lands
  // the goal block is behind its skeleton with nothing to animate. An add
  // fired into that gap is a jump, correctly.
  await expect(page.getByTestId("home-goal-measure")).toHaveText(
    "Loki aún no ha salido",
  );

  await add(page, "walk");
  await page.getByTestId("entry-from").fill("09:00");
  await page.getByTestId("entry-to").fill("09:30");
  await page.getByTestId("entry-save").click();
  await expect(page.getByTestId("home-goal-measure")).toHaveText(
    "30 min en 1 paseo",
  );

  await page.locator('[data-testid^="home-entry-"]').first().click();
  await page.getByTestId("entry-delete").click();

  // **Sampled rather than waited for, because a mount is not a journey.**
  // The fills on this bar are recomputed per render and jump; the one thing
  // this change adds is a width that travels, and an overlay that mounted
  // and painted its end state would satisfy a `waitForSelector` exactly as
  // well as one that moved. Armed before the confirm, the way the close's
  // own in-flight assertion is.
  const sampling = barFrames(page, 3_000, "home-goal-travel-lap-0-fill");
  await page.getByTestId("entry-delete-confirm").click();
  const { bar, frames } = await sampling;

  // Half the bar is where 30 of 60 minutes stops, and nothing is where the
  // day ends up. Caught between the two, several times over, is the travel.
  expect(
    frames.filter((f) => f.probe >= 0).length,
    "the journey should be mounted",
  ).toBeGreaterThan(5);
  expect(
    frames.filter((f) => f.probe > bar * 0.1 && f.probe < bar * 0.4).length,
    "the fill should be caught part-way back",
  ).toBeGreaterThan(3);

  // And it lands on the picture it was already painting: the day empty, the
  // fill gone, nothing left mounted over the bar.
  await expect(page.getByTestId("home-goal-measure")).toHaveText(
    "Loki aún no ha salido",
  );
  await expect(page.getByTestId("home-goal-travel")).toHaveCount(0);
  expect(await widthOf(page, "home-goal-bar")).toBe(0);
});

test("gives a walk written in by hand the close's own ceremony", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  await seedSession(page);
  await page.goto("/");
  await page.getByTestId("home-prev-day").click();
  // **Waited for, and not out of caution.** The bar animates only what this
  // tutor did to minutes the screen actually knows, so the gate is "the rows
  // on screen answer the current request" — and until yesterday's read lands
  // the goal block is behind its skeleton with nothing to animate. An add
  // fired into that gap is a jump, correctly.
  await expect(page.getByTestId("home-goal-measure")).toHaveText(
    "Loki aún no ha salido",
  );

  await add(page, "walk");
  await page.getByTestId("entry-from").fill("09:00");
  await page.getByTestId("entry-to").fill("09:30");

  // The same overlay the stop mounts, fed from the sheet instead. What makes
  // this the close and not something shaped like it is that nothing new was
  // built for it: `editMotion` hands over a `fill` and the block draws it.
  const mounted = page.waitForSelector('[data-testid="home-goal-close"]', {
    state: "attached",
  });
  await page.getByTestId("entry-save").click();
  await mounted;

  await expect(page.getByTestId("home-goal-measure")).toHaveText(
    "30 min en 1 paseo",
  );
  await expect(page.getByTestId("home-goal-close")).toHaveCount(0);
  await expect(page.getByTestId("home-goal-travel")).toHaveCount(0);
});

test("walks the bar back when a duration is corrected down", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  await seedSession(page);
  await page.goto("/");
  await page.getByTestId("home-prev-day").click();
  // **Waited for, and not out of caution.** The bar animates only what this
  // tutor did to minutes the screen actually knows, so the gate is "the rows
  // on screen answer the current request" — and until yesterday's read lands
  // the goal block is behind its skeleton with nothing to animate. An add
  // fired into that gap is a jump, correctly.
  await expect(page.getByTestId("home-goal-measure")).toHaveText(
    "Loki aún no ha salido",
  );

  await add(page, "walk");
  await page.getByTestId("entry-from").fill("09:00");
  await page.getByTestId("entry-to").fill("09:45");
  await page.getByTestId("entry-save").click();
  await expect(page.getByTestId("home-goal-measure")).toHaveText(
    "45 min en 1 paseo",
  );

  // **A correction, not a deletion, and the same journey.** The rule is the
  // sign of the change and not the action that caused it, which is the whole
  // of the decision: three ways of taking minutes off a day are one number
  // going down.
  await page.locator('[data-testid^="home-entry-"]').first().click();
  await page.getByTestId("entry-to").fill("09:20");
  const mounted = page.waitForSelector('[data-testid="home-goal-travel"]', {
    state: "attached",
  });
  await page.getByTestId("entry-save").click();
  await mounted;

  await expect(page.getByTestId("home-goal-measure")).toHaveText(
    "20 min en 1 paseo",
  );
  await expect(page.getByTestId("home-goal-travel")).toHaveCount(0);
});

test("lengthens a duration with the ceremony, not with the journey", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  await seedSession(page);
  await page.goto("/");
  await page.getByTestId("home-prev-day").click();
  // **Waited for, and not out of caution.** The bar animates only what this
  // tutor did to minutes the screen actually knows, so the gate is "the rows
  // on screen answer the current request" — and until yesterday's read lands
  // the goal block is behind its skeleton with nothing to animate. An add
  // fired into that gap is a jump, correctly.
  await expect(page.getByTestId("home-goal-measure")).toHaveText(
    "Loki aún no ha salido",
  );

  await add(page, "walk");
  await page.getByTestId("entry-from").fill("09:00");
  await page.getByTestId("entry-to").fill("09:20");
  await page.getByTestId("entry-save").click();
  await expect(page.getByTestId("home-goal-measure")).toHaveText(
    "20 min en 1 paseo",
  );

  await page.locator('[data-testid^="home-entry-"]').first().click();
  await page.getByTestId("entry-to").fill("09:50");
  const mounted = page.waitForSelector('[data-testid="home-goal-close"]', {
    state: "attached",
  });
  await page.getByTestId("entry-save").click();
  await mounted;

  await expect(page.getByTestId("home-goal-measure")).toHaveText(
    "50 min en 1 paseo",
  );
  await expect(page.getByTestId("home-goal-close")).toHaveCount(0);
});

/**
 * **A read nobody asked for does not behave like an action**, which is the
 * boundary this branch has spent three versions defending.
 *
 * The other phone's walk arrives inside a reload. The whole screen changes
 * at once in that moment, and animating a piece of it would point at
 * something nobody on this side has done — the bar is a description and it
 * follows the data, but the gesture is an acknowledgement and it follows the
 * press.
 */
test("does not move the bar for a walk the other tutor wrote", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  await resetE2EPets();
  const petId = await seedE2EPet({ exercise_goal_minutes: 60 });
  const morning = new Date();
  morning.setDate(morning.getDate() - 1);
  morning.setHours(9, 0, 0, 0);
  await seedE2EEvents(petId, [
    { kind: "walk", occurredAt: morning, durationMinutes: 30 },
  ]);

  await seedSession(page);
  await page.goto("/");
  await page.getByTestId("home-prev-day").click();
  await expect(page.getByTestId("home-goal-measure")).toHaveText(
    "30 min en 1 paseo",
  );

  // Written straight into the table, the way the other phone writes it, and
  // brought in by the re-read a return to the foreground asks for.
  await seedE2EEvents(petId, [
    {
      kind: "walk",
      occurredAt: new Date(morning.getTime() + 2 * 60 * 60_000),
      durationMinutes: 30,
    },
  ]);

  const watching = movedAtAll(page, 3_000);
  await comeBackToTheApp(page);
  await expect(page.getByTestId("home-goal-measure")).toHaveText(
    "1h en 2 paseos",
  );
  expect(await watching, "a reload is not an action").toBe(false);
});
