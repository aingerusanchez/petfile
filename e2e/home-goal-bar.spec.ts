/**
 * La barra de objetivo mientras se pasea: empezar, parar, cortes y barrido.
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
  hexOf,
  seedDayViewPet,
  seedRunningWalk,
  seedWalksYesterday,
  tickMoments,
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

test("marks the goal met, once", async ({ page }) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  // **Derived from a "now" the test owns.** It filled "10:00", which is in
  // the future for anybody running the suite before ten in the morning — and
  // the sheet refuses a walk that has not happened yet, correctly. The walk
  // is an hour long and has to be today, so within the first hour of the day
  // there is nothing for it to be.
  const now = new Date();
  test.skip(
    new Date(now.getTime() - 60 * 60_000).getDate() !== now.getDate(),
    "an hour ago is still yesterday",
  );

  await seedSession(page);
  await page.goto("/");

  await add(page, "walk");
  await typeWalk(page, now, 60);
  await page.getByTestId("entry-save").click();

  await expect(page.getByTestId("home-goal")).toContainText("Día cumplido");
  // The day's own minutes and the walks they came in. No ceiling: the
  // goal is the bar's business now, not the sentence's.
  await expect(page.getByTestId("home-goal")).toContainText("1h en 1 paseo");

  // **Under the bar, not beside the measure.** The measure row's right slot
  // is the walk control's now, so the label has one home on every day. Both
  // halves are pinned: it is no longer inside the measure, and it sits below
  // the bar rather than above it.
  //
  // **Measured against the ground and not the fill**, because a day exactly
  // on the goal is the foot of lap two: the fill is zero-width, which
  // Playwright reads as invisible. The ground is the bar at its full width
  // whatever the day did.
  await expect(page.getByTestId("home-goal-measure")).not.toContainText(
    "Día cumplido",
  );
  const bar = await page.getByTestId("home-goal-ground").boundingBox();
  const met = await page.getByTestId("home-goal-met").boundingBox();
  expect(bar, "the bar should be visible").not.toBeNull();
  expect(met, "the label should be visible").not.toBeNull();
  expect(met!.y).toBeGreaterThanOrEqual(bar!.y + bar!.height);
});

test("starts a walk and stops it from the goal block", async ({ page }) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  await seedSession(page);
  await page.goto("/");
  await expect(page.getByTestId("home-goal-control")).toBeVisible();
  // Nothing is running, so nothing pulses — and nothing is recorded, so
  // there is no boundary between two walks to cut.
  await expect(page.getByTestId("home-goal-dot")).toHaveCount(0);
  await expect(page.getByTestId("home-goal-cut")).toHaveCount(0);

  const entries = page.locator('[data-testid^="home-entry-"]');
  await expect(entries).toHaveCount(0);

  await page.getByTestId("home-goal-control").click();

  // The measure says so, and the walk is a row in the log like any other —
  // which is what lets the stool in the middle of it be written down. The dot
  // beside it is the same fact in a form that does not depend on how wide the
  // bar's segment is in the walk's first minutes.
  await expect(page.getByTestId("home-goal-measure")).toContainText("De paseo");
  await expect(page.getByTestId("home-goal-dot")).toBeVisible();
  // The first walk of the day has nothing recorded before it, so no junction.
  await expect(page.getByTestId("home-goal-cut")).toHaveCount(0);
  await expect(entries).toHaveCount(1);
  await expect(entries.first()).toContainText("En marcha");

  // The walk survives a reload: the device kept the row's id, and the start
  // is read back from the row.
  await page.reload();
  await expect(page.getByTestId("home-goal-measure")).toContainText("De paseo");
  await expect(entries.first()).toContainText("En marcha");

  // Stopping inside the first minute is a mis-tap, so the row goes with it
  // instead of recording a walk of nothing.
  await page.getByTestId("home-goal-control").click();
  await expect(page.getByTestId("home-goal-measure")).not.toContainText(
    "De paseo",
  );
  await expect(page.getByTestId("home-goal-dot")).toHaveCount(0);
  await expect(page.getByTestId("home-goal-cut")).toHaveCount(0);
  await expect(entries).toHaveCount(0);
  await expect(page.getByTestId("home-goal")).toContainText(
    "Loki aún no ha salido",
  );
});

/**
 * **The bar said how much and not in what trozos, and this is the whole
 * feature.** Three walks, a cut at the end of each of the first two, and none
 * at the end of the third: its end is the fill's own leading edge, which is
 * already drawn. Counted rather than timed — nothing here waits on a clock.
 *
 * 20, 40 and 30 of a 180-minute goal: the cuts land at a ninth and a third of
 * the bar, which also rules out a pair pinned to one end.
 */
test("marks where each walk ended, except the last", async ({ page }) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  await seedWalksYesterday(page, 180, [20, 40, 30]);
  await expect(page.getByTestId("home-goal-measure")).toHaveText(
    "1h 30m en 3 paseos",
  );

  const cuts = page.getByTestId("home-goal-cut");
  await expect(cuts).toHaveCount(2);

  const track = await page.getByTestId("home-goal-ground").boundingBox();
  const first = await cuts.nth(0).boundingBox();
  const second = await cuts.nth(1).boundingBox();
  expect(track, "the track should be drawn").not.toBeNull();
  expect((first!.x + first!.width / 2 - track!.x) / track!.width).toBeCloseTo(
    20 / 180,
    2,
  );
  expect((second!.x + second!.width / 2 - track!.x) / track!.width).toBeCloseTo(
    60 / 180,
    2,
  );

  // **2 dp across, and the bar's own height.** It crosses the bar rather than
  // standing proud of it the way the tick did, because it is painted in the
  // track's own colour: out beyond the bar that colour is nothing against the
  // page. The width is the tick's, measured on the device — one mark, one
  // width.
  expect(first!.width).toBeCloseTo(2, 0);
  expect(first!.height).toBeCloseTo(track!.height, 0);
  expect(first!.y).toBeCloseTo(track!.y, 0);
  // The track's own colour — "here there is nothing" said the way the bar
  // already says it. Not white, which is what the tick was: lighter than both
  // things it separated, about 1.4:1 against Mist.
  const painted = await cuts
    .first()
    .evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(hexOf(painted)).toBe(colors.surface);

  // Decoration to a reader: the measure above says "en 3 paseos", which is
  // the same fact in better words.
  await expect(cuts.first()).toHaveAttribute("aria-hidden", "true");
});

/**
 * **The cuts of a completed lap stay on the bar, and that is what saves the
 * idea in this house.** With a 2 h goal, crossing it is the ordinary day: cuts
 * drawn *inside* the fill would be emptied along with it every time the bar
 * lapped, and a day of four walks would show one mark. Drawn over the ground,
 * they stay.
 *
 * 50, 40, 50 and 20 of a 120-minute goal. The day totals 160, so the bar is on
 * lap two at a third; the three cuts fall at 50/120, 90/120 and — the fourth
 * walk's own start, 140 of 120 — at 20/120, **to the left of the other two**.
 * There is no left-to-right order to read here, and a spec that sorted them
 * would be asserting one.
 */
test("keeps the cuts of a lap the day has already completed", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  await seedWalksYesterday(page, 120, [50, 40, 50, 20]);
  await expect(page.getByTestId("home-goal-measure")).toHaveText(
    "2h 40m en 4 paseos",
  );
  await expect(page.getByTestId("home-goal-met")).toHaveText("Día cumplido");

  const cuts = page.getByTestId("home-goal-cut");
  await expect(cuts).toHaveCount(3);

  const track = await page.getByTestId("home-goal-ground").boundingBox();
  const places = await Promise.all(
    [0, 1, 2].map(async (i) => {
      const box = await cuts.nth(i).boundingBox();
      return (box!.x + box!.width / 2 - track!.x) / track!.width;
    }),
  );
  // In walk order, not position order: the third cut is the second lap's and
  // sits left of the two before it.
  expect(places[0]).toBeCloseTo(50 / 120, 2);
  expect(places[1]).toBeCloseTo(90 / 120, 2);
  expect(places[2]).toBeCloseTo(20 / 120, 2);
});

test("cuts nothing on a day of one walk, which has no boundary", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  // One walk is one stretch of bar with nothing to separate it from: its end
  // is the fill's leading edge and is already drawn.
  await seedWalksYesterday(page, 120, [45]);
  await expect(page.getByTestId("home-goal-measure")).toHaveText(
    "45 min en 1 paseo",
  );
  await expect(page.getByTestId("home-goal-cut")).toHaveCount(0);
});

/**
 * **The cut the tick used to be.** Mist and the live segment's tone sit
 * 1.71:1 apart, and against a 3 h goal the segment is 3.6 dp wide at two
 * minutes, so the mark at the junction is the only thing that says where the
 * recorded minutes end. Retiring the tick had to keep that mark, and this is
 * the spec that says it did: the walk in progress is the last walk of the day,
 * so the boundary before it is the day's last cut.
 *
 * The goal is 60 min here and 30 are recorded, so the junction is the middle
 * of the bar.
 */
test("puts the last cut on the recorded boundary while a walk runs", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  const { earlier, running } = tickMoments();
  test.skip(earlier === null, "the first minutes of the day have no room");

  await resetE2EPets();
  const petId = await seedE2EPet({ exercise_goal_minutes: 60 });
  await seedE2EEvents(petId, [
    { kind: "walk", occurredAt: earlier!, durationMinutes: 30 },
  ]);
  await seedRunningWalk(page, petId, running);

  await seedSession(page);
  await page.goto("/");
  await expect(page.getByTestId("home-goal-measure")).toContainText("De paseo");

  const cut = page.getByTestId("home-goal-cut");
  await expect(cut).toHaveCount(1);
  const bar = await page.getByTestId("home-goal-bar").boundingBox();
  const box = await cut.boundingBox();
  expect(bar, "the recorded fill should be drawn").not.toBeNull();
  expect(box, "the cut should be drawn").not.toBeNull();

  // **Its position tracks the recorded proportion**: the recorded fill's right
  // edge is the junction, and the cut is centred on it. A half-way junction
  // also rules out a mark pinned to either end.
  const junction = bar!.x + bar!.width;
  expect(box!.x + box!.width / 2).toBeCloseTo(junction, 0);
  expect(bar!.width).toBeGreaterThan(0);

  expect(box!.width).toBeCloseTo(2, 0);
  expect(box!.height).toBeCloseTo(bar!.height, 0);

  // Decoration to a reader, the way the dot is.
  await expect(cut).toHaveAttribute("aria-hidden", "true");
});

test("cuts the junction the moment a walk starts, and leaves the layout alone", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  const { earlier } = tickMoments();
  test.skip(earlier === null, "the first minutes of the day have no room");

  await resetE2EPets();
  const petId = await seedE2EPet({ exercise_goal_minutes: 60 });
  await seedE2EEvents(petId, [
    { kind: "walk", occurredAt: earlier!, durationMinutes: 15 },
  ]);

  await seedSession(page);
  await page.goto("/");
  await expect(page.getByTestId("home-goal")).toContainText(
    "15 min en 1 paseo",
  );
  // One recorded walk and nothing after it: no boundary. Starting a walk
  // makes one.
  await expect(page.getByTestId("home-goal-cut")).toHaveCount(0);
  const idle = await page.getByTestId("home-goal").boundingBox();

  await page.getByTestId("home-goal-control").click();
  const cut = page.getByTestId("home-goal-cut");
  await expect(cut).toHaveCount(1);

  // A quarter of the bar: the junction is where 15 of 60 minutes end.
  const bar = await page.getByTestId("home-goal-bar").boundingBox();
  const box = await cut.boundingBox();
  // The block is as wide as the track, so the recorded fill is a quarter of it.
  const idleWidth = idle!.width;
  expect(box!.x + box!.width / 2).toBeCloseTo(bar!.x + bar!.width, 0);
  expect(bar!.width / idleWidth).toBeCloseTo(0.25, 2);

  // **It does not change the block.** The cut is absolutely placed, so the
  // block is the height it was when idle.
  const walking = await page.getByTestId("home-goal").boundingBox();
  expect(walking!.height).toBeCloseTo(idle!.height, 0);
  expect(walking!.y).toBeCloseTo(idle!.y, 0);
});

test("cuts nothing on a day exactly at the goal, where lap two has recorded nothing yet", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  const { earlier, running } = tickMoments();
  test.skip(earlier === null, "the first minutes of the day have no room");

  await resetE2EPets();
  const petId = await seedE2EPet({ exercise_goal_minutes: 60 });
  await seedE2EEvents(petId, [
    { kind: "walk", occurredAt: earlier!, durationMinutes: 60 },
  ]);
  await seedRunningWalk(page, petId, running);

  await seedSession(page);
  await page.goto("/");

  // 60 of 60 is the foot of lap two: the ground is Aqua and the recorded fill
  // over it is empty, with a walk running. The boundary between the recorded
  // walk and the live one falls exactly on the lap line, where the ground
  // already turns and a mark would hang off the track's left edge — so it is
  // withheld because there is nothing there to separate, not because the goal
  // is met. One minute further and it does draw.
  await expect(page.getByTestId("home-goal-measure")).toContainText("De paseo");
  await expect(page.getByTestId("home-goal-met")).toBeVisible();
  await expect(page.getByTestId("home-goal-dot")).toBeVisible();
  await expect(page.getByTestId("home-goal-cut")).toHaveCount(0);
});

test("cuts nothing on the first walk of the day, where nothing is recorded yet", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  // Nothing recorded, so there is no junction: the line would sit on the
  // bar's left edge, 1 dp outside the track, separating nothing from the
  // walk in progress.
  await seedSession(page);
  await page.goto("/");
  await page.getByTestId("home-goal-control").click();
  await expect(page.getByTestId("home-goal-dot")).toBeVisible();
  await expect(page.getByTestId("home-goal-cut")).toHaveCount(0);
});

test("sweeps the bar while a walk runs, and only then", async ({ page }) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  await seedSession(page);
  await page.goto("/");
  await expect(page.getByTestId("home-goal-control")).toBeVisible();
  await expect(page.getByTestId("home-goal-sweep")).toHaveCount(0);
  await page.getByTestId("home-goal-control").click();
  await expect(page.getByTestId("home-goal-sweep")).toBeVisible();
  await expect(page.getByTestId("home-goal-sweep")).toHaveAttribute(
    "aria-hidden",
    "true",
  );
  // **Inside the track, so the track's rounded clip is the band's.** Beside
  // it, the band's own square clip painted square corners into the bar's
  // rounded ends on every pass of every walk.
  const insideTrack = await page
    .getByTestId("home-goal-sweep")
    .evaluate(
      (el) =>
        el.parentElement ===
        document.querySelector('[data-testid="home-goal-bar"]')?.parentElement,
    );
  expect(insideTrack, "the sweep should be a child of the track").toBe(true);
});

test("sweeps nothing for a tutor who asked for no animation", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  await page.emulateMedia({ reducedMotion: "reduce" });
  await seedSession(page);
  await page.goto("/");
  await page.getByTestId("home-goal-control").click();
  // The walk is running — the dot proves the state is real — and the band
  // is absent rather than slow.
  await expect(page.getByTestId("home-goal-dot")).toBeVisible();
  await expect(page.getByTestId("home-goal-sweep")).toHaveCount(0);
});
