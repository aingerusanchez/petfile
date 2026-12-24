import { expect, test } from "@playwright/test";
import { resetE2EPets, seedE2EPet, seedSession } from "./auth";

// A pet per test, and none left behind: the profile only exists once there is
// something to edit, and the onboarding specs need the account empty. Reset
// runs on both ends for the same reason it does there — a run has to be
// idempotent from either direction.
test.beforeEach(async () => {
  await resetE2EPets();
  await seedE2EPet();
});

test.afterAll(async () => {
  await resetE2EPets();
});

test("presents the file rather than a form", async ({ page }) => {
  await seedSession(page);
  await page.goto("/profile");

  await expect(page.getByTestId("profile-title")).toHaveText("Loki");
  await expect(page.getByTestId("profile-breed")).toHaveText("Husky Siberiano");

  // The age is derived, so the assertion is on its shape and not on a number
  // that changes with the calendar. Every shape `formatAge` can produce, in
  // both the exact and the approximate voice — the year has its own branches
  // because "1 año" is singular and carries months after it.
  await expect(page.getByTestId("profile-age")).toHaveText(
    /^(Menos de un mes|un mes|unos \d+ meses|alrededor de un año|unos \d+ años|\d+ (?:mes|meses)|1 año(?: y \d+ (?:mes|meses))?|\d+ años) · (Cachorro|Adolescente|Adulto|Senior)$/,
  );

  await expect(page.getByTestId("profile-neutered-value")).toHaveText("No");
  await expect(page.getByTestId("profile-activity-value")).toHaveText("Alto");
  await expect(page.getByTestId("profile-goal-value")).toHaveText(
    "Sin objetivo",
  );
  // The portrait carries a camera rather than a word: a band across the foot
  // of the circle ate a slice of the one thing the header exists to show.
  await expect(page.getByTestId("profile-avatar-badge")).toBeVisible();

  // No fields, and above all no delete button, on a screen someone opened to
  // look at their dog.
  await expect(page.getByTestId("profile-name")).toBeHidden();
  await expect(page.getByTestId("profile-delete")).toBeHidden();
  await expect(page.getByTestId("profile-save")).toBeHidden();
  await expect(page.getByTestId("profile-edit-main")).toBeVisible();
  await expect(page.getByTestId("profile-edit-health")).toBeVisible();
});

test("the gear is the way to Ajustes", async ({ page }) => {
  await seedSession(page);
  await page.goto("/profile");

  // The phone's settings are not the dog's, so they left the file as a
  // full-width button and became a gear in the header row. It is the only
  // route there, which is why it is drawn for a one-dog household too.
  await page.getByTestId("profile-settings").click();
  await expect(page.getByTestId("settings-title")).toBeVisible();
});

test("the foot is a row across the page, with one control named Ajustes", async ({
  page,
}) => {
  await seedSession(page);
  await page.goto("/profile");

  // The shape is what separates a row from the link it replaced: the link was
  // `self-start` and hugged its label (a couple of hundred px), a row spans the
  // content width. 80% of the viewport is far above the one and below the
  // other whatever the gutters are, so it does not restate PAGE_GUTTER.
  const add = await page.getByTestId("profile-add-pet").boundingBox();
  expect(add, "profile-add-pet should be visible").not.toBeNull();
  expect(add!.width).toBeGreaterThan(page.viewportSize()!.width * 0.8);

  // The gear is the only control named Ajustes: the full-width button became
  // it, and a resurrected one, whatever its caption, makes the count two. The
  // name is asserted rather than the text because the gear carries the word as
  // a label, which `getByText` never sees.
  await expect(
    page.getByRole("button", { name: "Ajustes", exact: true }),
  ).toHaveCount(1);
  await expect(page.getByTestId("profile-settings")).toHaveAccessibleName(
    "Ajustes",
  );

  // Deleting stays behind the pencil.
  await expect(page.getByTestId("profile-delete")).toHaveCount(0);
  await page.getByTestId("profile-edit-main").click();
  await expect(page.getByTestId("profile-delete")).toBeVisible();
});

test("the pencil opens the form and closes it again", async ({ page }) => {
  await seedSession(page);
  await page.goto("/profile");

  await page.getByTestId("profile-edit-main").click();
  await expect(page.getByTestId("profile-name")).toBeVisible();

  // The door stays a door with the form open: it closes the block rather than
  // disappearing or going inert, both of which take away the control the
  // tutor just used and leave them hunting for Cancelar.
  await page.getByTestId("profile-edit-main").click();
  await expect(page.getByTestId("profile-name")).toHaveCount(0);
});

/**
 * **An open form survives the active pet settling underneath it.**
 *
 * `ActivePetProvider` starts with no stored choice on a phone that has never
 * made one and reconciles its `null` to the real id a round trip later. This
 * screen's read hangs off that id, so the reconciliation re-runs it and the
 * row comes back while the tutor may be typing into the form built from it.
 *
 * **This is a pin, not a regression test, and the difference is worth
 * stating.** It was written chasing `renaming the dog renames its tab`,
 * which fails roughly one full-suite run in three with `profile-save` going
 * disabled — the shape of a form that reset itself. The mechanism above was
 * the suspect. It is not the culprit: this case passes with and without the
 * guard that was written against it, including with the second read held
 * back two seconds to force the order. **So that flake is still
 * undiagnosed**, and what stays here is only the invariant, now pinned.
 *
 * **The tab is the clock.** It reads "Perfil" until the provider has
 * resolved a row and the dog's name afterwards.
 */
test("keeps what is being typed when the active pet settles underneath", async ({
  page,
}) => {
  await seedSession(page);

  // **The race is held open, and then given time to lose.** Three earlier
  // versions of this test guessed at the ordering and all three passed with
  // the defect in place, which is the worst thing a regression test can do.
  // Instrumented, the reason was plain: every read of `pets` lands inside
  // two seconds of opening the page, and a test needs about 2.3s to get the
  // form open — so nothing is ever in flight when it types. The suite only
  // ever failed on a loaded machine, where that order inverts.
  //
  // So the reads are stopped rather than delayed, released on the line that
  // says so, and then given room to do their damage before anything is
  // asserted. The wait is for an absence, which is the one thing a fixed
  // one is right for.
  let release: () => void = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  let reads = 0;
  await page.route(/\/rest\/v1\/pets\b/, async (route) => {
    if (++reads > 1) await held;
    await route.continue();
  });

  await page.goto("/profile");

  await page.getByTestId("profile-edit-main").click();
  await page.getByTestId("profile-name").fill("Lokita");

  release();
  await page.waitForTimeout(2500);

  await expect(page.getByTestId("profile-name")).toHaveValue("Lokita");
  // And the save it would have disabled is still pressable — which is the
  // shape the defect took in the suite: `profile-save` enabled, then not.
  await expect(page.getByTestId("profile-save")).toBeEnabled();
});

test("renaming the dog renames its tab", async ({ page }) => {
  await seedSession(page);
  await page.goto("/profile");

  await page.getByTestId("profile-edit-main").click();
  await page.getByTestId("profile-name").fill("Lokita");
  await page.getByTestId("profile-save").click();

  // The tab is drawn from `useActivePet`, which knows nothing about a write
  // made on this screen: without the `refresh()` that follows the save it
  // keeps saying "Loki" under a file that says "Lokita".
  //
  // The same 15 s its two siblings in `e2e/pets.spec.ts` wait, and for the
  // same reason: this waits on `refresh()` → `listMyPets` → signing the
  // photo, two round trips Supabase does not always make inside Playwright's
  // default five seconds. The shorter deadline here was an oversight, not a
  // statement about this assertion being cheaper.
  await expect(page.getByRole("tab", { name: /Lokita/ })).toBeVisible({
    timeout: 15_000,
  });
});

test("invites the tutor only while something is missing", async ({ page }) => {
  await seedSession(page);
  await page.goto("/profile");

  // The seeded pet has a sex and a breed, so there is nothing to invite. The
  // photo is not in that list: the portrait carries its own affordance.
  await expect(page.getByTestId("profile-complete")).toBeHidden();

  await resetE2EPets();
  await seedE2EPet({ breed_primary: null });
  await page.reload();

  await expect(page.getByTestId("profile-complete")).toBeVisible();
  await page.getByTestId("profile-complete").click();
  await expect(page.getByTestId("profile-breed-input")).toBeVisible();
});

test("drops the breed line rather than captioning the hole", async ({
  page,
}) => {
  await resetE2EPets();
  await seedE2EPet({ breed_primary: null });

  await seedSession(page);
  await page.goto("/profile");

  await expect(page.getByTestId("profile-breed")).toBeHidden();
  // And the age still carries the header on its own.
  await expect(page.getByTestId("profile-age")).toBeVisible();
});

test("opens the photo editor from the portrait", async ({ page }) => {
  await seedSession(page);
  await page.goto("/profile");

  // The portrait is the affordance, not a link beside it.
  await expect(page.getByTestId("profile-avatar")).toHaveAttribute(
    "aria-label",
    "Añadir una foto de Loki",
  );
  await page.getByTestId("profile-avatar").click();

  await expect(page.getByTestId("avatar-editor")).toBeVisible();
  // Nothing picked yet, so there is nothing to save and no frame to drag.
  await expect(page.getByTestId("avatar-editor-save")).toHaveAttribute(
    "aria-disabled",
    "true",
  );
  await expect(page.getByTestId("avatar-editor-stage")).toBeHidden();
  await expect(page.getByTestId("avatar-editor-pick")).toHaveText(
    "Elegir foto",
  );
  await expect(page.getByTestId("avatar-editor-slider")).toBeHidden();

  await page.getByTestId("avatar-editor-cancel").click();
  await expect(page.getByTestId("avatar-editor")).toBeHidden();
});

test("frames a picked photo and stores the crop", async ({ page }) => {
  await seedSession(page);
  await page.goto("/profile");
  await page.getByTestId("profile-avatar").click();

  // On the web target expo-image-picker is an <input type="file">, which is
  // what makes the whole pick → frame → crop → upload path testable here. The
  // fixture is 600x400, so cover zoom takes the middle 400x400 square.
  const chooser = page.waitForEvent("filechooser");
  await page.getByTestId("avatar-editor-pick").click();
  (await chooser).setFiles("e2e/fixtures/photo.jpg");

  await expect(page.getByTestId("avatar-editor-stage")).toBeVisible();
  await expect(page.getByTestId("avatar-editor-zoom")).toHaveText("1.0×");
  // Cover zoom is the floor, so there is nothing to zoom out of yet.
  await expect(page.getByTestId("avatar-editor-zoom-out")).toHaveAttribute(
    "aria-disabled",
    "true",
  );

  await page.getByTestId("avatar-editor-zoom-in").click();
  await expect(page.getByTestId("avatar-editor-zoom")).toHaveText("1.5×");

  // Three controls for one value, none of them redundant: the slider shows
  // the range, the buttons step it precisely, the pinch is the device's.
  await expect(page.getByTestId("avatar-editor-slider")).toHaveAttribute(
    "role",
    "slider",
  );
  await expect(page.getByTestId("avatar-editor-slider")).toHaveAttribute(
    "aria-valuenow",
    "1.5",
  );
  await expect(page.getByTestId("avatar-editor-zoom-out")).not.toHaveAttribute(
    "aria-disabled",
    "true",
  );

  await expect(page.getByTestId("avatar-editor-save")).not.toHaveAttribute(
    "aria-disabled",
    "true",
  );
  await page.getByTestId("avatar-editor-save").click();

  await expect(page.getByText("Foto actualizada")).toBeVisible();
  await expect(page.getByTestId("avatar-editor")).toBeHidden();

  // The portrait now renders the stored crop, and its label follows.
  await expect(page.getByTestId("profile-avatar-image")).toBeVisible();
  await expect(page.getByTestId("profile-avatar")).toHaveAttribute(
    "aria-label",
    "Cambiar la foto de Loki",
  );

  await page.reload();
  await expect(page.getByTestId("profile-avatar-image")).toBeVisible();
});

test("takes the photo away again", async ({ page }) => {
  await seedSession(page);
  await page.goto("/profile");
  await page.getByTestId("profile-avatar").click();

  const chooser = page.waitForEvent("filechooser");
  await page.getByTestId("avatar-editor-pick").click();
  (await chooser).setFiles("e2e/fixtures/photo.jpg");
  await page.getByTestId("avatar-editor-save").click();
  await expect(page.getByTestId("profile-avatar-image")).toBeVisible();

  await page.getByTestId("profile-avatar").click();
  await page.getByTestId("avatar-editor-remove").click();
  const dialog = page.getByTestId("avatar-editor-remove-dialog");
  await expect(dialog).toContainText("¿Quitar la foto de Loki?");
  await page.getByTestId("avatar-editor-remove-cancel").click();
  await expect(dialog).toHaveCount(0);

  // A removal that fails is said in the dialog, and the photo stays.
  await page.route("**/storage/v1/object/pet-photos*", (route) =>
    route.request().method() === "DELETE"
      ? route.fulfill({ status: 400, json: { message: "boom" } })
      : route.fallback(),
  );
  await page.getByTestId("avatar-editor-remove").click();
  await page.getByTestId("avatar-editor-remove-confirm").click();
  await expect(page.getByTestId("avatar-editor-remove-failure")).toBeVisible();
  await page.unroute("**/storage/v1/object/pet-photos*");
  await page.getByTestId("avatar-editor-remove-confirm").click();

  // Back to the initial, which is a complete answer rather than a gap.
  //
  // **The photo's absence is the half that carries the assertion.** The
  // letter is drawn under every portrait now, cached photo or none, so
  // asking only whether it is there would pass with the picture still on
  // top of it.
  await expect(page.getByTestId("profile-avatar-image")).toHaveCount(0);
  await expect(page.getByTestId("profile-avatar-initial")).toBeVisible();
  await page.reload();
  await expect(page.getByTestId("profile-avatar-image")).toHaveCount(0);
  await expect(page.getByTestId("profile-avatar-initial")).toBeVisible();
});

test("keeps the initial whole when the name starts with an emoji", async ({
  page,
}) => {
  await resetE2EPets();
  await seedE2EPet({ name: "🐶 Loki" });

  await seedSession(page);
  await page.goto("/profile");

  // `charAt(0)` on an emoji is half a surrogate pair, and the frame drew a
  // broken glyph. The initial is the first grapheme, whatever it is.
  await expect(page.getByTestId("profile-avatar-initial")).toHaveText("🐶");
});

test("pins the day to the 1st when the date turns approximate", async ({
  page,
}) => {
  await seedSession(page);
  await page.goto("/profile");
  await page.getByTestId("profile-edit-main").click();

  // The seeded pet was born on 14/09/2025. An exact date is typed into a
  // field now, so it is a value rather than text; ticking "aproximado" turns
  // the control back into a button, which is why the next assertion reads
  // the other way.
  await expect(page.getByTestId("profile-birthdate")).toHaveValue("14/09/2025");

  // Ticking it says "I know the month, not the day", so the stored value has
  // to drop to the 1st — and keep being September of 2025.
  await page.getByTestId("profile-birthdate-approx").click();
  await expect(page.getByTestId("profile-birthdate")).toContainText(
    "Septiembre de 2025",
  );

  // And it survives the round trip, which is where a corrupted value would
  // show up as a refusal or as a date nobody recognises.
  await page.getByTestId("profile-save").click();
  await expect(page.getByText("está al día")).toBeVisible();
  await page.reload();
  await page.getByTestId("profile-edit-main").click();
  await expect(page.getByTestId("profile-birthdate")).toContainText(
    "Septiembre de 2025",
  );
});

test("opens a block, saves it, and the header follows", async ({ page }) => {
  await seedSession(page);
  await page.goto("/profile");

  await page.getByTestId("profile-edit-main").click();

  // Nothing to save yet, and the button says so rather than inviting a
  // pointless write.
  await expect(page.getByTestId("profile-save")).toHaveAttribute(
    "aria-disabled",
    "true",
  );

  await page.getByTestId("profile-name").fill("Loki el Segundo");
  await expect(page.getByTestId("profile-save")).not.toHaveAttribute(
    "aria-disabled",
    "true",
  );
  await page.getByTestId("profile-save").click();

  await expect(page.getByText("está al día")).toBeVisible();

  // Saving closes the block and the file reads back the new name, which is how
  // the tutor sees the write landed without reading the toast.
  await expect(page.getByTestId("profile-title")).toHaveText("Loki el Segundo");
  await expect(page.getByTestId("profile-name")).toBeHidden();

  await page.reload();
  await expect(page.getByTestId("profile-title")).toHaveText("Loki el Segundo");
});

test("saves the health block, unit and all", async ({ page }) => {
  await seedSession(page);
  await page.goto("/profile");

  await page.getByTestId("profile-edit-health").click();

  await page.getByTestId("profile-neutered-yes").click();
  await page.getByTestId("profile-activity-moderate").click();
  await page.getByTestId("profile-exercise-goal").fill("75");
  await page.getByTestId("profile-save").click();

  await expect(page.getByTestId("profile-goal-value")).toHaveText("1h 15m");
  await expect(page.getByTestId("profile-neutered-value")).toHaveText("Sí");
  await expect(page.getByTestId("profile-activity-value")).toHaveText(
    "Moderado",
  );

  await page.reload();
  await expect(page.getByTestId("profile-goal-value")).toHaveText("1h 15m");
});

test("takes the goal in hours, and gives it back that way", async ({
  page,
}) => {
  await seedSession(page);
  await page.goto("/profile");
  await page.getByTestId("profile-edit-health").click();

  // "5h" is the shape a tutor reaches for on a target this size, which is why
  // this field keeps the alphabetic keyboard where the walk sheet does not.
  await page.getByTestId("profile-exercise-goal").fill("5h");
  await page.getByTestId("profile-save").click();
  await expect(page.getByTestId("profile-goal-value")).toHaveText("5h");

  // And reopening shows it in the same words rather than as 300.
  await page.getByTestId("profile-edit-health").click();
  await expect(page.getByTestId("profile-exercise-goal")).toHaveValue("5h");

  // Bare minutes still work, and the field tidies them on blur.
  await page.getByTestId("profile-exercise-goal").fill("90");
  await page.getByTestId("profile-activity-low").click();
  await expect(page.getByTestId("profile-exercise-goal")).toHaveValue("1h 30m");
});

test("says so when the goal is not a duration", async ({ page }) => {
  await seedSession(page);
  await page.goto("/profile");
  await page.getByTestId("profile-edit-health").click();

  await page.getByTestId("profile-exercise-goal").fill("un rato");
  await expect(page.getByTestId("profile-exercise-goal-error")).toHaveText(
    "Escríbelo como 1h 30m",
  );

  // Forgive on input, as everywhere else.
  await page.getByTestId("profile-exercise-goal").fill("45");
  await expect(page.getByTestId("profile-exercise-goal-error")).toBeHidden();
});

test("discards an edit that was cancelled", async ({ page }) => {
  await seedSession(page);
  await page.goto("/profile");

  await page.getByTestId("profile-edit-main").click();
  await page.getByTestId("profile-name").fill("Nombre equivocado");
  await page.getByTestId("profile-cancel").click();

  await expect(page.getByTestId("profile-title")).toHaveText("Loki");

  // And reopening shows the file as it is, not as it was left.
  await page.getByTestId("profile-edit-main").click();
  await expect(page.getByTestId("profile-name")).toHaveValue("Loki");
});

test("keeps one block open at a time", async ({ page }) => {
  await seedSession(page);
  await page.goto("/profile");

  await page.getByTestId("profile-edit-main").click();
  await expect(page.getByTestId("profile-name")).toBeVisible();

  await page.getByTestId("profile-edit-health").click();
  await expect(page.getByTestId("profile-exercise-goal")).toBeVisible();
  await expect(page.getByTestId("profile-name")).toBeHidden();
});

test("refuses to save what registration would have refused", async ({
  page,
}) => {
  await seedSession(page);
  await page.goto("/profile");

  await page.getByTestId("profile-edit-main").click();
  await page.getByTestId("profile-name").fill("");
  await page.getByTestId("profile-save").click();

  await expect(page.getByTestId("profile-name-error")).toHaveText(
    "¿Cómo se llama?",
  );

  // Forgive on input: the error goes as soon as the field is valid again.
  await page.getByTestId("profile-name").fill("Loki");
  await expect(page.getByTestId("profile-name-error")).toBeHidden();
});

test("caps a mistyped exercise goal", async ({ page }) => {
  await seedSession(page);
  await page.goto("/profile");

  await page.getByTestId("profile-edit-health").click();
  await page.getByTestId("profile-exercise-goal").fill("600");
  await page.getByTestId("profile-save").click();

  await expect(page.getByTestId("profile-exercise-goal-error")).toHaveText(
    "Como mucho 300 minutos",
  );

  // The cap is on the minutes, so it holds however the tutor wrote them.
  await page.getByTestId("profile-exercise-goal").fill("6h");
  await page.getByTestId("profile-save").click();
  await expect(page.getByTestId("profile-exercise-goal-error")).toHaveText(
    "Como mucho 300 minutos",
  );
});

test("keeps the mixed flag and the breed field saying the same thing", async ({
  page,
}) => {
  await seedSession(page);
  await page.goto("/profile");

  await page.getByTestId("profile-edit-main").click();

  // The same coupling as onboarding, because it lives in lib/pets.ts rather
  // than in either screen.
  await page.getByTestId("profile-mixed").click();
  await expect(page.getByTestId("profile-breed-input")).toHaveValue("Mestizo");

  await page.getByTestId("profile-mixed").click();
  await expect(page.getByTestId("profile-breed-input")).toHaveValue("");
});

test("asks for the name before deleting the file", async ({ page }) => {
  await seedSession(page);
  await page.goto("/profile");

  await page.getByTestId("profile-edit-main").click();
  await page.getByTestId("profile-delete").click();

  // The ceremony is the point: a destructive action nobody can trigger by
  // mis-tapping.
  await expect(page.getByTestId("profile-delete-confirm")).toHaveAttribute(
    "aria-disabled",
    "true",
  );

  await page.getByTestId("profile-delete-name").fill("Thor");
  await expect(page.getByTestId("profile-delete-confirm")).toHaveAttribute(
    "aria-disabled",
    "true",
  );

  // Case is not part of the test the tutor has to pass.
  await page.getByTestId("profile-delete-name").fill("loki");
  await expect(page.getByTestId("profile-delete-confirm")).not.toHaveAttribute(
    "aria-disabled",
    "true",
  );

  await page.getByTestId("profile-delete-confirm").click();

  // With no pet left, the root sends the tutor back to registration.
  await expect(page.getByTestId("onboarding-name")).toBeVisible({
    timeout: 15000,
  });
});

test("keeps every control on the 48dp floor here too", async ({ page }) => {
  await seedSession(page);
  await page.goto("/profile");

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

  await floor([
    "profile-avatar",
    "profile-edit-main",
    "profile-edit-health",
    // The door to a second sheet, at the foot of the screen. It arrived with
    // the switcher and was the one control on this screen nothing measured.
    "profile-add-pet",
    // The gear in the header row, which nothing measured when it arrived.
    "profile-settings",
  ]);

  await page.getByTestId("profile-edit-main").click();
  await floor([
    "profile-name",
    "profile-sex-male",
    "profile-birthdate",
    "profile-birthdate-approx",
    "profile-breed-input",
    "profile-mixed",
    "profile-save",
    "profile-cancel",
    "profile-delete",
  ]);

  await page.getByTestId("profile-edit-health").click();
  await floor([
    "profile-neutered-yes",
    "profile-activity-low",
    "profile-exercise-goal",
  ]);
});
