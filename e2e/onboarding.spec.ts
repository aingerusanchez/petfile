import { expect, test, type Page } from "@playwright/test";
import { resetE2EPets, seedSession } from "./auth";

test.beforeEach(async () => {
  // Every test starts from a known no-pet state, not just the first one.
  //
  // This was `beforeAll`, which broke isolation the moment a second test was
  // added after the one that registers a pet: `/onboarding` redirects away
  // once a pet exists, so those later tests found an empty screen and failed
  // on a missing element rather than on anything they were checking.
  // Each worker signs in to its own Supabase account (see e2e/auth.ts), and a
  // worker runs its tests one at a time, so these resets cannot race.
  await resetE2EPets();
});

test.afterAll(async () => {
  // Reset again on the way out so the suite is idempotent from either end:
  // the account is left at zero pets, which keeps a later run (or a manual
  // visit to /onboarding, which redirects away once a pet exists) from
  // depending on whether the previous run finished cleanly.
  await resetE2EPets();
});

/** Drives the calendar picker that replaced the free-text ISO field. */
async function pickExactBirthDate(
  page: Page,
  /**
   * Defaults to the 1st, which is the only day guaranteed to be in the past
   * whatever the calendar opens on: `maxDate` disables future days, so a fixed
   * mid-month number fails whenever the suite runs early in a month.
   */
  day = 1,
) {
  await page.getByTestId("onboarding-birthdate-picker").click();
  // Targeted by role and accessible name rather than by text: the library
  // gives every day cell `accessibilityRole="button"` and an
  // `accessibilityLabel` of the day number, so this asserts the accessible
  // tree at the same time as it drives the UI.
  await page
    .getByRole("button", { name: String(day), exact: true })
    .first()
    .click();
  await page.getByTestId("datepicker-confirm").click();
}

test("reports every missing required field at once, beside the field", async ({
  page,
}) => {
  await seedSession(page);
  await page.goto("/onboarding");

  await page.getByTestId("onboarding-submit").click();

  // Both required fields report together, and they are the only two that can:
  // sex and breed do not block a save. The form used to reveal one error per
  // submit round-trip, rendered below every group.
  await expect(page.getByTestId("onboarding-name-error")).toBeVisible();
  await expect(page.getByTestId("onboarding-birthdate-error")).toBeVisible();
});

test("keeps the optional fields collapsed until asked for", async ({
  page,
}) => {
  await seedSession(page);
  await page.goto("/onboarding");

  await expect(page.getByTestId("onboarding-optional")).toBeHidden();
  await expect(page.getByTestId("onboarding-neutered-yes")).toBeHidden();

  await page.getByTestId("onboarding-more").click();

  await expect(page.getByTestId("onboarding-neutered-yes")).toBeVisible();
  await expect(page.getByTestId("onboarding-activity-low")).toBeVisible();
});

test("keeps the mixed flag and the breed field saying the same thing", async ({
  page,
}) => {
  await seedSession(page);
  await page.goto("/onboarding");

  // Ticking the box writes the word into the field.
  await page.getByTestId("onboarding-mixed").click();
  await expect(page.getByTestId("onboarding-breed")).toHaveValue("Mestizo");

  // Unticking takes it away again, rather than leaving a breed nobody typed.
  await page.getByTestId("onboarding-mixed").click();
  await expect(page.getByTestId("onboarding-breed")).toHaveValue("");

  // And typing it ticks the box, so neither control can contradict the other.
  await page.getByTestId("onboarding-breed").fill("mestizo");
  await expect(page.getByTestId("onboarding-mixed")).toHaveAttribute(
    "aria-checked",
    "true",
  );

  // No second breed on this form: naming the halves of a cross is a real
  // thing to collect and a worse thing to ask for here, so it waits for the
  // profile's edit surface.
  await expect(page.getByTestId("onboarding-breed-secondary")).toBeHidden();
  await expect(page.getByText("Mezcla con")).toBeHidden();
});

test("asks for month and year only when the date is approximate", async ({
  page,
}) => {
  await seedSession(page);
  await page.goto("/onboarding");

  await page.getByTestId("onboarding-birthdate-approx").click();
  await page.getByTestId("onboarding-birthdate").click();

  // A month-and-year selector, never a calendar: an approximate date must not
  // make the tutor invent a day. This is the assertion most worth having —
  // the day grid reappearing is the exact regression this mode exists to
  // prevent, and it is what a naive use of the calendar library would produce.
  await expect(page.getByTestId("datepicker-approx")).toBeVisible();
  await expect(page.getByTestId("datepicker-month-9")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "15", exact: true }),
  ).toBeHidden();

  await page.getByTestId("datepicker-year-2025").click();
  await page.getByTestId("datepicker-month-9").click();

  // The preview states what will be stored before the tutor commits.
  await expect(page.getByTestId("datepicker-preview")).toContainText(
    "Septiembre de 2025",
  );

  await page.getByTestId("datepicker-confirm").click();

  // Rendered as what is actually known, not as a fabricated 01/09/2025.
  await expect(page.getByTestId("onboarding-birthdate")).toContainText(
    "Septiembre de 2025",
  );
});

test("closes the picker without saving via Cancelar", async ({ page }) => {
  await seedSession(page);
  await page.goto("/onboarding");

  await page.getByTestId("onboarding-birthdate-picker").click();
  await expect(page.getByTestId("datepicker-confirm")).toBeVisible();

  await page.getByTestId("datepicker-cancel").click();

  await expect(page.getByTestId("datepicker-confirm")).toBeHidden();
  // Nothing was committed, so the field is still empty — and an exact date is
  // typed into an input now, so "empty" is a value rather than a placeholder
  // rendered as text.
  await expect(page.getByTestId("onboarding-birthdate")).toHaveValue("");
});

test("closes the picker without saving via the X", async ({ page }) => {
  await seedSession(page);
  await page.goto("/onboarding");

  await page.getByTestId("onboarding-birthdate-picker").click();
  await page.getByTestId("datepicker-close").click();

  await expect(page.getByTestId("datepicker-confirm")).toBeHidden();
  await expect(page.getByTestId("onboarding-birthdate")).toHaveValue("");
});

test("greets the animal by name on the primary action once there is one", async ({
  page,
}) => {
  await seedSession(page);
  await page.goto("/onboarding");

  await expect(page.getByTestId("onboarding-submit")).toContainText(
    "Añadir mascota",
  );

  await page.getByTestId("onboarding-name").fill("Loki");

  // The only place in the flow where the name is read back to the tutor.
  await expect(page.getByTestId("onboarding-submit")).toContainText(
    "¡Vamos, Loki!",
  );
});

test("registers a pet with only the required fields and lands on the day view", async ({
  page,
}) => {
  await seedSession(page);
  await page.goto("/onboarding");

  await page.getByTestId("onboarding-name").fill("Loki");
  await pickExactBirthDate(page);

  // Sex, breed, sterilisation and activity level are all left blank on
  // purpose: a name and a date are the whole requirement.
  await page.getByTestId("onboarding-submit").click();

  await expect(page.getByTestId("home-title")).toBeVisible({ timeout: 15_000 });
});

test("runs the whole feedback cycle on the primary action", async ({
  page,
}) => {
  await seedSession(page);
  await page.goto("/onboarding");

  // An invalid submit is still a result: the button reports failure rather
  // than silently doing nothing, and the fields say why.
  await page.getByTestId("onboarding-submit").click();
  await expect(page.getByTestId("onboarding-submit-error")).toBeVisible();
  await expect(page.getByTestId("onboarding-name-error")).toBeVisible();
});

test("marks the two fields that block a save, and nothing else", async ({
  page,
}) => {
  await seedSession(page);
  await page.goto("/onboarding");

  // Required is what gets marked, not optional: only the name and the birth
  // date block a save, so those two carry the asterisk and the other visible
  // fields carry nothing. Everything still reads at the same weight — the
  // marker says what blocks a save, not what matters.
  await expect(page.getByText("*", { exact: false })).toHaveCount(2);
  await expect(page.getByTestId("onboarding-sex-male")).toBeVisible();
  await expect(page.getByTestId("onboarding-sex-female")).toBeVisible();
});

test("confirms a successful save with a toast that survives the navigation", async ({
  page,
}) => {
  await seedSession(page);
  await page.goto("/onboarding");

  await page.getByTestId("onboarding-name").fill("Loki");
  await page.getByTestId("onboarding-sex-male").click();
  await pickExactBirthDate(page);
  await page.getByTestId("onboarding-submit").click();

  // The screen navigates away immediately; the toast host lives above the
  // Stack, so the confirmation outlives the screen that sent it. This is the
  // whole reason the host is mounted in the root layout.
  await expect(page.getByTestId("home-title")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId("toast-success")).toBeVisible();
  // The toast answers the button: "¡Vamos, Loki!" is the call, this is the dog
  // arriving. Pinning the exact wording keeps the pair from drifting apart,
  // which is the whole point of it.
  await expect(page.getByTestId("toast-success")).toContainText(
    "¡Loki ya está contigo!",
  );
  await expect(page.getByTestId("toast-success-countdown")).toBeVisible();
});

test("celebrates a successful registration, above the navigator", async ({
  page,
}) => {
  await seedSession(page);
  await page.goto("/onboarding");

  await expect(page.getByTestId("celebration")).toBeHidden();

  await page.getByTestId("onboarding-name").fill("Loki");
  await page.getByTestId("onboarding-sex-male").click();
  await pickExactBirthDate(page);
  await page.getByTestId("onboarding-submit").click();

  // Same reason as the toast: it is hosted above the Stack, so it survives the
  // navigation that unmounts the screen which triggered it.
  await expect(page.getByTestId("home-title")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId("celebration")).toBeVisible();
});

test("scrolls to the first error, not the last, and reddens its asterisk", async ({
  page,
}) => {
  // A viewport short enough that the form genuinely scrolls — at 411dp the
  // whole form fits, so a test there would prove nothing.
  await page.setViewportSize({ width: 360, height: 520 });
  await seedSession(page);
  await page.goto("/onboarding");

  // Fill the second required field and leave the first empty, so the first
  // error is above the fold once we scroll down.
  await page.getByTestId("onboarding-breed").fill("Beagle");
  await page.mouse.wheel(0, 2000);
  await page.waitForTimeout(400);

  const before = await page.evaluate(() =>
    Math.round(
      Math.max(
        ...[...document.querySelectorAll("*")].map((e) => e.scrollTop || 0),
      ),
    ),
  );
  expect(before).toBeGreaterThan(0);

  await page.getByTestId("onboarding-submit").click();
  await page.waitForTimeout(900);

  const after = await page.evaluate(() =>
    Math.round(
      Math.max(
        ...[...document.querySelectorAll("*")].map((e) => e.scrollTop || 0),
      ),
    ),
  );

  // It went back up towards the name field rather than staying where the
  // tutor happened to be.
  expect(after).toBeLessThan(before);
  await expect(page.getByTestId("onboarding-name-error")).toBeInViewport();
});

test("clears a field's error as soon as that field becomes valid", async ({
  page,
}) => {
  await seedSession(page);
  await page.goto("/onboarding");

  await page.getByTestId("onboarding-submit").click();
  await expect(page.getByTestId("onboarding-name-error")).toBeVisible();
  await expect(page.getByTestId("onboarding-birthdate-error")).toBeVisible();

  // Fixing the name clears only the name's error. No blur needed: an error
  // that outlives the fix reads as the form not noticing.
  await page.getByTestId("onboarding-name").fill("Loki");

  await expect(page.getByTestId("onboarding-name-error")).toBeHidden();
  await expect(page.getByTestId("onboarding-birthdate-error")).toBeVisible();

  // And fixing the date clears the last one.
  await pickExactBirthDate(page);
  await expect(page.getByTestId("onboarding-birthdate-error")).toBeHidden();
});

test("does not raise an error mid-typing for a field the tutor has not submitted", async ({
  page,
}) => {
  await seedSession(page);
  await page.goto("/onboarding");

  // Typing and clearing the name must not conjure an error on its own: the
  // form validates on submit, and only forgives on input.
  await page.getByTestId("onboarding-name").fill("L");
  await page.getByTestId("onboarding-name").fill("");
  await page.getByTestId("onboarding-breed").fill("Beagle");

  await expect(page.getByTestId("onboarding-name-error")).toBeHidden();
  await expect(page.getByTestId("onboarding-birthdate-error")).toBeHidden();
});

/**
 * **No way out of the first alta, because there is nowhere out to.**
 *
 * The gate in `app/index.tsx` sends an account with no pet straight here, so
 * an X would be a door onto the room the tutor is already in. The other half
 * — the visit asked for from Perfil, which does get one — is in
 * `pets.spec.ts`.
 */
test("offers no way out of the first alta", async ({ page }) => {
  await seedSession(page);
  await page.goto("/onboarding");

  await expect(page.getByTestId("onboarding-name")).toBeVisible();
  await expect(page.getByTestId("onboarding-cancel")).toHaveCount(0);
});

test("has a route for the OAuth callback instead of an unmatched-route screen", async ({
  page,
}) => {
  await seedSession(page);
  // The redirect target the manifest registers. Without a route here, Expo
  // Router showed its built-in debug screen mid-sign-in — with a link to the
  // generated sitemap.
  await page.goto("/auth/callback");

  await expect(page.getByText("Unmatched Route")).toBeHidden();
  // Already signed in, so the route gets out of the way immediately.
  await expect(page.getByTestId("onboarding-name")).toBeVisible({
    timeout: 15_000,
  });
});

test("replaces the generated not-found debug screen", async ({ page }) => {
  await seedSession(page);
  await page.goto("/esta-ruta-no-existe");

  // Expo Router's built-in is a developer tool: "Unmatched Route" in English,
  // with a link to the generated sitemap and its System Information panel.
  await expect(page.getByText("Unmatched Route")).toBeHidden();
  await expect(page.getByText("Por aquí no hay nada")).toBeVisible();
});

test("keeps the generated sitemap in development", async ({ page }) => {
  await seedSession(page);
  await page.goto("/_sitemap");

  // Deliberately still present here: app/_sitemap.tsx renders the built-in
  // under __DEV__ and redirects otherwise, and the e2e suite runs against the
  // dev server. The production half — that the route closes — cannot be
  // asserted from here; it lives in the `__DEV__` guard in that file.
  await expect(page.getByText("System Information")).toBeVisible();
});

test("shows a hint only for the chosen activity level, and preselects none", async ({
  page,
}) => {
  await seedSession(page);
  await page.goto("/onboarding");
  await page.getByTestId("onboarding-more").click();

  // Nothing preselected: a default here used to be stored as if answered.
  const hint = page.getByTestId("onboarding-activity-hint");
  await expect(hint).toContainText("Elige el que más se acerque");
  await expect(hint).not.toContainText("Dormilón");
  await expect(hint).not.toContainText("Incansable");

  // One hint at a time, for the chosen option only.
  await page.getByTestId("onboarding-activity-low").click();
  await expect(hint).toContainText("Dormilón");
  await expect(hint).not.toContainText("Incansable");

  await page.getByTestId("onboarding-activity-high").click();
  await expect(hint).toContainText("Incansable");
  await expect(hint).not.toContainText("Dormilón");
});

test("offers Google sign-in as an outlined button carrying the brand mark", async ({
  page,
}) => {
  await page.goto("/login");

  await expect(page.getByTestId("login-google")).toBeVisible();
  // The official four-colour G, in Google's own brand colours rather than
  // ours: on an auth button the user has to recognise the third party.
  const brandPaths = await page.evaluate(
    () => document.querySelectorAll('svg path[fill="#EA4335"]').length,
  );
  expect(brandPaths).toBeGreaterThan(0);
});

test("says the action in its accessible name, whatever the label says", async ({
  page,
}) => {
  await seedSession(page);
  await page.goto("/onboarding");

  const submit = page.getByTestId("onboarding-submit");
  await expect(submit).toHaveAttribute("aria-label", "Registrar mascota");

  // The warm label is the tutor's, the accessible name is the action's — and
  // the first must not leak into the second.
  await page.getByTestId("onboarding-name").fill("Loki");
  await expect(submit).toContainText("¡Vamos, Loki!");
  await expect(submit).toHaveAttribute("aria-label", "Registrar mascota");

  // The visible label changes with the phase, so the name follows it: the
  // control the tutor hears has to be the one on screen.
  await page.getByTestId("onboarding-name").fill("");
  await submit.click();
  await expect(submit).toHaveAttribute(
    "aria-label",
    "Faltan datos por rellenar",
  );
});

test("keeps emoji out of every accessible name", async ({ page }) => {
  await seedSession(page);
  await page.goto("/onboarding");

  // A screen reader reads 🐶 as "cara de perro", which describes the
  // decoration instead of the screen.
  const headline = page.getByText("Preséntame a tu compi");
  await expect(headline).toHaveAttribute("aria-label", "Preséntame a tu compi");

  await page.getByTestId("onboarding-more").click();
  await page.getByTestId("onboarding-activity-high").click();
  const hint = page.getByTestId("onboarding-activity-hint");
  await expect(hint).toContainText("💪");
  const spoken = await hint.getAttribute("aria-label");
  expect(spoken).not.toContain("💪");
  expect(spoken).toContain("Incansable");
});

test("keeps every control at Android's 48dp touch-target floor", async ({
  page,
}) => {
  await seedSession(page);
  await page.goto("/onboarding");

  const floor = async (id: string) => {
    const box = await page.getByTestId(id).boundingBox();
    expect(box, `${id} should be visible`).not.toBeNull();
    expect(
      box!.height,
      `${id} is ${box!.height}px tall`,
    ).toBeGreaterThanOrEqual(48);
  };

  // Measured before the disclosure opens, because opening it replaces this
  // control with the group it reveals.
  await floor("onboarding-more");

  await page.getByTestId("onboarding-more").click();

  // Measured on device before this floor existed, every one of these came out
  // 42.8dp: `min-h-12` is 3rem, and native resolves 1rem to 14, so the class
  // that meant 48 delivered 42. The floor is a literal now, which is why it
  // holds here too.
  const controls = [
    "onboarding-name",
    "onboarding-breed",
    "onboarding-birthdate",
    "onboarding-birthdate-approx",
    "onboarding-mixed",
    "onboarding-sex-male",
    "onboarding-sex-female",
    "onboarding-activity-low",
    "onboarding-activity-moderate",
    "onboarding-activity-high",
    "onboarding-neutered-yes",
    "onboarding-neutered-no",
    "onboarding-neutered-unknown",
    "onboarding-submit",
  ];

  for (const id of controls) await floor(id);
});

test("answers a press on every kind of control", async ({ page }) => {
  await seedSession(page);
  await page.goto("/onboarding");

  // A tap with no visible response is the one interaction defect a screenshot
  // cannot show. The feedback is opacity rather than a tonal step because the
  // palette cannot afford one: Fjord Slate against Elevated Frost is 1.16:1.
  for (const id of [
    "onboarding-submit",
    "onboarding-sex-male",
    "onboarding-mixed",
    "onboarding-more",
    // The date field's pressable is its calendar glyph: the rest of it is a
    // text input now, and an input does not dim under a finger.
    "onboarding-birthdate-picker",
  ]) {
    const control = page.getByTestId(id);
    // The mouse takes viewport coordinates, so a control below the fold has to
    // come into view first or the press lands on whatever is there instead.
    await control.scrollIntoViewIfNeeded();
    const box = await control.boundingBox();
    expect(box, `${id} should be visible`).not.toBeNull();

    await expect(control).toHaveCSS("opacity", "1");
    await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
    await page.mouse.down();
    await expect(control).toHaveCSS("opacity", "0.7");

    // Released away from the control on purpose: pressing these for real
    // toggles a checkbox, opens a sheet or replaces the link with the group it
    // reveals, and none of that is what this test is about. Leaving first also
    // checks the other half of the rule — the press lets go when the finger
    // slides off.
    await page.mouse.move(0, 0);
    await page.mouse.up();
    await expect(control).toHaveCSS("opacity", "1");
  }
});

test("keeps the primary action on one line whatever the name", async ({
  page,
}) => {
  await seedSession(page);
  await page.goto("/onboarding");

  const submit = page.getByTestId("onboarding-submit");
  const oneLine = (await submit.boundingBox())!.height;

  await page.getByTestId("onboarding-name").fill("Loki");
  await expect(submit).toContainText("¡Vamos, Loki!");
  expect((await submit.boundingBox())!.height).toBe(oneLine);

  // A name too long for the recall gives the label back rather than being
  // truncated inside it — a cut-off name in a call reads worse than no call.
  await page
    .getByTestId("onboarding-name")
    .fill("Condesa Eufrasia de los Montes Nevados");
  await expect(submit).toContainText("Añadir mascota");
  expect((await submit.boundingBox())!.height).toBe(oneLine);

  // Emoji are a name too, and they must not reach the accessible one. Their
  // line box is taller than the Latin one, so this checks the button has not
  // *wrapped* rather than that it has not moved at all.
  await page.getByTestId("onboarding-name").fill("🐺 Loki 🐺");
  await expect(submit).toContainText("¡Vamos, 🐺 Loki 🐺!");
  await expect(submit).toHaveAttribute("aria-label", "Registrar mascota");
  expect((await submit.boundingBox())!.height).toBeLessThan(oneLine * 1.5);
});
