/**
 * El diálogo del paseo compartido: «Empezar paseo» pulsado sobre un paseo que
 * ya está abierto en el servidor, normalmente el del otro tutor.
 *
 * **La pantalla tiene que estar vieja para que el caso exista.** Cada prueba
 * carga el diario primero y abre el paseo del otro después, desde su cliente:
 * así el botón sigue ofreciendo «Empezar» sobre un paseo que la pantalla no
 * ha visto, que es lo que pasa con un teléfono abierto en la mesa.
 *
 * Los cuatro casos límite de PRODUCT.md, uno por prueba como mínimo, y cada
 * una falla sin el código que la cubre (el diseño está en
 * `docs/specs/2026-12-21-paseo-compartido-design.md`).
 *
 * **Todo es de hoy**, porque solo hoy hay botón: los paseos empiezan hace dos
 * minutos y las pruebas se saltan en los primeros minutos del día.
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
import {
  DAY_VIEW_GOAL_MINUTES,
  add,
  clearDayViewPets,
  clockTime,
} from "./home-helpers";
import {
  grantPetAccess,
  guestConfigured,
  guestSkipReason,
  nameAccount,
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
type Row = {
  id: string;
  duration_minutes: number | null;
  created_by: string | null;
};

async function named(who: Account, name: string | null) {
  const before = await nameAccount(who.client, who.userId, name);
  restore.push(() => nameAccount(who.client, who.userId, before));
}

/** Hace `minutes` minutos, o `null` si eso cae en ayer. */
function minutesAgo(minutes: number): Date | null {
  const now = new Date();
  const at = new Date(now.getTime() - minutes * 60_000);
  return at.getDate() === now.getDate() ? at : null;
}

async function walkAs(who: Account, pet: string, at: Date): Promise<string> {
  const { data, error } = await who.client
    .from("pet_events")
    .insert({
      pet_id: pet,
      kind: "walk",
      occurred_at: at.toISOString(),
      duration_minutes: null,
    })
    .select("id")
    .single();
  if (error) throw new Error(`Could not write a walk: ${error.message}`);
  return (data as { id: string }).id;
}

/** Los paseos de la ficha tal como los tiene el servidor. */
async function walksOf(who: Account, pet: string): Promise<Row[]> {
  const { data, error } = await who.client
    .from("pet_events")
    .select("id, duration_minutes, created_by")
    .eq("pet_id", pet)
    .eq("kind", "walk")
    .order("occurred_at", { ascending: true });
  if (error) throw new Error(`Could not read the walks: ${error.message}`);
  return data as Row[];
}

const control = (page: Page) => page.getByTestId("home-goal-control");

/** El diario cargado y quieto, con el botón ofreciendo empezar. */
async function openDiary(page: Page) {
  await seedSession(page);
  await page.goto("/");
  await expect(control(page)).toHaveAttribute("aria-label", "Empezar paseo");
}

/** Las escrituras a `pet_events` no llegan; las lecturas y el alta, sí. */
async function refuseUpdates(page: Page) {
  await page.route("**/rest/v1/pet_events*", (route) =>
    route.request().method() === "PATCH" ? route.abort() : route.continue(),
  );
}

test.describe("con el otro tutor", () => {
  test.skip(!guestConfigured(), guestSkipReason());

  /** El invitado, tutor de la ficha y con nombre; el dueño, también. */
  async function household() {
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
    await named(owner, "Mikel Prueba");
    await named(guest, "Ane Prueba");
    return { owner, guest };
  }

  test("dice quién está paseando, lo termina entero y empieza el tuyo", async ({
    page,
  }) => {
    const startedAt = minutesAgo(3);
    test.skip(startedAt === null, "the open walk would be yesterday's");
    const { owner, guest } = await household();
    await openDiary(page);
    const theirs = await walkAs(guest, petId, startedAt ?? new Date());

    await control(page).click();

    // **Sin reintento, a propósito**: el nombre llega con el diálogo y no
    // detrás de él, porque un lector de pantalla anuncia el primer título
    // que ve, y «Loki ya está de paseo» sobre el paseo de Ane no dice quién.
    const title = page.getByTestId("shared-walk-title");
    await expect(title).toBeVisible();
    expect(await title.textContent()).toBe(
      `Ane está paseando a Loki desde las ${clockTime(startedAt ?? new Date())}`,
    );
    await expect(page.getByTestId("shared-walk-body")).toHaveText(
      "Si lo paras, se apunta entero hasta ahora y empieza el tuyo.",
    );
    await expect(page.getByTestId("shared-walk-close")).toHaveText(
      "Parar y salir",
    );
    await page.getByTestId("shared-walk-close").click();

    // El control dice «Terminar paseo» desde que el diálogo releyó el día —
    // por el paseo de Ane—, así que lo que dice que el tuyo empezó es la fila.
    await expect.poll(async () => (await walksOf(owner, petId)).length).toBe(2);
    const walks = await walksOf(owner, petId);
    expect(walks[0]).toMatchObject({ id: theirs, created_by: guest.userId });
    expect(walks[0].duration_minutes).toBeGreaterThanOrEqual(3);
    expect(walks[1]).toMatchObject({
      created_by: owner.userId,
      duration_minutes: null,
    });
    await expect(page.getByTestId(`log-title-${theirs}`)).toHaveText(
      "Paseo con Ane",
    );
    await expect(page.getByTestId(`log-title-${walks[1].id}`)).toHaveText(
      "De paseo con Mikel",
    );
  });

  test("«Que siga» no escribe nada y enseña el paseo que hay", async ({
    page,
  }) => {
    const startedAt = minutesAgo(3);
    test.skip(startedAt === null, "the open walk would be yesterday's");
    const { owner, guest } = await household();
    await openDiary(page);
    const theirs = await walkAs(guest, petId, startedAt ?? new Date());

    await control(page).click();
    await page.getByTestId("shared-walk-keep").click();

    await expect(page.getByTestId("shared-walk-title")).toHaveCount(0);
    await expect(control(page)).toHaveAttribute("aria-label", "Terminar paseo");
    await expect(page.getByTestId(`log-title-${theirs}`)).toHaveText(
      "De paseo con Ane",
    );
    expect(await walksOf(owner, petId)).toEqual([
      { id: theirs, duration_minutes: null, created_by: guest.userId },
    ]);
  });

  /**
   * Caso 3: la lectura fue bien y «Sí» no. El cierre queda en la cola, como
   * cualquier parada sin conexión, y el paseo nuevo no se intenta: empezarlo
   * necesita el servidor, y un «Sí» a medias no puede parecer entero.
   */
  test("sin conexión al confirmar, el cierre espera y el tuyo no empieza", async ({
    page,
  }) => {
    const startedAt = minutesAgo(3);
    test.skip(startedAt === null, "the open walk would be yesterday's");
    const { owner, guest } = await household();
    await openDiary(page);
    const theirs = await walkAs(guest, petId, startedAt ?? new Date());
    await refuseUpdates(page);

    await control(page).click();
    await page.getByTestId("shared-walk-close").click();

    await expect(page.getByTestId("toast-error")).toContainText(
      "cuando vuelva la conexión",
    );
    await expect(control(page)).toHaveAttribute("aria-label", "Empezar paseo");
    expect(await walksOf(owner, petId)).toEqual([
      { id: theirs, duration_minutes: null, created_by: guest.userId },
    ]);
  });

  /**
   * Caso 4: los dos confirmáis a la vez. Gana el primero, nadie sobrescribe a
   * nadie, y a quien llega segundo no se le enseña un error: lo que pedía, que
   * ese paseo estuviera cerrado, ya es verdad.
   */
  test("si el otro lo cierra antes, se respeta su cierre y empieza el tuyo", async ({
    page,
  }) => {
    const startedAt = minutesAgo(3);
    test.skip(startedAt === null, "the open walk would be yesterday's");
    const { owner, guest } = await household();
    await openDiary(page);
    const theirs = await walkAs(guest, petId, startedAt ?? new Date());

    await control(page).click();
    await expect(page.getByTestId("shared-walk-close")).toBeVisible();
    const { error } = await guest.client
      .from("pet_events")
      .update({ duration_minutes: 30 })
      .eq("id", theirs);
    expect(error).toBeNull();
    await page.getByTestId("shared-walk-close").click();

    await expect.poll(async () => (await walksOf(owner, petId)).length).toBe(2);
    await expect(control(page)).toHaveAttribute("aria-label", "Terminar paseo");
    await expect(page.getByTestId("toast-error")).toHaveCount(0);
    const walks = await walksOf(owner, petId);
    expect(walks[0]).toMatchObject({ id: theirs, duration_minutes: 30 });
  });

  /**
   * La ficha es del invitado y la cuenta de la página es su cuidadora: la
   * única forma de sentar a un cuidador delante de la pantalla.
   */
  async function sitterOfKira() {
    const owner = await e2eOwner();
    const guest = await signInGuest();
    await named(guest, "Ane Prueba");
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
    restore.push(async () => guest.client.from("pets").delete().eq("id", kira));
    expect(
      (
        await grantPetAccess(guest.client, {
          petId: kira,
          userId: owner.userId,
          role: "sitter",
        })
      ).error,
    ).toBeNull();

    return { owner, guest, kira };
  }

  /**
   * Caso 1: un cuidador no puede cerrar un paseo que no escribió, y la base de
   * datos se lo ignora sin error. El diálogo dice quién está paseando y no
   * ofrece terminarlo; antes, el botón abría un segundo paseo sin más.
   */
  test("a un cuidador le dice quién pasea y no le ofrece terminarlo", async ({
    page,
  }) => {
    const startedAt = minutesAgo(3);
    test.skip(startedAt === null, "the open walk would be yesterday's");
    const { owner, guest, kira } = await sitterOfKira();
    await openDiary(page);
    const theirs = await walkAs(guest, kira, startedAt ?? new Date());

    await control(page).click();

    await expect(page.getByTestId("shared-walk-title")).toHaveText(
      `Ane está paseando a Kira desde las ${clockTime(startedAt ?? new Date())}`,
    );
    await expect(page.getByTestId("shared-walk-body")).toHaveText(
      "Solo quien lo empezó o un tutor puede terminarlo.",
    );
    await expect(page.getByTestId("shared-walk-close")).toHaveCount(0);
    await page.getByTestId("shared-walk-keep").click();
    expect(await walksOf(owner, kira)).toEqual([
      { id: theirs, duration_minutes: null, created_by: guest.userId },
    ]);
  });
  /**
   * Si `pet_role` no contesta, el diálogo ofrece terminar y el cierre dice si
   * se podía. Pero sin conexión ese cierre no puede ponerse en la cola: un
   * cuidador lo vería salir de ella como hecho, porque la RLS lo ignora sin
   * error, y el aviso le habría prometido algo que nunca pasa.
   */
  test("sin rol y sin conexión no se promete un cierre que quizá no se puede", async ({
    page,
  }) => {
    const startedAt = minutesAgo(3);
    test.skip(startedAt === null, "the open walk would be yesterday's");
    const { guest, kira } = await sitterOfKira();
    await page.route("**/rest/v1/rpc/pet_role*", (route) => route.abort());

    await openDiary(page);
    await walkAs(guest, kira, startedAt ?? new Date());
    await refuseUpdates(page);

    await control(page).click();
    await page.getByTestId("shared-walk-close").click();

    const toast = page.getByTestId("toast-error");
    await expect(toast).toContainText("terminar el paseo");
    await expect(toast).not.toContainText("cuando vuelva la conexión");
    expect(
      await page.evaluate(() => localStorage.getItem("petfile.pending.v1")),
    ).toBeNull();
  });
  /**
   * **Terminar el paseo de otro también pregunta** (v0.36.0). Con la pantalla
   * al día el botón ya no ofrece «Empezar» sino «Terminar paseo», y un toque
   * cortaba el paseo de Ane sin más: pasó el 21-12-2026 con Laura en la calle
   * y un botón grande a un pulgar de distancia. Los tuyos se siguen parando
   * con un toque.
   */
  test.describe("terminar el paseo de otro", () => {
    /** El paseo de Ane ya en pantalla, abierto antes de cargar. */
    async function theirsOnScreen(
      page: Page,
      pet: string,
      who: Account,
      at: Date | null = minutesAgo(3),
    ) {
      const startedAt = at;
      test.skip(startedAt === null, "the open walk would be yesterday's");
      const id = await walkAs(who, pet, startedAt ?? new Date());
      await seedSession(page);
      await page.goto("/");
      await expect(control(page)).toHaveAttribute(
        "aria-label",
        "Terminar paseo",
      );
      return { id, startedAt: startedAt ?? new Date() };
    }

    test("pregunta, y «Que siga» no lo corta", async ({ page }) => {
      const { owner, guest } = await household();
      const { id, startedAt } = await theirsOnScreen(page, petId, guest);

      await control(page).click();

      await expect(page.getByTestId("shared-walk-title")).toHaveText(
        `Ane está paseando a Loki desde las ${clockTime(startedAt)}`,
      );
      await expect(page.getByTestId("shared-walk-body")).toHaveText(
        "Si lo paras, se apunta entero hasta ahora.",
      );
      // «Parar» a la izquierda de «Que siga», en la misma fila: la esquina
      // del pulgar es para lo que no corta el paseo de nadie. Con `poll`
      // porque la hoja puede estar aún entrando entre una caja y la otra.
      const stop = page.getByTestId("shared-walk-close");
      const keep = page.getByTestId("shared-walk-keep");
      await expect(stop).toHaveText("Parar");
      await expect(keep).toHaveText("Que siga");
      await expect
        .poll(async () => {
          const left = await stop.boundingBox();
          const right = await keep.boundingBox();
          return (
            left !== null &&
            right !== null &&
            left.x + left.width <= right.x &&
            left.y === right.y
          );
        })
        .toBe(true);
      await page.getByTestId("shared-walk-keep").click();

      await expect(page.getByTestId("shared-walk-title")).toHaveCount(0);
      await expect(control(page)).toHaveAttribute(
        "aria-label",
        "Terminar paseo",
      );
      expect(await walksOf(owner, petId)).toEqual([
        { id, duration_minutes: null, created_by: guest.userId },
      ]);
    });

    test("«Parar» lo apunta entero y no empieza otro", async ({ page }) => {
      const { owner, guest } = await household();
      const { id } = await theirsOnScreen(page, petId, guest);

      await control(page).click();
      await page.getByTestId("shared-walk-close").click();

      await expect(control(page)).toHaveAttribute(
        "aria-label",
        "Empezar paseo",
      );
      await expect
        .poll(async () => (await walksOf(owner, petId))[0]?.duration_minutes)
        .toBeGreaterThanOrEqual(3);
      const walks = await walksOf(owner, petId);
      expect(walks).toHaveLength(1);
      expect(walks[0].id).toBe(id);
    });

    /**
     * **El de otro que cruzó la medianoche se cierra entero**, como lo cierra
     * «Empezar» sobre él. Partirlo escribiría una fila nueva a las 00:00, y
     * una fila nueva es de quien la escribe: «Paseo con Mikel» para un
     * paseo que dio Ane. Los propios sí se parten (`home-close.spec.ts`).
     */
    test("el de otro que empezó antes de medianoche se cierra entero", async ({
      page,
    }) => {
      const now = new Date();
      const minutesToday = now.getHours() * 60 + now.getMinutes();
      const started = new Date(now);
      started.setDate(started.getDate() - 1);
      started.setHours(23, 32, 0, 0);
      const { owner, guest } = await household();
      const { id } = await theirsOnScreen(
        page,
        petId,
        guest,
        minutesToday < 2 || minutesToday >= 23 * 60 + 31 ? null : started,
      );

      await control(page).click();
      await page.getByTestId("shared-walk-close").click();

      await expect(control(page)).toHaveAttribute(
        "aria-label",
        "Empezar paseo",
      );
      const whole = Math.floor((now.getTime() - started.getTime()) / 60_000);
      await expect
        .poll(async () => (await walksOf(owner, petId))[0]?.duration_minutes)
        .toBeGreaterThanOrEqual(whole);
      const walks = await walksOf(owner, petId);
      expect(walks).toHaveLength(1);
      expect(walks[0].id).toBe(id);
    });

    /**
     * **El hueco del cuidador al parar.** Su «Terminar paseo» sobre el paseo
     * de otro mandaba un cierre que la RLS de `0009` ignora sin error: la app
     * soltaba el paseo, sumaba sus minutos, y en la siguiente lectura volvía
     * a aparecer en marcha sin que nadie supiera por qué.
     */
    test("a un cuidador le dice quién pasea y no le deja cortarlo", async ({
      page,
    }) => {
      const { owner, guest, kira } = await sitterOfKira();
      const { id, startedAt } = await theirsOnScreen(page, kira, guest);

      await control(page).click();

      await expect(page.getByTestId("shared-walk-title")).toHaveText(
        `Ane está paseando a Kira desde las ${clockTime(startedAt)}`,
      );
      await expect(page.getByTestId("shared-walk-body")).toHaveText(
        "Solo quien lo empezó o un tutor puede terminarlo.",
      );
      await expect(page.getByTestId("shared-walk-close")).toHaveCount(0);
      await page.getByTestId("shared-walk-keep").click();

      await expect(control(page)).toHaveAttribute(
        "aria-label",
        "Terminar paseo",
      );
      expect(await walksOf(owner, kira)).toEqual([
        { id, duration_minutes: null, created_by: guest.userId },
      ]);
    });

    /**
     * Si el papel cambió entre abrir el diálogo y pulsar, el cierre lo dice y
     * el paseo sigue en pantalla: no se suelta algo que la base de datos no
     * ha soltado. Se simula sin `pet_role`: el diálogo ofrece terminar y es
     * el cierre el que descubre que no se podía.
     */
    test("si la base de datos lo ignora, lo dice y no lo suelta", async ({
      page,
    }) => {
      const { owner, guest, kira } = await sitterOfKira();
      await page.route("**/rest/v1/rpc/pet_role*", (route) => route.abort());
      const { id } = await theirsOnScreen(page, kira, guest);

      await control(page).click();
      await page.getByTestId("shared-walk-close").click();

      await expect(page.getByTestId("toast-error")).toContainText(
        "solo quien lo empezó o un tutor",
      );
      await expect(control(page)).toHaveAttribute(
        "aria-label",
        "Terminar paseo",
      );
      expect(await walksOf(owner, kira)).toEqual([
        { id, duration_minutes: null, created_by: guest.userId },
      ]);
    });
  });
});

/**
 * Caso 2: un paseo apuntado a mano solo con HASTA se guarda sin duración, la
 * misma forma que uno en marcha. Se leía «En marcha», ofrecía pararlo, y el
 * diálogo habría ofrecido terminar algo que nunca empezó.
 */
test("un paseo apuntado a mano sin duración no está en marcha", async ({
  page,
}) => {
  const back = minutesAgo(5);
  test.skip(back === null, "the walk would be yesterday's");
  await openDiary(page);

  await add(page, "walk");
  await page.getByTestId("entry-to").fill(clockTime(back ?? new Date()));
  await page.getByTestId("entry-save").click();

  const owner = await e2eOwner();
  await expect.poll(async () => (await walksOf(owner, petId)).length).toBe(1);
  const [walk] = await walksOf(owner, petId);
  expect(walk.duration_minutes).toBeNull();
  await expect(page.getByTestId(`home-entry-${walk.id}`)).not.toContainText(
    "En marcha",
  );
  await expect(control(page)).toHaveAttribute("aria-label", "Empezar paseo");

  await control(page).click();

  await expect(page.getByTestId("shared-walk-title")).toHaveCount(0);
  await expect(control(page)).toHaveAttribute("aria-label", "Terminar paseo");
});

/**
 * Una parada de este teléfono que espera en la cola no es un paseo abierto,
 * aunque la fila del servidor lo siga estando: es exactamente el caso que
 * rompió la `0014`. Empezar tiene que empezar, sin diálogo.
 */
test("un paseo cuya parada espera en la cola no abre el diálogo", async ({
  page,
}) => {
  const startedAt = minutesAgo(3);
  test.skip(startedAt === null, "the walk would be yesterday's");
  const [mine] = await seedE2EEvents(petId, [
    { kind: "walk", occurredAt: startedAt ?? new Date() },
  ]);
  await seedSession(page);
  await page.goto("/");
  await expect(control(page)).toHaveAttribute("aria-label", "Terminar paseo");
  await refuseUpdates(page);

  await control(page).click();
  await expect(page.getByTestId("toast-error")).toBeVisible();
  await expect(control(page)).toHaveAttribute("aria-label", "Empezar paseo");

  await control(page).click();

  await expect(control(page)).toHaveAttribute("aria-label", "Terminar paseo");
  await expect(page.getByTestId("shared-walk-title")).toHaveCount(0);
  const walks = await walksOf(await e2eOwner(), petId);
  expect(walks).toHaveLength(2);
  expect(walks[0]).toMatchObject({ id: mine, duration_minutes: null });
});
