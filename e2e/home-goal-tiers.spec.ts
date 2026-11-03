/**
 * Los tonos de la barra, sus tramos, y el barrido al cruzar el objetivo.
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
  closeCalendar,
  colourOf,
  comeBackToTheApp,
  expectMinutes,
  fillColour,
  groundColour,
  seedDayViewPet,
  seedRunningWalk,
  tickMoments,
  toneFrames,
  TURN_MS,
  widthOf,
} from "./home-helpers";
import { colors } from "../components/ui/tokens";

/** El registro del día necesita `0006_events_weights_treatments.sql`. */
let ready = false;

test.beforeAll(async () => {
  ready = await eventsTableExists();
});

test.beforeEach(seedDayViewPet);

test.afterAll(clearDayViewPets);

/**
 * **One bar, two grounds, and the band has to answer both.** Measured on the
 * device: a pale band over the dark track lifts the red channel by 123 and
 * over the recorded fill by 20, so on a day with minutes already banked the
 * band crossed half the bar unseen. Cutting the tone at the junction took the
 * weak half to −67, measured on the phone, and that is what this pins. A
 * second answer was tried alongside it — making the band taller than the bar —
 * and removed: it bought nothing the tone had not already bought, and it
 * coarsened the half that was never broken.
 *
 * The goal is 60 min here and 30 are recorded, so there is a junction in the
 * middle of the bar and both halves exist.
 */
test("takes the opposite tone of each half of the bar it crosses", async ({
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

  const sweep = page.getByTestId("home-goal-sweep");
  await expect(sweep).toBeVisible();

  // Two bands, not one: a dark one over the light recorded fill and the light
  // one over the dark track. A single tone here is the defect coming back.
  const tones = await sweep.evaluate((el) =>
    [...el.querySelectorAll("stop")].map(
      (s) => s.getAttribute("stop-color") ?? "",
    ),
  );
  expect(new Set(tones)).toEqual(
    new Set([colors.onAccent, colors.textPrimary]),
  );

  // And it stays the bar's own height. It used to be measured against the
  // tick, which stood 4 dp proud of the track at each end; the cut that
  // replaced the tick crosses the bar and stops, so the track itself is what
  // the band may not exceed. It was briefly 10 dp and lens-shaped, and that
  // is the regression this holds down.
  const band = await sweep.boundingBox();
  const track = await page.getByTestId("home-goal-ground").boundingBox();
  expect(band, "the band should be drawn").not.toBeNull();
  expect(track, "the track should be drawn").not.toBeNull();
  expect(band!.height).toBeCloseTo(track!.height, 0);
});

test("turns Aqua at the goal and starts the second lap over it", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");
  const { earlier } = tickMoments();
  test.skip(earlier === null, "the first minutes of the day have no room");

  await resetE2EPets();
  const petId = await seedE2EPet({ exercise_goal_minutes: 120 });
  await seedE2EEvents(petId, [
    { kind: "walk", occurredAt: earlier!, durationMinutes: 180 },
  ]);
  await seedSession(page);
  await page.goto("/");

  // 180 of 120 is lap two, half way: the ground is Aqua and the fill violet.
  await expect(page.getByTestId("home-goal-measure")).toContainText(
    "3h en 1 paseo",
  );
  const ground = await groundColour(page);
  const fill = await fillColour(page);
  expect(ground).toBe(colors.accent);
  expect(fill).toBe(colors.accentFocus);

  // Half way along a lap that is as long as the first one, which is the
  // whole visual argument for deriving the top tier as double.
  const across =
    (await widthOf(page, "home-goal-bar")) /
    (await widthOf(page, "home-goal-ground"));
  expect(across).toBeCloseTo(0.5, 2);

  // Lap one is still said in words, because the bar no longer says it alone.
  await expect(page.getByTestId("home-goal-met")).toHaveText("Día cumplido");
});

test("a day exactly at the goal is Aqua with no second lap showing", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");
  const { earlier } = tickMoments();
  test.skip(earlier === null, "the first minutes of the day have no room");

  // 120 of 120: the whole bar Aqua, the violet fill zero-width.
  // Asserts the column the artboard settled: Aqua is still the signal for met.
  await resetE2EPets();
  const petId = await seedE2EPet({ exercise_goal_minutes: 120 });
  await seedE2EEvents(petId, [
    { kind: "walk", occurredAt: earlier!, durationMinutes: 120 },
  ]);
  await seedSession(page);
  await page.goto("/");

  await expect(page.getByTestId("home-goal-measure")).toContainText(
    "2h en 1 paseo",
  );
  expect(await groundColour(page)).toBe(colors.accent);
  // **The foot of lap two, not the head of lap one.** A day that lands on the
  // goal has nothing left for a lap-one fill to say — the whole bar is already
  // Aqua — so the fill wraps to zero and the second lap begins empty.
  expect(await widthOf(page, "home-goal-bar")).toBe(0);
  await expect(page.getByTestId("home-goal-met")).toHaveText("Día cumplido");
});

test("a day past double is violet throughout", async ({ page }) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");
  const { earlier } = tickMoments();
  test.skip(earlier === null, "the first minutes of the day have no room");

  // 260 of 120: ground violet, no further fill.
  await resetE2EPets();
  const petId = await seedE2EPet({ exercise_goal_minutes: 120 });
  await seedE2EEvents(petId, [
    { kind: "walk", occurredAt: earlier!, durationMinutes: 260 },
  ]);
  await seedSession(page);
  await page.goto("/");

  await expect(page.getByTestId("home-goal-measure")).toContainText(
    "4h 20m en 1 paseo",
  );
  expect(await groundColour(page)).toBe(colors.accentFocus);
  // There is no third lap to start, so nothing is painted over the violet.
  expect(await widthOf(page, "home-goal-bar")).toBe(0);
  await expect(page.getByTestId("home-goal-met")).toHaveText(
    "Día de campeonato",
  );
});

test("a day at exactly double is violet throughout, with nothing over it", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");
  const { earlier } = tickMoments();
  test.skip(earlier === null, "the first minutes of the day have no room");

  // 240 of 120: the top of the scale, the other half of the wrap rule that
  // 120 of 120 pins at the bottom. There is no third lap, so the fill is
  // suppressed rather than full.
  await resetE2EPets();
  const petId = await seedE2EPet({ exercise_goal_minutes: 120 });
  await seedE2EEvents(petId, [
    { kind: "walk", occurredAt: earlier!, durationMinutes: 240 },
  ]);
  await seedSession(page);
  await page.goto("/");

  await expect(page.getByTestId("home-goal-measure")).toContainText(
    "4h en 1 paseo",
  );
  expect(await groundColour(page)).toBe(colors.accentFocus);
  expect(await widthOf(page, "home-goal-bar")).toBe(0);
  await expect(page.getByTestId("home-goal-met")).toHaveText(
    "Día de campeonato",
  );
});

/**
 * **Crossing the goal is a pulse that fills the bar with its new ground, left
 * to right.**
 *
 * Two substitutions on one frame read as a cut — the ground gains colour (the
 * empty track to Aqua) and the fill changes hue (Mist to Aurora Boreal) — and
 * v0.18.0 answered that by staggering them 150 ms apart. v0.20.0 replaces the
 * stagger with the gesture: the new ground wipes across the picture the bar
 * had, and the lap underneath — ground and fill together — is substituted
 * when the wipe has arrived. One mechanism for one moment, whatever moved the
 * day over the line.
 *
 * The close covers its own crossing — it paints the whole bar for 760 ms —
 * so the crossing this watches has to be one nothing is drawn over. **That
 * used to be a walk written through the sheet, and it is not any more:** a
 * hand edit that adds minutes now takes the close's own ceremony, grounds
 * and all, which is the whole of the change that moved it. What is left
 * bare is the re-read — the other tutor's walk arriving — and the walk in
 * progress reaching the goal, which cannot be driven here without a clock.
 *
 * **And it watches the curve, not only the travel.** `out(cubic)` travelled
 * too — it was a wipe by every assertion below except the two added with
 * `TURN_MS`, and the tutor still read it as a cut, because it spent nine
 * tenths of itself in the first third of its time.
 */
test("wipes the new ground across the bar when the goal is crossed", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  // **On yesterday, where a fixed morning hour has already happened.** The
  // crossing has to arrive under a block that is already mounted — a tier
  // the day lands on while nobody is looking is the day's tier and not a
  // crossing — so the hour is written first and the 90 minutes that carry
  // 60 of 120 over the goal to 150 come in afterwards.
  await resetE2EPets();
  const petId = await seedE2EPet({ exercise_goal_minutes: 120 });
  await seedSession(page);
  await page.goto("/");
  await page.getByTestId("home-prev-day").click();

  await add(page, "walk");
  await page.getByTestId("entry-from").fill("09:00");
  await page.getByTestId("entry-to").fill("10:00");
  await page.getByTestId("entry-save").click();
  await expect(page.getByTestId("home-goal-measure")).toContainText(
    "1h en 1 paseo",
  );
  expect(await groundColour(page)).toBe(colors.surface);
  expect(await fillColour(page)).toBe(colors.textSecondary);
  // That save has a ceremony of its own now, and it has to be over before
  // the bare crossing is watched for.
  await expect(page.getByTestId("home-goal-close")).toHaveCount(0);
  await expect(page.locator('[data-testid^="home-entry-"]')).toHaveCount(1);

  // Written straight into the table, the way the other phone writes it.
  const crossedAt = new Date();
  crossedAt.setDate(crossedAt.getDate() - 1);
  crossedAt.setHours(10, 0, 0, 0);
  await seedE2EEvents(petId, [
    { kind: "walk", occurredAt: crossedAt, durationMinutes: 90 },
  ]);

  const sampling = toneFrames(page, 4_000);
  await comeBackToTheApp(page);
  const frames = await sampling;

  // Nothing was drawn over the bar: this is the bare crossing, not the close.
  expect(frames.filter((f) => f.closing).length).toBe(0);

  // **It travelled, which is what tells a wipe from a substitution.** The
  // settled bar is the same picture either way; a width that is neither
  // nothing nor the whole track can only come from the interpolation.
  const wiping = frames.filter((f) => f.turn >= 0);
  expect(wiping.length, "the wipe should be mounted").toBeGreaterThan(5);
  expect(
    wiping.filter((f) => f.turn > 0.1 && f.turn < 0.9).length,
    "the wipe should be caught part-way across",
  ).toBeGreaterThan(3);

  // **And it is half across at half time, which is the curve and not the
  // travel.** `Easing.out(Easing.cubic)` passed every assertion above and the
  // tutor still read a real crossing as instant: deceleration alone covers
  // half the bar in about a fifth of its time, so the motion is over before
  // the eye has arrived and the rest is the last pixels crawling. Measured
  // from the wipe's own first frame, so this is the shape of the curve rather
  // than the lateness of the mount, and banded wide because a frame either
  // side of the midpoint is not the point.
  const began = wiping[0].t;
  const middle = wiping.reduce((best, frame) =>
    Math.abs(frame.t - began - TURN_MS / 2) <
    Math.abs(best.t - began - TURN_MS / 2)
      ? frame
      : best,
  );
  expect(
    middle.turn,
    "the wipe should be near the middle of the bar at the middle of its time",
  ).toBeGreaterThan(0.2);
  expect(middle.turn).toBeLessThan(0.8);

  // **And the bar underneath is held at the lap it is leaving, every frame of
  // it.** The ground and the fill are two halves of one picture, so a frame
  // where one has turned and the other has not is the cut this replaces.
  expect(wiping.map((f) => f.ground)).toEqual(wiping.map(() => colors.surface));
  expect(wiping.map((f) => f.fill)).toEqual(
    wiping.map(() => colors.textSecondary),
  );

  // The substitution lands when the wipe has arrived, not before it and not
  // half a second after: `TURN_MS`, with room for the mount and a frame of
  // slack either side. The band is wide on purpose — what catches a wrong
  // *curve* is the midpoint above, and what catches a wipe outliving the
  // close is a unit test on the two constants.
  const turned = frames.findIndex((f) => f.ground === colors.accent);
  expect(turned, "the ground should reach Aqua").toBeGreaterThan(0);
  expect(frames[turned].fill).toBe(colors.accentFocus);
  expect(frames[turned].turn).toBe(-1);
  const crossing = frames[turned].t - began;
  expect(crossing).toBeGreaterThan(TURN_MS - 100);
  expect(crossing).toBeLessThan(TURN_MS + 400);

  // Same end state as before: Aqua under a quarter-lap of violet.
  await expect(page.getByTestId("home-goal-measure")).toContainText(
    "2h 30m en 2 paseos",
  );
  expect(await groundColour(page)).toBe(colors.accent);
  expect(await fillColour(page)).toBe(colors.accentFocus);
  await expect(page.getByTestId("home-goal-met")).toHaveText("Día cumplido");
});

test("crosses the goal with no wipe for a tutor who asked for no animation", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  // The same crossing with motion off. **"Absent" has to mean the whole bar
  // substitutes at once** — the rest of the app collapses an animation to the
  // state it was heading for, and a wipe held at half a bar, or a ground that
  // waits 620 ms for a gesture nobody is drawing, would both be worse than
  // the cut this replaced.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await resetE2EPets();
  await seedE2EPet({ exercise_goal_minutes: 120 });
  await seedSession(page);
  await page.goto("/");
  await page.getByTestId("home-prev-day").click();

  await add(page, "walk");
  await page.getByTestId("entry-from").fill("09:00");
  await page.getByTestId("entry-to").fill("10:00");
  await page.getByTestId("entry-save").click();
  await expect(page.getByTestId("home-goal-measure")).toContainText(
    "1h en 1 paseo",
  );

  await add(page, "walk");
  await page.getByTestId("entry-from").fill("10:00");
  await page.getByTestId("entry-to").fill("11:30");

  const sampling = toneFrames(page, 2_500);
  await page.getByTestId("entry-save").click();
  const frames = await sampling;

  // Nothing was ever drawn over the bar.
  expect(frames.filter((f) => f.turn >= 0).length).toBe(0);

  // And the two halves land together: no frame wears one lap's ground under
  // the other lap's fill.
  const split = frames.filter(
    (f) =>
      (f.ground === colors.accent) !== (f.fill === colors.accentFocus) &&
      f.ground !== "" &&
      f.fill !== "",
  );
  expect(split.map((f) => [f.ground, f.fill])).toEqual([]);

  expect(await groundColour(page)).toBe(colors.accent);
  expect(await fillColour(page)).toBe(colors.accentFocus);
  await expect(page.getByTestId("home-goal-met")).toHaveText("Día cumplido");
});

test("re-reads every tier when the goal is edited under a running walk", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");
  const { earlier } = tickMoments();
  test.skip(earlier === null, "the first minutes of the day have no room");

  // Seed 150 recorded against a 120 goal (lap two), start a walk, change the
  // goal to 300 in Perfil, come back: the bar is lap one at half and
  // nothing is left painted violet. Every tier is derived
  // from the goal the screen is holding right now, and a stale one would show
  // here as a bar still wearing the old lap's colours.
  await resetE2EPets();
  const petId = await seedE2EPet({ exercise_goal_minutes: 120 });
  await seedE2EEvents(petId, [
    { kind: "walk", occurredAt: earlier!, durationMinutes: 150 },
  ]);
  await seedSession(page);
  await page.goto("/");

  await expect(page.getByTestId("home-goal-measure")).toContainText(
    "2h 30m en 1 paseo",
  );
  expect(await groundColour(page)).toBe(colors.accent);
  expect(await fillColour(page)).toBe(colors.accentFocus);

  // **Started from the control, so it is under a minute old** — the stop at
  // the end then discards it as a mis-tap and the recorded total is still the
  // 150 that was seeded, whatever the navigation cost.
  await page.getByTestId("home-goal-control").click();
  await expect(page.getByTestId("home-goal-measure")).toContainText("De paseo");

  await page.goto("/profile");
  await page.getByTestId("profile-edit-health").click();
  await page.getByTestId("profile-exercise-goal").fill("300");
  await page.getByTestId("profile-save").click();
  await expect(page.getByTestId("profile-goal-value")).toHaveText("5h");

  await page.goto("/");
  await expect(page.getByTestId("home-goal-measure")).toContainText("De paseo");

  // 150 of 300 is lap one at half: the empty track under a Mist fill, and
  // not a trace of either violet left anywhere on the bar.
  expect(await groundColour(page)).toBe(colors.surface);
  expect(await fillColour(page)).toBe(colors.textSecondary);
  const across =
    (await widthOf(page, "home-goal-bar")) /
    (await widthOf(page, "home-goal-ground"));
  expect(across).toBeCloseTo(0.5, 2);
  await expect(page.getByTestId("home-goal-met")).toHaveCount(0);

  // And the measure goes back to the day's own minutes once the walk is
  // out of the way. The goal was never in that sentence, so the edit does
  // not reach it — the tiers above are where an edit shows. The shape is
  // what is pinned: a navigation slow enough to close the walk at a
  // minute adds one to each half of it.
  await page.getByTestId("home-goal-control").click();
  await expect(page.getByTestId("home-goal-measure")).toHaveText(
    /^2h 3\dm en [12] paseos?$/,
  );
});

/**
 * **The ground follows the walk in progress, and the label goes with it.**
 *
 * Until v0.20.0 the ground was the tier the *recorded* minutes had reached,
 * and a live segment lapping in grey over an unturned ground was the signal
 * that something had not been saved. That rule is lifted deliberately: the
 * moment the day reaches its goal is the moment the dog did the walking, and
 * the tutor would rather see it then than at the paperwork. A walk left
 * running is still visible in the log's `En marcha` row and in the control's
 * stop glyph.
 *
 * **The bar and the words are one clock.** v0.15.0 went entirely into making
 * them unable to disagree, so `Día cumplido` appears with the ground or the
 * defect is back for as long as the walk runs.
 */
test("follows the walk in progress over the goal, ground and label together", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  // 30 min recorded against a 60-minute goal and a walk 45 minutes old: 75 of
  // 60 is a quarter of the way into lap two, while the *recorded* total is
  // still only half of lap one.
  const now = new Date();
  const earlier = new Date(now);
  earlier.setHours(0, 1, 0, 0);
  const running = new Date(now.getTime() - 45 * 60_000);
  test.skip(
    running.getDate() !== now.getDate() || running <= earlier,
    "45 minutes ago is still yesterday, or before the recorded walk",
  );

  await resetE2EPets();
  const petId = await seedE2EPet({ exercise_goal_minutes: 60 });
  await seedE2EEvents(petId, [
    { kind: "walk", occurredAt: earlier, durationMinutes: 30 },
  ]);
  await seedRunningWalk(page, petId, running);

  await seedSession(page);
  await page.goto("/");
  await expect(page.getByTestId("home-goal-measure")).toContainText("De paseo");

  // **The ground is the tier the day has reached, minutes in progress and
  // all.** The bar is whole and Aqua, and the words under it say so.
  expect(await groundColour(page)).toBe(colors.accent);
  await expect(page.getByTestId("home-goal-met")).toHaveText("Día cumplido");

  // Nothing is celebrated: the confetti is kept for the stop, because during
  // a walk the phone is in a pocket.
  await expect(page.getByTestId("celebration")).toBeHidden();

  const bar = await widthOf(page, "home-goal-ground");
  // **Nothing is recorded on lap two yet**, so there is no saved fill and no
  // junction to mark — the whole of what is drawn over the Aqua is the walk
  // in progress, in lap two's live tone. Its width is the one reading here
  // that moves with the clock: 75 of 60 is a quarter of lap two, and a setup
  // that crossed a minute makes it 76.
  expect(await widthOf(page, "home-goal-bar")).toBe(0);
  expect(await colourOf(page, "home-goal-live")).toBe(colors.accentFocusDim);
  expectMinutes((await widthOf(page, "home-goal-live")) / bar, 15, 16, 60);

  // **And lap one's cut is still on the bar.** The 30 recorded minutes ended
  // halfway through lap one, and the day has since lapped past them; a cut
  // drawn inside the fill would have been emptied along with it, which is the
  // whole reason the cuts are painted over the ground instead. There is no
  // second one: the walk in progress is the day's last walk.
  const cut = page.getByTestId("home-goal-cut");
  await expect(cut).toHaveCount(1);
  const mark = await cut.boundingBox();
  const track = await page.getByTestId("home-goal-ground").boundingBox();
  expect((mark!.x + mark!.width / 2 - track!.x) / bar).toBeCloseTo(0.5, 2);

  // **And the band over a completed lap is gone with the rule it carried.**
  // A lap the ground has not admitted to cannot exist any more: the ground
  // admits to everything the day has walked.
  await expect(page.getByTestId("home-goal-lap")).toHaveCount(0);

  const left = await page.getByTestId("home-goal-ground").boundingBox();
  const segment = await page.getByTestId("home-goal-live").boundingBox();
  expect(segment!.x).toBeCloseTo(left!.x, 0);
});

test("draws no bar at all for a pet with no goal, as before", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");
  const { earlier } = tickMoments();
  test.skip(earlier === null, "the first minutes of the day have no room");

  // The constraint that a tutor without a goal keeps today's behaviour
  // exactly: no bar on the day view, no underline in the calendar, and the
  // measure says what it says on any other day. This is the regression the tiers could
  // silently break, since every new branch keys off a goal that is there.
  await resetE2EPets();
  const petId = await seedE2EPet({ exercise_goal_minutes: null });
  await seedE2EEvents(petId, [
    { kind: "walk", occurredAt: earlier!, durationMinutes: 30 },
  ]);
  await seedSession(page);
  await page.goto("/");

  await expect(page.getByTestId("home-goal-measure")).toHaveText(
    "30 min en 1 paseo",
  );
  await expect(page.getByTestId("home-goal-ground")).toHaveCount(0);
  await expect(page.getByTestId("home-goal-bar")).toHaveCount(0);
  await expect(page.getByTestId("home-goal-met")).toHaveCount(0);

  await page.getByTestId("home-day").click();
  await expect(page.getByTestId("home-calendar")).toBeVisible();
  await expect(page.getByLabel(/día cumplido/)).toHaveCount(0);
  await closeCalendar(page);
});
