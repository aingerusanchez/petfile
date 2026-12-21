import { expect, test, type Page } from "@playwright/test";
import {
  eventsTableExists,
  resetE2EPets,
  seedE2EEvents,
  seedE2EPet,
  seedSession,
} from "./auth";

/**
 * **The switcher's own suite: one account, two dogs, and the question of
 * which one every screen is talking about.**
 *
 * The first five cases came from the plan. The last two came from the
 * branch itself — a walk open on one dog thrown away by a look at the
 * other, and a closing ceremony replayed over a bar it had nothing to do
 * with. Both were latent the moment a second sheet could exist, and neither
 * of them throws: they show the tutor a confident wrong answer, which is
 * exactly the kind of defect that needs a test rather than an eye. Both
 * were checked by putting the defect back and watching the test go red,
 * because an assertion of absence nobody has seen fail proves nothing.
 *
 * **Nothing here types a fixed clock time onto today.** The day view's specs
 * paid for that lesson — the rule is written up in `e2e/home-helpers.ts`: the entry sheet refuses a time in the future, so
 * 10:45 is a failing test until a quarter to eleven. The two walk cases use
 * the goal block's own start and stop, which take their instant from the
 * app, and the day case moves with ‹ rather than with the clock.
 *
 * **Three traps measured here, each one a red run before it was understood,
 * and each commented where it bites.** A loading skeleton satisfies every
 * assertion of absence, so a dog is only looked at once its own log has
 * landed (see `home-empty` below); the close overlay stays mounted while the
 * tab changes, so it has to be let go of before a replay can be waited for;
 * and registering a second pet leaves the screen it was started from mounted
 * and hidden, where `getByTestId` finds two of everything (see `visible`).
 */

/** The goal-bar cases need `0006_events_weights_treatments.sql` applied. */
let ready = false;

test.beforeAll(async () => {
  ready = await eventsTableExists();
});

test.beforeEach(async () => {
  await resetE2EPets();
});

test.afterAll(async () => {
  await resetE2EPets();
});

/**
 * Which name each seeded id carries, so `switchTo` can say what the profile
 * tab must be called once it has switched.
 *
 * **Module-level and filled at seeding rather than passed to `switchTo`**,
 * which has eight callers that only know the id. Ids are fresh uuids and the
 * suite runs one worker, so nothing here needs clearing between tests. A pet
 * seeded with plain `seedE2EPet` is invisible to it, and `switchTo` says so
 * rather than guessing.
 */
const petNames = new Map<string, string>();

/** `seedE2EPet`, remembering the name for `switchTo`. */
async function seedPet(
  fields: { name: string } & Record<string, unknown>,
): Promise<string> {
  const id = await seedE2EPet(fields);
  petNames.set(id, fields.name);
  return id;
}

/**
 * The two sheets these specs switch between, oldest first.
 *
 * Order matters: `pickActivePet` falls back to the oldest, and a fresh
 * browser context has no stored choice, so the first one returned here is
 * the one every test starts on.
 */
async function seedTwoPets(): Promise<{ loki: string; nala: string }> {
  const loki = await seedPet({
    name: "Loki",
    exercise_goal_minutes: 60,
  });
  const nala = await seedPet({
    name: "Nala",
    sex: "female",
    breed_primary: "Border Collie",
    exercise_goal_minutes: 60,
  });
  return { loki, nala };
}

/**
 * Picks a pet the way a tutor does: from Perfil, by its face in the strip.
 *
 * The switcher lives on one screen, so every switch in this file is a tab and
 * a tap. Driven rather than planted in storage on purpose — the
 * stored id is `lib/pet.tsx`'s business and the point of these specs is that
 * the screens follow it.
 */
async function switchTo(page: Page, petId: string) {
  const target = petNames.get(petId);
  if (target === undefined) {
    throw new Error(
      `switchTo: pet ${petId} was not seeded through seedPet, so its name is unknown`,
    );
  }

  // Found by what every pet's tab ends with, not by whose name it carries:
  // the helper does not know which dog is active when it starts, and this
  // survives a third one arriving. It also auto-waits through the moment the
  // provider has no pet yet and the tab still says "Perfil".
  await page.getByRole("tab", { name: /su ficha$/ }).click();
  await visible(page, `pet-face-${petId}`).click();

  // **The exact name, not a pattern.** The tab is the one thing on every screen
  // that says which dog this is, and an alternation of the two names would
  // pass with the wrong one in it — the defect this assertion is here for. It
  // is the only place the tab is watched across a switch, in both directions.
  await expect(
    page.getByRole("tab", { name: /su ficha$/ }),
  ).toHaveAccessibleName(`${target}, su ficha`);
}

/**
 * The one on screen, when the navigator is holding more than one copy.
 *
 * Registering a second pet pushes onboarding over the tab navigator and then
 * replaces it, which leaves the screen it was pushed from still mounted and
 * hidden underneath — so `getByTestId` finds two of everything and the first
 * of them can never be clicked. `getByRole` does not have the problem (the
 * hidden half is `aria-hidden`, so it is out of the accessibility tree
 * altogether), which is why only the testID locators need this.
 */
function visible(page: Page, testId: string) {
  return page.getByTestId(testId).filter({ visible: true });
}

/** How long the close overlay is watched for. */
const WATCH_MS = 10_000;
/**
 * By when the bar has to be up for the watch above to have covered it.
 *
 * **Derived from the window, never a ceiling of its own.** The subtraction is
 * what the overlay needs to be seen — 760 ms and room to spare — so moving
 * the window moves this with it. A fixed number here was the previous round's
 * defect in a quieter form: at 3 s it was stricter than Playwright's own 5 s
 * default, so a load of four seconds, which the watch covered perfectly well,
 * would have failed a correct test.
 *
 * **And the wait in front of it carries the same number, or this one is
 * decoration.** The elapsed check only ever runs once the bar has been read,
 * so whatever deadline that read uses is the real floor: on Playwright's 5 s
 * default a slow load failed one line earlier, with a message about missing
 * text, and nothing here could ever have fired. Both `expect`s below pass
 * this explicitly so the two agree — a bar that takes longer than the watch
 * can cover is reported as what it is, by the assertion that says so.
 */
const WATCH_DEADLINE_MS = WATCH_MS - 1500;

/**
 * Whether the close overlay ever mounts in the next `ms`, as a value.
 *
 * **A value, not a rejection, and settled the instant it is created.** The
 * watch has to be armed before the navigation — the overlay stands for 760 ms
 * and a settled assertion afterwards would retry straight past it — but a
 * bare `waitForSelector` left unawaited while an `expect` runs is a promise
 * that can reject with nobody listening, which Playwright turns into a failed
 * test on perfectly good code. This project's own suite waits 15 s elsewhere
 * because Supabase sometimes takes its time, so that is not a hypothetical.
 * Attaching both handlers here makes the rejection harmless and turns the
 * question into a string the caller asserts on.
 *
 * **The timeout is told apart from every other failure**, because a page that
 * has gone down also fails to find the overlay, and passing for that reason
 * is passing for the wrong one.
 */
function closeOverlayWithin(page: Page, ms: number): Promise<string> {
  return page
    .waitForSelector('[data-testid="home-goal-close"]', {
      state: "attached",
      timeout: ms,
    })
    .then(
      () => "replayed",
      (cause: unknown) => {
        const message = cause instanceof Error ? cause.message : String(cause);
        return /Timeout/i.test(message) ? "quiet" : `broke: ${message}`;
      },
    );
}

test("offers no switcher to a household with one dog, and the door to a second", async ({
  page,
}) => {
  await seedE2EPet({ name: "Loki" });
  await seedSession(page);
  await page.goto("/profile");

  await expect(page.getByTestId("profile-title")).toHaveText("Loki");

  // Nothing to switch between, so the control is absent rather than present
  // and useless: a chevron beside the name would invite a tap that opens a
  // sheet with one option in it.
  await expect(page.getByTestId("pet-switcher")).toHaveCount(0);

  // And the way to a second one is here all the same — hiding it until there
  // are two would be a door that opens once you are already through it.
  await expect(page.getByTestId("profile-add-pet")).toBeVisible();
});

test("lists both dogs and marks the one on screen", async ({ page }) => {
  const { loki, nala } = await seedTwoPets();
  await seedSession(page);
  await page.goto("/profile");

  // The strip is the faces themselves: no row to open, so no sheet either.
  const strip = page.getByTestId("pet-switcher");
  await expect(strip).toBeVisible();
  await expect(page.getByTestId("pet-switcher-sheet")).toHaveCount(0);

  // **The dog on screen is not in the strip.** His portrait is 200dp below
  // and his face is in the tab bar; a third copy of it, ringed to say it was
  // the one already showing, is the redundancy this strip exists to remove.
  await expect(page.getByTestId(`pet-face-${loki}`)).toHaveCount(0);
  await expect(strip.getByText("Otras mascotas")).toBeVisible();

  // Nothing in the strip is selected any more, so these are buttons rather
  // than radios — the sheet keeps that dialect, because it does list
  // everyone. Scoped to the strip, not to the page: Perfil's own chips are
  // radios too, and they are only absent today because every edit section is
  // closed.
  await expect(strip.getByRole("radio")).toHaveCount(0);
  await expect(page.getByTestId(`pet-face-${nala}`)).toHaveAttribute(
    "aria-label",
    "Cambiar a Nala",
  );

  // Pressing the other face is the whole switch: one tap, no sheet. And the
  // group recomposes, which is not a glitch but what "otras" means — the
  // dog that was on screen takes the slot of the one that just left it.
  await page.getByTestId(`pet-face-${nala}`).click();
  await expect(page.getByTestId("profile-title")).toHaveText("Nala");
  await expect(page.getByTestId(`pet-face-${nala}`)).toHaveCount(0);
  await expect(page.getByTestId(`pet-face-${loki}`)).toHaveAttribute(
    "aria-label",
    "Cambiar a Loki",
  );
  await expect(page.getByTestId("pet-switcher-sheet")).toHaveCount(0);
});

/**
 * **The strip shares its row with the gear, and that is where it can go
 * blank.** It has no width of its own: it measures its container and draws
 * nothing until it has a number. Beside the gear without a `flex-1` wrapper
 * it shrinks to its content and measures zero — which is refused as a
 * measure, so no width is ever learnt, no face is ever drawn, and the strip
 * is simply not there. Nothing throws and nothing stacks; the household just
 * stops being on screen. Hence a case that asserts the faces and the gear are
 * both in the row, and that a tap on one of the faces still switches.
 */
test("keeps the faces beside the gear, and a tap still switches", async ({
  page,
}) => {
  const { nala } = await seedTwoPets();
  await seedSession(page);
  await page.goto("/profile");

  await expect(page.getByTestId("profile-settings")).toBeVisible();
  // One face, not two: the other dog is the one the page is about.
  await expect(page.locator('[data-testid^="pet-face-"]')).toHaveCount(1);
  await expect(page.getByTestId("pet-strip-stack")).toHaveCount(0);

  await page.getByTestId(`pet-face-${nala}`).click();
  await expect(page.getByTestId("profile-title")).toHaveText("Nala");
  await expect(page.getByTestId("pet-switcher-sheet")).toHaveCount(0);
});

test("stacks the faces when they cannot fit, and the stack opens the sheet", async ({
  page,
}) => {
  // Five faces — the sixth dog is the one on screen, which the strip no
  // longer draws — need 248dp: five 40dp portraits and four 12dp gaps. A
  // 320dp phone leaves 272 once the gutters are taken, and the strip shares
  // that row with the gear: 272 less the 48dp control and the 8dp gap is
  // 216, less the 8dp a touch target overhangs its portrait. All of them
  // stack, none are left loose.
  const ids = [await seedPet({ name: "Loki" })];
  for (const name of ["Nala", "Kira", "Toby", "Luna", "Max"]) {
    ids.push(await seedPet({ name, sex: "female" }));
  }
  await page.setViewportSize({ width: 320, height: 800 });
  await seedSession(page);
  await page.goto("/profile");

  const stack = page.getByTestId("pet-strip-stack");
  await expect(stack).toBeVisible();
  await expect(stack).toHaveAttribute(
    "aria-label",
    "Cambiar de mascota. 6 en casa, ahora Loki",
  );
  // All or none: a strip that kept three loose would read as a household of
  // three.
  await expect(page.locator('[data-testid^="pet-face-"]')).toHaveCount(0);

  await stack.click();
  await expect(page.getByTestId("pet-switcher-sheet")).toBeVisible();
  await expect(
    page.getByTestId("pet-switcher-sheet").getByRole("radio"),
  ).toHaveCount(6);

  // The sheet is now the only place a pet's name is on screen.
  await expect(page.getByTestId(`pet-choice-${ids[1]}`)).toContainText("Nala");

  // Closing without choosing leaves the file where it was.
  await page.getByTestId("pet-switcher-close").click();
  await expect(page.getByTestId("pet-switcher-sheet")).toBeHidden();
  await expect(page.getByTestId("profile-title")).toHaveText("Loki");

  // And picking from it still changes the file.
  await stack.click();
  await expect(page.getByTestId("pet-switcher-sheet")).toBeVisible();
  await page.getByTestId(`pet-choice-${ids[1]}`).click();
  await expect(page.getByTestId("pet-switcher-sheet")).toHaveCount(0);
  await expect(page.getByTestId("profile-title")).toHaveText("Nala");
});

/**
 * **The alta reached on purpose has a way out; the one at first run does not.**
 *
 * `Añadir otra mascota` opened this screen to a second way of arriving at it,
 * and the screen had exactly one exit: registering an animal. The X is
 * governed by the same `another=1` that already told onboarding this visit
 * was asked for — see the first-run half of this in `onboarding.spec.ts`.
 */
/**
 * **The flight is an explanation, so a tutor who declined explanations by
 * movement gets the switch without it.**
 *
 * Only the negative half is asserted here. The portrait crosses in 260ms and
 * catching a node that exists for a quarter of a second is a race the suite
 * would lose on a loaded machine — and the browser is the wrong judge of
 * motion anyway, which is why this repo verifies animation by recording the
 * device. What this pins is the promise that cannot be checked by watching:
 * that the preference turns it off, and that the switch still works when it
 * does.
 */
test("switches without a flight for a tutor who asked for no animation", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const { nala } = await seedTwoPets();
  await seedSession(page);
  await page.goto("/profile");

  await page.getByTestId(`pet-face-${nala}`).click();
  await expect(page.getByTestId("profile-title")).toHaveText("Nala");
  await expect(page.getByTestId("avatar-flight")).toHaveCount(0);
});

test("lets a deliberate alta be abandoned, and asks only once there is something to lose", async ({
  page,
}) => {
  await seedPet({ name: "Loki" });
  await seedSession(page);
  await page.goto("/profile");

  // Nothing typed: the X is the whole exit. Putting a question in front of a
  // tutor who entered by mistake would charge a toll to the one person who
  // has already said they are leaving.
  await page.getByTestId("profile-add-pet").click();
  await expect(page.getByTestId("onboarding-name")).toBeVisible();
  await page.getByTestId("onboarding-cancel").click();
  await expect(page.getByTestId("profile-title")).toHaveText("Loki");
  await expect(page.getByTestId("onboarding-leave")).toHaveCount(0);

  // With a name in the field it asks, and `Seguir aquí` keeps the form and
  // what was typed into it.
  await page.getByTestId("profile-add-pet").click();
  await page.getByTestId("onboarding-name").fill("Nala");
  await page.getByTestId("onboarding-cancel").click();
  await expect(page.getByTestId("onboarding-leave")).toBeVisible();
  await page.getByTestId("onboarding-leave-cancel").click();
  await expect(page.getByTestId("onboarding-leave")).toHaveCount(0);
  await expect(page.getByTestId("onboarding-name")).toHaveValue("Nala");

  // And `Salir` leaves, with no pet created.
  await page.getByTestId("onboarding-cancel").click();
  await page.getByTestId("onboarding-leave-confirm").click();
  await expect(page.getByTestId("profile-title")).toHaveText("Loki");
  await expect(page.locator('[data-testid^="pet-face-"]')).toHaveCount(0);
});

test("lands on the dog just registered, and the sheet goes back to the other", async ({
  page,
}) => {
  const loki = await seedPet({ name: "Loki" });
  await seedSession(page);
  await page.goto("/");

  // **The empty log is where this screen says a name, and `home-title` is
  // not.** The headline reads "Hoy" whoever the dog is — only a birthday
  // replaces it — so asking the title whose diary this is would mean giving
  // both dogs a birthday today, and this test would then break the day
  // somebody touches birthdays, for a reason that has nothing to do with the
  // switcher. The empty state says the name in plain words, and both halves
  // here are on today with a sheet that was just created, which is exactly
  // when it speaks.
  await expect(page.getByTestId("home-empty")).toContainText("Loki");

  await page.getByRole("tab", { name: /Loki/ }).click();
  await page.getByTestId("profile-add-pet").click();
  await expect(page.getByTestId("onboarding-name")).toBeVisible();

  await page.getByTestId("onboarding-name").fill("Nala");
  // The 1st, which is the only day guaranteed to be in the past whatever
  // month the picker opens on: `maxDate` disables the future, so a fixed
  // mid-month number fails whenever the suite runs early in a month. The
  // date itself is not this test's subject.
  await page.getByTestId("onboarding-birthdate-picker").click();
  await page.getByRole("button", { name: "1", exact: true }).first().click();
  await page.getByTestId("datepicker-confirm").click();
  await page.getByTestId("onboarding-submit").click();

  // **The registration is the switch.** Nobody is asked to choose afterwards,
  // so the diary has to arrive already talking about her — this is the door
  // the wrong-dog defect came in through.
  await expect(visible(page, "home-empty")).toContainText("Nala", {
    timeout: 15_000,
  });

  // And the other half: the sheet takes the diary back, which is what the
  // registration alone can never prove.
  await switchTo(page, loki);
  await expect(visible(page, "profile-title")).toHaveText("Loki");
  await page.getByRole("tab", { name: /Diario/ }).click();
  await expect(visible(page, "home-empty")).toContainText("Loki");
});

test("keeps the day you were reading when the dog changes", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  const { nala } = await seedTwoPets();

  // **One row that only Nala has, and only on yesterday**, because without it
  // this test had nothing on the day view that could tell the two dogs apart
  // there. A past day's empty state names nobody — "Ese día no se apuntó
  // nada" is the same sentence for both — so every wait this case made was
  // satisfied just as well by Loki's screen or by the skeleton, and it was
  // the one case in this file nobody had ever seen go red. Her meal makes
  // "whose yesterday is on screen" a question with an answer.
  //
  // Noon yesterday, built from a "now" the test owns: it is behind us at
  // every hour the suite can run, including the first minutes of the day.
  const noon = new Date();
  noon.setDate(noon.getDate() - 1);
  noon.setHours(12, 0, 0, 0);
  await seedE2EEvents(nala, [
    { kind: "meal", occurredAt: noon, what: "Pienso" },
  ]);

  await seedSession(page);
  await page.goto("/");

  // ‹ rather than a typed date: the day the tutor stepped back to is the
  // subject here, and yesterday is the one that is always behind us.
  await page.getByTestId("home-prev-day").click();
  await expect(page.getByTestId("home-title")).toHaveText("Ayer");
  // The other half of what makes her row a discriminator: his yesterday is
  // empty, so one entry on screen can only be hers.
  await expect(page.getByTestId("home-empty")).toBeVisible();
  const yesterday = await page.getByTestId("home-date").textContent();
  expect(yesterday).toBeTruthy();

  await switchTo(page, nala);
  await expect(page.getByTestId("profile-title")).toHaveText("Nala");
  await page.getByRole("tab", { name: /Diario/ }).click();

  // **Her meal is the proof that what is on screen is her yesterday**: not
  // the skeleton, not his day, and not today — she has nothing today. A day
  // snapped back to today fails right here, before the two assertions below
  // get their turn.
  await expect(page.locator('[data-testid^="home-entry-"]')).toHaveCount(1);

  // Changing dog answers "whose diary", never "which day". Snapping back to
  // today would lose the place of a tutor comparing two animals' Sundays.
  await expect(page.getByTestId("home-date")).toHaveText(yesterday!);
  await expect(page.getByTestId("home-title")).toHaveText("Ayer");
});

/**
 * **Deleting the dog on screen leaves the account on the other one —
 * everywhere, not only on the screen that did the deleting.**
 *
 * **The diary is opened before the delete on purpose, and that is the whole
 * difference between this catching the defect and missing it.** A tab
 * mounted *after* the fact reads the stored id fresh, and an id naming a
 * sheet that no longer exists is already answered — `pickActivePet` falls
 * back to the oldest — so a Diario first opened here shows the survivor
 * however little Perfil did. What stayed wrong was a tab that was already
 * alive: Expo Router does not unmount it, its read hangs off `activePetId`,
 * and nothing re-runs until that id moves. Measured in red by taking the
 * fix back out: the last assertion still read "Nala", under a FAB writing
 * against a `pet_id` the server had dropped.
 */
test("falls back to the remaining dog when the one on screen is deleted", async ({
  page,
}) => {
  const { nala } = await seedTwoPets();
  await seedSession(page);
  await page.goto("/profile");

  await switchTo(page, nala);
  await expect(page.getByTestId("profile-title")).toHaveText("Nala");

  // Her diary, looked at and left behind the tabs. The empty log is where
  // this screen says a name — see the registration case for why not
  // `home-title` — and waiting for it is also what keeps the skeleton from
  // satisfying the assertion at the end of this test.
  await page.getByRole("tab", { name: /Diario/ }).click();
  await expect(page.getByTestId("home-empty")).toContainText("Nala", {
    timeout: 15_000,
  });
  await page.getByRole("tab", { name: /Nala/ }).click();

  await page.getByTestId("profile-edit-main").click();
  await page.getByTestId("profile-delete").click();
  await page.getByTestId("profile-delete-name").fill("Nala");
  await page.getByTestId("profile-delete-confirm").click();

  // The stored id now names nothing, and that is already answered: the
  // fallback is the oldest sheet left. What must not happen is the blank
  // screen or the trip to onboarding that a single-pet app would make.
  await expect(page.getByTestId("profile-title")).toHaveText("Loki", {
    timeout: 15_000,
  });
  await expect(page.getByTestId("onboarding-name")).toHaveCount(0);

  // One sheet left, so the switcher is gone again with it.
  await expect(page.getByTestId("pet-switcher")).toHaveCount(0);
  await expect(page.getByTestId("profile-add-pet")).toBeVisible();

  // **And the tab that was never told.** This is the half the recovering
  // reload above cannot reach: the diary has been mounted since before the
  // delete, so it only reads again if the stored id moves to the survivor.
  // A dog on a header is the mild version of the failure — the FAB under it
  // writes against the id this screen is holding.
  await page.getByRole("tab", { name: /Diario/ }).click();
  await expect(page.getByTestId("home-empty")).toContainText("Loki", {
    timeout: 15_000,
  });
});

/**
 * **A walk left open on one dog survives a look at the other.**
 *
 * The title says survives and not "does not show on the wrong dog", because
 * the second is not what this can catch and promising it would send the next
 * person after the wrong defect. The diary looks its running walk up among
 * the day's rows (`events.find(e => e.id === runningId)`), so a stale id
 * belonging to the other dog simply finds nothing and his button stays
 * quiet: **breaking only the read does not fail this test, and that is
 * measured.** What did the damage was the write — one slot on the device for
 * "the walk that is running" — because the effect that clears a walk the
 * server does not have then removed Nala's from under Loki's screen, and it
 * was gone when she came back. The last three assertions are the ones that
 * bite.
 */
test("keeps a walk left open on the dog whose walk it is", async ({ page }) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  const { loki, nala } = await seedTwoPets();
  await seedSession(page);
  await page.goto("/");

  await switchTo(page, nala);
  await page.getByRole("tab", { name: /Diario/ }).click();
  // **Her empty log is the proof the switch has landed.** The control is on
  // screen throughout — it belongs to the header, not to the load — so
  // waiting for it to be visible waits for nothing, and the first run of this
  // test started the walk on Loki's bar a moment before Nala's arrived. The
  // empty state is the one line on this screen that says a name.
  await expect(page.getByTestId("home-empty")).toContainText("Nala");

  await page.getByTestId("home-goal-control").click();
  await expect(page.getByTestId("home-goal-measure")).toContainText("De paseo");
  await expect(page.getByTestId("home-goal-dot")).toBeVisible();

  const entries = page.locator('[data-testid^="home-entry-"]');
  await expect(entries).toHaveCount(1);
  await expect(entries.first()).toContainText("En marcha");

  // Loki's screen is quiet, which is worth saying but is not the catch: it
  // would be quiet with the defect in place too, because his day has no such
  // row to find. What matters is that this visit is where the clearing effect
  // used to reach across and delete her walk.
  await switchTo(page, loki);
  await page.getByRole("tab", { name: /Diario/ }).click();
  // The empty log again, for the same reason as above and a sharper one: the
  // three assertions below are all absences, and a skeleton satisfies every
  // one of them.
  await expect(page.getByTestId("home-empty")).toContainText("Loki");
  await expect(page.getByTestId("home-goal-measure")).not.toContainText(
    "De paseo",
  );
  await expect(page.getByTestId("home-goal-dot")).toHaveCount(0);
  await expect(entries).toHaveCount(0);

  // **And here is the whole test.** Her walk is still open, rather than
  // having been thrown away while nobody was looking at it. Against a device
  // store with one slot for every dog, this is where it fails — measured, by
  // putting that store back and watching it go red here.
  await switchTo(page, nala);
  await page.getByRole("tab", { name: /Diario/ }).click();
  await expect(page.getByTestId("home-goal-measure")).toContainText("De paseo");
  await expect(entries).toHaveCount(1);
  await expect(entries.first()).toContainText("En marcha");
});

/**
 * **A walk closed on one dog does not play its ceremony over the other's bar.**
 *
 * **And one thing this case has never been seen to do.** The mutation that
 * proves it bites — dropping the pet half of the gate in `app/(tabs)/index.tsx`
 * — turns it red through the *measure*, not through the watch: a `closed`
 * that outlives the switch is handed to Nala's block with Loki's totals, and
 * `toContainText("Nala aún no ha salido")` fails before the quiet watch is
 * read. So the overlay assertions below have never failed on their own
 * account, and nobody should assume they are what caught a regression here
 * until they have seen them do it.
 */
test("does not replay a close over the other dog's bar", async ({ page }) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  const { loki, nala } = await seedTwoPets();
  await seedSession(page);
  await page.goto("/");

  // **Written on before it is stopped, or there is no close to withhold.** A
  // walk stopped inside its first minute is deleted as a mis-tap and records
  // nothing, so this would pass over a gate that had been removed.
  await page.getByTestId("home-goal-control").click();
  const row = page.locator('[data-testid^="home-entry-"]').first();
  await expect(row).toContainText("En marcha");
  await row.click();
  await page.getByTestId("entry-note").fill("Ha bebido en la fuente");
  await page.getByTestId("entry-save").click();
  await expect(page.getByTestId("entry-title")).toHaveCount(0);

  // Armed before the tap, because the overlay mounts on the stop and is gone
  // 760 ms later: a settled assertion afterwards would retry straight past
  // it, and then the rest of this test would be proving nothing.
  const mounted = page.waitForSelector('[data-testid="home-goal-close"]', {
    state: "attached",
  });
  await page.getByTestId("home-goal-control").click();
  await mounted;
  await expect(page.getByTestId("home-goal")).toContainText("1 min en 1 paseo");
  // **And let go of before the switch, or the rest of this proves nothing.**
  // The diary's screen stays mounted behind Perfil, so an overlay still
  // standing from his own close would satisfy the wait below without any
  // replay having happened — which is exactly how the first run of this test
  // failed.
  await expect(page.getByTestId("home-goal-close")).toHaveCount(0);

  // **Never, rather than "gone by the time we looked".** Nala's bar holds no
  // minutes at all, and a close let go of with the pet it belonged to is the
  // only thing that keeps her ground from animating a lap she never walked.
  // `toHaveCount(0)` cannot tell that apart from a 760 ms replay, so the
  // watch is armed before the navigation and read as a value at the end.
  //
  // The elapsed check is the other half: "quiet" means nothing if her bar
  // landed after the watch had already closed, and this is what says so when
  // it happens.
  //
  // **It covers a late arrival and not an early one.** The diary starts
  // reloading the moment the option inside `switchTo` is pressed, which is
  // before the watch is armed here, so a bar that landed in that gap would
  // take a replay with it unseen. The race is a narrow one on any ordinary
  // connection and it predates this watch, so it is left open deliberately
  // rather than closed with machinery — but "quiet" is "nobody replayed
  // while we were looking", not "nobody replayed".
  await switchTo(page, nala);
  const armedForHers = Date.now();
  const onHers = closeOverlayWithin(page, WATCH_MS);
  await page.getByRole("tab", { name: /Diario/ }).click();
  await expect(page.getByTestId("home-goal")).toContainText(
    "Nala aún no ha salido",
    {
      timeout: WATCH_DEADLINE_MS,
    },
  );
  expect(
    Date.now() - armedForHers,
    "her bar landed after the watch had closed, so a quiet watch here would mean nobody was looking",
  ).toBeLessThan(WATCH_DEADLINE_MS);
  expect(await onHers).toBe("quiet");

  // Nor on the way back to the dog it did happen to, for the same reason the
  // day view does not replay one: the block unmounts behind the skeleton and
  // comes back with no memory of what it has already played.
  await switchTo(page, loki);
  const armedForHis = Date.now();
  const again = closeOverlayWithin(page, WATCH_MS);
  await page.getByRole("tab", { name: /Diario/ }).click();
  await expect(page.getByTestId("home-goal")).toContainText(
    "1 min en 1 paseo",
    {
      timeout: WATCH_DEADLINE_MS,
    },
  );
  expect(
    Date.now() - armedForHis,
    "his bar landed after the watch had closed, so a quiet watch here would mean nobody was looking",
  ).toBeLessThan(WATCH_DEADLINE_MS);
  expect(await again).toBe("quiet");
});

/**
 * **The third tab is the one place every screen can say whose file this is.**
 * The bar is on the diary, on Salud and on Perfil, so the dog's name there
 * answers "which dog am I looking at" without costing a pixel of any of them.
 *
 * The seeded pet has no photo, which is how this suite creates all of them —
 * so the first case also covers the fall to the initial in a 24 dp circle.
 */
test("la pestaña del perfil se llama como la mascota activa", async ({
  page,
}) => {
  await seedE2EPet({ name: "Loki" });
  await seedSession(page);
  await page.goto("/");

  await expect(page.getByRole("tab", { name: /Loki/ })).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.getByRole("tab", { name: /^Perfil$/ })).toHaveCount(0);
});

/**
 * **Three reads of the list on a load of `/`, and no more.**
 *
 * Each of the three is defended where it is made: `app/index.tsx` decides
 * where to send the tutor and must not read a failure as "no pet", the
 * provider resolves the bar's face above the screens, and the diary reads its
 * own row so its failure says «leer la ficha». What this pins is the two that
 * were nobody's: with no choice on disk the provider used to write the
 * fallback into the pointer as well, and the move from `null` to that same
 * dog sent the provider and the diary to read it again — five reads, plus a
 * diary read cancelled in flight. Every test in this suite opens a fresh
 * context, so it was every page of every run; on a phone, the first launch.
 *
 * Counted again after a reload, with the choice on disk: the steady state a
 * tutor's phone is in, which never had the extra two.
 */
test("reads the list of pets three times on a load, with or without a choice on disk", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");
  await seedE2EPet({ name: "Loki" });
  await seedSession(page);
  let reads = 0;
  page.on("request", (request) => {
    if (request.method() === "GET" && /\/rest\/v1\/pets\?/.test(request.url()))
      reads += 1;
  });

  await page.goto("/");
  await expect(page.getByTestId("home-goal-control")).toBeEnabled();
  await expect(page.getByRole("tab", { name: /Loki/ })).toBeVisible();
  // The re-reads came right after the first resolve; an idle network is the
  // only point at which "no more are coming" is a claim and not a guess.
  await page.waitForLoadState("networkidle");
  expect(reads).toBe(3);

  reads = 0;
  await page.reload();
  await expect(page.getByTestId("home-goal-control")).toBeEnabled();
  await page.waitForLoadState("networkidle");
  expect(reads).toBe(3);
});

/**
 * **The ghost is a cache, not an empty bar.** The provider shows the name it
 * cached on disk before the network answers, so a dog deleted from the other
 * phone (or a household whose pets are gone) would still be named in the tab
 * for as long as that cache is believed. Here the cache is planted for the
 * signed-in tutor — the one case the account check lets through, which is the
 * dangerous one — and the account has no pets at all.
 *
 * **It lands on `/profile`, not `/`.** An empty account sent to `/` goes
 * straight to onboarding, where the tab bar is not mounted and there would be
 * nothing to read. Asking for the tab route mounts the bar; Perfil shows its
 * loading screen for want of a pet, which is irrelevant here.
 *
 * The blob is `{ id, name, uid }`, the shape `serializeActivePet` writes in
 * `lib/pet.tsx` — hand-written here because that module pulls in React
 * Native, which a Playwright spec cannot import. If the shape drifts the
 * planted blob stops being read, the ghost never appears and this test passes
 * for the wrong reason; the unit tests on `parseActivePet` are what pin it.
 * The uid is taken from the session `seedSession` has just planted.
 */
test("sin mascotas la pestaña vuelve a llamarse Perfil", async ({ page }) => {
  await seedSession(page);
  await page.addInitScript(() => {
    const key = Object.keys(window.localStorage).find((k) =>
      /^sb-.*-auth-token$/.test(k),
    );
    const raw = key ? window.localStorage.getItem(key) : null;
    const uid = raw
      ? (JSON.parse(raw) as { user: { id: string } }).user.id
      : null;
    window.localStorage.setItem(
      "petfile.pet.v1",
      JSON.stringify({
        id: "00000000-0000-4000-8000-000000000000",
        name: "Loki",
        uid,
      }),
    );
  });
  // **The ghost's window is made, not waited for.** It lasts exactly as long
  // as Supabase takes to answer that there are no pets, and that is a race
  // this test has to win on every machine it runs on. Measured 03-11-2026:
  // at four workers it lost one run in three — the only failure in the three
  // runs, and not one of the frame-timing tests everybody watches. Holding
  // the list read turns the race into an interval, and costs a second.
  await page.route(/\/rest\/v1\/pets\b/, async (route) => {
    if (route.request().method() !== "GET") return route.continue();
    await new Promise((resolve) => setTimeout(resolve, 1_000));
    await route.continue();
  });
  await page.goto("/profile");

  // **The ghost first, or this test cannot fail for the thing it is named
  // for.** Both assertions below are negative and both describe the bar
  // *before* the planted blob is ever read — so on their own they pass with
  // the whole name cache deleted, and pass again if the hand-written blob
  // stops parsing, which is precisely the drift the docblock above worries
  // about. Seeing "Loki" appear is what proves the cache was believed, and
  // only then does its disappearance mean anything.
  //
  // The window is the list request: the disk is read first and the resolve
  // effect waits for it, so the ghost is always painted — but it lasts only
  // as long as Supabase takes to answer that there are no pets.
  await expect(page.getByRole("tab", { name: /Loki/ })).toBeVisible({
    timeout: 15_000,
  });

  await expect(page.getByRole("tab", { name: /^Perfil$/ })).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.getByRole("tab", { name: /Loki/ })).toHaveCount(0);
});
