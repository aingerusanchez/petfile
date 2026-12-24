/**
 * El diario: el día, sus cuatro tipos de entrada, y la navegación entre días.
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
import { add, clearDayViewPets, seedDayViewPet } from "./home-helpers";

/** El registro del día necesita `0006_events_weights_treatments.sql`. */
let ready = false;

test.beforeAll(async () => {
  ready = await eventsTableExists();
});

test.beforeEach(seedDayViewPet);

test.afterAll(clearDayViewPets);

/**
 * Medication is not on the floating button, so an entry of that kind is
 * seeded: a loose one, with no course behind it. Call it before `goto`.
 */
async function seedMedication() {
  await resetE2EPets();
  const petId = await seedE2EPet({ exercise_goal_minutes: 60 });
  await seedE2EEvents(petId, [
    { kind: "medication", occurredAt: new Date(), what: "Apoquel" },
  ]);
}

test("shows the day, the goal and a way to log each kind", async ({ page }) => {
  await seedSession(page);
  await page.goto("/");

  await expect(page.getByTestId("home-title")).toHaveText("Hoy");
  await expect(page.getByTestId("home-date")).not.toBeEmpty();

  // Nothing walked yet, and the measure says so without naming a ceiling.
  // The goal reaches the screen as the bar, which only a pet with one gets.
  await expect(page.getByTestId("home-goal-measure")).toHaveText(
    "Loki aún no ha salido",
  );
  await expect(page.getByTestId("home-goal-ground")).toBeVisible();

  // The kinds are behind the floating action, near the thumb, and the page
  // shows none of them until it is asked.
  await expect(page.getByTestId("home-add-walk")).toBeHidden();
  await page.getByTestId("home-add").click();
  for (const kind of ["walk", "meal", "incident"]) {
    await expect(page.getByTestId(`home-add-${kind}`)).toBeVisible();
  }
  // A dose is marked from its course, never typed in from here.
  await expect(page.getByTestId("home-add-medication")).toHaveCount(0);

  // Four ways out; the scrim is one of them.
  await page.getByTestId("home-add-scrim").click();
  await expect(page.getByTestId("home-add-walk")).toBeHidden();
});

test("keeps the screen standing when the log cannot be read", async ({
  page,
}) => {
  test.skip(ready, "only reachable while 0006 is unapplied");

  await seedSession(page);
  await page.goto("/");

  // One component's failure must not block the whole interface: the header,
  // the goal and the three actions all come from the pet and stay.
  await expect(page.getByTestId("home-log-error")).toBeVisible();
  await expect(page.getByTestId("home-title")).toBeVisible();
  await expect(page.getByTestId("home-add")).toBeVisible();
});

test("logs a walk from its two ends and counts it toward the goal", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  await seedSession(page);
  await page.goto("/");

  // On yesterday, where a fixed morning time has already happened whatever
  // hour the suite runs at. See "reads the day forwards" for the whole story.
  await page.getByTestId("home-prev-day").click();
  await expect(page.getByTestId("home-title")).toContainText("Ayer");

  await expect(page.getByTestId("home-empty")).toBeVisible();
  await expect(page.getByTestId("home-goal")).toContainText(
    "Loki aún no ha salido",
  );

  await add(page, "walk");

  // The END comes prefilled with now — the entry happens after getting home,
  // so "now" is when the walk finished. The other two open empty, because a
  // proposed duration would be a fabricated walk one tap away.
  await expect(page.getByTestId("entry-to")).not.toBeEmpty();
  await expect(page.getByTestId("entry-from")).toBeEmpty();
  await expect(page.getByTestId("entry-duration")).toBeEmpty();

  await page.getByTestId("entry-from").fill("09:15");
  await page.getByTestId("entry-to").fill("09:45");

  // The duration is derived, which is the whole point of asking for the ends,
  // and so it is shown rather than typed.
  await expect(page.getByTestId("entry-duration")).toHaveValue("30 min");
  await expect(page.getByTestId("entry-duration")).not.toBeEditable();

  await page.getByTestId("entry-note").fill("Tranquilo, sin tirones");
  await page.getByTestId("entry-save").click();

  await expect(page.getByTestId("home-log")).toBeVisible();
  await expect(page.getByTestId("home-log")).toContainText("09:15");
  await expect(page.getByTestId("home-log")).toContainText("Paseo");
  await expect(page.getByTestId("home-log")).toContainText("30 min");
  await expect(page.getByTestId("home-log")).toContainText("sin tirones");

  // The walk's minutes are the one thing the day view computes from, and
  // the sentence says how many walks they came in.
  await expect(page.getByTestId("home-goal")).toContainText(
    "30 min en 1 paseo",
  );
});

test("re-derives the duration when either time is corrected", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  await seedSession(page);
  await page.goto("/");

  // On yesterday, where a fixed morning time has already happened whatever
  // hour the suite runs at. See "reads the day forwards" for the whole story.
  await page.getByTestId("home-prev-day").click();
  await expect(page.getByTestId("home-title")).toContainText("Ayer");

  await add(page, "walk");
  await page.getByTestId("entry-from").fill("10:00");
  await page.getByTestId("entry-to").fill("10:45");
  await expect(page.getByTestId("entry-duration")).toHaveValue("45 min");

  // Correcting either time re-reads the duration from the two of them, in the
  // readable form once it passes the hour.
  await page.getByTestId("entry-to").fill("11:15");
  await expect(page.getByTestId("entry-duration")).toHaveValue("1h 15m");
  await page.getByTestId("entry-from").fill("10:15");
  await expect(page.getByTestId("entry-duration")).toHaveValue("1h");

  // And nothing the duration does reaches back into a time: the field is not
  // typed into, so the two times the tutor wrote are the only way in.
  await expect(page.getByTestId("entry-from")).toHaveValue("10:15");
  await expect(page.getByTestId("entry-to")).toHaveValue("11:15");

  await page.getByTestId("entry-save").click();
  await expect(page.getByTestId("home-log")).toContainText("10:15");
  await expect(page.getByTestId("home-log")).toContainText("1h");
});

test("reopens an entry to correct it", async ({ page }) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  await seedSession(page);
  await page.goto("/");

  // On yesterday, where a fixed morning time has already happened whatever
  // hour the suite runs at. See "reads the day forwards" for the whole story.
  await page.getByTestId("home-prev-day").click();
  await expect(page.getByTestId("home-title")).toContainText("Ayer");

  await add(page, "meal");
  await page.getByTestId("entry-time").fill("08:00");
  await page.getByTestId("entry-value").fill("Pienso, 200 g");
  await page.getByTestId("entry-save").click();
  await expect(page.getByTestId("home-log")).toContainText("Pienso, 200 g");

  // The row is the way back in, and the sheet says it is an edit.
  await page.getByTestId("home-log").getByRole("button").first().click();
  await expect(page.getByTestId("entry-title")).toHaveText("Editar comida");
  await expect(page.getByTestId("entry-value")).toHaveValue("Pienso, 200 g");
  await expect(page.getByTestId("entry-time")).toHaveValue("08:00");

  await page.getByTestId("entry-value").fill("Pienso, 250 g");
  await page.getByTestId("entry-save").click();

  await expect(page.getByTestId("home-log")).toContainText("Pienso, 250 g");
  // A correction, not a second entry.
  await expect(page.getByTestId("home-log")).not.toContainText("200 g");
});

test("deletes an entry from its own sheet, asking once", async ({ page }) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  await seedMedication();
  await seedSession(page);
  await page.goto("/");

  await expect(page.getByTestId("home-log")).toContainText("Apoquel");

  await page.getByTestId("home-log").getByRole("button").first().click();
  // Delete is in the sheet, never in the list: a row in a scrolling list is a
  // mis-tap waiting to happen.
  await page.getByTestId("entry-delete").click();
  await expect(page.getByTestId("entry-delete-dialog")).toContainText(
    "Desaparece del diario y deja de contar para ese día.",
  );

  // And backing out of the question leaves the entry alone.
  await page.getByTestId("entry-delete-cancel").click();
  await expect(page.getByTestId("entry-delete")).toBeVisible();

  await page.getByTestId("entry-delete").click();
  await page.getByTestId("entry-delete-confirm").click();

  await expect(page.getByTestId("home-empty")).toBeVisible();
});

test("an old medication entry can still be read, corrected and deleted", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  await seedMedication();
  await seedSession(page);
  await page.goto("/");

  const log = page.getByTestId("home-log");
  await expect(log).toContainText("Medicación");
  await expect(log).toContainText("Apoquel");

  await log.getByRole("button").first().click();
  await expect(page.getByTestId("entry-title")).toHaveText("Editar medicación");
  await expect(page.getByTestId("entry-value")).toHaveValue("Apoquel");
  await expect(page.getByTestId("stool-toggle")).toBeHidden();
  await page.getByTestId("entry-value").fill("Atopica");
  await page.getByTestId("entry-save").click();

  await expect(log).toContainText("Atopica");
  await expect(log).not.toContainText("Apoquel");

  await log.getByRole("button").first().click();
  await page.getByTestId("entry-delete").click();
  await page.getByTestId("entry-delete-confirm").click();

  await expect(page.getByTestId("home-empty")).toBeVisible();
});

test("takes a time typed without the colon a number pad has not got", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  await seedSession(page);
  await page.goto("/");

  // On yesterday, where 09:00 has already happened whatever hour the suite
  // runs at. See "reads the day forwards".
  await page.getByTestId("home-prev-day").click();
  await expect(page.getByTestId("home-title")).toContainText("Ayer");

  await add(page, "walk");
  const to = page.getByTestId("entry-to");

  // Android's number pad offers digits and nothing else, so "900" has to be
  // first-class input. The last two digits are the minutes.
  await to.fill("");
  await to.pressSequentially("900");
  await expect(to).toHaveValue("900");

  // The colon arrives when focus leaves — the one correction the platform
  // honours. Inserting it as the digits arrive does not work on the device:
  // a focused TextInput on Android ignores a value JS rewrites.
  await page.getByTestId("entry-note").click();
  await expect(to).toHaveValue("09:00");

  await page.getByTestId("entry-save").click();
  await expect(page.getByTestId("home-log")).toContainText("09:00");
});

test("refuses an end that comes before its start", async ({ page }) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  await seedSession(page);
  await page.goto("/");

  // On yesterday, so the only thing wrong with these two times is their
  // order. Run before ten in the morning, both are also in the future, and
  // the sheet says so first — a correct message about the wrong problem.
  await page.getByTestId("home-prev-day").click();
  await expect(page.getByTestId("home-title")).toContainText("Ayer");

  await add(page, "walk");
  await page.getByTestId("entry-to").fill("09:00");
  await page.getByTestId("entry-from").fill("10:00");
  await page.getByTestId("entry-save").click();

  await expect(page.getByTestId("entry-from-error")).toHaveText(
    "Tiene que ser antes de la hora de vuelta",
  );
});

test("still logs a walk nobody timed", async ({ page }) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  await seedSession(page);
  await page.goto("/");

  // On yesterday, where 08:30 has already happened whatever time the suite
  // runs at. See "reads the day forwards".
  await page.getByTestId("home-prev-day").click();
  await expect(page.getByTestId("home-title")).toContainText("Ayer");

  await add(page, "walk");
  await page.getByTestId("entry-to").fill("08:30");
  await page.getByTestId("entry-save").click();

  // A walk with only an end is a valid entry: it still happened, and the end
  // is the only time anybody wrote down.
  await expect(page.getByTestId("home-log")).toContainText("08:30");
  // **No length, so it is in neither half of the sentence.** The count is
  // the walks the minutes came in, and this one brought none of either.
  await expect(page.getByTestId("home-goal")).toContainText(
    "Loki aún no ha salido",
  );
});

test("records several stools on one walk, the second in one tap", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  await seedSession(page);
  await page.goto("/");

  await add(page, "walk");

  // Nothing is offered until it is asked for: the walk costs no extra space
  // and no extra decision unless somebody reaches for it.
  await expect(page.getByTestId("stool-add-2")).toBeHidden();

  // The button reveals; the palette adds. No default is ever written.
  await page.getByTestId("stool-toggle").click();
  await page.getByTestId("stool-add-2").click();
  await expect(page.getByTestId("stool-token-0")).toContainText("Perfecta");

  // The palette stays open **and stays put**, so the second costs one tap on
  // the same spot. A bottom sheet grows upward, so anything appearing below
  // it would lift it out from under the thumb — on the device that tap landed
  // on whatever had taken its place.
  const before = await page.getByTestId("stool-add-4").boundingBox();
  await page.getByTestId("stool-add-4").click();
  const after = await page.getByTestId("stool-add-4").boundingBox();
  expect(after?.y).toBe(before?.y);

  await page.getByTestId("entry-save").click();

  const row = page.getByTestId("home-log").getByRole("button").first();
  await expect(row).toHaveAttribute(
    "aria-label",
    /2 kakas: perfecta, sin forma/,
  );
});

test("runs the scale toward the thumb, and keeps it on one row", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  await seedSession(page);
  await page.goto("/");
  await add(page, "walk");
  await page.getByTestId("stool-toggle").click();

  // 5 to 1, so "Perfecta" — the one tapped on almost every walk — sits near
  // the hand rather than across the phone from it.
  const xs = await Promise.all(
    [5, 4, 3, 2, 1].map(async (value) => {
      const box = await page.getByTestId(`stool-add-${value}`).boundingBox();
      return box?.x ?? 0;
    }),
  );
  expect(xs).toEqual([...xs].sort((a, b) => a - b));

  // The ideal is marked, because a five-point scale reads as one-ended and
  // the assumption is that the best is whatever is furthest from diarrhoea.
  await expect(page.getByTestId("stool-add-2")).toHaveAttribute(
    "aria-label",
    /Es la buena/,
  );
  await expect(page.getByTestId("stool-add-5")).not.toHaveAttribute(
    "aria-label",
    /Es la buena/,
  );

  // One row, never wrapped: a wrapped row moves the options between taps.
  const ys = await Promise.all(
    [5, 4, 3, 2, 1].map(async (value) => {
      const box = await page.getByTestId(`stool-add-${value}`).boundingBox();
      return box?.y ?? 0;
    }),
  );
  expect(new Set(ys).size).toBe(1);
});

test("undoes a mis-tap with one press on the chip", async ({ page }) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  await seedSession(page);
  await page.goto("/");

  await add(page, "walk");
  await page.getByTestId("stool-toggle").click();
  await page.getByTestId("stool-add-2").click();
  await page.getByTestId("stool-add-2").click();
  await page.getByTestId("stool-add-5").click();

  // Two stools can share a value: removing the first of two "2"s must not
  // take the second with it.
  await page.getByTestId("stool-token-0").click();
  await expect(page.getByTestId("stool-token-0")).toContainText("Perfecta");
  await expect(page.getByTestId("stool-token-1")).toContainText("Diarrea");
  await expect(page.getByTestId("stool-token-2")).toBeHidden();

  // Closing leaves the button and what was collected, and nothing else.
  await page.getByTestId("stool-toggle").click();
  await expect(page.getByTestId("stool-add-2")).toBeHidden();
  await expect(page.getByTestId("stool-token-0")).toBeVisible();
  await expect(page.getByTestId("stool-toggle")).toBeVisible();
});

test("reopens a walk with its stools, and can save without them", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  await seedSession(page);
  await page.goto("/");

  await add(page, "walk");
  await page.getByTestId("stool-toggle").click();
  await page.getByTestId("stool-add-5").click();
  await page.getByTestId("entry-save").click();

  const row = page.getByTestId("home-log").getByRole("button").first();
  await expect(row).toHaveAttribute("aria-label", /una kaka: diarrea/);

  // An edit reopens what was stored rather than an empty field — collapsed,
  // because the tokens are the record and the palette is the tool.
  await row.click();
  await expect(page.getByTestId("stool-token-0")).toContainText("Diarrea");
  await expect(page.getByTestId("stool-add-5")).toBeHidden();

  await page.getByTestId("stool-token-0").click();
  await page.getByTestId("entry-save").click();
  await expect(
    page.getByTestId("home-log").getByRole("button").first(),
  ).not.toHaveAttribute("aria-label", /kaka/);
});

test("will not re-save an entry nobody changed", async ({ page }) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  await seedSession(page);
  await page.goto("/");

  // A *new* entry has nothing to differ from, and an untouched walk is a
  // complete record on purpose: nothing but the time you got back.
  await add(page, "walk");
  await expect(page.getByTestId("entry-save")).not.toHaveAttribute(
    "aria-disabled",
    "true",
  );
  await page.getByTestId("entry-save").click();

  // Reopening it is the profile's situation: pressing save with nothing
  // touched is a write with nothing in it.
  const row = page.getByTestId("home-log").getByRole("button").first();
  await row.click();
  await expect(page.getByTestId("entry-save")).toHaveAttribute(
    "aria-disabled",
    "true",
  );

  // A stool counts as a change, like any other field.
  await page.getByTestId("stool-toggle").click();
  await page.getByTestId("stool-add-2").click();
  await expect(page.getByTestId("entry-save")).not.toHaveAttribute(
    "aria-disabled",
    "true",
  );

  // And taking it away again puts the button back where it was.
  await page.getByTestId("stool-token-0").click();
  await expect(page.getByTestId("entry-save")).toHaveAttribute(
    "aria-disabled",
    "true",
  );
});

test("puts no control inside another, on any sheet", async ({ page }) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  // **Only the web can see this.** React Native has no rule against a
  // pressable inside a pressable, so the defect is invisible on the device and
  // arrives as a hydration warning here: the sheet's scrim gained the
  // accessible name it needed, a `Pressable` with a button role renders as a
  // real `<button>`, and every control in the panel became a button inside a
  // button.
  const complaints: string[] = [];
  page.on("console", (message) => {
    if (
      message.type() === "error" &&
      /descendant|nested/.test(message.text())
    ) {
      complaints.push(message.text().slice(0, 80));
    }
  });

  await seedSession(page);
  await page.goto("/");

  await add(page, "walk");
  await page.getByTestId("stool-toggle").click();
  expect(
    await page.evaluate(
      () => document.querySelectorAll("button button").length,
    ),
  ).toBe(0);
  await page.getByTestId("entry-cancel").click();

  await page.getByTestId("home-day").click();
  await expect(page.getByTestId("home-calendar")).toBeVisible();
  expect(
    await page.evaluate(
      () => document.querySelectorAll("button button").length,
    ),
  ).toBe(0);

  expect(complaints).toEqual([]);
});

test("offers the scale on a walk and nowhere else", async ({ page }) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  await seedSession(page);
  await page.goto("/");

  // A meal and an incident are a moment, not an outing.
  for (const kind of ["meal", "incident"]) {
    await add(page, kind);
    await expect(page.getByTestId("entry-note")).toBeVisible();
    await expect(page.getByTestId("stool-toggle")).toBeHidden();
    await page.getByTestId("entry-cancel").click();
  }

  await add(page, "walk");
  await expect(page.getByTestId("stool-toggle")).toBeVisible();
});

test("logs the other two kinds without touching the goal", async ({ page }) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  await seedSession(page);
  await page.goto("/");

  for (const [kind, what] of [
    ["meal", "Pienso"],
    ["incident", "Cojea de la pata derecha"],
  ] as const) {
    await add(page, kind);
    // Only a walk is asked for as a range; the rest happened at a moment.
    await expect(page.getByTestId("entry-time")).not.toBeEmpty();
    await page.getByTestId("entry-value").fill(what);
    await page.getByTestId("entry-save").click();
    await expect(page.getByTestId("home-log")).toContainText(what);
  }

  // None of them has a duration, so the goal has not moved.
  await expect(page.getByTestId("home-goal")).toContainText(
    "Loki aún no ha salido",
  );
});

test("reads the day forwards", async ({ page }) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  await seedSession(page);
  await page.goto("/");

  // **On yesterday, where every hour has already happened.** The times are
  // fixed because the assertion is about their order, and a fixed morning
  // time is in the future for anybody running the suite before it — the sheet
  // refuses that, correctly, and the ordering assertion then blames the log.
  // A past day has no such edge, and the diary can be written on one.
  await page.getByTestId("home-prev-day").click();
  await expect(page.getByTestId("home-title")).toContainText("Ayer");

  // Logged out of order on purpose: the list is chronological, not
  // most-recently-entered.
  for (const at of ["11:30", "08:00", "09:45"]) {
    await add(page, "meal");
    await page.getByTestId("entry-time").fill(at);
    await page.getByTestId("entry-value").fill(`Comida de ${at}`);
    await page.getByTestId("entry-save").click();
    await expect(page.getByTestId("home-log")).toContainText(`Comida de ${at}`);
  }

  const log = await page.getByTestId("home-log").innerText();
  expect(log.indexOf("08:00")).toBeLessThan(log.indexOf("09:45"));
  expect(log.indexOf("09:45")).toBeLessThan(log.indexOf("11:30"));
});

test("refuses a time that is not one", async ({ page }) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  await seedSession(page);
  await page.goto("/");

  // On yesterday, where a fixed morning time has already happened whatever
  // hour the suite runs at. See "reads the day forwards" for the whole story.
  await page.getByTestId("home-prev-day").click();
  await expect(page.getByTestId("home-title")).toContainText("Ayer");

  await add(page, "walk");
  await page.getByTestId("entry-to").fill("99:99");
  await page.getByTestId("entry-save").click();

  await expect(page.getByTestId("entry-to-error")).toHaveText(
    "Escríbela como 09:15",
  );
});

test("walks back a day and forward again, and never into tomorrow", async ({
  page,
}) => {
  await seedSession(page);
  await page.goto("/");

  await expect(page.getByTestId("home-title")).toHaveText("Hoy");
  // Nothing to log about a day that has not happened.
  await expect(page.getByTestId("home-next-day")).toHaveAttribute(
    "aria-disabled",
    "true",
  );

  await page.getByTestId("home-prev-day").click();
  await expect(page.getByTestId("home-title")).toHaveText("Ayer");
  await expect(page.getByTestId("home-next-day")).not.toHaveAttribute(
    "aria-disabled",
    "true",
  );

  // From two days back a person reaches for the weekday, not "anteayer".
  await page.getByTestId("home-prev-day").click();
  await expect(page.getByTestId("home-title")).toHaveText(
    /^(Lunes|Martes|Miércoles|Jueves|Viernes|Sábado|Domingo)$/,
  );

  await page.getByTestId("home-next-day").click();
  await page.getByTestId("home-next-day").click();
  await expect(page.getByTestId("home-title")).toHaveText("Hoy");
});

test("logs into the day on screen, not into today", async ({ page }) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  await seedSession(page);
  await page.goto("/");

  await page.getByTestId("home-prev-day").click();
  await expect(page.getByTestId("home-empty")).toBeVisible();
  // A past day is not still going, so the empty state cannot say "todavía".
  await expect(page.getByTestId("home-empty")).toContainText(
    "Ese día no se apuntó nada",
  );

  await add(page, "meal");
  // The sheet says which day it writes to: the same form, opened a day back,
  // saves a day back.
  await expect(page.getByTestId("entry-day")).toHaveText(/^Ayer, \d+ de /);
  await page.getByTestId("entry-value").fill("Pienso de ayer");
  await page.getByTestId("entry-save").click();

  await expect(page.getByTestId("home-log")).toContainText("Pienso de ayer");

  // And today does not have it.
  await page.getByTestId("home-next-day").click();
  await expect(page.getByTestId("home-title")).toHaveText("Hoy");
  await expect(page.getByTestId("home-log")).toBeHidden();
});
