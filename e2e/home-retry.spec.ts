/**
 * Días que no cargan, y el Reintentar de la pantalla y del registro.
 *
 * Una de las nueve piezas en que se partió `home.spec.ts`, que con sus 128
 * pruebas era el suelo de la suite entera: un fichero no se reparte entre
 * workers. Lo que comparten vive en `home-helpers.ts`, incluida la nota
 * sobre por qué ninguna de estas pruebas puede fijar una hora del reloj.
 */

import { expect, test } from "@playwright/test";
import { eventsTableExists, seedSession } from "./auth";
import {
  clearDayViewPets,
  failedReads,
  refuseReads,
  seedDayViewPet,
} from "./home-helpers";

/** El registro del día necesita `0006_events_weights_treatments.sql`. */
let ready = false;

test.beforeAll(async () => {
  ready = await eventsTableExists();
});

test.beforeEach(seedDayViewPet);

test.afterAll(clearDayViewPets);

/**
 * **The other half of the rule: a failed *navigation* must still say so.**
 * The gate above keeps the diary when an action fails, and it must not turn
 * into silence for the arrows. Pressing ‹ offline asks for a new day, the pet
 * read fails, and with a pet already loaded there is no error screen to show —
 * so the failure belongs to the log, which is the part that could not be
 * loaded. Without that the tutor sat on the skeleton with no message and no
 * Reintentar, and it did not recover when the connection came back.
 */
/**
 * **El testigo del camino abortado, para la familia de «el día no carga».**
 *
 * Los otros cuatro de esa familia rechazan ahora con un 500, que es una
 * respuesta y falla al primer intento; abortar es lo que hace un teléfono sin
 * cobertura y pasa antes por los tres reintentos de postgrest — 7,1 segundos
 * por ciclo, medidos, y la mitad de ellos tenían dos ciclos. La rama que se
 * comprueba es la misma de las dos maneras, que es lo que permitió
 * convertirlos; dejar la familia entera sin un caso sobre la petición que
 * nunca llega habría sido cambiar lo que se prueba por lo que es rápido de
 * probar. Este lo paga, y es además el que comprueba la recuperación.
 *
 * Quedan otros `route.abort()` en el fichero por motivos propios: una
 * escritura que debe fallar, una lectura que se cuenta. No son de esta
 * familia y no se tocaron.
 */
test("says the day could not be loaded when ‹ is pressed offline, and recovers", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  await seedSession(page);
  await page.goto("/");
  await expect(page.getByTestId("home-goal-control")).toBeEnabled();

  const supabase = /\/(rest|auth|storage)\/v1\//;
  await page.route(supabase, (route) => route.abort());
  // Four attempts, as above: the failure reaches the screen after the last.
  let petReads = 0;
  const petReadGaveUp = new Promise<void>((resolve) => {
    page.on("requestfailed", (request) => {
      if (/\/rest\/v1\/pets\b/.test(request.url()) && ++petReads === 4) {
        resolve();
      }
    });
  });

  await page.getByTestId("home-prev-day").click();
  await petReadGaveUp;

  await expect(page.getByTestId("home-log-error")).toBeVisible();
  await expect(page.getByTestId("home-log-retry")).toBeVisible();
  // **And the measure withholds the number rather than inventing one.** With
  // no close to lean on there is no total anybody knows, so the one line of
  // the block that states minutes says it could not read them.
  await expect(page.getByTestId("home-goal-measure")).toHaveText(
    "Sin datos del día",
  );
  // The shell is fine: the header and the actions are still there.
  await expect(page.getByTestId("home-title")).toBeVisible();
  await expect(page.getByTestId("home-retry")).toHaveCount(0);

  // And it comes back when the connection does.
  await page.unroute(supabase);
  await page.getByTestId("home-log-retry").click();
  await expect(page.getByTestId("home-log-error")).toHaveCount(0);
  await expect(page.getByTestId("home-title")).toBeVisible();
});

/**
 * **A retry that fails again is still a failure, never an empty day.** The
 * empty state says "Ese día no se apuntó nada", which is a claim about the
 * dog: nobody walked him. A network read that failed is not evidence of that.
 * Pressing Reintentar offline used to land on exactly that sentence, because
 * the failed day was remembered as one the log had something to say about, and
 * the second failure was then skipped as if it were a failed action.
 */
test("keeps saying the day could not be loaded when Reintentar fails too", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  await seedSession(page);
  await page.goto("/");
  await expect(page.getByTestId("home-goal-control")).toBeEnabled();

  // **Refused, not aborted.** A 500 is an answer and the read fails on it at
  // once; an aborted one goes through postgrest's three retries first, which
  // is seven seconds a side — measured — for a branch that is the same
  // either way. See `refuseReads`.
  const supabase = "**/*/v1/**";
  await refuseReads(page, supabase);
  await page.getByTestId("home-prev-day").click();
  await expect(page.getByTestId("home-log-retry")).toBeVisible();

  await page.getByTestId("home-log-retry").click();
  await expect(page.getByTestId("home-log-error")).toBeVisible();
  await expect(page.getByTestId("home-empty")).toHaveCount(0);
  await page.unroute(supabase);
});

test("keeps saying the day could not be loaded when only the log failed and Reintentar fails too", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  await seedSession(page);
  await page.goto("/");
  await expect(page.getByTestId("home-goal-control")).toBeEnabled();

  // **Refused, not aborted.** A 500 is an answer and the read fails on it at
  // once; an aborted one goes through postgrest's three retries first, which
  // is 7.1s a side — measured — for a branch that is the same either way.
  // The abort path still has a witness: the first test in this file keeps it.

  // First only the log: the pet reads, the day's rows do not.
  const events = "**/rest/v1/pet_events*";
  await refuseReads(page, events);
  await page.getByTestId("home-prev-day").click();
  await expect(page.getByTestId("home-log-retry")).toBeVisible();

  // Then the pet too, as when the signal drops entirely before the retry.
  const supabase = "**/*/v1/**";
  await refuseReads(page, supabase);
  await page.getByTestId("home-log-retry").click();
  await page.waitForTimeout(750);

  await expect(page.getByTestId("home-log-error")).toBeVisible();
  await expect(page.getByTestId("home-empty")).toHaveCount(0);
  await page.unroute(supabase);
  await page.unroute(events);
});

/**
 * **A button that waits on the server says it is waiting.** PRODUCT.md,
 * 2026-10-21: Reintentar left the error on screen and did nothing visible
 * until the read answered — offline that is about seven seconds of pressing a
 * button that never acknowledges the press. `Button` has owned the whole
 * cycle for a while and this one never entered it, because the cycle is
 * engaged by a promise and `reload` returned `void`.
 */
test("the log's Reintentar says it is working while the day is read again", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  await seedSession(page);
  await page.goto("/");
  await expect(page.getByTestId("home-goal-control")).toBeEnabled();

  // A day that could not be read, which is what puts the Reintentar up.
  const events = "**/rest/v1/pet_events*";
  await refuseReads(page, events);
  await page.getByTestId("home-prev-day").click();
  await expect(page.getByTestId("home-log-retry")).toBeVisible();
  await page.unroute(events);

  // **Park the pet read, so the busy state is a state and not a flicker** —
  // the same trick the start's spinner is caught with. The read the retry
  // waits on starts with the pet.
  const pets = "**/rest/v1/pets*";
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(pets, async (route) => {
    await held;
    await route.continue();
  });

  const retry = page.getByTestId("home-log-retry");
  await retry.click();

  await expect(page.getByTestId("home-log-retry-loading")).toBeVisible();
  // **Y dice qué está intentando.** La ruleta sola era el único de los tres
  // estados del botón sin palabra: el éxito y el fallo emparejan glifo y
  // frase, y la espera —que offline dura los siete segundos del tiempo de
  // espera— no decía nada. Lo que se lee en voz alta cambia con ella.
  await expect(retry).toContainText("Reconectando…");
  await expect(retry).toHaveAttribute("aria-label", "Reconectando…");
  await expect(retry).toBeDisabled();
  await expect(retry).toHaveAttribute("aria-busy", "true");
  // And the message stays up: the day is still the day that could not be
  // read until an answer replaces it.
  await expect(page.getByTestId("home-log-error")).toBeVisible();

  release();
  // The day loaded, so the error region and its button go with it.
  await expect(page.getByTestId("home-log-error")).toHaveCount(0);
  await expect(page.getByTestId("home-log-retry")).toHaveCount(0);
  await expect(page.getByTestId("home-log-skeleton")).toHaveCount(0);
  await page.unroute(pets);
});

/**
 * **A retry that fails again ends on the failure**, rather than returning to
 * rest as if nothing had been pressed. The last beat of the cycle is what
 * tells the tutor the press was heard and did not work; the sentence above
 * the button says why, and the button comes back to Reintentar so the next
 * press is there when the signal is.
 */
test("the log's Reintentar ends on the error when the day fails again", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  await seedSession(page);
  await page.goto("/");
  await expect(page.getByTestId("home-goal-control")).toBeEnabled();

  const events = "**/rest/v1/pet_events*";
  await refuseReads(page, events);
  await page.getByTestId("home-prev-day").click();
  const retry = page.getByTestId("home-log-retry");
  await expect(retry).toBeVisible();

  await retry.click();

  await expect(page.getByTestId("home-log-retry-error")).toBeVisible();
  await expect(retry).toContainText("Sigue sin cargar");
  // …and back to rest, pressable again, over a day that still says it could
  // not be read. Never the empty state: that is a claim about the dog.
  await expect(retry).toContainText("Reintentar");
  await expect(retry).toBeEnabled();
  await expect(page.getByTestId("home-log-error")).toBeVisible();
  await expect(page.getByTestId("home-empty")).toHaveCount(0);
  await page.unroute(events);
});

/**
 * **The effect that answers a retry runs for four other reasons**, and the
 * press must come back to rest whichever of them gets there first. This is
 * the one that can overtake it while the button is still on screen: a walk
 * started mid-retry writes its row and asks for the same day again, which
 * cancels the read the press was waiting on. The record is claimed by the run
 * that replaces it, so the answer arrives; keying it to the attempt number it
 * was created for is what would have left it spinning for ever.
 */
test("a Reintentar the walk's own reload overtakes still comes back to rest", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  await seedSession(page);
  await page.goto("/");
  await expect(page.getByTestId("home-goal-control")).toBeEnabled();

  // Today's log unreadable — ‹ and back — so the error, its Reintentar and
  // the walk control are all on screen at once. Only reads are refused, so
  // the walk below is still written.
  const events = "**/rest/v1/pet_events*";
  await refuseReads(page, events);
  await page.getByTestId("home-prev-day").click();
  await expect(page.getByTestId("home-log-retry")).toBeVisible();
  await page.getByTestId("home-next-day").click();
  await expect(page.getByTestId("home-title")).toHaveText("Hoy");
  const retry = page.getByTestId("home-log-retry");
  await expect(retry).toBeVisible();

  // **Both halves are parked, and the order is the whole test.** The walk's
  // write has to land *while* the retry's read is still out, or its bump
  // arrives after the answer and overtakes nothing — which is what the first
  // draft of this test measured, passing against an implementation that
  // cannot do what it says.
  const pets = "**/rest/v1/pets*";
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(pets, async (route) => {
    await held;
    await route.continue();
  });
  let releaseWrite = () => {};
  const write = new Promise<void>((resolve) => {
    releaseWrite = resolve;
  });
  await page.route(events, async (route) => {
    if (route.request().method() === "GET") {
      return route.fulfill({
        status: 500,
        contentType: "application/json",
        body: JSON.stringify({ message: "e2e: this cannot be read" }),
      });
    }
    await write;
    await route.continue();
  });

  await retry.click();
  await expect(page.getByTestId("home-log-retry-loading")).toBeVisible();

  // The walk goes in while the retry is still waiting, and asks for the same
  // day again on its way out.
  await page.getByTestId("home-goal-control").click();
  await expect(page.getByTestId("home-goal-spinner")).toBeVisible();
  // The walk's own reload is the second read of the pet: waiting for it is
  // what says the bump has landed and the press's read has been cancelled.
  // (The control's spinner is no use here — it spans the gap between the
  // write and the row arriving, which in this test it never does.)
  const walksReload = page.waitForRequest(
    (request) =>
      request.method() === "GET" && request.url().includes("/rest/v1/pets"),
  );
  releaseWrite();
  await walksReload;

  release();
  // The day still cannot be read, so the press ends on the alert — and then
  // back on Reintentar, which is the part that would never have come.
  await expect(page.getByTestId("home-log-retry-error")).toBeVisible();
  await expect(retry).toContainText("Reintentar");
  await expect(retry).toBeEnabled();
  await page.unroute(pets);
  await page.unroute(events);
});

/**
 * **And the press can outlive the button.** Pressing ‹ while the retry is
 * waiting takes the whole error region off screen — the new day is loading,
 * so there is nothing to retry — and the read still answers afterwards, into
 * a resolver whose button is gone. Nothing may throw, and the day that was
 * asked for has to arrive.
 */
test("a Reintentar whose button is gone before the day answers throws nothing", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  const thrown: string[] = [];
  page.on("pageerror", (error) => thrown.push(error.message));

  await seedSession(page);
  await page.goto("/");
  await expect(page.getByTestId("home-goal-control")).toBeEnabled();

  const events = "**/rest/v1/pet_events*";
  await refuseReads(page, events);
  await page.getByTestId("home-prev-day").click();
  await expect(page.getByTestId("home-log-retry")).toBeVisible();
  await page.unroute(events);

  const pets = "**/rest/v1/pets*";
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(pets, async (route) => {
    await held;
    await route.continue();
  });

  await page.getByTestId("home-log-retry").click();
  await expect(page.getByTestId("home-log-retry-loading")).toBeVisible();
  // Two days back: the region the button lives in goes with the day.
  await page.getByTestId("home-prev-day").click();
  await expect(page.getByTestId("home-log-retry")).toHaveCount(0);

  release();
  await expect(page.getByTestId("home-log-skeleton")).toHaveCount(0);
  await expect(page.getByTestId("home-title")).toBeVisible();
  expect(thrown).toEqual([]);
  await page.unroute(pets);
});

/**
 * **The same press on the screen's own Reintentar**, where there is no pet and
 * the failure has the whole screen. It used to clear the message on the way
 * into the read, so the screen swapped itself for the full-screen spinner —
 * an acknowledgement of a sort, and one that threw away the sentence saying
 * what had happened and where it happened. The message stays and the button
 * says it is working.
 */
test("the screen's Reintentar says it is working, with the message still up", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  await seedSession(page);
  await page.goto("/");
  await expect(page.getByTestId("home-goal-control")).toBeEnabled();

  // The diary mounted on its own, with no pet: the root's own check is not in
  // the way, so the first pet read this screen makes is the one that fails.
  const pets = "**/rest/v1/pets*";
  let reads = 0;
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(pets, async (route) => {
    if (route.request().method() !== "GET") return route.continue();
    if (++reads === 1) {
      return route.fulfill({
        status: 500,
        contentType: "application/json",
        body: JSON.stringify({ message: "e2e: the pet cannot be read" }),
      });
    }
    await held;
    await route.continue();
  });
  await page.goto("/(tabs)");

  const retry = page.getByTestId("home-retry");
  await expect(retry).toBeVisible();
  const message = page.getByText("Algo ha ido mal por nuestro lado");
  await expect(message).toBeVisible();

  await retry.click();
  await expect(page.getByTestId("home-retry-loading")).toBeVisible();
  await expect(retry).toContainText("Reconectando…");
  await expect(message).toBeVisible();

  release();
  await expect(page.getByTestId("home-goal-control")).toBeVisible();
  await expect(page.getByTestId("home-retry")).toHaveCount(0);
  await page.unroute(pets);
});

/**
 * **Going back to a day that loaded is still a navigation.** A loaded, ‹ to a
 * day that fails, › back to the day that loaded — all offline. The log then
 * holds the failed day's error, not the loaded day's rows, so the first day is
 * not on screen either, and the screen has to say so. It sat on its skeleton,
 * with no message and no Reintentar, because the guard remembered the first day
 * as loaded and took the failure for a failed action.
 */
test("says the day could not be loaded going back offline too", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  await seedSession(page);
  await page.goto("/");
  await expect(page.getByTestId("home-goal-control")).toBeEnabled();

  // **Refused, not aborted.** A 500 is an answer and the read fails on it at
  // once; an aborted one goes through postgrest's three retries first, which
  // is 7.1s a side — measured — for a branch that is the same either way.
  // The abort path still has a witness: the first test in this file keeps it.

  const supabase = "**/*/v1/**";
  await refuseReads(page, supabase);
  await page.getByTestId("home-prev-day").click();
  await expect(page.getByTestId("home-log-error")).toBeVisible();

  await page.getByTestId("home-next-day").click();
  await page.waitForTimeout(750);

  await expect(page.getByTestId("home-log-error")).toBeVisible();
  await expect(page.getByTestId("home-log-retry")).toBeVisible();
  await expect(page.getByTestId("home-log-skeleton")).toHaveCount(0);
  await page.unroute(supabase);
});

test("says the day could not be loaded going back offline, when the first failure was only the log", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  await seedSession(page);
  await page.goto("/");
  await expect(page.getByTestId("home-goal-control")).toBeEnabled();

  // **Refused, not aborted.** A 500 is an answer and the read fails on it at
  // once; an aborted one goes through postgrest's three retries first, which
  // is 7.1s a side — measured — for a branch that is the same either way.
  // The abort path still has a witness: the first test in this file keeps it.

  const events = "**/rest/v1/pet_events*";
  await refuseReads(page, events);
  await page.getByTestId("home-prev-day").click();
  await expect(page.getByTestId("home-log-retry")).toBeVisible();

  const supabase = "**/*/v1/**";
  await refuseReads(page, supabase);
  await page.getByTestId("home-next-day").click();
  await page.waitForTimeout(750);

  await expect(page.getByTestId("home-log-error")).toBeVisible();
  await expect(page.getByTestId("home-log-skeleton")).toHaveCount(0);
  await page.unroute(supabase);
  await page.unroute(events);
});

/**
 * **An action that succeeded and a reload that could not confirm it is not a
 * failed action.** The diary is kept when the *action* fails; here the write
 * landed — the walk exists on the server — and the screen is waiting on a read
 * that will not answer. Keeping the old rows left a diary with no walk in it
 * and the control disabled over a spinner, with no message and no Reintentar:
 * the tutor could not stop a walk the screen did not know it had started.
 * Only the pet read is cut, so the start itself succeeds.
 */
test("offers Reintentar when a walk was started and the reload cannot confirm it", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  await seedSession(page);
  await page.goto("/");
  await expect(page.getByTestId("home-goal-control")).toBeEnabled();

  const pets = /\/rest\/v1\/pets\b/;
  await page.route(pets, (route) => route.abort());
  const gaveUp = failedReads(page, pets, 4);
  await page.getByTestId("home-goal-control").click();
  await gaveUp;
  await page.waitForTimeout(750);

  // Said, with a way out — not a spinner that never ends.
  await expect(page.getByTestId("home-log-error")).toBeVisible();
  await expect(page.getByTestId("home-log-retry")).toBeVisible();
  await expect(page.getByTestId("home-title")).toBeVisible();
  // A start adds no minutes, so there is nothing held and nothing known: the
  // measure says so instead of reporting a day with no walks in it.
  await expect(page.getByTestId("home-goal-measure")).toHaveText(
    "Sin datos del día",
  );

  // And the way out works: the walk the server holds comes back, running.
  await page.unroute(pets);
  await page.getByTestId("home-log-retry").click();
  await expect(page.getByTestId("home-log-error")).toHaveCount(0);
  await expect(page.getByTestId("home-goal-spinner")).toHaveCount(0);
  await expect(page.getByTestId("home-goal-control")).toBeEnabled();
  await expect(page.getByTestId("home-goal-control")).toHaveAttribute(
    "aria-label",
    "Terminar paseo",
  );
  await expect(page.locator('[data-testid^="home-entry-"]')).toHaveCount(1);
});

/**
 * **The inverse risk: a day that really is empty stays empty.** Every guard
 * above exists to stop a failure being shown as "nothing happened", and the
 * guard must not overcorrect into never saying "nothing happened". A day
 * that loaded with no rows, then a failed action reloading it offline, keeps
 * its empty state: the rows it holds are real.
 */
test("keeps a genuinely empty day empty when an action fails offline", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  await seedSession(page);
  await page.goto("/");
  await expect(page.getByTestId("home-empty")).toBeVisible();
  await expect(page.getByTestId("home-goal-control")).toBeEnabled();

  const supabase = /\/(rest|auth|storage)\/v1\//;
  await page.route(supabase, (route) => route.abort());
  const gaveUp = failedReads(page, /\/rest\/v1\/pets\b/, 4);
  await page.getByTestId("home-goal-control").click();
  await expect(page.getByTestId("toast-error")).toBeVisible();
  await gaveUp;
  await page.waitForTimeout(750);

  await expect(page.getByTestId("home-empty")).toBeVisible();
  await expect(page.getByTestId("home-log-error")).toHaveCount(0);
  await page.unroute(supabase);
});

/**
 * **A pet that never arrived still takes the whole screen.** With no pet there
 * is no day to show, which is what the gate keeps. `app/index.tsx` reads the
 * pet once before the tabs mount, so the first read is let through and every
 * one after it is cut.
 *
 * **Four failures is no longer the moment the diary gives up.** It was, while
 * the gate and this screen were the only readers of `pets`; `ActivePetProvider`
 * is a third, and its own attempts are counted here too. So the promise below
 * resolves partway through the diary's retries and the button is still a few
 * seconds out — which is why the wait for it is explicit rather than the
 * default five seconds. Counting the provider's reads instead of guessing a
 * number would pin this test to retry internals that are none of its business.
 */
test("shows the connection error when the pet never loads, and recovers", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  await seedSession(page);
  let petReads = 0;
  let failedReads = 0;
  const supabase = /\/rest\/v1\/pets\b/;
  await page.route(supabase, (route) =>
    ++petReads === 1 ? route.continue() : route.abort(),
  );
  const gaveUp = new Promise<void>((resolve) => {
    page.on("requestfailed", (request) => {
      if (supabase.test(request.url()) && ++failedReads === 4) resolve();
    });
  });

  await page.goto("/");
  await gaveUp;
  await expect(page.getByTestId("home-retry")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("home-title")).toHaveCount(0);

  await page.unroute(supabase);
  await page.getByTestId("home-retry").click();
  await expect(page.getByTestId("home-title")).toBeVisible();
  await expect(page.getByTestId("home-retry")).toHaveCount(0);
});

test("mounts no shake for a tutor who asked for no animation", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  await page.emulateMedia({ reducedMotion: "reduce" });
  await seedSession(page);
  await page.goto("/");
  await expect(page.getByTestId("home-goal-control")).toBeVisible();

  await page.route("**/rest/v1/pet_events*", (route) =>
    route.request().method() === "POST" ? route.abort() : route.continue(),
  );
  await page.getByTestId("home-goal-control").click();

  // The failure is still said — in the toast, which is not motion — and the
  // wrapper that would carry the shake is absent rather than still. The
  // normal-motion test above is what proves this testID exists to be absent.
  await expect(page.getByTestId("toast-error")).toBeVisible();
  await expect(page.getByTestId("home-goal-spinner")).toHaveCount(0);
  await expect(page.getByTestId("home-goal-shake")).toHaveCount(0);
  await page.unroute("**/rest/v1/pet_events*");
});
