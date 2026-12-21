/**
 * La ceremonia de cierre de un paseo, y sus conversiones.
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
  barFrames,
  clearDayViewPets,
  colourOf,
  cutFrames,
  expectMinutes,
  failedReads,
  fillColour,
  groundColour,
  neverCloses,
  seedDayViewPet,
  seedRunningWalk,
  tickMoments,
  toneFrames,
  widthInFlight,
  typeWalk,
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
 * **The close is asserted settled, except where noted.** It runs for 760 ms and
 * Playwright cannot be parked inside it: this file's own header records that
 * `page.clock.setFixedTime` stops Reanimated dead and `install` + `resume`
 * keeps the day view from rendering at all. So what these pin is where the
 * bar comes to rest — the overlay gone, the live marks gone, and the fill
 * holding the tone its props give it. The overlay carries `home-goal-close`,
 * so `toHaveCount(0)` is the settled state.
 *
 * The first of them stops inside the first minute, which deletes the row as a
 * mis-tap, so it pins the other half of the rule too: a close that added no
 * minutes says nothing. The rest write on the walk before stopping it, which
 * closes it at the one minute the column accepts, so each of those is a real
 * close.
 *
 * Where a spec has to see the overlay rather than its absence it arms
 * `page.waitForSelector` before the tap — a settled assertion would retry
 * straight past the 760 ms. What keeps the drawing itself from being
 * deletable in silence is further down the file: `barFrames`, `cutFrames`
 * and `widthInFlight` sample the bar on every frame, the way
 * `shakeTranslation` does.
 */
test("lands a closed walk in the recorded tone, and clears the live segment", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  await seedSession(page);
  await page.goto("/");
  await page.getByTestId("home-goal-control").click();
  await expect(page.getByTestId("home-goal-dot")).toBeVisible();
  await page.getByTestId("home-goal-control").click();
  await expect(page.getByTestId("home-goal-dot")).toHaveCount(0);
  await expect(page.getByTestId("home-goal-close")).toHaveCount(0);
  // The row went with the mis-tap, so the day holds no walks and the bar has
  // nothing to cut.
  await expect(page.getByTestId("home-goal-cut")).toHaveCount(0);
});

test("reminds the tutor of the bags and the treats when a walk starts now", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  await seedSession(page);
  await page.goto("/");

  // A walk typed in afterwards is already over: nothing to remember for it.
  await add(page, "walk");
  await typeWalk(page, new Date(), 10);
  await page.getByTestId("entry-save").click();
  await expect(page.getByTestId("entry-title")).toHaveCount(0);
  await expect(page.getByTestId("toast-info")).toHaveCount(0);

  await page.getByTestId("home-goal-control").click();
  await expect(page.getByTestId("home-goal-dot")).toBeVisible();
  await expect(page.getByTestId("toast-info")).toBeVisible();
});

test("lands the minute a walk that was written on recorded", async ({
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
  await page.getByTestId("entry-save").click();
  await expect(page.getByTestId("entry-title")).toHaveCount(0);

  // Stopped inside the first minute, but written on — so the row is closed at
  // the one minute the column accepts rather than deleted, and that minute is
  // what the close animates.
  //
  // **The one assertion in this file that catches the close in the air, and
  // it is here because nothing else in the suite would notice the whole
  // animation being deleted.** Every other close spec asserts an absence,
  // which an unbuilt overlay satisfies exactly as well as a settled one.
  //
  // **Armed before the tap, because the overlay no longer waits for the
  // reload.** It mounts on the stop and is gone 760 ms later, so a settled
  // assertion afterwards could retry straight past it.
  const mounted = page.waitForSelector('[data-testid="home-goal-close"]', {
    state: "attached",
  });
  await page.getByTestId("home-goal-control").click();
  await mounted;

  // And then it goes, leaving the fill holding the tone it already had.
  await expect(page.getByTestId("home-goal")).toContainText("1 min en 1 paseo");
  await expect(page.getByTestId("home-goal-close")).toHaveCount(0);
  await expect(page.getByTestId("home-goal-dot")).toHaveCount(0);
});

test("does not animate a close onto a day that is not the walk's", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  await seedSession(page);
  await page.goto("/");
  // **Written on before it is stopped, or there is no close to withhold.** A
  // walk stopped inside its first minute is deleted as a mis-tap and adds no
  // minutes, so nothing is recorded and this would pass over a day gate that
  // had been deleted. Written on, the row is closed at a minute instead.
  await page.getByTestId("home-goal-control").click();
  const row = page.locator('[data-testid^="home-entry-"]').first();
  await expect(row).toContainText("En marcha");
  await row.click();
  await page.getByTestId("entry-note").fill("Ha bebido en la fuente");
  await page.getByTestId("entry-save").click();
  await expect(page.getByTestId("entry-title")).toHaveCount(0);
  await page.getByTestId("home-goal-control").click();
  await expect(page.getByTestId("home-goal")).toContainText("1 min en 1 paseo");

  await page.getByTestId("home-prev-day").click();
  await expect(page.getByTestId("home-goal")).toContainText(
    "Loki aún no ha salido",
  );
  // Never, rather than "gone by the time we looked" — the same reason the
  // replay spec below waits to be disappointed. Yesterday's bar would have
  // animated for 760 ms, and a settled assertion would simply retry past it.
  await expect(
    page.waitForSelector('[data-testid="home-goal-close"]', {
      state: "attached",
      timeout: 2000,
    }),
  ).rejects.toThrow();
});

test("does not replay a close on the way back to the day it happened on", async ({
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
  await page.getByTestId("entry-save").click();
  await expect(page.getByTestId("entry-title")).toHaveCount(0);
  await page.getByTestId("home-goal-control").click();
  await expect(page.getByTestId("home-goal")).toContainText("1 min en 1 paseo");

  await page.getByTestId("home-prev-day").click();
  await expect(page.getByTestId("home-goal")).toContainText(
    "Loki aún no ha salido",
  );
  await page.getByTestId("home-next-day").click();
  await expect(page.getByTestId("home-goal")).toContainText("1 min en 1 paseo");

  // **Never, rather than "gone by the time we looked".** The settled
  // assertion the others make cannot tell a replay from no replay here: the
  // overlay would stand for 760 ms and `toHaveCount(0)` would simply retry
  // past it. The block unmounts behind the skeleton while the other day
  // loads, so it comes back with no memory of what it has already played —
  // the close has to have been let go of by then, which is what this waits
  // to be disappointed by.
  await expect(
    page.waitForSelector('[data-testid="home-goal-close"]', {
      state: "attached",
      timeout: 2000,
    }),
  ).rejects.toThrow();
});

test("settles twice when two walks are closed in succession", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  await seedSession(page);
  await page.goto("/");
  // **Each walk is written on before it is stopped, or neither is a close.**
  // A walk stopped inside its first minute is deleted as a mis-tap and adds
  // nothing, so with no note on either this passed with the whole close
  // feature removed — under the one title that claims the double close. Both
  // are real closes now, at the one minute the column accepts, which is what
  // the running total below counts.
  for (const total of [1, 2]) {
    await page.getByTestId("home-goal-control").click();
    const row = page
      .locator('[data-testid^="home-entry-"]')
      .filter({ hasText: "En marcha" });
    await expect(row).toHaveCount(1);
    await row.click();
    await page.getByTestId("entry-note").fill(`Paseo ${total}`);
    await page.getByTestId("entry-save").click();
    await expect(page.getByTestId("entry-title")).toHaveCount(0);
    // Armed before the tap: the overlay mounts on the stop now, so it has to
    // be waited for from before there is anything to wait for.
    const mounted = page.waitForSelector('[data-testid="home-goal-close"]', {
      state: "attached",
    });
    await page.getByTestId("home-goal-control").click();
    // The overlay is mounted for this close, so it was one — and it goes.
    await mounted;
    await expect(page.getByTestId("home-goal")).toContainText(
      `${total} min en ${total} ${total === 1 ? "paseo" : "paseos"}`,
    );
    await expect(page.getByTestId("home-goal-close")).toHaveCount(0);
    await expect(page.getByTestId("home-goal-dot")).toHaveCount(0);
  }
});

/**
 * **The close that used to be about the whole bar, and now lands on lap two.**
 *
 * 60 min recorded against a 60 min goal, and a walk of two minutes on top. On
 * a bar that ended at the goal these minutes fell past its edge; with a second
 * lap above it they have somewhere to go — the fill starts at the foot of lap
 * two, over an Aqua ground, and converts in violet.
 */
test("lands a close on the second lap, over a bar that is already Aqua", async ({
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
  await expect(page.getByTestId("home-goal-measure")).toContainText("De paseo");
  expect(await groundColour(page)).toBe(colors.accent);

  // Two minutes of a 60-minute goal is 3.3% of the bar, so the conversion is
  // caught somewhere inside that — travelled, not simply set.
  const travelled = widthInFlight(
    page,
    "home-goal-close-lap-1-fill",
    0.004,
    0.03,
  );
  await page.getByTestId("home-goal-control").click();
  await travelled;

  await expect(page.getByTestId("home-goal-close")).toHaveCount(0);
  // And the bar is still Aqua underneath, with lap two's violet over it.
  expect(await groundColour(page)).toBe(colors.accent);
  expect(await fillColour(page)).toBe(colors.accentFocus);
});

/**
 * **What the close has left to do once the live minutes have turned the
 * ground: convert the band on the lap the bar is already standing on.**
 *
 * 30 min recorded and a walk of 31 against a 60-minute goal. The day crossed
 * the goal while the walk ran, so the bar is Aqua before the stop is pressed
 * and the only thing still live is a minute of lap two. The close converts
 * exactly that — **and may not re-paint lap one's ground on its way**, which
 * is the one way this change could turn the close into a backwards step: a
 * gesture that started at the recorded minutes would open by putting the
 * empty track back over a bar that turned minutes ago.
 *
 * **And nothing is celebrated.** Tier 1 is the everyday now — most days clear
 * it — and the everyday is not celebrated. The ground turning and the label
 * under the bar are the whole of what a goal met gets.
 */
test("converts the live band on the lap the ground already turned", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  const now = new Date();
  const earlier = new Date(now);
  earlier.setHours(0, 1, 0, 0);
  const running = new Date(now.getTime() - 31 * 60_000);
  test.skip(
    running.getDate() !== now.getDate() || running <= earlier,
    "31 minutes ago is still yesterday, or before the recorded walk",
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
  // **Before the stop the bar has already crossed**: 61 of 60 is a minute
  // into lap two, live minutes and all, so the ground is Aqua and the label
  // is under it with no walk closed.
  await expect.poll(() => groundColour(page)).toBe(colors.accent);
  await expect(page.getByTestId("home-goal-met")).toHaveText("Día cumplido");

  const sampling = barFrames(page, 3_000, "home-goal-close-lap-1-fill");
  await page.getByTestId("home-goal-control").click();
  const { bar, frames } = await sampling;

  // The bar is painted across its whole width from before the press — it is
  // an Aqua ground — so the painted width cannot say where the conversion has
  // got to. The lap's own fill can.
  expect(Math.min(...frames.map((f) => f.painted))).toBeCloseTo(bar, 0);

  // **Aqua on every frame of it.** Lap one's ground is never painted again:
  // the close begins at the foot of lap two, where the bar already stands.
  const ground = frames.filter((f) => f.ground !== "");
  expect(ground.map((f) => f.ground)).toEqual(ground.map(() => colors.accent));
  await expect(page.getByTestId("home-goal-close-lap-0-ground")).toHaveCount(0);

  // And it did convert: the lap-two fill is caught somewhere inside the
  // minute it is converting rather than simply set at the end of it.
  expect(
    frames.filter((f) => f.probe > 0 && f.probe < bar / 60).length,
  ).toBeGreaterThan(3);

  // It comes to rest Aqua, with a minute of lap two in violet over it, and
  // the conclusion said under the bar.
  await expect(page.getByTestId("home-goal-close")).toHaveCount(0);
  await expect(page.getByTestId("home-goal-met")).toHaveText("Día cumplido");
  await expect.poll(() => groundColour(page)).toBe(colors.accent);
  expect(await fillColour(page)).toBe(colors.accentFocus);
  expect(await widthOf(page, "home-goal-bar")).toBeGreaterThan(0);

  // The everyday is not celebrated.
  await expect(page.getByTestId("celebration")).toBeHidden();
});

/**
 * **A close must not arm a tier wipe, and for two years one was armed on
 * almost every stop.**
 *
 * The day's tier dips for exactly one render when `walkingSince` goes null —
 * the hold is set during that render, so the value the tier is computed from
 * is still the recorded total without the walk — and `painted` followed it
 * down. The next render put the tier back and the block read that as a
 * crossing, arming a 700 ms wipe. Nobody ever saw it, because `TURN_MS` sat
 * under `CLOSE_MS` and the whole thing ran and ended beneath the close's own
 * cover. The margin was pinned by a unit test comparing the two constants,
 * which is all a unit test could do: it could say the flash was hidden, never
 * that it did not happen.
 *
 * This says it does not happen. `toneFrames` reports the wipe's own width as
 * a share of the track and `-1` on a frame where it is not mounted, so the
 * claim is simply that no frame of a stop mounts one.
 *
 * **The close has to be caught running or the assertion is vacuous** — a stop
 * that never animated would satisfy it just as well — so the frames are
 * required to contain the cover too. Setup is this file's crossing case: 30
 * recorded against a goal of 60, a 31-minute walk in progress, so the day is
 * a minute into lap two when the stop lands and the recorded total alone is
 * below the goal. That gap is exactly what made the dip two tiers deep.
 */
test("un cierre corriente no arma un barrido debajo", async ({ page }) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  const now = new Date();
  const earlier = new Date(now);
  earlier.setHours(0, 1, 0, 0);
  const running = new Date(now.getTime() - 31 * 60_000);
  test.skip(
    running.getDate() !== now.getDate() || running <= earlier,
    "31 minutes ago is still yesterday, or before the recorded walk",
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
  await expect.poll(() => groundColour(page)).toBe(colors.accent);

  const sampling = toneFrames(page, 2_500);
  await page.getByTestId("home-goal-control").click();
  const frames = await sampling;

  // The close ran, so the frames are of the thing being asserted about.
  expect(frames.filter((f) => f.closing).length).toBeGreaterThan(3);

  // And not one of them mounted the wipe.
  expect(frames.filter((f) => f.turn !== -1)).toEqual([]);

  // It still lands where it did: lap two's ground, a minute of violet on it.
  await expect(page.getByTestId("home-goal-close")).toHaveCount(0);
  await expect(page.getByTestId("home-goal-met")).toHaveText("Día cumplido");
  await expect.poll(() => groundColour(page)).toBe(colors.accent);
  expect(await fillColour(page)).toBe(colors.accentFocus);
});

test("converts a lapped walk without dropping its second band", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  // 50 min recorded against a 60-minute goal and a walk of 30 on top: 80 of
  // 60 is a third of the way into lap two, so before the stop the left third
  // of the bar is wearing lap two's live violet over an Aqua ground.
  //
  // **The painted width is blind to this.** It is the whole bar before the
  // stop and the whole bar throughout the close, so the no-shrink spec cannot
  // see a band inside the paint reverting to the tone underneath it. A point
  // can: sampled at 15% of the bar, the close may hand it from lap two's live
  // violet to lap two's saved violet and to nothing else. A frame of Aqua or
  // of Mist there is the band having been dropped for the first slice of the
  // animation — the smaller version of exactly the backwards step this whole
  // gesture exists to remove.
  const now = new Date();
  const earlier = new Date(now);
  earlier.setHours(0, 1, 0, 0);
  const running = new Date(now.getTime() - 30 * 60_000);
  test.skip(
    running.getDate() !== now.getDate() || running <= earlier,
    "30 minutes ago is still yesterday, or before the recorded walk",
  );

  await resetE2EPets();
  const petId = await seedE2EPet({ exercise_goal_minutes: 60 });
  await seedE2EEvents(petId, [
    { kind: "walk", occurredAt: earlier, durationMinutes: 50 },
  ]);
  await seedRunningWalk(page, petId, running);

  await seedSession(page);
  await page.goto("/");
  await expect(page.getByTestId("home-goal-measure")).toContainText("De paseo");
  // The live band is there before the stop, and reaches past the point this
  // spec watches.
  expect(await colourOf(page, "home-goal-live")).toBe(colors.accentFocusDim);
  expect(
    (await widthOf(page, "home-goal-live")) /
      (await widthOf(page, "home-goal-ground")),
  ).toBeGreaterThan(0.25);

  const sampling = barFrames(page, 3_000, "", 0.15);
  await page.getByTestId("home-goal-control").click();
  const { frames } = await sampling;

  // **Lo que se defiende es que la banda no desaparezca**, y eso se dice
  // nombrando los dos tonos que significarían que ha desaparecido en vez de
  // permitiendo solo los dos violetas. La diferencia dejó de ser cosmética en
  // la v0.25.0: la marca del cierre pasó de ser un tick de 12 dp que
  // sobresalía **fuera** de la pista —donde este muestreo nunca la veía— a un
  // corte de 2 dp **dentro** de ella, y durante el cierre esa marca viaja. Al
  // cruzar el punto que este spec mira, lo tiñe del color de la pista unos
  // pocos milisegundos.
  //
  // Con la lista blanca, que un fotograma cayera o no en esos milisegundos
  // decidía si la prueba pasaba: una carrera que pasa casi siempre, que es la
  // peor clase de prueba que hay. Nombrando los tonos prohibidos, la marca
  // puede cruzar por donde quiera y lo que se comprueba sigue siendo lo mismo.
  const dropped: string[] = [colors.accent, colors.textSecondary];
  const strangers = frames.filter((f) => dropped.includes(f.tone));
  expect(strangers.map((f) => f.tone)).toEqual([]);

  // And it did convert: both tones appear, so the point was handed over
  // rather than simply left alone.
  expect(frames.some((f) => f.tone === colors.accentFocusDim)).toBe(true);
  expect(frames.some((f) => f.tone === colors.accentFocus)).toBe(true);

  // It settles on lap two, a third of the way along, over an Aqua ground.
  await expect(page.getByTestId("home-goal-close")).toHaveCount(0);
  await expect.poll(() => groundColour(page)).toBe(colors.accent);
  expect(await fillColour(page)).toBe(colors.accentFocus);
});

/**
 * **The description follows the data; the celebration follows the viewer.**
 *
 * This is the one spec that holds the two clocks apart, and it is the whole
 * reason they are allowed to differ. The bar and the label say what the day
 * is, so they follow the minutes as they happen — a championship day is
 * announced under the bar while the walk is still running. The confetti is an
 * event aimed at somebody looking, and during a walk the phone is locked in a
 * pocket: fired then it would be missed most of the times it was earned.
 *
 * So the accepted side effect, pinned here rather than discovered: the words
 * arrive first and the party waits for the stop, which is the moment the
 * tutor is certainly looking at the screen.
 */
test("says the championship day during the walk and keeps the confetti for the stop", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  // 15 min recorded against a 30-minute goal and a walk of 46 on top: 61 of
  // 60 is past double, so the live minutes alone carry the day over both
  // tiers. 30 is the floor a goal can have, so the tiers cannot be made
  // closer than this; the recorded walk is half the goal to keep lap one
  // starting where it always did, and the live walk is what has to grow —
  // which costs the first 47 minutes of the day, when 46 minutes ago is still
  // yesterday.
  const now = new Date();
  const earlier = new Date(now);
  earlier.setHours(0, 1, 0, 0);
  const running = new Date(now.getTime() - 46 * 60_000);
  test.skip(
    running.getDate() !== now.getDate() || running <= earlier,
    "46 minutes ago is still yesterday, or before the recorded walk",
  );

  await resetE2EPets();
  const petId = await seedE2EPet({ exercise_goal_minutes: 30 });
  await seedE2EEvents(petId, [
    { kind: "walk", occurredAt: earlier, durationMinutes: 15 },
  ]);
  await seedRunningWalk(page, petId, running);

  await seedSession(page);
  await page.goto("/");
  await expect(page.getByTestId("home-goal-measure")).toContainText("De paseo");

  // **The day is already said, and nothing has been saved.** The bar is
  // violet throughout — there is no third lap to paint over it — and the
  // label names the tier, with the walk still running.
  await expect.poll(() => groundColour(page)).toBe(colors.accentFocus);
  expect(await widthOf(page, "home-goal-bar")).toBe(0);
  await expect(page.getByTestId("home-goal-met")).toHaveText(
    "Día de campeonato",
  );
  // And the party has not started: the phone is in a pocket.
  await expect(page.getByTestId("celebration")).toBeHidden();

  // **Armed before the tap**, because the confetti is a few seconds long and
  // the bar assertions below would retry straight past it.
  const party = page.waitForSelector('[data-testid="celebration"]', {
    state: "attached",
  });
  await page.getByTestId("home-goal-control").click();

  // **Once, on the save, at the second tier and not at the first.** The
  // crossing happened minutes ago on the bar; the confetti is the stop's.
  await party;

  // The bar has nothing left to do — it was already at the top — and says
  // the same thing afterwards.
  await expect(page.getByTestId("home-goal-close")).toHaveCount(0);
  await expect.poll(() => groundColour(page)).toBe(colors.accentFocus);
  expect(await widthOf(page, "home-goal-bar")).toBe(0);
  await expect(page.getByTestId("home-goal-met")).toHaveText(
    "Día de campeonato",
  );

  await expect(page.getByTestId("celebration")).toHaveCount(0);
  await expect(
    page.waitForSelector('[data-testid="celebration"]', {
      state: "attached",
      timeout: 2_000,
    }),
  ).rejects.toThrow();
});

test("says nothing when the day is already past the top tier", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  // 65 min recorded against a 30-minute goal is already past double (60), so
  // the minutes this walk adds fall off the end of the bar. The silence is
  // deliberate: the day is already said. (The goal cannot go under 30, and 45
  // would sit between the tiers, which is a different test.)
  const { earlier, running } = tickMoments();
  test.skip(earlier === null, "the first minutes of the day have no room");

  await resetE2EPets();
  const petId = await seedE2EPet({ exercise_goal_minutes: 30 });
  await seedE2EEvents(petId, [
    { kind: "walk", occurredAt: earlier!, durationMinutes: 65 },
  ]);
  await seedRunningWalk(page, petId, running);

  await seedSession(page);
  await page.goto("/");
  await expect(page.getByTestId("home-goal-measure")).toContainText("De paseo");
  expect(await groundColour(page)).toBe(colors.accentFocus);

  const sampling = barFrames(page, 2_500);
  const never = neverCloses(page);
  await page.getByTestId("home-goal-control").click();
  const { bar, frames } = await sampling;
  await never;

  // No overlay mounted, and the bar did not flicker: every frame is the same
  // violet across the same full width.
  expect(frames.map((f) => f.ground)).toEqual(
    frames.map(() => colors.accentFocus),
  );
  expect(Math.min(...frames.map((f) => f.painted))).toBeCloseTo(bar, 0);
  await expect(page.getByTestId("home-goal-met")).toHaveText(
    "Día de campeonato",
  );
});

test("paints the end state at once for a tutor who asked for no animation", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  // The same tier-crossing close as above, with motion off: "absent" has to
  // mean the bar is painted at the fill's end state on the stop, not that the
  // 400 ms hole comes back for exactly the tutors who asked for less movement.
  const now = new Date();
  const earlier = new Date(now);
  earlier.setHours(0, 1, 0, 0);
  const running = new Date(now.getTime() - 31 * 60_000);
  test.skip(
    running.getDate() !== now.getDate() || running <= earlier,
    "31 minutes ago is still yesterday, or before the recorded walk",
  );

  await page.emulateMedia({ reducedMotion: "reduce" });
  await resetE2EPets();
  const petId = await seedE2EPet({ exercise_goal_minutes: 60 });
  await seedE2EEvents(petId, [
    { kind: "walk", occurredAt: earlier, durationMinutes: 30 },
  ]);
  await seedRunningWalk(page, petId, running);

  await seedSession(page);
  await page.goto("/");
  await expect(page.getByTestId("home-goal-measure")).toContainText("De paseo");

  const sampling = barFrames(page, 2_500);
  const never = neverCloses(page);
  await page.getByTestId("home-goal-control").click();
  const { bar, frames } = await sampling;
  await never;

  // No overlay was ever mounted, and the bar never lost the walk on the way
  // to its end state.
  expect(Math.min(...frames.map((f) => f.painted))).toBeGreaterThanOrEqual(
    frames[0].painted - 0.5,
  );
  expect(frames[frames.length - 1].painted).toBeCloseTo(bar, 0);

  // The right ground as well as the right width: 61 of 60 is a minute into
  // lap two, so the bar is Aqua with a violet sliver over it.
  await expect.poll(() => groundColour(page)).toBe(colors.accent);
  expect(await fillColour(page)).toBe(colors.accentFocus);
  await expect(page.getByTestId("home-goal-met")).toHaveText("Día cumplido");
});

test("holds the fill when the reload never comes", async ({ page }) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  // The close succeeds and every read after it fails. The fill has animated
  // to a value the data never confirms, and it must hold there rather than
  // snapping back to the width from before the walk: a failed action must not
  // take the diary away, and saying so is the toast's job, not the bar's.
  const now = new Date();
  const earlier = new Date(now);
  earlier.setHours(0, 1, 0, 0);
  const running = new Date(now.getTime() - 31 * 60_000);
  test.skip(
    running.getDate() !== now.getDate() || running <= earlier,
    "31 minutes ago is still yesterday, or before the recorded walk",
  );

  await resetE2EPets();
  const petId = await seedE2EPet({ exercise_goal_minutes: 120 });
  await seedE2EEvents(petId, [
    { kind: "walk", occurredAt: earlier, durationMinutes: 30 },
  ]);
  await seedRunningWalk(page, petId, running);

  await seedSession(page);
  await page.goto("/");
  await expect(page.getByTestId("home-goal-measure")).toContainText("De paseo");

  // Only the reads are cut: the PATCH that closes the walk goes through.
  await page.route("**/rest/v1/pet_events*", (route) =>
    route.request().method() === "GET" ? route.abort() : route.continue(),
  );

  const sampling = barFrames(page, 3_000);
  await page.getByTestId("home-goal-control").click();
  const { bar, frames } = await sampling;
  const at = frames[0].painted;

  expectMinutes(at / bar, 61, 62, 120);
  expect(Math.min(...frames.map((f) => f.painted))).toBeGreaterThanOrEqual(
    at - 0.5,
  );

  // And it is still there once everything has settled: 61 of 120, drawn
  // from numbers the close carried rather than from rows that never came.
  await expect(page.getByTestId("home-goal-close")).toHaveCount(0);
  expectMinutes(
    (await widthOf(page, "home-goal-bar")) /
      (await widthOf(page, "home-goal-ground")),
    61,
    62,
    120,
  );
  // **And the measure says the same number the bar is painted at.** The rows
  // never came, so the only minutes anybody knows are the ones the close
  // carried — the line above the bar reads them too, rather than counting a
  // log it could not read and announcing nought.
  await expect(page.getByTestId("home-goal-measure")).toHaveText(
    /^1h [12]m en 2 paseos$/,
  );
  await page.unroute("**/rest/v1/pet_events*");
});

/**
 * **A close that commits onto a reload that never answers, and the two halves
 * of the block must agree.** This is the shape the household actually meets:
 * the phone drops the house wifi on the stairs, the `PATCH` gets through and
 * the pet read does not. The bar holds what the close carried — that part was
 * already right — and the measure used to count an empty log and say
 * "Loki aún no ha salido" directly above a bar painted past the goal and a
 * label reading "Día cumplido". A tutor cannot tell which half is real,
 * and the one they read every day is the number.
 *
 * PRODUCT.md's rule is the same one the log's own region obeys: an empty state
 * may never stand in for a failed read. Zero minutes is a claim about the dog's
 * day; an unread log is a claim about the network.
 */
test("keeps the measure and the bar agreeing when a close lands and the reload does not", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  const now = new Date();
  const earlier = new Date(now);
  earlier.setHours(0, 1, 0, 0);
  const running = new Date(now.getTime() - 10 * 60_000);
  test.skip(
    running.getDate() !== now.getDate() || running <= earlier,
    "ten minutes ago is still yesterday, or before the recorded walk",
  );

  await resetE2EPets();
  const petId = await seedE2EPet({ exercise_goal_minutes: 60 });
  await seedE2EEvents(petId, [
    { kind: "walk", occurredAt: earlier, durationMinutes: 55 },
  ]);
  await seedRunningWalk(page, petId, running);

  await seedSession(page);
  await page.goto("/");
  await expect(page.getByTestId("home-goal-measure")).toContainText("De paseo");

  // Only the pet read is cut, so the walk really is closed on the server and
  // it is the reload that cannot confirm it.
  const pets = /\/rest\/v1\/pets\b/;
  await page.route(pets, (route) => route.abort());
  const gaveUp = failedReads(page, pets, 4);
  await page.getByTestId("home-goal-control").click();
  await gaveUp;
  await page.waitForTimeout(750);

  // The read failed and says so, and the day is not reported as empty.
  await expect(page.getByTestId("home-log-error")).toBeVisible();
  await expect(page.getByTestId("home-empty")).toHaveCount(0);

  // 65 of 60 is five minutes into lap two: an Aqua ground under a short
  // violet fill, which is the close the bar is holding.
  await expect(page.getByTestId("home-goal-close")).toHaveCount(0);
  await expect.poll(() => groundColour(page)).toBe(colors.accent);
  expectMinutes(
    (await widthOf(page, "home-goal-bar")) /
      (await widthOf(page, "home-goal-ground")),
    5,
    6,
    60,
  );
  await expect(page.getByTestId("home-goal-met")).toHaveText("Día cumplido");
  // The line that used to contradict both of them.
  await expect(page.getByTestId("home-goal-measure")).toHaveText(
    /^1h [56]m en 2 paseos$/,
  );

  await page.unroute(pets);
});

test("lands a close with no animation at all for a tutor who asked for none", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  await page.emulateMedia({ reducedMotion: "reduce" });
  await seedSession(page);
  await page.goto("/");
  // **Written on first, so this is a close and not a mis-tap.** An immediate
  // stop deletes the row, and a close that recorded nothing animates nothing
  // whatever the tutor asked for — which would leave this proving the
  // commitment against a case that never reaches it. It also leaves the fill
  // at 0% wide, which Playwright reads as hidden.
  await page.getByTestId("home-goal-control").click();
  const row = page.locator('[data-testid^="home-entry-"]').first();
  await expect(row).toContainText("En marcha");
  await row.click();
  await page.getByTestId("entry-note").fill("Ha bebido en la fuente");
  await page.getByTestId("entry-save").click();
  await expect(page.getByTestId("entry-title")).toHaveCount(0);
  await page.getByTestId("home-goal-control").click();

  // No overlay is ever mounted, and the bar is still right: the tone and
  // the thickness come from props, which is what makes "absent" true rather
  // than "too quick to catch".
  await expect(page.getByTestId("home-goal")).toContainText("1 min en 1 paseo");
  await expect(page.getByTestId("home-goal-close")).toHaveCount(0);
  await expect(page.getByTestId("home-goal-bar")).toBeVisible();
  await expect(page.getByTestId("home-goal-dot")).toHaveCount(0);
});

test("fills from the cut without the bar ever shrinking", async ({ page }) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  // **The defect this whole task replaces, and the one assertion that pins
  // it.** Measured on the tutor's video: the bar painted to x=403 while the
  // walk ran, dropped to x=207 for about 400 ms as the live segment unmounted
  // ahead of the reload, and only then grew back. Nothing else in the suite
  // notices that hole, because every other close spec asserts where the bar
  // comes to rest.
  //
  // 30 min recorded and a walk of 31 against a 120-minute goal: 61 of 120 is
  // half of lap one, so the close lands inside the lap it started on and the
  // ground never turns. A crossing close is the next test's business.
  const now = new Date();
  const earlier = new Date(now);
  earlier.setHours(0, 1, 0, 0);
  const running = new Date(now.getTime() - 31 * 60_000);
  test.skip(
    running.getDate() !== now.getDate() || running <= earlier,
    "31 minutes ago is still yesterday, or before the recorded walk",
  );

  await resetE2EPets();
  const petId = await seedE2EPet({ exercise_goal_minutes: 120 });
  await seedE2EEvents(petId, [
    { kind: "walk", occurredAt: earlier, durationMinutes: 30 },
  ]);
  await seedRunningWalk(page, petId, running);

  await seedSession(page);
  await page.goto("/");
  await expect(page.getByTestId("home-goal-measure")).toContainText("De paseo");
  await expect(page.getByTestId("home-goal-cut")).toHaveCount(1);

  const sampling = barFrames(page, 3_000);
  await page.getByTestId("home-goal-control").click();
  const { bar, frames } = await sampling;
  const at = frames[0].painted;

  // The sampler was running before the press: 61 of 120 minutes is half the
  // bar, and 30 of 120 — the recorded fill alone — is a quarter. Without this
  // a sampler that started late would measure the hole as its own baseline.
  expectMinutes(at / bar, 61, 62, 120);

  // And the bar never lost the walk.
  expect(Math.min(...frames.map((f) => f.painted))).toBeGreaterThanOrEqual(
    at - 0.5,
  );

  // It settles where the data says, with the live marks gone.
  await expect(page.getByTestId("home-goal")).toHaveText(
    /1h [12]m en 2 paseos/,
  );
  await expect(page.getByTestId("home-goal-close")).toHaveCount(0);
  await expect(page.getByTestId("home-goal-dot")).toHaveCount(0);
  // Two recorded walks now, so the boundary between them is a cut — the same
  // place the mark stood while the walk was running, left behind by it.
  await expect(page.getByTestId("home-goal-cut")).toHaveCount(1);
  expectMinutes(
    (await widthOf(page, "home-goal-bar")) /
      (await widthOf(page, "home-goal-ground")),
    61,
    62,
    120,
  );
});

test("rides a cut on the fill's leading edge while the close converts", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  // The same close as above — 30 recorded and a walk of 31 against a
  // 120-minute goal, inside one lap. During the conversion the fill's leading
  // edge *is* the saved/live boundary, which is the one thing a cut has ever
  // marked, so it travels with it from the junction to the end. It is the
  // close's own element because the rows do not hold the closed walk yet.
  // Nothing else in the file would notice the mark being pinned to a constant
  // or deleted outright, and the headline spec above is named after it.
  const now = new Date();
  const earlier = new Date(now);
  earlier.setHours(0, 1, 0, 0);
  const running = new Date(now.getTime() - 31 * 60_000);
  test.skip(
    running.getDate() !== now.getDate() || running <= earlier,
    "31 minutes ago is still yesterday, or before the recorded walk",
  );

  await resetE2EPets();
  const petId = await seedE2EPet({ exercise_goal_minutes: 120 });
  await seedE2EEvents(petId, [
    { kind: "walk", occurredAt: earlier, durationMinutes: 30 },
  ]);
  await seedRunningWalk(page, petId, running);

  await seedSession(page);
  await page.goto("/");
  await expect(page.getByTestId("home-goal-measure")).toContainText("De paseo");

  const sampling = cutFrames(page, 3_000);
  await page.getByTestId("home-goal-control").click();
  const { bar, frames } = await sampling;

  // It was drawn for the length of the close, not for a frame of it.
  expect(frames.length).toBeGreaterThan(10);

  // **On the edge, every frame.** A cut a pixel off the boundary is a cut
  // marking something else.
  const adrift = frames.filter((f) => Math.abs(f.cut - f.edge) > 1);
  expect(adrift.map((f) => [f.cut, f.edge])).toEqual([]);

  // **And it travelled.** Wiring its position to a constant would satisfy
  // everything above.
  const places = frames.map((f) => f.cut);
  expectMinutes(Math.min(...places) / bar, 30, 31, 120);
  expectMinutes(Math.max(...places) / bar, 61, 62, 120);

  // It goes with the overlay, and the bar's own cut takes the junction over:
  // the rows now hold both walks, so the boundary between them is one of the
  // day's own marks rather than the close's.
  await expect(page.getByTestId("home-goal-close")).toHaveCount(0);
  await expect(page.getByTestId("home-goal-cut")).toHaveCount(1);
});

/**
 * **El paseo que abrió el otro teléfono.**
 *
 * Medido con el móvil del tutor el 16-12-2026: su pareja sacó a Loki a las
 * 10:02 desde el suyo, y esta pantalla mostraba la fila en el registro del día
 * mientras el titular decía «Loki aún no ha salido» y el control ofrecía
 * empezar uno. La fila siempre fue un hecho compartido —`startWalk` la escribe
 * al pulsar— y lo privado era solo quién la leía: la pantalla buscaba la fila
 * por el id que ese dispositivo tenía guardado.
 *
 * **Sembrar la fila sin la nota del dispositivo es exactamente el otro
 * teléfono**, y es lo que `seedRunningWalk` no hace: ése siembra las dos cosas,
 * que es el caso de un paseo propio. Aquí solo va la fila.
 */
test("ve el paseo que empezó el otro tutor, y ofrece pararlo", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  const { earlier, running } = tickMoments();
  // La guarda de medianoche del fichero: en los primeros minutos del día el
  // paseo vivo caería en ayer y no sería el día en vista.
  test.skip(earlier === null, "the first minutes of the day have no room");

  await resetE2EPets();
  const petId = await seedE2EPet({ exercise_goal_minutes: 60 });
  await seedE2EEvents(petId, [{ kind: "walk", occurredAt: running }]);

  await seedSession(page);
  await page.goto("/");

  // El hecho que este teléfono no sabía: el perro está fuera.
  await expect(page.getByTestId("home-goal-measure")).toContainText("De paseo");
  await expect(page.getByTestId("home-goal-measure")).not.toContainText(
    "aún no ha salido",
  );
  // Y el pulso, que es lo que dice que hay algo vivo.
  await expect(page.getByTestId("home-goal-dot")).toBeVisible();

  // **Y el control para, no empieza.** Es la mitad que de verdad hacía daño:
  // un segundo paseo abierto, y los minutos contados dos veces al cerrarse
  // los dos.
  await page.getByTestId("home-goal-control").click();
  await expect(page.getByTestId("home-goal-dot")).toHaveCount(0);
  await expect(page.locator('[data-testid^="home-entry-"]')).toHaveCount(1);
});

/**
 * **El paseo que cruza la medianoche, medido en casa el 18-12-2026.** Loki
 * salió a las 23:32 y volvió pasada la medianoche. El diario solo buscaba el
 * paseo en curso entre las filas del día en vista, y solo si ese día era hoy:
 * el sábado no tenía la fila y el viernes ya no era hoy. Así que dijo «aún no
 * ha salido», ofreció empezar otro, borró la nota del dispositivo, y la fila
 * del viernes —leída como un paseo terminado— se abría con su salida en el
 * campo HASTA. Corregirla ahí movía la salida a la vuelta.
 *
 * **Sembrado ayer a las 23:32, con la nota del dispositivo**, que es el paseo
 * propio tal como queda cuando la app vuelve después de medianoche. Se salta
 * en los primeros minutos del día, cuando no ha pasado ni uno, y a partir de
 * las 23:31, cuando ese paseo pasaría de las 24 horas que acepta la columna.
 */
function nightWalk(): Date | null {
  const now = new Date();
  const started = new Date(now);
  started.setDate(started.getDate() - 1);
  started.setHours(23, 32, 0, 0);
  const minutesToday = now.getHours() * 60 + now.getMinutes();
  return minutesToday < 2 || minutesToday >= 23 * 60 + 31 ? null : started;
}

test("ve en curso el paseo que empezó antes de medianoche, y al pararlo lo parte en dos", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");
  const started = nightWalk();
  test.skip(started === null, "too close to midnight for a walk from 23:32");

  await resetE2EPets();
  const petId = await seedE2EPet({ exercise_goal_minutes: 60 });
  await seedRunningWalk(page, petId, started as Date);

  await seedSession(page);
  await page.goto("/");

  // Hoy: el perro está fuera, y el control para en vez de empezar otro.
  await expect(page.getByTestId("home-goal-measure")).toContainText("De paseo");
  await expect(page.getByTestId("home-goal-dot")).toBeVisible();
  await page.getByTestId("home-goal-control").click();
  await expect(page.getByTestId("home-goal-dot")).toHaveCount(0);

  // **Partido en la medianoche**: hoy recibe un paseo que empieza a las
  // 00:00, con lo andado desde entonces…
  const today = page.locator('[data-testid^="home-entry-"]');
  await expect(today).toHaveCount(1);
  await expect(today.first()).toContainText("00:00");
  await expect(page.getByTestId("home-goal")).toContainText("en 1 paseo");

  // …y ayer conserva su salida, las 23:32, con los 28 minutos hasta las doce.
  await page.getByTestId("home-prev-day").click();
  const yesterday = page.locator('[data-testid^="home-entry-"]');
  await expect(yesterday).toHaveCount(1);
  await expect(yesterday.first()).toContainText("23:32");
  await expect(page.getByTestId("home-goal")).toContainText(
    "28 min en 1 paseo",
  );
});

test("abre el paseo de antes de medianoche por su salida, no como su vuelta", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");
  const started = nightWalk();
  test.skip(started === null, "too close to midnight for a walk from 23:32");

  await resetE2EPets();
  const petId = await seedE2EPet({ exercise_goal_minutes: 60 });
  await seedRunningWalk(page, petId, started as Date);

  await seedSession(page);
  await page.goto("/");
  await expect(page.getByTestId("home-goal-measure")).toContainText("De paseo");

  // El día en que empezó lo sigue viendo en curso…
  await page.getByTestId("home-prev-day").click();
  const row = page.locator('[data-testid^="home-entry-"]').first();
  await expect(row).toContainText("En marcha");
  // …y la hoja lo abre con las 23:32 donde van: en DESDE, con HASTA vacío.
  await row.click();
  await expect(page.getByTestId("entry-from")).toHaveValue("23:32");
  await expect(page.getByTestId("entry-to")).toHaveValue("");
});
