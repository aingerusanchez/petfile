/**
 * Quién pasea: el título de un paseo en el diario dice quién lo apuntó.
 *
 * «De paseo con Mikel» mientras está en marcha, «Paseo con Mikel» después, y
 * «Paseo» a secas cuando no hay nombre. Lo que la base de datos deja contestar
 * está en `sharing-policies.spec.ts`; aquí, lo que la fila enseña.
 *
 * **Las horas fijas van en el día de ayer** (la regla está arriba de
 * `home-helpers.ts`), salvo el paseo en marcha, que tiene que ser de hoy: se
 * siembra hace dos minutos y se salta en los primeros minutos del día.
 *
 * **Toda cuenta a la que se le pone nombre lo recupera en `afterEach`**: un
 * nombre olvidado convertiría el «Paseo» de los demás specs en «Paseo con…».
 */

import { expect, test, type Page } from "@playwright/test";
import {
  e2eOwner,
  eventsTableExists,
  resetE2EPets,
  seedE2EEvents,
  seedE2EPet,
  seedSession,
} from "./auth";
import { DAY_VIEW_GOAL_MINUTES, clearDayViewPets } from "./home-helpers";
import {
  grantPetAccess,
  guestConfigured,
  guestSkipReason,
  nameAccount,
  revokePetAccess,
  signInGuest,
  walkAuthorNamesReady,
} from "./sharing";

let ready = false;
let names = { ready: false, why: "" };
let petId = "";
const restore: (() => Promise<unknown>)[] = [];

test.beforeAll(async () => {
  ready = await eventsTableExists();
  names = await walkAuthorNamesReady();
});

test.beforeEach(async () => {
  test.skip(!ready, "needs 0006_events_weights_treatments.sql");
  test.skip(!names.ready, names.why);
  await resetE2EPets();
  petId = await seedE2EPet({ exercise_goal_minutes: DAY_VIEW_GOAL_MINUTES });
});

test.afterEach(async () => {
  while (restore.length) await restore.pop()?.();
});

test.afterAll(clearDayViewPets);

type Account = { client: Parameters<typeof nameAccount>[0]; userId: string };

/** Nombra la cuenta y deja apuntado cómo dejarla como estaba. */
async function named(who: Account, name: string | null) {
  const before = await nameAccount(who.client, who.userId, name);
  restore.push(() => nameAccount(who.client, who.userId, before));
}

/** Ayer a las 08:30, una hora que ya ha pasado sea cual sea la de ahora. */
function yesterdayMorning(): Date {
  const at = new Date();
  at.setDate(at.getDate() - 1);
  at.setHours(8, 30, 0, 0);
  return at;
}

/** Hace dos minutos, o `null` si eso cae en ayer. */
function twoMinutesAgo(): Date | null {
  const now = new Date();
  const at = new Date(now.getTime() - 2 * 60_000);
  return at.getDate() === now.getDate() ? at : null;
}

function titleOf(page: Page, id: string) {
  return page.getByTestId(`home-entry-title-${id}`);
}

async function openYesterday(page: Page) {
  await seedSession(page);
  await page.goto("/");
  await page.getByTestId("home-prev-day").click();
}

test("un paseo terminado lleva el nombre de quien lo apuntó", async ({
  page,
}) => {
  await named(await e2eOwner(), "Mikel Prueba");
  const [id] = await seedE2EEvents(petId, [
    { kind: "walk", occurredAt: yesterdayMorning(), durationMinutes: 40 },
  ]);

  await openYesterday(page);

  await expect(titleOf(page, id)).toHaveText("Paseo con Mikel");
});

test("en marcha dice De paseo con…, y sigue diciendo En marcha", async ({
  page,
}) => {
  const startedAt = twoMinutesAgo();
  test.skip(startedAt === null, "the live walk would be yesterday's");
  await named(await e2eOwner(), "Mikel Prueba");
  const [id] = await seedE2EEvents(petId, [
    { kind: "walk", occurredAt: startedAt ?? new Date() },
  ]);

  await seedSession(page);
  await page.goto("/");

  await expect(titleOf(page, id)).toHaveText("De paseo con Mikel");
  await expect(page.getByTestId(`home-entry-${id}`)).toContainText("En marcha");
});

test("sin nombre la fila sigue diciendo Paseo", async ({ page }) => {
  await named(await e2eOwner(), null);
  const [id] = await seedE2EEvents(petId, [
    { kind: "walk", occurredAt: yesterdayMorning(), durationMinutes: 40 },
  ]);

  await openYesterday(page);

  await expect(titleOf(page, id)).toHaveText("Paseo");
});

test("una comida no cambia", async ({ page }) => {
  await named(await e2eOwner(), "Mikel Prueba");
  const [id] = await seedE2EEvents(petId, [
    { kind: "meal", occurredAt: yesterdayMorning() },
  ]);

  await openYesterday(page);

  await expect(titleOf(page, id)).toHaveText("Comida");
});

test.describe("con el otro tutor", () => {
  test.skip(!guestConfigured(), guestSkipReason());

  /** El invitado, como tutor de la ficha y con nombre. */
  async function partner() {
    const owner = await e2eOwner();
    const guest = await signInGuest();
    expect(
      (
        await grantPetAccess(owner.client, {
          petId,
          userId: guest.userId,
          role: "tutor",
        })
      ).error,
    ).toBeNull();
    await named(guest, "Ane Prueba");
    return { owner, guest };
  }

  async function walkAs(
    who: Account,
    occurredAt: Date,
    durationMinutes: number | null,
  ): Promise<string> {
    const { data, error } = await who.client
      .from("pet_events")
      .insert({
        pet_id: petId,
        kind: "walk",
        occurred_at: occurredAt.toISOString(),
        duration_minutes: durationMinutes,
      })
      .select("id")
      .single();
    if (error) throw new Error(`Could not write a walk: ${error.message}`);
    return (data as { id: string }).id;
  }

  test("el paseo del otro tutor lleva su nombre, también en marcha", async ({
    page,
  }) => {
    const startedAt = twoMinutesAgo();
    test.skip(startedAt === null, "the live walk would be yesterday's");
    const { guest } = await partner();
    // Abierto desde su teléfono: este dispositivo no tiene nota de él, así
    // que en marcha lo dice el servidor y no el almacenamiento local.
    const id = await walkAs(guest, startedAt ?? new Date(), null);

    await seedSession(page);
    await page.goto("/");

    await expect(titleOf(page, id)).toHaveText("De paseo con Ane");
  });

  test("a quien se le retira el acceso conserva el nombre", async ({
    page,
  }) => {
    const { owner, guest } = await partner();
    const id = await walkAs(guest, yesterdayMorning(), 35);
    expect(
      (await revokePetAccess(owner.client, { petId, userId: guest.userId }))
        .error,
    ).toBeNull();

    await openYesterday(page);

    await expect(titleOf(page, id)).toHaveText("Paseo con Ane");
  });
});
