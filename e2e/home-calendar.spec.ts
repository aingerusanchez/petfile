/**
 * El calendario del mes, lo que marca cada día, y el cumpleaños.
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
  backgroundOf,
  barIn,
  clearDayViewPets,
  closeCalendar,
  lastMonthAt,
  openLastMonth,
  pageBackOneMonth,
  seedDayViewPet,
  typeWalk,
} from "./home-helpers";
import { colors } from "../components/ui/tokens";

/** El registro del día necesita `0006_events_weights_treatments.sql`. */
let ready = false;

test.beforeAll(async () => {
  ready = await eventsTableExists();
});

test.beforeEach(seedDayViewPet);

test.afterAll(clearDayViewPets);

test("opens the calendar from the date and says what each day carried", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);

  // Medication is not on the floating button, so it is there before the page.
  await resetE2EPets();
  const petId = await seedE2EPet({ exercise_goal_minutes: 60 });
  await seedE2EEvents(petId, [
    { kind: "medication", occurredAt: yesterday, what: "Apoquel" },
  ]);
  await seedSession(page);
  await page.goto("/");

  // Put two things on yesterday worth marking, of the two kinds that mark.
  await page.getByTestId("home-prev-day").click();
  await add(page, "incident");
  await page.getByTestId("entry-value").fill("Cojea de la pata");
  await page.getByTestId("entry-save").click();
  await expect(page.getByTestId("home-log")).toContainText("Cojea");
  await expect(page.getByTestId("home-log")).toContainText("Apoquel");

  await page.getByTestId("home-day").click();
  await expect(page.getByTestId("home-calendar")).toBeVisible();

  // The mark is not colour alone: the day says it in words too — and it says
  // both things. The two marks used to collapse into the more severe one,
  // which threw the medication away on the day it mattered most.
  const cal = page.getByTestId("home-calendar");
  await expect(
    cal
      .getByLabel(
        `${yesterday.getDate()}, objetivo sin conseguir, con incidencia, con medicación dada`,
      )
      .first(),
  ).toBeVisible();

  // Both are drawn, each in its own corner. One day carries them, so one of
  // each is on screen.
  await expect(page.getByTestId("calendar-mark-incident")).toHaveCount(1);
  await expect(page.getByTestId("calendar-mark-medication-full")).toHaveCount(
    1,
  );

  // The legend names every mark, so none of them is colour alone.
  for (const name of [
    "Día cumplido",
    "Medicación",
    "Enfermedad",
    "Incidencia",
  ]) {
    await expect(page.getByTestId("home-calendar")).toContainText(name);
  }

  // Two lines by meaning: the day's goal, then health.
  const size = page.viewportSize()!;
  await page.setViewportSize({ width: 390, height: 780 });
  const lineOf = async (name: string) =>
    (await page
      .getByTestId("home-calendar")
      .getByText(name, { exact: true })
      .boundingBox())!.y;
  // Health may still wrap on its own here; it never climbs beside the goal.
  const goals = await lineOf("Día cumplido");
  expect(await lineOf("Día de campeonato")).toBe(goals);
  for (const name of ["Medicación", "Enfermedad", "Incidencia"]) {
    expect(await lineOf(name)).toBeGreaterThan(goals);
  }
  await page.setViewportSize(size);

  // Choosing a day navigates and closes.
  // Scoped to the calendar: a bare "10," also matches an entry logged at
  // 13:10, which is a collision the wall clock decides.
  await cal
    .getByLabel(`${yesterday.getDate()},`, { exact: false })
    .first()
    .click();
  await expect(page.getByTestId("home-calendar")).toBeHidden();
  await expect(page.getByTestId("home-title")).toHaveText("Ayer");
});

/**
 * **The confetti belongs to the top tier, and to nothing else.**
 *
 * It used to fire at the goal. The two tiers moved it: Tier 1 is what an
 * ordinary day reaches — most days clear it — and the everyday is not
 * celebrated. A goal met turns the bar Aqua and says so under it; the party
 * is kept for the day that doubles it, which is the one worth marking on the
 * calendar.
 */
test("throws confetti for the walk that doubles the goal, and only that one", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  // Each walk below ends at a "now" this test owns and begins that many
  // minutes before it, so the longest is 45 minutes and has to be today.
  const now = new Date();
  test.skip(
    new Date(now.getTime() - 45 * 60_000).getDate() !== now.getDate(),
    "45 minutes ago is still yesterday",
  );

  await seedSession(page);
  await page.goto("/");
  await expect(page.getByTestId("celebration")).toBeHidden();

  // 45 of the 60-minute goal: close, and not there.
  await add(page, "walk");
  await typeWalk(page, now, 45);
  await page.getByTestId("entry-save").click();
  await expect(page.getByTestId("home-goal")).toContainText("45 min");
  await expect(page.getByTestId("celebration")).toBeHidden();
  // **Waited on the rows, and the measure is no longer enough.** A walk
  // written by hand holds the day's new total the moment the server
  // accepts it, so the sentence above is answered before the re-read lands
  // — and the threshold this test is about is computed from the rows. The
  // log's entry count is the one assertion only the re-read can satisfy;
  // without it the next entry is filed against the day before this one.
  await expect(page.locator('[data-testid^="home-entry-"]')).toHaveCount(1);

  // The walk that reaches the goal. The bar says so and nothing falls.
  await add(page, "walk");
  await typeWalk(page, now, 15);
  await page.getByTestId("entry-save").click();
  await expect(page.getByTestId("home-goal-met")).toHaveText("Día cumplido");
  // Read as it is written: neither tier has a spoken form of its own.
  await expect(page.getByTestId("home-goal-met")).not.toHaveAttribute(
    "aria-label",
    /.+/,
  );
  await expect(page.getByTestId("celebration")).toBeHidden();
  await expect(page.locator('[data-testid^="home-entry-"]')).toHaveCount(2);

  // Most of the way through lap two, still nothing.
  await add(page, "walk");
  await typeWalk(page, now, 45);
  await page.getByTestId("entry-save").click();
  await expect(page.getByTestId("home-goal")).toContainText(
    "1h 45m en 3 paseos",
  );
  await expect(page.getByTestId("celebration")).toBeHidden();
  await expect(page.locator('[data-testid^="home-entry-"]')).toHaveCount(3);

  // And the walk that doubles it.
  await add(page, "walk");
  await typeWalk(page, now, 15);
  await page.getByTestId("entry-save").click();
  await expect(page.getByTestId("home-goal-met")).toHaveText(
    "Día de campeonato",
  );
  await expect(page.getByTestId("celebration")).toBeVisible();

  // It reads as decoration, not as content: nothing to announce, nothing to
  // tap through.
  await expect(page.getByTestId("celebration")).toHaveAttribute(
    "aria-hidden",
    "true",
  );

  await page.reload();
  await expect(page.getByTestId("home-goal")).toContainText(
    "Día de campeonato",
  );
  await expect(page.getByTestId("celebration")).toBeHidden();

  // A further walk on a day already doubled does not celebrate again.
  await add(page, "walk");
  await typeWalk(page, now, 15);
  await page.getByTestId("entry-save").click();
  await expect(page.getByTestId("home-goal")).toContainText("2h 15m");
  await expect(page.getByTestId("celebration")).toBeHidden();
});

test("does not celebrate a day that has passed, however far it got", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  await seedSession(page);
  await page.goto("/");

  await page.getByTestId("home-prev-day").click();
  // Two hours on yesterday, where any time of day has already happened —
  // double the 60-minute goal, so it reaches the one tier that celebrates.
  for (const [from, to] of [
    ["09:00", "10:00"],
    ["10:00", "11:00"],
  ]) {
    await add(page, "walk");
    await page.getByTestId("entry-from").fill(from);
    await page.getByTestId("entry-to").fill(to);
    await page.getByTestId("entry-save").click();
  }

  // Yesterday is doubled, and filling in a day that has gone is bookkeeping
  // rather than an achievement.
  await expect(page.getByTestId("home-goal-met")).toHaveText(
    "Día de campeonato",
  );
  await expect(page.getByTestId("celebration")).toBeHidden();
});

test("carries the marks with it when the month is paged", async ({ page }) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  await resetE2EPets();
  const petId = await seedE2EPet({ exercise_goal_minutes: 60 });
  // The 12th of last month: an incident, so the day carries a mark that can
  // only come from that month's own fetch.
  const lastMonth = new Date();
  lastMonth.setDate(1);
  lastMonth.setMonth(lastMonth.getMonth() - 1);
  lastMonth.setDate(12);
  lastMonth.setHours(10, 0, 0, 0);
  await seedE2EEvents(petId, [
    { kind: "incident", occurredAt: lastMonth, what: "Cojeaba" },
  ]);

  await seedSession(page);
  await page.goto("/");
  await page.getByTestId("home-day").click();
  await expect(page.getByTestId("home-calendar")).toBeVisible();
  await expect(page.getByTestId("calendar-mark-incident")).toHaveCount(0);

  // Page back a month with the library's own arrow, the way anybody looking
  // for "which day did he have diarrhoea?" would. That arrow changes the
  // month without calling `onMonthChange`, so a per-month fetch never learned
  // it had to run — and every cell fell through to the unlogged branch, the
  // calendar asserting that nothing happened all month.
  await pageBackOneMonth(page);

  // The month on screen must be the month the marks belong to. Falling
  // through to the unlogged branch would have the calendar assert that
  // nothing happened all month, which is worse than showing nothing.
  await expect(page.getByTestId("calendar-mark-incident")).toHaveCount(1);
  // And it says which day in words, not by position in the grid.
  await expect(
    page
      .getByTestId("home-calendar")
      .getByLabel("12, objetivo sin conseguir, con incidencia", {
        exact: false,
      })
      .first(),
  ).toBeVisible();
});

test("marks a double day in the accent and an ordinary one in Aqua", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  // Against a 120 goal: one minute short, the goal and a little over, exactly
  // the goal, exactly double, and well past it. The two exact days are the
  // boundaries, the ones that tell a `>=` from a `>` — and the day view says
  // the same about each of them.
  //
  // **The pet is born on the 1st of January, not on its default.** The default
  // birth date is the 14th of September, and a month that has a birthday in it
  // draws a cake on that day — one of the five days seeded here, in the one
  // month of the year this spec would otherwise run in.
  await resetE2EPets();
  const petId = await seedE2EPet({
    birth_date: "2025-01-01",
    exercise_goal_minutes: 120,
  });
  await seedE2EEvents(
    petId,
    [
      [12, 119],
      [13, 130],
      [14, 240],
      [15, 260],
      [16, 120],
    ].map(([day, minutes]) => ({
      kind: "walk" as const,
      occurredAt: lastMonthAt(day),
      durationMinutes: minutes,
    })),
  );

  await seedSession(page);
  await page.goto("/");
  await openLastMonth(page);

  // Said in the day view's own words, so the mark is not colour alone — and
  // the top tier is called what the day view calls it.
  await expect(barIn(page, "13, día cumplido")).toBeVisible();
  await expect(barIn(page, "14, día de campeonato")).toBeVisible();
  await expect(barIn(page, "15, día de campeonato")).toBeVisible();
  await expect(barIn(page, "16, día cumplido")).toBeVisible();
  await expect(
    page
      .getByTestId("home-calendar")
      .getByLabel("12, objetivo sin conseguir", { exact: true })
      .first(),
  ).toBeVisible();
  await expect(barIn(page, "12, objetivo sin conseguir")).toHaveCount(0);

  // The Shared Mark Rule: Aqua for the goal, Aurora Boreal for double — the
  // two colours the day view's bar wears for the same two states.
  expect(await backgroundOf(barIn(page, "13, día cumplido"))).toBe(
    colors.accent,
  );
  expect(await backgroundOf(barIn(page, "14, día de campeonato"))).toBe(
    colors.accentFocus,
  );
  // Exactly the goal is Tier 1, not short of it: the twin of the 240 day.
  expect(await backgroundOf(barIn(page, "16, día cumplido"))).toBe(
    colors.accent,
  );
  expect(await backgroundOf(barIn(page, "15, día de campeonato"))).toBe(
    colors.accentFocus,
  );

  // The legend names both, in the same words and the same colours, so neither
  // swatch is something to guess at.
  const legend = page.getByTestId("home-calendar");
  await expect(legend).toContainText("Día de campeonato");
  expect(await backgroundOf(page.getByTestId("calendar-legend-goal"))).toBe(
    colors.accent,
  );
  expect(await backgroundOf(page.getByTestId("calendar-legend-goal-top"))).toBe(
    colors.accentFocus,
  );
});

test("says the top tier in the same words it shows", async ({ page }) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  // **The split is gone, and this is the test that keeps it gone.** "Objetivo
  // conseguido x2" needed a spoken form of its own for one reason: a screen
  // reader says "equis dos", which is not what the mark means. "Día de
  // campeonato" is words already, so the visible and the spoken form are one
  // string again — and a second copy of a name that lives in three places is
  // a name that can drift in one of them. An `aria-label` anywhere on this
  // mark is that copy coming back.
  //
  // Goal 60: today is 130 minutes (doubled), and last month's 13th is 70
  // (Tier 1) beside its 14th at 130 (Tier 2). The pet is born on New Year's
  // Day so no cake lands on a seeded day.
  const earlier = new Date();
  earlier.setHours(0, 1, 0, 0);
  await resetE2EPets();
  const petId = await seedE2EPet({
    birth_date: "2025-01-01",
    exercise_goal_minutes: 60,
  });
  await seedE2EEvents(petId, [
    { kind: "walk", occurredAt: earlier, durationMinutes: 130 },
    { kind: "walk", occurredAt: lastMonthAt(13), durationMinutes: 70 },
    { kind: "walk", occurredAt: lastMonthAt(14), durationMinutes: 130 },
  ]);

  await seedSession(page);
  await page.goto("/");

  // The bar's label: one string, seen and heard.
  const met = page.getByTestId("home-goal-met");
  await expect(met).toHaveText("Día de campeonato");
  await expect(met).not.toHaveAttribute("aria-label", /.+/);

  await openLastMonth(page);
  const calendar = page.getByTestId("home-calendar");

  // The cell says it in the same words, and nothing anywhere says "x2".
  await expect(
    calendar.getByLabel("14, día de campeonato", {
      exact: true,
    }),
  ).not.toHaveCount(0);
  await expect(calendar.getByLabel(/x2/i)).toHaveCount(0);
  await expect(calendar.getByText(/x2/i)).toHaveCount(0);

  // The legend: the same string again, with nothing spoken over it.
  await expect(
    calendar.getByText("Día de campeonato", { exact: true }),
  ).toBeVisible();
  await expect(
    calendar.getByText("Día de campeonato", { exact: true }),
  ).not.toHaveAttribute("aria-label", /.+/);

  // Tier 1 is unchanged, seen and heard.
  await expect(
    calendar.getByLabel("13, día cumplido", { exact: true }),
  ).not.toHaveCount(0);
  await expect(
    calendar.getByText("Día cumplido", { exact: true }),
  ).toBeVisible();
  await expect(
    calendar.getByText("Día cumplido", { exact: true }),
  ).not.toHaveAttribute("aria-label", /.+/);
});

test("a birthday that is also a double day reads as both", async ({ page }) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  // Both marks are Aurora Boreal, which is the point of The Shared Mark Rule
  // and the reason to look: the cake is a watermark behind the number and the
  // bar sits under it, and what keeps them two things is that they never
  // share a pixel.
  const day = lastMonthAt(14);
  const iso = `${day.getFullYear() - 2}-${String(day.getMonth() + 1).padStart(2, "0")}-14`;
  await resetE2EPets();
  const petId = await seedE2EPet({
    birth_date: iso,
    exercise_goal_minutes: 120,
  });
  await seedE2EEvents(petId, [
    { kind: "walk", occurredAt: day, durationMinutes: 260 },
  ]);

  await seedSession(page);
  await page.goto("/");
  await openLastMonth(page);

  // One cell, both facts, in words.
  const label = "14, cumple 2 años, día de campeonato";
  const bar = barIn(page, label);
  await expect(bar).toBeVisible();
  expect(await backgroundOf(bar)).toBe(colors.accentFocus);
  await expect(page.getByTestId("calendar-mark-birthday")).toHaveCount(1);

  // The cake's drawn box ends where the bar's begins. Its base line sits a
  // few dp above that edge, so there is clear ground between the two — and
  // this is the line that moves if the cake is ever made larger.
  const cake = await page
    .getByTestId("calendar-mark-birthday")
    .locator("svg")
    .boundingBox();
  const under = await bar.boundingBox();
  expect(cake).not.toBeNull();
  expect(under).not.toBeNull();
  expect(cake!.y + cake!.height).toBeLessThanOrEqual(under!.y + 0.5);
});

test("waits in the shape of the log, not on the day before it", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  await seedSession(page);
  await page.goto("/");
  await expect(page.getByTestId("home-log-skeleton")).toBeHidden();

  // Hold the day's read open so the waiting state is a state and not a
  // flicker. Without this the assertion is a race the network usually wins.
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/rest/v1/pet_events*", async (route) => {
    await held;
    await route.continue();
  });

  await page.getByTestId("home-prev-day").click();

  // The header moved, and the rows under it did not stay on the day before.
  await expect(page.getByTestId("home-title")).toHaveText("Ayer");
  await expect(page.getByTestId("home-log-skeleton")).toBeVisible();
  await expect(page.getByTestId("home-goal-skeleton")).toBeVisible();
  await expect(page.getByTestId("home-log")).toBeHidden();
  await expect(page.getByTestId("home-goal")).toBeHidden();

  release();
  await expect(page.getByTestId("home-log-skeleton")).toBeHidden();
  await expect(page.getByTestId("home-goal")).toBeVisible();
});

test("walks home from any day with one tap", async ({ page }) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  await seedSession(page);
  await page.goto("/");

  // On today it stays visible and inert rather than vanishing.
  await page.getByTestId("home-day").click();
  await expect(page.getByTestId("calendar-today")).toBeVisible();
  await expect(page.getByTestId("calendar-today")).toHaveAttribute(
    "aria-disabled",
    "true",
  );
  await closeCalendar(page);

  for (let i = 0; i < 4; i++) {
    await page.getByTestId("home-prev-day").click();
  }
  await expect(page.getByTestId("home-title")).not.toHaveText("Hoy");

  await page.getByTestId("home-day").click();
  await expect(page.getByTestId("calendar-today")).not.toHaveAttribute(
    "aria-disabled",
    "true",
  );
  await page.getByTestId("calendar-today").click();

  // It navigates and closes in one tap.
  await expect(page.getByTestId("home-calendar")).toBeHidden();
  await expect(page.getByTestId("home-title")).toHaveText("Hoy");
});

// The library tints its own arrows from the phone: dark on dark in light mode.
test("draws both calendars' arrows in the app's colour on a light phone", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "light" });
  await seedSession(page);

  const arrowsAreDrawn = async () => {
    for (const id of ["btn-prev", "btn-next"]) {
      await expect(page.getByTestId(id).locator("svg")).toHaveAttribute(
        "stroke",
        colors.textPrimary,
      );
    }
  };

  await page.goto("/");
  await page.getByTestId("home-day").click();
  await arrowsAreDrawn();

  await page.goto("/health");
  await page.getByTestId("health-add").click();
  await page.getByTestId("health-add-treatment").click();
  await page.getByTestId("treatment-on-picker").click();
  await arrowsAreDrawn();
});

test("names the birthday and marks it on the calendar", async ({ page }) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  const born = new Date();
  born.setFullYear(born.getFullYear() - 2);
  const iso = `${born.getFullYear()}-${String(born.getMonth() + 1).padStart(2, "0")}-${String(born.getDate()).padStart(2, "0")}`;

  await resetE2EPets();
  await seedE2EPet({ birth_date: iso, exercise_goal_minutes: 60 });
  await seedSession(page);
  await page.goto("/");

  // The day has a name worth more than "Hoy" today, and the date underneath
  // still says which day it is.
  const title = page.getByTestId("home-title");
  await expect(title).toContainText("Cumpleaños de Loki");
  // The emoji is ornament: shown, never spoken.
  await expect(title).toContainText("🎂");
  const spoken = await title.getAttribute("aria-label");
  expect(spoken).toBe("Cumpleaños de Loki");
  await expect(page.getByTestId("home-date")).toContainText("de ");

  // The emptiest moment of the day is the one worth saying something in.
  await expect(page.getByTestId("home-empty")).toContainText(
    "Loki cumple 2 años",
  );

  // And the confetti, once — a year is a threshold, like the exercise goal.
  await expect(page.getByTestId("celebration")).toBeVisible();

  await page.getByTestId("home-day").click();
  await expect(page.getByTestId("calendar-mark-birthday")).toHaveCount(1);

  // **The calendar opens on today, so on the birthday the accent fill lands
  // on the one cell the whole feature exists for.** The watermark behind it
  // is covered; a second copy over the fill is what keeps the cake visible on
  // its own day, and this is the cell that had none.
  await expect(page.getByTestId("calendar-mark-birthday-selected")).toHaveCount(
    1,
  );

  // Not colour or a glyph alone: the day says it in words, with the years.
  await expect(
    page
      .getByTestId("home-calendar")
      .getByLabel(`${born.getDate()}, cumple 2 años`, { exact: false })
      .first(),
  ).toBeVisible();

  // And a day that is not the birthday goes back to its ordinary name.
  await closeCalendar(page);
  await page.getByTestId("home-prev-day").click();
  await expect(page.getByTestId("home-title")).toHaveText("Ayer");
});

test("celebrates the birthday once, not once per open", async ({ page }) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  const born = new Date();
  born.setFullYear(born.getFullYear() - 3);
  const iso = `${born.getFullYear()}-${String(born.getMonth() + 1).padStart(2, "0")}-${String(born.getDate()).padStart(2, "0")}`;

  await resetE2EPets();
  await seedE2EPet({ birth_date: iso, exercise_goal_minutes: 60 });
  await seedSession(page);
  await page.goto("/");
  await expect(page.getByTestId("celebration")).toBeVisible();

  // The year it fired for is remembered on the device, so opening the app
  // again on the same birthday is not a second party.
  await page.reload();
  await expect(page.getByTestId("home-title")).toContainText(
    "Cumpleaños de Loki",
  );
  await expect(page.getByTestId("celebration")).toBeHidden();
});

test("says the birthday on the file's age line too", async ({ page }) => {
  const born = new Date();
  born.setFullYear(born.getFullYear() - 4);
  const iso = `${born.getFullYear()}-${String(born.getMonth() + 1).padStart(2, "0")}-${String(born.getDate()).padStart(2, "0")}`;

  await resetE2EPets();
  await seedE2EPet({ birth_date: iso });
  await seedSession(page);
  await page.goto("/profile");

  // The age is the fact a birthday changes, and the portrait's own corner is
  // already the camera.
  await expect(page.getByTestId("profile-age")).toContainText("Hoy cumple");
  await expect(page.getByTestId("profile-age")).toContainText("4 años");

  // The cake beside it is a control, not a decoration: once a year, pressing
  // it throws the confetti again on purpose.
  const cake = page.getByTestId("profile-birthday");
  await expect(cake).toHaveAttribute("aria-label", "Celebrarlo otra vez");
  await expect(page.getByTestId("celebration")).toBeHidden();
  await cake.click();
  await expect(page.getByTestId("celebration")).toBeVisible();

  // The countdown and the day itself never share the screen: the age line
  // takes over, so the arrival is a change of voice rather than one more line.
  await expect(page.getByTestId("profile-countdown")).toBeHidden();
});

test("counts down the fortnight before the birthday, and no longer", async ({
  page,
}) => {
  const inDays = (days: number) => {
    const d = new Date();
    d.setDate(d.getDate() + days);
    d.setFullYear(d.getFullYear() - 3);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };

  await resetE2EPets();
  await seedE2EPet({ birth_date: inDays(15) });
  await seedSession(page);
  await page.goto("/profile");
  await expect(page.getByTestId("profile-countdown")).toHaveText(
    "Quedan 15 días para su cumpleaños",
  );

  // The day before says it the way a person would.
  await resetE2EPets();
  await seedE2EPet({ birth_date: inDays(1) });
  await page.reload();
  await expect(page.getByTestId("profile-countdown")).toHaveText(
    "Mañana es su cumpleaños",
  );

  // A day further out is trivia, not a reminder.
  await resetE2EPets();
  await seedE2EPet({ birth_date: inDays(16) });
  await page.reload();
  await expect(page.getByTestId("profile-title")).toBeVisible();
  await expect(page.getByTestId("profile-countdown")).toBeHidden();
});

test("forgets the length with the start it was read from", async ({ page }) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  await seedSession(page);
  await page.goto("/");

  // Yesterday, so both times are in the past whatever hour the suite runs at.
  await page.getByTestId("home-prev-day").click();
  await expect(page.getByTestId("home-title")).toContainText("Ayer");

  await add(page, "walk");
  await page.getByTestId("entry-from").fill("09:15");
  await page.getByTestId("entry-to").fill("09:45");
  await expect(page.getByTestId("entry-duration")).toHaveValue("30 min");

  // **Backspaced, not `fill("")`.** A real keyboard fires one change per key,
  // so the field passes through "09:1" and "0" on the way to empty. Only the
  // empty field is a cleared start; the ones before it are mid-typing.
  const from = page.getByTestId("entry-from");
  await from.click();
  for (let i = 0; i < 4; i++) {
    await page.keyboard.press("Backspace");
  }
  await expect(from).not.toHaveValue("");
  await expect(page.getByTestId("entry-duration")).toHaveValue("30 min");
  await page.keyboard.press("Backspace");
  await expect(from).toHaveValue("");

  // With no start the length has nothing left to be read from, and the field
  // cannot be typed into to take it out by hand — so it goes with the start.
  // What is left is an end, which is a valid entry on its own, and Guardar
  // must not file the old length under it.
  await expect(page.getByTestId("entry-duration")).toHaveValue("");
  await page.getByTestId("entry-save").click();
  await expect(page.getByTestId("home-log")).toContainText("09:45");
  await expect(page.getByTestId("home-log")).not.toContainText("30 min");
  await expect(page.getByTestId("home-goal")).toContainText(
    "Loki aún no ha salido",
  );
});

test("keeps every control on the 48dp floor here too", async ({ page }) => {
  await seedSession(page);
  await page.goto("/");

  const floor = async (ids: string[]) => {
    for (const id of ids) {
      const box = await page.getByTestId(id).boundingBox();
      expect(box, `${id} should be visible`).not.toBeNull();
      expect(
        box!.height,
        `${id} is ${box!.height}px tall`,
      ).toBeGreaterThanOrEqual(48);
    }
  };

  await floor(["home-prev-day", "home-next-day", "home-day", "home-add"]);
  await page.getByTestId("home-add").click();
  await floor(["home-add-walk", "home-add-meal", "home-add-incident"]);

  await page.getByTestId("home-add-walk").click();
  await floor([
    "entry-from",
    "entry-to",
    "entry-duration",
    "entry-note",
    "entry-cancel",
    "entry-save",
  ]);
});
