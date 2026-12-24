import { expect, test, type Page } from "@playwright/test";
import {
  e2eOwner,
  resetE2EPets,
  seedE2EEvents,
  seedE2EIllnesses,
  seedE2EMedicines,
  seedE2EPet,
  seedSession,
} from "./auth";
import { formatSpokenDate } from "../lib/dates";
import {
  dosesReady,
  grantPetAccess,
  guestConfigured,
  guestSkipReason,
  sharingReady,
  signInGuest,
} from "./sharing";

/**
 * The health tab: the weight line, the treatment schedule and the illnesses.
 *
 * **Every date here is derived from a "now" the test owns.** The day view's
 * specs hard-coded working-day times and failed before nine in the morning for
 * reasons that have nothing to do with the code; this file was written after
 * that was understood, so a run at one in the morning says the same thing as a
 * run at noon.
 */

const pad = (value: number) => String(value).padStart(2, "0");
const typed = (day: Date) =>
  `${pad(day.getDate())}/${pad(day.getMonth() + 1)}/${day.getFullYear()}`;

function addDays(from: Date, days: number): Date {
  return new Date(from.getFullYear(), from.getMonth(), from.getDate() + days);
}

/**
 * Adding lives behind the floating action now, so every add is two taps.
 */
async function addHealth(page: Page, what: "weight" | "treatment") {
  await page.getByTestId("health-add").click();
  await page.getByTestId(`health-add-${what}`).click();
}

const iso = (day: Date) =>
  `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`;

const EMPTY_ILLNESSES =
  "Aquí va lo que diga el veterinario: qué tiene y la pauta a seguir.";

async function openHealth(page: Page) {
  await page.goto("/health");
  await expect(page.getByTestId("health-title")).toBeVisible();
}

let petId: string;

test.beforeEach(async ({ page }) => {
  await resetE2EPets();
  petId = await seedE2EPet();
  await seedSession(page);
});

test.afterEach(async () => {
  await resetE2EPets();
});

test("opens on what is pending, and says so when nothing is", async ({
  page,
}) => {
  await openHealth(page);

  // The question the tab is opened with, answered first — and an empty answer
  // is good news that has to be said rather than a gap on the screen.
  await expect(page.getByTestId("health-due")).toContainText("Nada pendiente");
  await expect(page.getByTestId("health-weight")).toContainText(
    "¿Cuánto pesa Loki?",
  );
});

test("records a weight and reads it back in kilograms", async ({ page }) => {
  await openHealth(page);

  await addHealth(page, "weight");
  // The comma is what the Spanish keyboard's decimal key gives.
  await page.getByTestId("weight-value").fill("12,4");
  await page.getByTestId("weight-save").click();

  await expect(page.getByTestId("health-weight")).toContainText("12,4 kg");

  // **It opens on the day's own row when there is one**, so an upsert can
  // never replace a weight it never showed — and nothing on screen has to
  // explain which of the two is about to happen.
  await addHealth(page, "weight");
  await expect(page.getByTestId("weight-value")).toHaveValue("12,4");
});

test("saving twice on one day corrects the weight instead of adding another", async ({
  page,
}) => {
  await openHealth(page);

  await addHealth(page, "weight");
  await page.getByTestId("weight-value").fill("12,4");
  await page.getByTestId("weight-save").click();
  await expect(page.getByTestId("health-weight")).toContainText("12,4 kg");

  // Reweighing because the first number looked wrong is a correction. The
  // unique constraint would otherwise reject it with a message about a
  // constraint, and the tutor has not done anything wrong.
  await addHealth(page, "weight");
  await page.getByTestId("weight-value").fill("12,6");
  await page.getByTestId("weight-save").click();

  await expect(page.getByTestId("health-weight")).toContainText("12,6 kg");
  await expect(page.getByTestId("health-weight")).not.toContainText("12,4 kg");
  // One weight means nothing to compare against, so no change is claimed.
  await expect(page.getByTestId("health-weight")).not.toContainText("desde el");
});

test("will not save until there is a weight, and not again until it changes", async ({
  page,
}) => {
  await openHealth(page);

  await addHealth(page, "weight");
  // Nothing typed is nothing to save: the same rule the profile's blocks use.
  await expect(page.getByTestId("weight-save")).toHaveAttribute(
    "aria-disabled",
    "true",
  );

  await page.getByTestId("weight-value").fill("12,4");
  await expect(page.getByTestId("weight-save")).not.toHaveAttribute(
    "aria-disabled",
    "true",
  );
  await page.getByTestId("weight-save").click();

  // Reopened on the stored weight, Guardar is inert again until something
  // differs from what is already there.
  await page.getByTestId("health-weight-latest").click();
  await expect(page.getByTestId("weight-value")).toHaveValue("12,4");
  await expect(page.getByTestId("weight-save")).toHaveAttribute(
    "aria-disabled",
    "true",
  );
});

test("proposes the next date from the kind, and keeps what is confirmed", async ({
  page,
}) => {
  await openHealth(page);

  await addHealth(page, "treatment");

  // **A sentence, not a second date field.** Two adjacent dates was one too
  // many and the one being typed was always the first, so the rhythm is said
  // in words and the field appears only for somebody who disagrees. It is
  // derived from the constant that fills the date, so the two cannot drift.
  await expect(page.getByTestId("treatment-next")).toBeHidden();
  await expect(page.getByTestId("treatment-cadence")).toContainText("cada año");
  await page.getByTestId("treatment-kind-deworming").click();
  await expect(page.getByTestId("treatment-cadence")).toContainText(
    "cada 3 meses",
  );
  await page.getByTestId("treatment-name").fill("Milbemax");
  await page.getByTestId("treatment-save").click();

  // And it lands in the section whose whole job is saying what is coming.
  await expect(page.getByTestId("health-due")).toContainText(
    "Desparasitación (Int.)",
  );
  await expect(page.getByTestId("health-due")).not.toContainText(
    "Nada pendiente",
  );
  await expect(page.getByTestId("health-treatments")).toContainText("Milbemax");
});

test("picks a vaccine from a list, and keeps a free field for the rest", async ({
  page,
}) => {
  await openHealth(page);
  await addHealth(page, "treatment");

  // A vaccine suggests from a list, because its name *is* the schedule key.
  await page.getByTestId("treatment-name").click();
  await page.getByTestId("treatment-vaccine-Rabia").click();
  await page.getByTestId("treatment-save").click();
  await expect(page.getByTestId("health-treatments")).toContainText("Rabia");

  // The two dewormings keep the field: there the name is whichever product the
  // vet handed over, and the kind is the schedule.
  await addHealth(page, "treatment");
  await page.getByTestId("treatment-kind-deworming").click();
  await expect(page.getByTestId("treatment-name")).toBeVisible();
  await page.getByTestId("treatment-name").fill("Milbemax");
  await page.getByTestId("treatment-save").click();
  await expect(page.getByTestId("health-treatments")).toContainText("Milbemax");
});

test("takes a vaccine the list has never heard of, exactly as written", async ({
  page,
}) => {
  await openHealth(page);
  await addHealth(page, "treatment");

  // A combobox, not a picker: no list of vaccines is complete, and refusing
  // what is off it would be refusing the truth.
  await page.getByTestId("treatment-name").fill("Pentavalente");
  await page.getByTestId("treatment-save").click();
  await expect(page.getByTestId("health-treatments")).toContainText(
    "Pentavalente",
  );

  // And it reopens with the name intact: suggesting is not rewriting.
  await page
    .getByTestId(/^health-treatment-[0-9a-f]/)
    .first()
    .click();
  await expect(page.getByTestId("treatment-name")).toHaveValue("Pentavalente");
});

test("stops proposing once the tutor has written the date themselves", async ({
  page,
}) => {
  const today = new Date();
  await openHealth(page);

  await addHealth(page, "treatment");

  // The vet said something else, so the field comes out — and confirming is
  // the tutor answering the question, even when the answer is the one already
  // offered. From then on the date is theirs: changing the kind must not
  // overwrite it.
  await page.getByTestId("treatment-next-change").click();
  await page.getByTestId("treatment-next-picker").click();
  await page.getByTestId("datepicker-confirm").click();
  await page.getByTestId("treatment-kind-antiparasitic").click();
  await expect(page.getByTestId("treatment-next")).toHaveValue(
    typed(addDays(today, 365)),
  );
});

test("a treatment with no next date is not pending, because it is done", async ({
  page,
}) => {
  await openHealth(page);

  await addHealth(page, "treatment");
  // A deworming, because that is the kind that still has a free name field.
  await page.getByTestId("treatment-kind-deworming").click();
  await page.getByTestId("treatment-name").fill("Una sola vez");
  // "Sin fecha" is an answer, not an empty field: a one-off has nothing
  // scheduled after it, and the section above must not invent a reminder.
  await page.getByTestId("treatment-next-change").click();
  await page.getByTestId("treatment-next-picker").click();
  await page.getByTestId("datepicker-clear").click();
  await page.getByTestId("treatment-save").click();

  await expect(page.getByTestId("health-treatments")).toContainText(
    "Una sola vez",
  );
  await expect(page.getByTestId("health-due")).toContainText("Nada pendiente");
});

test("corrects a treatment, and can delete one", async ({ page }) => {
  await openHealth(page);

  await addHealth(page, "treatment");
  await page.getByTestId("treatment-kind-deworming").click();
  await page.getByTestId("treatment-name").fill("Milbemx");
  await page.getByTestId("treatment-save").click();
  await expect(page.getByTestId("health-treatments")).toContainText("Milbemx");

  const row = page.getByTestId(/^health-treatment-[0-9a-f]/).first();
  await row.click();
  await page.getByTestId("treatment-name").fill("Milbemax");
  await page.getByTestId("treatment-save").click();
  await expect(page.getByTestId("health-treatments")).toContainText("Milbemax");
  await expect(page.getByTestId("health-treatments")).not.toContainText(
    "Milbemx",
  );

  await page
    .getByTestId(/^health-treatment-[0-9a-f]/)
    .first()
    .click();
  await page.getByTestId("treatment-delete").click();
  const dialog = page.getByTestId("treatment-delete-dialog");
  await expect(dialog).toContainText("¿Borrar este tratamiento?");
  await expect(dialog).toContainText("Milbemax, el ");
  await expect(dialog).toContainText("deja de anunciarse");
  await page.getByTestId("treatment-delete-confirm").click();
  await expect(page.getByTestId("health-treatments")).toContainText(
    "Aquí van las vacunas",
  );
});

test("keeps every control on the 48dp floor", async ({ page }) => {
  await openHealth(page);
  await addHealth(page, "treatment");

  for (const id of [
    "treatment-kind-vaccine",
    "treatment-kind-deworming",
    "treatment-kind-antiparasitic",
    "treatment-name",
    "treatment-save",
  ]) {
    const box = await page.getByTestId(id).boundingBox();
    expect(
      box?.height,
      `${id} is under the touch floor`,
    ).toBeGreaterThanOrEqual(48);
  }
});

test("keeps both clinics on the screen before anybody fills them", async ({
  page,
}) => {
  await openHealth(page);

  // **Not behind the floating action**, and both labels on screen: a vet is a
  // property of the animal rather than a record that accumulates, and the
  // emergency one is read by somebody who is frightened.
  await expect(page.getByTestId("vet-tab-primary")).toBeVisible();
  await expect(page.getByTestId("vet-tab-emergency")).toBeVisible();

  // Both sides of the track are a real control, and a joined track is where a
  // segment is likeliest to end up shorter than the two it sits between.
  for (const id of ["vet-tab-primary", "vet-tab-emergency"]) {
    const box = await page.getByTestId(id).boundingBox();
    expect(
      box?.height,
      `${id} is under the touch floor`,
    ).toBeGreaterThanOrEqual(48);
  }
  await expect(page.getByTestId("vet-primary-edit")).toContainText("Añadir");
  await expect(page.getByTestId("vet-primary-call")).toBeHidden();

  // An empty card asks in the household's own terms, and naming the dog is
  // what turns a field into a question somebody can answer.
  await expect(page.getByTestId("vet-primary")).toContainText(
    "la que conoce a Loki",
  );
  await page.getByTestId("vet-tab-emergency").click();
  await expect(page.getByTestId("vet-emergency")).toContainText(
    "a cualquier hora del día",
  );
});

test("dials and maps what was written down", async ({ page }) => {
  await openHealth(page);

  await page.getByTestId("vet-tab-emergency").click();
  await page.getByTestId("vet-emergency-edit").click();
  await page.getByTestId("vet-emergency-clinic").fill("Hospital Veterinario");
  await page.getByTestId("vet-emergency-phone").fill("944 42 40 40");
  await page.getByTestId("vet-emergency-address").fill("Sabino Arana 18");
  await page.getByTestId("vet-emergency-hours").fill("24h");
  await page.getByTestId("vet-emergency-save").click();

  await expect(page.getByTestId("vet-emergency")).toContainText("24h");
  // The number and the address are controls, not text: a row that looks like
  // a paragraph and happens to dial is a guess the tutor has to make.
  await expect(page.getByTestId("vet-emergency-call")).toContainText(
    "944 42 40 40",
  );
  await expect(page.getByTestId("vet-emergency-map")).toContainText(
    "Sabino Arana 18",
  );
  await expect(page.getByTestId("vet-emergency-edit")).toContainText("Editar");

  // And the other one is untouched: two clinics, two columns.
  await page.getByTestId("vet-tab-primary").click();
  await expect(page.getByTestId("vet-primary-edit")).toContainText("Añadir");
});

test("keeps a schedule on as many lines as the clinic has days", async ({
  page,
}) => {
  await openHealth(page);

  // **A newline here is always deliberate.** A note typed on a phone wraps by
  // accident, so the renderer joins a lone newline into a space; a schedule is
  // the opposite, and joining it produces one line that has to be parsed by
  // eye every time it is read.
  await page.getByTestId("vet-primary-edit").click();
  await page.getByTestId("vet-primary-clinic").fill("Los Burros");
  await page
    .getByTestId("vet-primary-hours")
    .fill("L-V 10:30-14:00\nS 10:00-13:00\nD cerrado");
  await page.getByTestId("vet-primary-save").click();

  const hours = page.getByTestId("vet-primary-hours-read");
  await expect(hours).toContainText("L-V 10:30-14:00");
  await expect(hours).toContainText("S 10:00-13:00");
  await expect(hours).toContainText("D cerrado");
  // Three days, one block — not three paragraphs and not one run-on line.
  expect(await hours.innerText()).toBe(
    "L-V 10:30-14:00\nS 10:00-13:00\nD cerrado",
  );

  // And the field gives back what was typed, newlines and all, when it is
  // reopened to be corrected.
  await page.getByTestId("vet-primary-edit").click();
  await expect(page.getByTestId("vet-primary-hours")).toHaveValue(
    "L-V 10:30-14:00\nS 10:00-13:00\nD cerrado",
  );
});

test("copies the regular clinic into urgencias, where they are the same", async ({
  page,
}) => {
  await openHealth(page);

  // A practice with 24-hour cover answers both questions, and typing the same
  // four fields twice is the chore that ends with the second one empty.
  await page.getByTestId("vet-primary-edit").click();
  await page.getByTestId("vet-primary-clinic").fill("Los Burros");
  await page.getByTestId("vet-primary-phone").fill("944 26 00 51");
  await page.getByTestId("vet-primary-save").click();
  await expect(page.getByTestId("vet-primary-call")).toBeVisible();

  await page.getByTestId("vet-tab-emergency").click();
  await page.getByTestId("vet-emergency-copy").click();
  await expect(page.getByTestId("vet-emergency-call")).toContainText(
    "944 26 00 51",
  );

  // Offered only where it saves work: once there is something in it, there is
  // nothing to copy over.
  await expect(page.getByTestId("vet-emergency-copy")).toBeHidden();
});

test("will not save a clinic nobody changed", async ({ page }) => {
  await openHealth(page);

  await page.getByTestId("vet-primary-edit").click();
  await expect(page.getByTestId("vet-primary-save")).toHaveAttribute(
    "aria-disabled",
    "true",
  );
  await page.getByTestId("vet-primary-phone").fill("944 26 00 51");
  await expect(page.getByTestId("vet-primary-save")).not.toHaveAttribute(
    "aria-disabled",
    "true",
  );
});

test("reads the illnesses back, newest first, under what is pending", async ({
  page,
}) => {
  const [older, newer] = await seedE2EIllnesses(petId, [
    { startedOn: iso(addDays(new Date(), -40)), title: "Otitis" },
    {
      startedOn: iso(addDays(new Date(), -2)),
      title: "Giardias",
      description: "**Flora** un sobre al día",
    },
  ]);
  await openHealth(page);

  const rows = page.getByTestId(/^health-illness-[0-9a-f]/);
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toHaveAttribute(
    "data-testid",
    `health-illness-${newer}`,
  );
  await expect(rows.nth(1)).toHaveAttribute(
    "data-testid",
    `health-illness-${older}`,
  );
  await expect(rows.nth(0)).toContainText("Flora un sobre al día");
  // The description renders its Markdown: the asterisks are emphasis.
  await expect(rows.nth(0)).not.toContainText("**");

  const due = await page.getByTestId("health-due").boundingBox();
  const section = await page.getByTestId("health-illnesses").boundingBox();
  const weight = await page.getByTestId("health-weight").boundingBox();
  expect(section!.y).toBeGreaterThan(due!.y);
  expect(section!.y).toBeLessThan(weight!.y);
});

test("writes an illness and leaves it open to read", async ({ page }) => {
  await openHealth(page);
  await expect(page.getByTestId("health-illnesses")).toContainText(
    EMPTY_ILLNESSES,
  );

  await page.getByTestId("health-add").click();
  await page.getByTestId("health-add-illness").click();
  await page.getByTestId("illness-description").fill("## Pauta\n\n1. Flora");

  // The errors come out on the attempt, and name the field.
  await page.getByTestId("illness-save").click();
  await expect(page.getByTestId("illness-sheet")).toContainText("¿Qué tiene?");

  await page.getByTestId("illness-title").fill("Vómitos y diarrea");
  await page.getByTestId("illness-save").click();

  // Still open, now to read: the schedule is what the tutor came for.
  const sheet = page.getByTestId("illness-sheet");
  await expect(page.getByTestId("illness-edit")).toBeVisible();
  await expect(page.getByTestId("illness-title")).toHaveCount(0);
  await expect(sheet).toContainText("Vómitos y diarrea");
  await expect(sheet).toContainText("Desde el ");
  await expect(sheet).toContainText("Flora");
  await expect(sheet).not.toContainText("##");

  // And «Editar» now corrects that row, with «Cancelar» going back to it.
  await page.getByTestId("illness-edit").click();
  await page.getByTestId("illness-title").fill("Otra cosa");
  await page.getByRole("button", { name: "Cancelar" }).click();
  await expect(sheet).toContainText("Vómitos y diarrea");
  await expect(sheet).not.toContainText("Otra cosa");

  await page.getByTestId("illness-close").click();
  await expect(sheet).toBeHidden();
  await expect(page.getByTestId("health-illnesses")).toContainText(
    "Vómitos y diarrea",
  );
  await expect(page.getByTestId(/^health-illness-[0-9a-f]/)).toHaveCount(1);
});

test("saves the date on screen, though its field never lost focus", async ({
  page,
}) => {
  await openHealth(page);
  await page.getByTestId("health-add").click();
  await page.getByTestId("health-add-illness").click();
  await page.getByTestId("illness-title").fill("Giardias");

  const yesterday = addDays(new Date(), -1);
  const on = page.getByTestId("illness-on");
  await on.fill(typed(yesterday));
  // On the phone, Back hides the keyboard and Guardar is pressed without
  // either one blurring the field. A dispatched click is that: no focus moves.
  await expect(on).toBeFocused();
  await page.getByTestId("illness-save").dispatchEvent("click");
  await expect(page.getByTestId("illness-edit")).toBeVisible();

  await expect(page.getByTestId("illness-sheet")).toContainText(
    `Desde el ${formatSpokenDate(iso(yesterday))}`,
  );
});

test("opens a stored illness to read, and corrects it behind «Editar»", async ({
  page,
}) => {
  const [id] = await seedE2EIllnesses(petId, [
    { startedOn: iso(new Date()), title: "Otitiss" },
  ]);
  await openHealth(page);

  await page.getByTestId(`health-illness-${id}`).click();
  await expect(page.getByTestId("illness-sheet")).toContainText("Otitiss");
  await expect(page.getByTestId("illness-title")).toHaveCount(0);

  await page.getByTestId("illness-edit").click();
  await expect(page.getByTestId("illness-save")).toHaveAttribute(
    "aria-disabled",
    "true",
  );
  await page.getByTestId("illness-title").fill("Otitis");
  await page.getByTestId("illness-save").click();

  await expect(page.getByTestId("illness-edit")).toBeVisible();
  await page.getByTestId("illness-close").click();
  await expect(page.getByTestId(`health-illness-${id}`)).toContainText(
    "Otitis",
  );
  await expect(page.getByTestId("health-illnesses")).not.toContainText(
    "Otitiss",
  );
});

test("asks before deleting an illness", async ({ page }) => {
  const [id] = await seedE2EIllnesses(petId, [
    { startedOn: iso(new Date()), title: "Otitis" },
  ]);
  await openHealth(page);

  await page.getByTestId(`health-illness-${id}`).click();
  await page.getByTestId("illness-edit").click();
  await page.getByTestId("illness-delete").click();
  const dialog = page.getByTestId("illness-delete-dialog");
  await expect(dialog).toContainText("¿Borrar esta enfermedad?");
  await expect(dialog).toContainText(
    "Desaparece de Salud y del calendario. No se puede deshacer.",
  );

  await page.getByTestId("illness-delete-cancel").click();
  await expect(dialog).toHaveCount(0);

  // A write that fails is said in the dialog, which stays.
  await page.route("**/rest/v1/pet_illnesses*", (route) =>
    route.request().method() === "DELETE"
      ? route.fulfill({ status: 400, json: { message: "boom" } })
      : route.fallback(),
  );
  await page.getByTestId("illness-delete").click();
  await page.getByTestId("illness-delete-confirm").click();
  await expect(
    page.getByTestId("illness-delete-failure-message"),
  ).toContainText("borrar la enfermedad");
  await expect(dialog).toBeVisible();
  await expect(page.getByTestId("toast-error")).toHaveCount(0);

  await page.unroute("**/rest/v1/pet_illnesses*");
  await page.getByTestId("illness-delete-confirm").click();
  await expect(page.getByTestId("illness-sheet")).toBeHidden();
  await expect(page.getByTestId("health-illnesses")).toContainText(
    EMPTY_ILLNESSES,
  );
});

test("lists no incidents under ENFERMEDADES", async ({ page }) => {
  // An accident happens to him and lives in the diary; an illness is decided.
  await seedE2EEvents(petId, [
    { kind: "incident", occurredAt: new Date(), what: "Diarrea" },
  ]);
  await openHealth(page);

  const section = page.getByTestId("health-illnesses");
  await expect(section).toContainText(EMPTY_ILLNESSES);
  await expect(section).not.toContainText("Diarrea");
});

test("?illness= opens that one, once", async ({ page }) => {
  const [, asked] = await seedE2EIllnesses(petId, [
    { startedOn: iso(new Date()), title: "Otitis" },
    { startedOn: iso(addDays(new Date(), -3)), title: "Giardias" },
  ]);
  await page.goto(`/health?illness=${asked}`);

  // The one asked for, not the first of the list.
  const sheet = page.getByTestId("illness-sheet");
  await expect(sheet).toContainText("Giardias");
  await expect(page).not.toHaveURL(/illness=/);

  // Close it, leave, and come back: clearing the parameter is what keeps the
  // sheet from reopening.
  await page.getByTestId("illness-close").click();
  await expect(sheet).toBeHidden();
  await page.getByRole("tab", { name: /Diario/ }).click();
  await expect(page.getByTestId("home-title")).toBeVisible();
  await page.getByRole("tab", { name: /Salud/ }).click();
  await expect(page.getByTestId("health-title")).toBeVisible();
  await expect(sheet).toBeHidden();

  // One deleted on the other phone opens nothing and is let go of too.
  await page.goto("/health?illness=00000000-0000-0000-0000-000000000000");
  await expect(page.getByTestId("health-illnesses")).toContainText("Otitis");
  await expect(page).not.toHaveURL(/illness=/);
  await expect(sheet).toBeHidden();
});

test("claims nothing about illnesses it could not read", async ({ page }) => {
  await page.route("**/rest/v1/pet_illnesses*", (route) =>
    route.fulfill({ status: 400, json: { message: "boom" } }),
  );
  await openHealth(page);

  await expect(page.getByTestId("health-error")).toContainText(
    "Algo ha ido mal por nuestro lado al leer las enfermedades.",
  );
  // The rest of the tab is read and drawn; only this section stays unsaid.
  await expect(page.getByTestId("health-due")).toContainText("Nada pendiente");
  await expect(page.getByTestId("health-illnesses")).toHaveCount(0);
});

test("offers a sitter nothing to write, and a relative no section", async ({
  page,
}) => {
  const [id] = await seedE2EIllnesses(petId, [
    { startedOn: iso(new Date()), title: "Otitis" },
  ]);
  // The database's refusals are `sharing-policies`' business; this is what the
  // screen offers once it is told the role.
  let role = "sitter";
  await page.route("**/rest/v1/rpc/pet_role", (route) =>
    route.fulfill({ json: role }),
  );
  await openHealth(page);

  await page.getByTestId(`health-illness-${id}`).click();
  await expect(page.getByTestId("illness-close")).toBeVisible();
  await expect(page.getByTestId("illness-edit")).toHaveCount(0);
  await page.getByTestId("illness-close").click();
  await page.getByTestId("health-add").click();
  await expect(page.getByTestId("health-add-weight")).toBeVisible();
  await expect(page.getByTestId("health-add-illness")).toHaveCount(0);

  role = "relative";
  await openHealth(page);
  await expect(page.getByTestId("health-due")).toContainText("Nada pendiente");
  await expect(page.getByTestId("health-illnesses")).toHaveCount(0);
});

test("takes a date typed into the field, and keeps the calendar behind its icon", async ({
  page,
}) => {
  await openHealth(page);
  await addHealth(page, "treatment");

  // **The field is typed; the glyph is the calendar.** Every date used to go
  // through three taps in a picker, including the ones somebody already knew.
  const on = page.getByTestId("treatment-on");
  await on.fill("01092026");
  await page.getByTestId("treatment-name").click();

  // Normalised on blur — the one correction Android honours. A live mask that
  // inserted the slashes as the digits arrived was built and removed here for
  // the time fields.
  await expect(on).toHaveValue("01/09/2026");

  // A date that is not one says so rather than silently keeping the old value.
  await on.fill("31/02/2026");
  await page.getByTestId("treatment-name").click();
  await expect(page.getByTestId("treatment-on-typed-error")).toContainText(
    "DD/MM/AAAA",
  );

  // And the picker still writes into it.
  await page.getByTestId("treatment-on-picker").click();
  await expect(page.getByTestId("datepicker-confirm")).toBeVisible();
  await page.getByTestId("datepicker-confirm").click();
  await expect(page.getByTestId("treatment-on-typed-error")).toBeHidden();
  await expect(on).not.toHaveValue("");
});

/** An illness with a course, opened on its reading face. */
async function openCourse(
  page: Page,
  medicines: Parameters<typeof seedE2EMedicines>[2],
) {
  const [illnessId] = await seedE2EIllnesses(petId, [
    { startedOn: iso(addDays(new Date(), -1)), title: "Giardias" },
  ]);
  const ids = await seedE2EMedicines(petId, illnessId, medicines);
  await openHealth(page);
  await page.getByTestId(`health-illness-${illnessId}`).click();
  return { illnessId, ids };
}

test.describe("the course of an illness", () => {
  test.beforeEach(async () => {
    const doses = await dosesReady();
    test.skip(!doses.ready, doses.why);
  });

  test("hangs a medicine from an illness just written", async ({ page }) => {
    await openHealth(page);
    await page.getByTestId("health-add").click();
    await page.getByTestId("health-add-illness").click();
    await page.getByTestId("illness-title").fill("Giardias");
    await page.getByTestId("illness-save").click();

    await page.getByTestId("illness-medicine-add").click();
    await expect(page.getByTestId("medicine-save")).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    await page.getByTestId("medicine-name").fill("Flora");
    await page.getByTestId("medicine-amount").fill("1 sobre");
    // Typed as a number pad does: no colon.
    await page.getByTestId("medicine-count").fill("7");
    await page.getByTestId("medicine-time-0").fill("1000");
    await page.getByTestId("medicine-save").click();

    const course = page.getByTestId(/^illness-medicine-[0-9a-f]{8}-/);
    await expect(course).toContainText("Flora · 1 sobre");
    await expect(course).toContainText("10:00");
    await expect(course).toContainText(
      `hasta el ${formatSpokenDate(iso(addDays(new Date(), 6)))}`,
    );
    await expect(page.getByTestId("medicine-name")).toHaveCount(0);
  });

  test("takes one of two hours away and keeps the other", async ({ page }) => {
    const { ids } = await openCourse(page, [
      {
        name: "Flora",
        times: ["10:00", "22:00"],
        startsOn: iso(new Date()),
      },
    ]);
    const row = page.getByTestId(`illness-medicine-${ids[0]}`);
    await expect(row).toContainText("10:00, 22:00 · sin fecha de fin");

    await row.getByRole("button", { name: "Editar Flora" }).click();
    await page.getByTestId("medicine-time-remove-0").click();
    // One hour left: nothing to take it away with.
    await expect(page.getByTestId("medicine-time-0")).toHaveCount(0);
    await expect(page.getByTestId("medicine-time-remove-1")).toHaveCount(0);
    await page.getByTestId("medicine-save").click();

    await expect(row).toContainText("22:00");
    await expect(row).not.toContainText("10:00");

    // Up to four, and the new one goes after the gap.
    await row.getByRole("button", { name: "Editar Flora" }).click();
    for (const index of [2, 3]) {
      await page.getByTestId("medicine-time-add").click();
      await expect(page.getByTestId(`medicine-time-${index}`)).toBeVisible();
    }
    await page.getByTestId("medicine-time-add").click();
    await expect(page.getByTestId("medicine-time-add")).toHaveCount(0);
  });

  test("shows no old hours while the course is being read again", async ({
    page,
  }) => {
    const { ids } = await openCourse(page, [
      { name: "Flora", times: ["10:00"], startsOn: iso(new Date()) },
    ]);
    const sheet = page.getByTestId("illness-sheet");
    const row = page.getByTestId(`illness-medicine-${ids[0]}`);
    const edit = page.getByRole("button", { name: "Editar Flora" });
    await expect(row).toContainText("10:00");

    // The save goes through; the read that follows it waits.
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route("**/rest/v1/pet_illness_medicines*", async (route) => {
      if (route.request().method() === "GET") await held;
      await route.continue();
    });

    await edit.click();
    await page.getByTestId("medicine-time-0").fill("11:00");
    await page.getByTestId("medicine-save").click();
    await expect(page.getByTestId("illness-close")).toBeVisible();
    await expect(sheet).not.toContainText("10:00");
    await expect(edit).toHaveCount(0);

    release();
    await expect(row).toContainText("11:00");

    // A reread that fails says so, and draws no hours either.
    await page.route("**/rest/v1/pet_illness_medicines*", (route) =>
      route.request().method() === "GET"
        ? route.fulfill({ status: 400, json: { message: "boom" } })
        : route.fallback(),
    );
    await edit.click();
    await page.getByTestId("medicine-time-0").fill("12:00");
    await page.getByTestId("medicine-save").click();
    await expect(sheet).toContainText("No se ha podido leer la pauta.");
    await expect(row).toHaveCount(0);
  });

  test("ends a medicine from today, from the sheet", async ({ page }) => {
    const yesterday = iso(addDays(new Date(), -1));
    const { ids } = await openCourse(page, [
      { name: "Flora", times: ["10:00"], startsOn: yesterday },
    ]);
    const row = page.getByTestId(`illness-medicine-${ids[0]}`);

    await row.getByRole("button", { name: "Terminar Flora" }).click();
    const dialog = page.getByTestId("medicine-end-dialog");
    await expect(dialog).toContainText("¿Terminar Flora?");
    await expect(dialog).toContainText("Su último día habrá sido ayer.");
    await expect(page.getByTestId("medicine-end-cancel")).toHaveText(
      "Cancelar",
    );
    await expect(page.getByTestId("medicine-end-confirm")).toHaveText(
      "Terminar",
    );
    await page.getByTestId("medicine-end-confirm").click();

    // The sheet stays, with the course read again.
    await expect(row).toContainText(
      `terminó el ${formatSpokenDate(yesterday)}`,
    );
    // Over already: there is nothing left to end.
    await expect(page.getByTestId(`medicine-end-${ids[0]}`)).toHaveCount(0);
  });

  test("warns that a course with no day before today is deleted", async ({
    page,
  }) => {
    const { ids } = await openCourse(page, [
      { name: "Flora", times: ["23:59"], startsOn: iso(new Date()) },
    ]);
    const row = page.getByTestId(`illness-medicine-${ids[0]}`);
    const notice = page.getByTestId("medicine-end-dialog");

    await row.getByRole("button", { name: "Terminar Flora" }).click();
    await expect(notice).toContainText(
      "Todavía no le has dado ninguna toma, así que se borra.",
    );
    await expect(notice).toContainText("¿Borrar Flora?");
    // Asked over the sheet: nothing in the row moves.
    await expect(row.getByTestId(`medicine-end-${ids[0]}`)).toHaveCount(1);
    await expect(row.getByTestId(`medicine-edit-${ids[0]}`)).toHaveCount(1);
    await page.getByTestId("medicine-end-cancel").click();
    await expect(notice).toHaveCount(0);

    // Written by mistake, it is also deleted from «Editar».
    await row.getByTestId(`medicine-edit-${ids[0]}`).click();
    await page.getByTestId("medicine-delete").click();
    const question = page.getByTestId("medicine-delete-dialog");
    await expect(question).toContainText("¿Borrar Flora?");
    await expect(question).toContainText("El diario deja de pedirla.");
    await expect(question).not.toContainText("Las tomas dadas");
    await page.getByTestId("medicine-delete-cancel").click();
    await page.getByRole("button", { name: "Cancelar" }).click();

    await row.getByRole("button", { name: "Terminar Flora" }).click();
    await page.getByTestId("medicine-end-confirm").click();
    await expect(row).toHaveCount(0);
  });

  test("ends today at the last dose given", async ({ page }) => {
    const today = iso(new Date());
    const { ids } = await openCourse(page, [
      {
        name: "Flora",
        times: ["00:00", "23:59"],
        startsOn: iso(addDays(new Date(), -1)),
      },
    ]);
    await seedE2EEvents(petId, [
      {
        kind: "medication",
        occurredAt: new Date(),
        what: "Flora",
        dose: { medicineId: ids[0], slot: 1, day: today },
      },
    ]);
    // Opened again, so that the dose just written is one the sheet has read.
    await page.getByTestId("illness-close").click();
    await page.getByTestId(/^health-illness-/).click();
    const row = page.getByTestId(`illness-medicine-${ids[0]}`);

    await row.getByRole("button", { name: "Terminar Flora" }).click();
    await expect(page.getByTestId("medicine-end-dialog")).toContainText(
      `La última toma será la del ${formatSpokenDate(today)} a las 00:00. Si le diste alguna después, márcala antes en el diario.`,
    );
    await page.getByTestId("medicine-end-confirm").click();

    await expect(row).toContainText(`terminó el ${formatSpokenDate(today)}`);
    await expect(page.getByTestId(`medicine-end-${ids[0]}`)).toHaveCount(0);

    // Tonight's is no longer asked for.
    await page.goto("/");
    await expect(page.getByTestId(/^home-entry-/)).toHaveCount(1);
    await expect(page.getByTestId(/^home-dose-/)).toHaveCount(0);
  });

  test("starts a course on its illness's day, with its note and first dose", async ({
    page,
  }) => {
    const began = addDays(new Date(), -40);
    const [illnessId] = await seedE2EIllnesses(petId, [
      { startedOn: iso(began), title: "Giardias" },
    ]);
    await openHealth(page);
    await page.getByTestId(`health-illness-${illnessId}`).click();
    await page.getByTestId("illness-medicine-add").click();

    await expect(page.getByTestId("medicine-starts")).toHaveValue(typed(began));
    await page.getByTestId("medicine-name").fill("Flora");
    await page.getByTestId("medicine-time-0").fill("0800");
    await page.getByTestId("medicine-time-add").click();
    await page.getByTestId("medicine-time-1").fill("1600");
    // The earliest, unless another is chosen.
    await expect(page.getByTestId("medicine-first-1")).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await page.getByTestId("medicine-first-2").click();

    // Seven days are not seven doses.
    await page.getByTestId("medicine-count").fill("7");
    await page.getByTestId("medicine-span-doses").click();
    await expect(page.getByTestId("medicine-count")).toHaveValue("");
    await page.getByTestId("medicine-count").fill("8");
    await page.getByTestId("medicine-note").fill("Con la comida");
    await page.getByTestId("medicine-save").click();

    const course = page.getByTestId(/^illness-medicine-[0-9a-f]{8}-/);
    await expect(course).toContainText("08:00, 16:00 · 8 tomas, van 0");
    await expect(course).toContainText("Con la comida");

    const { client } = await e2eOwner();
    const { data, error } = await client
      .from("pet_illness_medicines")
      .select("starts_on, ends_on, total_doses, first_slot, last_slot, note")
      .eq("pet_id", petId)
      .single();
    expect(error).toBeNull();
    expect(data).toEqual({
      starts_on: iso(began),
      ends_on: null,
      total_doses: 8,
      first_slot: 2,
      last_slot: null,
      note: "Con la comida",
    });
  });

  test("says that deleting an illness takes its course with it", async ({
    page,
  }) => {
    await openCourse(page, [
      { name: "Flora", times: ["10:00"], startsOn: iso(new Date()) },
    ]);
    await page.getByTestId("illness-edit").click();
    await page.getByTestId("illness-delete").click();
    await expect(page.getByTestId("illness-delete-dialog")).toContainText(
      "Se borra también su pauta. Las tomas dadas se quedan en el diario. No se puede deshacer.",
    );
  });

  test("does not draw a course it could not read as none", async ({ page }) => {
    await page.route("**/rest/v1/pet_illness_medicines*", (route) =>
      route.request().method() === "GET"
        ? route.fulfill({ status: 400, json: { message: "boom" } })
        : route.continue(),
    );
    const [id] = await seedE2EIllnesses(petId, [
      { startedOn: iso(new Date()), title: "Otitis" },
    ]);
    await openHealth(page);
    await expect(page.getByTestId("health-error")).toContainText(
      "Algo ha ido mal por nuestro lado al leer la pauta.",
    );

    await page.getByTestId(`health-illness-${id}`).click();
    const sheet = page.getByTestId("illness-sheet");
    await expect(sheet).toContainText("No se ha podido leer la pauta.");
    await expect(page.getByTestId("illness-medicine-add")).toHaveCount(0);
  });

  /** The ficha is the guest's, and this worker's account looks after it. */
  test("a sitter reads the course and is offered no way to change it", async ({
    page,
  }) => {
    test.skip(!guestConfigured(), guestSkipReason());
    const sharing = await sharingReady();
    test.skip(!sharing.ready, sharing.why);

    const owner = await e2eOwner();
    const guest = await signInGuest();
    await resetE2EPets();
    const created = await guest.client.rpc("create_pet_with_owner", {
      pet: {
        name: "Kira",
        sex: "female",
        breed_primary: "Beagle",
        breed_secondary: null,
        is_mixed: false,
        birth_date: "2024-03-01",
        birth_date_approximate: false,
        spayed_neutered: true,
        activity_level: "moderate",
      },
    });
    expect(created.error).toBeNull();
    const kira = (created.data as { id: string }).id;

    try {
      const granted = await grantPetAccess(guest.client, {
        petId: kira,
        userId: owner.userId,
        role: "sitter",
      });
      expect(granted.error).toBeNull();
      const illness = await guest.client
        .from("pet_illnesses")
        .insert({ pet_id: kira, started_on: iso(new Date()), title: "Otitis" })
        .select("id")
        .single();
      expect(illness.error).toBeNull();
      const medicine = await guest.client
        .from("pet_illness_medicines")
        .insert({
          pet_id: kira,
          illness_id: illness.data?.id,
          name: "Flora",
          amount: "1 sobre",
          times: ["10:00"],
          starts_on: iso(new Date()),
        })
        .select("id")
        .single();
      expect(medicine.error).toBeNull();

      await openHealth(page);
      await page.getByTestId(`health-illness-${illness.data?.id}`).click();

      const row = page.getByTestId(`illness-medicine-${medicine.data?.id}`);
      await expect(row).toContainText("Flora · 1 sobre");
      await expect(page.getByTestId("illness-edit")).toHaveCount(0);
      await expect(page.getByTestId("illness-medicine-add")).toHaveCount(0);
      await expect(row.getByRole("button")).toHaveCount(0);
      await page.getByTestId("illness-close").click();
      await page.getByTestId("health-add").click();
      await expect(page.getByTestId("health-add-weight")).toBeVisible();
      await expect(page.getByTestId("health-add-illness")).toHaveCount(0);
    } finally {
      await guest.client.from("pets").delete().eq("id", kira);
    }
  });
});
