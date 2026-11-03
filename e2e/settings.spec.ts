import { expect, test } from "@playwright/test";
import {
  eventsTableExists,
  forgetE2ESession,
  resetE2EPets,
  seedE2EEvents,
  seedE2EPet,
  seedSession,
} from "./auth";

/** The day's measure needs the log, so the one spec that reads it says so. */
let ready = false;

test.beforeAll(async () => {
  ready = await eventsTableExists();
});

test.beforeEach(async () => {
  await resetE2EPets();
  await seedE2EPet({ exercise_goal_minutes: 90 });
});

test.afterAll(async () => {
  await resetE2EPets();
});

test("opens from the profile and says what it is for", async ({ page }) => {
  await seedSession(page);
  await page.goto("/profile");

  await page.getByTestId("profile-settings").click();
  await expect(page.getByTestId("settings-title")).toHaveText("Ajustes");

  // Every option shows its own answer rather than naming it.
  await expect(page.getByTestId("settings-time-24h")).toHaveText("15:30");
  await expect(page.getByTestId("settings-time-12h")).toHaveText("3:30 p.m.");
  await expect(page.getByTestId("settings-duration-hours")).toHaveText(
    "1h 30m",
  );
  await expect(page.getByTestId("settings-duration-minutes")).toHaveText(
    "90 min",
  );

  // The build identifies itself here and on the login screen, which is what
  // a stale install could not do.
  // The version, and the commit where one is available: the number alone
  // needs somebody to remember to bump it, and twice it was not bumped. The
  // commit is optional in the pattern on purpose — `app.config.js` cannot
  // reach git on EAS or from a tarball, and a warm Metro cache serves the
  // identity it was started with.
  await expect(page.getByTestId("settings-version")).toHaveText(
    /^v\d+\.\d+\.\d+( · [0-9a-f]{7,}\+?)?$/,
  );

  await page.getByTestId("settings-back").click();
  await expect(page.getByTestId("profile-title")).toBeVisible();
});

test("cerrar sesión vive en Ajustes, con la cuenta encima", async ({
  page,
}) => {
  await seedSession(page);
  await page.goto("/profile");

  // Perfil is about the dog; the way out is about the person holding the
  // phone, so it is not on that screen any more. Wait for the screen to be up
  // first: a count of zero on a page that has rendered nothing proves nothing.
  await expect(page.getByTestId("profile-title")).toBeVisible();
  await expect(page.getByTestId("profile-signout")).toHaveCount(0);

  await page.getByTestId("profile-settings").click();
  await expect(page.getByTestId("settings-account-email")).toBeVisible();
  await expect(page.getByTestId("profile-signout")).toBeVisible();

  // The control moved screens and kept its floor: Perfil's touch-floor list no
  // longer reaches it.
  const box = await page.getByTestId("profile-signout").boundingBox();
  expect(box, "profile-signout should be visible").not.toBeNull();
  expect(
    box!.height,
    `profile-signout is ${box!.height}px tall`,
  ).toBeGreaterThanOrEqual(48);
});

test("says the colon is optional, where somebody is thinking about time", async ({
  page,
}) => {
  await seedSession(page);
  await page.goto("/settings");

  // Advertised in two places now — the placeholders and this line — so the
  // shorthand has to be true. `lib/__tests__/events.test.ts` holds the other
  // half of that promise.
  await expect(page.getByTestId("settings-time-tip")).toContainText(
    "Los dos puntos son opcionales",
  );
});

test("carries the duration format into the day and the file", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  // **A day with a walk on it, because the measure only shows a format once
  // it has minutes to show.** The ceiling it used to carry made this spec
  // free; with the sentence counting what was done, the day has to have done
  // something. 90 minutes is the length that reads differently on each side
  // of the preference, and one minute past midnight has always happened.
  await resetE2EPets();
  const petId = await seedE2EPet({ exercise_goal_minutes: 90 });
  const earlier = new Date();
  earlier.setHours(0, 1, 0, 0);
  await seedE2EEvents(petId, [
    { kind: "walk", occurredAt: earlier, durationMinutes: 90 },
  ]);

  await seedSession(page);
  await page.goto("/profile");

  // The stored value is minutes either way; only the writing changes.
  await expect(page.getByTestId("profile-goal-value")).toHaveText("1h 30m");

  await page.getByTestId("profile-settings").click();
  await page.getByTestId("settings-duration-minutes").click();
  await page.getByTestId("settings-back").click();

  await expect(page.getByTestId("profile-goal-value")).toHaveText("90 min");

  await page.goto("/");
  // The measure speaks the preference too: the same 90 minutes, written the
  // way this device was asked to write them.
  await expect(page.getByTestId("home-goal-measure")).toHaveText(
    "90 min en 1 paseo",
  );
});

test("keeps the preference across a reload", async ({ page }) => {
  await seedSession(page);
  await page.goto("/settings");

  await page.getByTestId("settings-duration-minutes").click();
  await expect(page.getByTestId("settings-duration-minutes")).toHaveAttribute(
    "aria-checked",
    "true",
  );

  await page.reload();
  await expect(page.getByTestId("settings-duration-minutes")).toHaveAttribute(
    "aria-checked",
    "true",
  );
});

test("opens the changelog on the fifth tap, and not before", async ({
  page,
}) => {
  await seedSession(page);
  await page.goto("/settings");

  const version = page.getByTestId("settings-version");
  await expect(version).toBeVisible();
  await expect(page.getByTestId("settings-changelog")).toBeHidden();

  // Four is not five. A gesture that fires early is an accident waiting on a
  // settings screen.
  for (let i = 0; i < 4; i++) await version.click();
  await expect(page.getByTestId("settings-changelog")).toBeHidden();

  await version.click();
  await expect(page.getByTestId("settings-changelog")).toBeVisible();

  // It is the file from the repo, read at build time — so it names the
  // version the build carries.
  const body = page.getByTestId("settings-changelog-body");
  await expect(body).toContainText("0.5.0");
  // The Markdown is rendered, not shown: no heading marks, no emphasis marks,
  // and the H1 that titles the file is dropped because the sheet has its own.
  await expect(body).not.toContainText("##");
  await expect(body).not.toContainText("**");
  await expect(body).not.toContainText("`");
  await expect(body).not.toContainText("# Changelog");

  // An ordinary sheet, with the ordinary way out.
  await page.getByTestId("settings-changelog-close").click();
  await expect(page.getByTestId("settings-changelog")).toBeHidden();
});

test("leaves the version inert where nobody is asking what changed", async ({
  page,
}) => {
  await page.goto("/login");
  const version = page.getByTestId("login-version");
  await expect(version).toBeVisible();
  for (let i = 0; i < 6; i++) await version.click({ force: true });
  await expect(page.getByTestId("settings-changelog")).toBeHidden();
});

test("shows the build's version before anyone signs in", async ({ page }) => {
  await page.goto("/login");
  await expect(page.getByTestId("login-version")).toHaveText(
    /^v\d+\.\d+\.\d+( · [0-9a-f]{7,}\+?)?$/,
  );
});

/**
 * **Pressing the exit has to actually leave, and for one branch it did not.**
 *
 * `Cerrar sesión` moved from Perfil to here, and the redirect that used to
 * follow it lives in `app/(tabs)/_layout.tsx` — a group `/settings` is not
 * in. So the session was cleared and the screen stayed exactly where it was,
 * with an empty "Tu cuenta" under the heading. Nothing threw, nothing was
 * logged, and no assertion anywhere could see it: the specs that press this
 * button all pressed it on Perfil, under a guard.
 *
 * **It is the last test in this file, and that is a requirement rather than
 * tidiness.** `seedSession` plants the run's one shared session in the
 * browser, so signing out through the UI revokes it for everybody — and
 * `supabase.auth.signOut()` is `global` by default, so it revokes the
 * account's refresh tokens as well. `forgetE2ESession()` is what makes the
 * next spec sign in again instead of inheriting a dead session, and it is in
 * a `finally` so that a failure here fails one test rather than the rest of
 * the run. See its docblock in `e2e/auth.ts`.
 */
test("cerrar sesión deja al tutor en la pantalla de entrada", async ({
  page,
}) => {
  await seedSession(page);
  await page.goto("/settings");

  // Signed in, and the screen says so — otherwise the assertion below could
  // pass against a tutor who was never in.
  await expect(page.getByTestId("settings-account-email")).toBeVisible();

  try {
    await page.getByTestId("profile-signout").click();

    // The way out leads out. Generous, because this one waits on the network
    // round trip the sign-out makes before the session is cleared.
    await expect(page.getByTestId("login-google")).toBeVisible({
      timeout: 15_000,
    });
    // And Ajustes is behind, not merely covered: the account group is gone.
    await expect(page.getByTestId("settings-account-email")).toHaveCount(0);
  } finally {
    forgetE2ESession();
  }
});
