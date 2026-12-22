/**
 * Escrituras que fallan: temblor, paradas pendientes y avisos.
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
  barFrames,
  clearDayViewPets,
  expectMinutes,
  hexOf,
  seedDayViewPet,
  seedRunningWalk,
  shakeTranslation,
  tickMoments,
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

test("shows the control working while the start is being written", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  await seedSession(page);
  await page.goto("/");
  await expect(page.getByTestId("home-goal-control")).toBeVisible();
  await expect(page.getByTestId("home-goal-spinner")).toHaveCount(0);

  // **Park the insert, so the busy state is a state and not a flicker.** Only
  // the POST waits; the reload that follows it is a GET and goes through.
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/rest/v1/pet_events*", async (route) => {
    if (route.request().method() === "POST") await held;
    await route.continue();
  });

  await page.getByTestId("home-goal-control").click();

  // The control says what it is doing and cannot be pressed again: a control
  // that is present but inert is how a walk gets started twice. **The word
  // changes with the state** — the block shifts by the difference and that was
  // accepted, see the control's own docblock — and the accessible name does
  // not, because `aria-busy` is what says it is working to a reader.
  const control = page.getByTestId("home-goal-control");
  await expect(page.getByTestId("home-goal-spinner")).toBeVisible();
  await expect(control).toBeDisabled();
  // **"En marcha…", not "Guardando…".** The word is on screen for as long as
  // the write takes — nine seconds in a lift with no signal, filmed — so it
  // is a word that gets stared at, and the house's own language is what
  // belongs there. It also says which of the two writes is in flight, which
  // "Guardando…" never did.
  await expect(control).toContainText("En marcha…");
  await expect(control).toHaveAttribute("aria-label", "Empezar paseo");
  // Nothing is running until the write lands.
  await expect(page.getByTestId("home-goal-dot")).toHaveCount(0);

  release();
  await expect(page.getByTestId("home-goal-measure")).toContainText("De paseo");
  await expect(page.getByTestId("home-goal-spinner")).toHaveCount(0);
  await expect(control).toBeEnabled();
  // And back to the resting word on the answer.
  await expect(control).toContainText("Paseo");
  await expect(control).not.toContainText("En marcha…");
  await expect(control).toHaveAttribute("aria-label", "Terminar paseo");
  await expect(page.getByTestId("home-goal-dot")).toBeVisible();
  await page.unroute("**/rest/v1/pet_events*");
});

test("says it is coming home while the stop is being written", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  // **The other half of the word, and it is a different word.** A stop is not
  // a start, and the label that sat on screen for nine seconds in the lift
  // was the stop's. "A casa…" belongs to the pair the app already speaks —
  // "¡Vamos, Loki!" / "¡Loki ya está contigo!" — and it is shorter than the
  // string it replaces, so the measure beside it loses less of its tail at a
  // large font.
  //
  // Thirty minutes old, so the stop writes a length rather than discarding a
  // mis-tap: a discard is a DELETE and this spec parks the PATCH.
  const now = new Date();
  const running = new Date(now.getTime() - 30 * 60_000);
  test.skip(running.getDate() !== now.getDate(), "30 minutes ago is yesterday");

  await resetE2EPets();
  const petId = await seedE2EPet({ exercise_goal_minutes: 60 });
  await seedRunningWalk(page, petId, running);

  await seedSession(page);
  await page.goto("/");
  await expect(page.getByTestId("home-goal-measure")).toContainText("De paseo");

  // Park the close, the way the start above parks its insert: the PATCH
  // waits and the reload that follows it does not.
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/rest/v1/pet_events*", async (route) => {
    if (route.request().method() === "PATCH") await held;
    await route.continue();
  });

  const control = page.getByTestId("home-goal-control");
  await control.click();

  await expect(page.getByTestId("home-goal-spinner")).toBeVisible();
  await expect(control).toBeDisabled();
  await expect(control).toContainText("A casa…");
  await expect(control).not.toContainText("En marcha…");
  // The accessible name does not change with the word: the control is still
  // the stop, and `aria-busy` is what says it is working.
  await expect(control).toHaveAttribute("aria-label", "Terminar paseo");

  release();
  await expect(control).toBeEnabled();
  await expect(control).toContainText("Paseo");
  await expect(control).not.toContainText("A casa…");
  await page.unroute("**/rest/v1/pet_events*");
});

test("shakes the control and offers it again when a stop cannot be saved", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");
  await seedSession(page);
  await page.goto("/");
  await page.getByTestId("home-goal-control").click();
  await expect(page.getByTestId("home-goal-dot")).toBeVisible();

  // The close fails at the transport, which is the one failure a tutor
  // actually meets: a stop pressed where there is no signal. **Both verbs,
  // because a stop inside the first minute is a delete, not an update** —
  // `walkOutcome` discards it as a mis-tap and `deleteEvent` is a DELETE, so
  // routing only the PATCH would let this stop succeed and leave the test
  // waiting for an error that never comes.
  await page.route("**/rest/v1/pet_events*", (route) =>
    ["PATCH", "DELETE"].includes(route.request().method())
      ? route.abort()
      : route.continue(),
  );
  const first = shakeTranslation(page, true);
  await page.getByTestId("home-goal-control").click();
  await first;

  // A walk of seconds is a mis-tap: it leaves no record, and the toast says
  // that rather than promising to upload one.
  await expect(page.getByTestId("toast-error")).toContainText(
    "Se borrará cuando vuelva la conexión.",
  );
  // **The walk is no longer running: the tutor stopped it.** It used to stay
  // running so the control could be pressed again, and the press that
  // eventually landed wrote the hour it was made at. The intent is queued
  // instead and the control goes back to being the start — and no close
  // animation ran, because nothing was saved.
  await expect(page.getByTestId("home-goal-dot")).toHaveCount(0);
  await expect(page.getByTestId("home-goal-close")).toHaveCount(0);
  // The spinner is the real signal that the control came back: a web
  // Pressable renders as a div, where `toBeEnabled` passes regardless.
  await expect(page.getByTestId("home-goal-spinner")).toHaveCount(0);
  await expect(page.getByTestId("home-goal-control")).toHaveAttribute(
    "aria-label",
    "Empezar paseo",
  );

  // Settled, and then a second failure is a second shake: a counter, not a
  // flag, so the second write is a change. The second failure takes a second
  // walk now that the first one was let go — the POST is not routed, so the
  // start lands and only its stop fails.
  await shakeTranslation(page, false);
  await page.getByTestId("home-goal-control").click();
  await expect(page.getByTestId("home-goal-dot")).toBeVisible();
  const second = shakeTranslation(page, true);
  await page.getByTestId("home-goal-control").click();
  await second;
  await page.unroute("**/rest/v1/pet_events*");
});

/**
 * **Pulsar PARAR sin cobertura cierra el paseo igualmente.** Hasta ahora el
 * paseo seguía en marcha y el tutor tenía que volver a pulsar al llegar a
 * casa — y esa segunda pulsación escribía *esa* hora, así que el ascensor y
 * las escaleras entraban como paseo. Ahora la intención se guarda con la hora
 * de la pulsación y el paseo se suelta: lo que falta es subirlo, no pararlo.
 *
 * **Se cortan todas las rutas, que es el modo avión de verdad**: falla el
 * cierre y falla también la relectura que el fallo pide. El diario tiene que
 * seguir en pantalla (un *acción* fallida no es una *navegación* fallida) y
 * la cola tiene que estar en disco.
 */
test("una parada sin red deja el paseo guardado para después", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  // Treinta minutos, para que la parada sea un cierre con minutos y no el
  // borrado de un mis-tap: lo que se encola es lo que se intentó escribir.
  const now = new Date();
  const running = new Date(now.getTime() - 30 * 60_000);
  test.skip(running.getDate() !== now.getDate(), "30 minutes ago is yesterday");

  await resetE2EPets();
  const petId = await seedE2EPet({ exercise_goal_minutes: 60 });
  const [walkId] = await seedE2EEvents(petId, [
    { kind: "walk", occurredAt: running },
  ]);

  await seedSession(page);
  await page.goto("/");
  // **La nota del paseo en curso se escribe desde la página, no con un
  // `addInitScript`.** Este test recarga, y un init script volvería a armar
  // la clave en la recarga — justo lo que se está comprobando que ya no está.
  await page.evaluate(
    ([key, value]) => window.localStorage.setItem(key, value),
    ["petfile.walk.v1", JSON.stringify({ id: walkId })] as const,
  );
  await page.reload();
  await expect(page.getByTestId("home-goal-measure")).toContainText("De paseo");

  const supabase = /\/(rest|auth|storage)\/v1\//;
  await page.route(supabase, (route) => route.abort());

  await page.getByTestId("home-goal-control").click();

  // El tutor se entera de que no hubo red —eso no cambia—…
  await expect(page.getByTestId("toast-error")).toBeVisible();
  // …y el paseo ya no está en marcha, porque lo paró.
  await expect(page.getByTestId("home-goal-dot")).toHaveCount(0);
  await expect(page.getByTestId("home-goal-control")).toHaveAttribute(
    "aria-label",
    "Empezar paseo",
  );
  // El diario sigue donde estaba: la relectura falló y las filas que ya
  // había son la mejor respuesta que hay.
  await expect(page.getByTestId("home-title")).toBeVisible();
  await expect(page.getByTestId("home-retry")).toHaveCount(0);

  // La intención está en disco, con la hora de la pulsación, y la nota del
  // paseo en curso se ha ido con ella.
  const queued = await page.evaluate(() =>
    window.localStorage.getItem("petfile.pending.v1"),
  );
  expect(JSON.parse(queued ?? "[]")).toEqual([
    {
      kind: "close",
      id: walkId,
      minutes: expect.any(Number),
      pressedAt: expect.any(String),
    },
  ]);
  expect(
    await page.evaluate(() => window.localStorage.getItem("petfile.walk.v1")),
  ).toBeNull();

  // Vuelve la red y la app se abre de cero: el paseo no ha vuelto a aparecer
  // como en marcha, y sus minutos cuentan desde el primer render.
  await page.unroute(supabase);
  await page.reload();
  await expect(page.getByTestId("home-goal-measure")).toHaveText(
    "30 min en 1 paseo",
  );
  await expect(page.getByTestId("home-goal-dot")).toHaveCount(0);
  await expect(page.getByTestId("home-goal-control")).toHaveAttribute(
    "aria-label",
    "Empezar paseo",
  );
  // **Aquí se comprobaba que la cola seguía en disco, y dejó de ser cierto en
  // la v0.23.0.** Con la red de vuelta, la reproducción sube la parada y
  // vacía la cola: eso es exactamente lo que se construyó. Entre medias la
  // comprobación fue una carrera —se ganaba mientras la subida tardase más
  // que este `evaluate`, y se perdió en cuanto no—, y una carrera que pasa
  // casi siempre es peor que una prueba que falla siempre, porque nadie la
  // mira hasta que miente.
  //
  // Lo que esta prueba defiende sigue en pie y está arriba: la intención
  // sobrevive a la pulsación y al arranque en frío. La medida lo demuestra
  // sin depender de dónde esté el dato — dice `30 min en 1 paseo` lo lleve la
  // cola o lo lleve ya el servidor. Que suba tiene su propia prueba, «sube la
  // parada pendiente en cuanto vuelve la red».
});

/**
 * **La barra no puede retroceder porque la parada se haya quedado
 * pendiente**, que es el fotograma que la v0.15.0 se gastó en eliminar.
 * Mientras el paseo corría, sus minutos vivos ya estaban pintados; al
 * soltarlo, los pendientes tienen que ocupar exactamente ese sitio.
 *
 * Se muestrea el ancho pintado a cada frame desde antes de la pulsación y no
 * puede caer por debajo de lo que medía entonces. Solo se cortan las
 * escrituras: la relectura llega y trae las mismas filas —la fila sigue
 * abierta en el servidor—, así que lo que sostiene la medida son los minutos
 * pendientes y nada más.
 */
test("la barra no retrocede cuando la parada se queda pendiente", async ({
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
  const petId = await seedE2EPet({ exercise_goal_minutes: 120 });
  await seedE2EEvents(petId, [
    { kind: "walk", occurredAt: earlier, durationMinutes: 30 },
  ]);
  await seedRunningWalk(page, petId, running);

  await seedSession(page);
  await page.goto("/");
  await expect(page.getByTestId("home-goal-measure")).toContainText("De paseo");

  // Solo las escrituras, y las dos: un cierre es un PATCH y un mis-tap un
  // DELETE. La lectura del día llega, y no trae nada nuevo.
  await page.route("**/rest/v1/pet_events*", (route) =>
    ["PATCH", "DELETE"].includes(route.request().method())
      ? route.abort()
      : route.continue(),
  );

  const sampling = barFrames(page, 3_000);
  await page.getByTestId("home-goal-control").click();
  const { bar, frames } = await sampling;
  const at = frames[0].painted;

  // 30 guardados y 31 en marcha sobre un objetivo de 120, antes de pulsar.
  expectMinutes(at / bar, 61, 62, 120);
  expect(Math.min(...frames.map((f) => f.painted))).toBeGreaterThanOrEqual(
    at - 0.5,
  );

  // Y lo que queda pintado es lo mismo, dicho ahora por los pendientes: la
  // medida pasa de "De paseo" a contar ese paseo como propio del día.
  await expect(page.getByTestId("toast-error")).toBeVisible();
  await expect(page.getByTestId("home-goal-dot")).toHaveCount(0);
  // Sin animación de cierre: no se ha guardado nada, solo se ha dejado de
  // contar en vivo lo que ahora cuenta como pendiente.
  await expect(page.getByTestId("home-goal-close")).toHaveCount(0);
  await expect(page.getByTestId("home-goal-measure")).toHaveText(
    /^1h [12]m en 2 paseos$/,
  );
  expectMinutes(
    (await widthOf(page, "home-goal-bar")) /
      (await widthOf(page, "home-goal-ground")),
    61,
    62,
    120,
  );
  await page.unroute("**/rest/v1/pet_events*");
});

/**
 * **La fila deja de decir `En marcha` en cuanto el tutor la para**, aunque el
 * cierre no haya subido — eso ya sería mentira. Dice su duración como
 * cualquier otra fila, y la que dice es la que la cola guardó: los mismos
 * minutos que la medida del día ya está contando.
 *
 * **Solo se cortan las escrituras**, que es lo que hace esta prueba valer algo:
 * la relectura llega y devuelve la fila tal y como el servidor la tiene —
 * abierta y sin duración—, así que los 30 minutos que la fila enseña no pueden
 * venir de ella.
 *
 * Y la marca no viaja sola: un icono no es una razón, así que la palabra está
 * en el nombre que se dice en voz alta.
 */
test("un paseo sin subir lleva su marca y dice por qué", async ({ page }) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  const now = new Date();
  const running = new Date(now.getTime() - 30 * 60_000);
  test.skip(running.getDate() !== now.getDate(), "30 minutes ago is yesterday");

  await resetE2EPets();
  const petId = await seedE2EPet({ exercise_goal_minutes: 60 });
  const walkId = await seedRunningWalk(page, petId, running);

  await seedSession(page);
  await page.goto("/");
  const row = page.getByTestId(`home-entry-${walkId}`);
  await expect(row).toContainText("En marcha");
  // Nada que marcar mientras el paseo corre: no falta ninguna subida.
  await expect(page.getByTestId(`home-entry-pending-${walkId}`)).toHaveCount(0);

  await page.route("**/rest/v1/pet_events*", (route) =>
    ["PATCH", "DELETE"].includes(route.request().method())
      ? route.abort()
      : route.continue(),
  );
  await page.getByTestId("home-goal-control").click();
  // La parada ya está guardada: pedir que se repita era mentira.
  await expect(page.getByTestId("toast-error")).toContainText(
    "Paseo terminado. Se subirá cuando vuelva la conexión.",
  );

  // Ya no está en marcha, porque el tutor la paró, y lo que dice en su lugar
  // es su duración — la misma que la medida, que es el punto.
  await expect(row).not.toContainText("En marcha");
  await expect(row).toContainText("30 min");
  await expect(page.getByTestId("home-goal-measure")).toHaveText(
    "30 min en 1 paseo",
  );
  await expect(page.getByTestId(`home-entry-pending-${walkId}`)).toBeVisible();
  await expect(row).toHaveAttribute("aria-label", /no sincronizado/);

  await page.unroute("**/rest/v1/pet_events*");
});

/**
 * **La cola se sube sola, y el día no se mueve al hacerlo.** Esos minutos ya
 * estaban contados —la actualización optimista es el punto de todo esto—, así
 * que la subida no es un cambio en la medida: es el mismo número dicho a
 * partir de la fila en vez de a partir de la cola. Lo único que desaparece es
 * la marca, porque ya no falta nada por subir.
 *
 * **El disparador es una lectura del día que termina bien**, que es por donde
 * llegan los tres momentos del plan: volver a la app y el `Reintentar` del
 * registro provocan exactamente esa lectura. Aquí se usa el arco de días, que
 * es el único que se puede pulsar con el registro sano — un Reintentar solo
 * existe donde una lectura ha fallado.
 *
 * **Se corta solo la escritura**, que es lo que hace que la prueba valga: la
 * relectura que sigue a la parada fallida llega, encuentra la fila abierta en
 * el servidor y reproduce la cola contra una ruta todavía cortada. El cierre
 * no sube hasta que la red vuelve de verdad.
 */
test("sube la parada pendiente en cuanto vuelve la red", async ({ page }) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  const now = new Date();
  const running = new Date(now.getTime() - 30 * 60_000);
  test.skip(running.getDate() !== now.getDate(), "30 minutes ago is yesterday");

  await resetE2EPets();
  const petId = await seedE2EPet({ exercise_goal_minutes: 60 });
  const walkId = await seedRunningWalk(page, petId, running);

  await seedSession(page);
  await page.goto("/");
  await expect(page.getByTestId("home-goal-measure")).toContainText("De paseo");

  await page.route("**/rest/v1/pet_events*", (route) =>
    ["PATCH", "DELETE"].includes(route.request().method())
      ? route.abort()
      : route.continue(),
  );
  await page.getByTestId("home-goal-control").click();
  await expect(page.getByTestId("toast-error")).toBeVisible();

  const row = page.getByTestId(`home-entry-${walkId}`);
  await expect(page.getByTestId(`home-entry-pending-${walkId}`)).toBeVisible();
  await expect(page.getByTestId("home-goal-measure")).toHaveText(
    "30 min en 1 paseo",
  );

  // Vuelve la red, y la cola espera a que algo dé motivos para creerlo: ‹ es
  // una lectura del día que termina bien. La cola no va por días —el paseo
  // está en hoy y la lectura es la de ayer— y aun así sube.
  await page.unroute("**/rest/v1/pet_events*");
  await page.getByTestId("home-prev-day").click();
  await expect
    .poll(() =>
      page.evaluate(() => window.localStorage.getItem("petfile.pending.v1")),
    )
    .toBe("[]");

  await page.getByTestId("home-next-day").click();
  // La marca se ha ido porque ya no falta ninguna subida, la fila dice su
  // duración como cualquier otra —ahora desde el servidor— y la medida es la
  // misma que antes de subir.
  await expect(page.getByTestId(`home-entry-pending-${walkId}`)).toHaveCount(0);
  await expect(row).toContainText("30 min");
  await expect(row).not.toHaveAttribute("aria-label", /no sincronizado/);
  await expect(page.getByTestId("home-goal-measure")).toHaveText(
    "30 min en 1 paseo",
  );
});

test("shakes the control when a start cannot be saved", async ({ page }) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");
  await seedSession(page);
  await page.goto("/");
  await expect(page.getByTestId("home-goal-control")).toBeVisible();

  await page.route("**/rest/v1/pet_events*", (route) =>
    route.request().method() === "POST" ? route.abort() : route.continue(),
  );
  const shook = shakeTranslation(page, true);
  await page.getByTestId("home-goal-control").click();
  await shook;

  await expect(page.getByTestId("toast-error")).toBeVisible();
  // Nothing started: still an offer to start, and no walk in the measure.
  await expect(page.getByTestId("home-goal-dot")).toHaveCount(0);
  await expect(page.getByTestId("home-goal-spinner")).toHaveCount(0);
  await expect(page.getByTestId("home-goal-control")).toHaveAttribute(
    "aria-label",
    "Empezar paseo",
  );
  await page.unroute("**/rest/v1/pet_events*");
});

/**
 * **Two presses of a failing control are one error, not two walls of red.**
 * From a screenshot of the tutor's phone offline: two identical toasts
 * stacked over the diary, one per press, saying the same sentence twice. The
 * second press still has to be acknowledged — it is counted on the toast
 * already on screen.
 */
test("does not stack a second toast for the same failure", async ({ page }) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");
  await seedSession(page);
  await page.goto("/");
  await expect(page.getByTestId("home-goal-control")).toBeVisible();

  await page.route("**/rest/v1/pet_events*", (route) =>
    route.request().method() === "POST" ? route.abort() : route.continue(),
  );

  const first = shakeTranslation(page, true);
  await page.getByTestId("home-goal-control").click();
  await first;
  const toast = page.getByTestId("toast-error");
  await expect(toast).toBeVisible();
  await expect(toast).toContainText("empezar el paseo");
  await expect(page.getByTestId("toast-error-repeats")).toHaveCount(0);

  // The control is back at rest, so this is a second press and not a double
  // one — the same test the shake spec uses to tell two failures apart.
  await expect(page.getByTestId("home-goal-spinner")).toHaveCount(0);
  await shakeTranslation(page, false);
  const second = shakeTranslation(page, true);
  await page.getByTestId("home-goal-control").click();
  await second;

  // One toast, and it says the second press failed too.
  await expect(page.getByTestId("toast-error")).toHaveCount(1);
  await expect(page.getByTestId("toast-error-repeats")).toHaveText("×2");
  await page.unroute("**/rest/v1/pet_events*");
});

/**
 * **A failure is read and then it goes.** It used to stay until it was
 * dismissed by hand, which the tutor asked for and then lived with for a day:
 * «lo que parece faltar es el desvanecimiento tras un tiempo». Eight seconds
 * — twice what a confirmation gets — is long enough to read the sentence and
 * see the count, and short enough that nobody has to clear the diary by hand.
 *
 * **And a repeat puts the clock back.** The second press is the one that
 * needs the reading time, so the countdown it restarts is the countdown that
 * has to matter. This is the only test that can tell a restart from a toast
 * that simply had not run out yet, because it waits past the first window.
 *
 * It is a slow test — about fifteen seconds of waiting — and the waits are
 * the subject rather than a way of settling the page.
 */
test("fades a failure toast, and a repeat puts its clock back", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");
  await seedSession(page);
  await page.goto("/");
  await expect(page.getByTestId("home-goal-control")).toBeVisible();

  await page.route("**/rest/v1/pet_events*", (route) =>
    route.request().method() === "POST" ? route.abort() : route.continue(),
  );

  const first = shakeTranslation(page, true);
  await page.getByTestId("home-goal-control").click();
  await first;
  const toast = page.getByTestId("toast-error");
  await expect(toast).toBeVisible();

  // **It draws a countdown and offers no dismiss**, which is the component's
  // own way of saying it is going: a bar that drains over exactly the time
  // left, and no control for an action the toast takes itself.
  await expect(page.getByTestId("toast-error-countdown")).toBeVisible();
  await expect(page.getByTestId("toast-error-dismiss")).toHaveCount(0);

  // Five seconds in: past the four a confirmation gets, short of the eight a
  // failure gets, so the toast is still up and the clock is part spent.
  await page.waitForTimeout(5_000);
  await expect(toast).toBeVisible();

  await expect(page.getByTestId("home-goal-spinner")).toHaveCount(0);
  await shakeTranslation(page, false);
  const second = shakeTranslation(page, true);
  await page.getByTestId("home-goal-control").click();
  await second;
  await expect(page.getByTestId("toast-error-repeats")).toHaveText("×2");

  // Five seconds after the repeat — over ten since the toast appeared, which
  // the first countdown would long since have ended. Only the restart
  // explains a toast still on screen here.
  await page.waitForTimeout(5_000);
  await expect(toast).toBeVisible();

  // And then it goes, with nobody dismissing it.
  await expect(toast).toHaveCount(0, { timeout: 8_000 });
  await page.unroute("**/rest/v1/pet_events*");
});

/**
 * **The region and the toast are two different failures and must not read as
 * one.** In the same screenshot the log said "Parece que no hay conexión" and
 * so did the toast: a day that could not be *read* and a walk that could not
 * be *started*, wearing the same sentence.
 */
test("says what failed, so the log and the toast are not the same sentence", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");
  await seedSession(page);
  await page.goto("/");
  await expect(page.getByTestId("home-goal-control")).toBeVisible();

  // Only the day's entries are cut, so the pet still arrives and the diary
  // stays on screen with the log's own region inside it — the screenshot.
  await page.route("**/rest/v1/pet_events*", (route) => route.abort());
  await page.reload();
  // Generous: `supabase-js` retries an aborted read three times before the
  // failure reaches the screen, which is seconds rather than a frame.
  const region = page.getByTestId("home-log-error");
  await expect(region).toBeVisible({ timeout: 20_000 });
  await expect(region).toContainText("leer el día");

  await page.getByTestId("home-goal-control").click();
  const toast = page.getByTestId("toast-error");
  await expect(toast).toBeVisible();
  await expect(toast).toContainText("empezar el paseo");
  await expect(toast).not.toContainText("leer el día");
  // And the region is still about the read, not about the press.
  await expect(region).toContainText("leer el día");
  await page.unroute("**/rest/v1/pet_events*");
});

/**
 * **Red is the marker, not the reading.** The region drew its whole paragraph
 * in Error Red, which measures 5.01:1 on the diary's ground against
 * `text-primary`'s 17.21:1 — the lowest-contrast text on a screen a tutor
 * meets every time they leave the house. The toast had the right shape all
 * along: a red icon beside a neutral sentence.
 */
test("reads the log's failure in primary text, with red only as its mark", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");
  await seedSession(page);
  await page.goto("/");
  await expect(page.getByTestId("home-goal-control")).toBeVisible();

  await page.route("**/rest/v1/pet_events*", (route) => route.abort());
  await page.reload();
  // See above: the retries make this seconds, not a frame.
  await expect(page.getByTestId("home-log-error")).toBeVisible({
    timeout: 20_000,
  });

  const message = page.getByTestId("home-log-note-message");
  await expect(message).toBeVisible();
  const colour = hexOf(
    await message.evaluate((el) => getComputedStyle(el).color),
  );
  expect(colour).toBe(colors.textPrimary.toUpperCase());
  expect(colour).not.toBe(colors.error.toUpperCase());
  // The severity is still said without colour: the same alert glyph the
  // toast wears.
  await expect(page.getByTestId("home-log-note").locator("svg")).toHaveCount(1);
  await page.unroute("**/rest/v1/pet_events*");
});

/**
 * **A failed action is not a failed navigation.** Found on a phone in
 * airplane mode: the toast and the shake were right, and about seven seconds
 * later the whole diary was replaced by the connection error, because the
 * failure bumps `attempt` and the refetch includes the pet read, which fails
 * offline too.
 *
 * **This cuts every Supabase route, not the write.** The specs around it abort
 * one verb on `pet_events`, so the pet read always survived and the screen
 * could never fall over — which is exactly why none of them saw this.
 */
test("keeps the diary on screen when a walk cannot be saved offline", async ({
  page,
}) => {
  test.skip(!ready, "requires 0006_events_weights_treatments.sql");

  const { earlier } = tickMoments();
  test.skip(earlier === null, "the first minutes of the day have no room");

  await resetE2EPets();
  const petId = await seedE2EPet({ exercise_goal_minutes: 60 });
  await seedE2EEvents(petId, [
    { kind: "meal", occurredAt: earlier!, what: "Pienso" },
  ]);

  await seedSession(page);
  await page.goto("/");
  const entries = page.locator('[data-testid^="home-entry-"]');
  await expect(entries).toHaveCount(1);
  await expect(page.getByTestId("home-goal-control")).toBeEnabled();

  // Every route, so the refetch the failure triggers cannot read the pet.
  const supabase = /\/(rest|auth|storage)\/v1\//;
  await page.route(supabase, (route) => route.abort());
  // **The read is retried, which is where the seven seconds come from.**
  // postgrest-js retries a failed GET three times, after 1, 2 and 4 seconds,
  // so the pet read reports its failure to the screen only once the fourth
  // attempt has failed. Waiting for the first one would end the test before
  // the old defect had happened.
  let petReads = 0;
  const petReadGaveUp = new Promise<void>((resolve) => {
    page.on("requestfailed", (request) => {
      if (/\/rest\/v1\/pets\b/.test(request.url()) && ++petReads === 4) {
        resolve();
      }
    });
  });

  await page.getByTestId("home-goal-control").click();
  await expect(page.getByTestId("toast-error")).toBeVisible();

  // The pet read was attempted again and gave up — the moment the old screen
  // fell over — and a beat later is when its state would have committed.
  await petReadGaveUp;
  await page.waitForTimeout(750);

  await expect(page.getByTestId("home-retry")).toHaveCount(0);
  await expect(page.getByTestId("home-title")).toBeVisible();
  await expect(entries).toHaveCount(1);
  await expect(page.getByTestId("home-goal-control")).toHaveAttribute(
    "aria-label",
    "Empezar paseo",
  );
  await page.unroute(supabase);
});
