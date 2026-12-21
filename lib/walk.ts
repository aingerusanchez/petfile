import { MAX_WALK_MINUTES } from "./events";

/**
 * What the app knows about a walk that is still happening.
 *
 * **It lives on the device, and that is the design.** Whether a walk is
 * running is a fact about the app, not about the walk — once it ends, it never
 * mattered — so it belongs where `lib/settings.tsx` already keeps what is the
 * phone's rather than the dog's. No migration, no RLS policy, no round trip
 * before the first frame.
 *
 * **What is stored is the walk's id, not its start.** The start lives in the
 * row, where it is the fact; keeping a second copy here would be a clock the
 * app could contradict itself with.
 *
 * **It is kept per pet, because the slot used to be one and a second animal
 * makes that a lie.** With one dog, "the walk that is running" had a single
 * answer. With two, the first blob would hold Loki's walk and Nala's button
 * would show it as running — the wrong dog, with no error, and a stop that
 * closes a walk the tutor never started for her. So the blob is a map from pet
 * id to walk id, and reading and writing it go through the helpers below
 * rather than through `setItem` on a bare key: the blob belongs to every pet at
 * once, so a write for one has to carry the others along.
 *
 * The rules below are here rather than in the screen for the reason the crop
 * maths is: a wrong answer does not throw. It deletes a walk the tutor meant
 * to keep, or stores a length that disagrees with the number they were
 * watching a second earlier.
 */

export const WALK_STORAGE_KEY = "petfile.walk.v1";

/**
 * The shape before there could be two pets: `{"id": "<walk>"}`. The key did not
 * change, so a phone updated with a walk open still holds one, and it is read
 * as the walk of whichever pet asks — it predates the question. The first write
 * leaves the new shape and drops it, which closes that ambiguity.
 */
type Stored = { walks?: unknown; id?: unknown };

function parse(raw: string | null): Stored | null {
  if (!raw) return null;
  try {
    const value: unknown = JSON.parse(raw);
    return typeof value === "object" && value !== null
      ? (value as Stored)
      : null;
  } catch {
    return null;
  }
}

/** The walks the blob holds, whatever shape it was written in. */
function walksOf(raw: string | null): Record<string, string> {
  const value = parse(raw);
  const walks: Record<string, string> = {};
  if (value && typeof value.walks === "object" && value.walks !== null) {
    for (const [pet, id] of Object.entries(value.walks)) {
      if (typeof id === "string" && id.length > 0) walks[pet] = id;
    }
  }
  return walks;
}

/** Reads a stored blob without trusting it: anything unexpected is nothing. */
export function parseRunningWalk(
  raw: string | null,
  petId: string,
): string | null {
  const value = parse(raw);
  if (!value) return null;
  if (typeof value.id === "string" && value.id.length > 0) return value.id;
  return walksOf(raw)[petId] ?? null;
}

/** The blob to store once `petId` has `walkId` running; other pets are kept. */
export function withRunningWalk(
  raw: string | null,
  petId: string,
  walkId: string,
): string {
  return JSON.stringify({ walks: { ...walksOf(raw), [petId]: walkId } });
}

/**
 * What `withoutRunningWalk` returns once no pet has a walk open. A caller that
 * gets it back has nothing to keep and can drop the key instead of storing an
 * empty map — which is what the device held before there was a map at all.
 */
export const NO_RUNNING_WALKS = JSON.stringify({ walks: {} });

/** The blob to store once `petId` has no walk running; other pets are kept. */
export function withoutRunningWalk(raw: string | null, petId: string): string {
  const walks = walksOf(raw);
  delete walks[petId];
  return JSON.stringify({ walks });
}

/**
 * Whole minutes since the walk began.
 *
 * **Floored, not rounded, and `walkOutcome` uses this same function.** The
 * block shows this number while the walk runs and the row stores what
 * `walkOutcome` returns; rounding in one place and flooring in the other would
 * put "29 min" on screen and 30 in the row, which is the kind of disagreement
 * nobody reports and everybody notices.
 */
export function elapsedMinutes(startedAt: Date, now: Date): number {
  return Math.max(
    0,
    Math.floor((now.getTime() - startedAt.getTime()) / 60_000),
  );
}

/**
 * Where a walk that crossed midnight is cut, or null when it is kept whole.
 *
 * **From use, 18-12-2026:** Loki went out at 23:32 and came home on the 19th.
 * The day's goal is counted per day, so the minutes before midnight belong to
 * the Friday and the rest to the Saturday — one row that started on Friday
 * credited all of it to a day that was already over. The stop saves the two
 * halves as two walks, and this is the arithmetic of the cut.
 *
 * **Both halves floored, with the function the counter uses**, so neither
 * claims a minute the block did not show. Only one midnight can fall inside a
 * walk, because `walkOutcome` abandons anything past `MAX_WALK_MINUTES`.
 *
 * **No cut when a side would be under a minute**: the column takes 1 as its
 * smallest length, and a 30-second half is not a walk on that day anyway.
 *
 * **Only the minutes are cut; the note and the stools stay on the row that
 * started the walk.** Decided with the household on 21-12-2026: they check the
 * day's usual three stools in the diary, and the night walk belongs to the day
 * that ends at bedtime, not at 24:00 — a stool moved to the Saturday would read
 * as two on Friday and four on Saturday. The minutes are cut anyway, because
 * the goal bar is per calendar day.
 */
export function midnightCut(
  startedAt: Date,
  endedAt: Date,
): { at: Date; before: number; after: number } | null {
  const at = new Date(endedAt);
  at.setHours(0, 0, 0, 0);
  if (startedAt >= at) return null;
  const before = elapsedMinutes(startedAt, at);
  const after = elapsedMinutes(at, endedAt);
  return before >= 1 && after >= 1 ? { at, before, after } : null;
}

export type WalkOutcome =
  | { action: "discard" }
  | { action: "close"; minutes: number }
  | { action: "abandon" };

/**
 * What to do with a walk that is being stopped, or that was found still open.
 *
 * - `discard`: under a minute. A start and a stop inside the same minute is a
 *   mis-tap, and the honest record of a mis-tap is nothing.
 * - `abandon`: past `MAX_WALK_MINUTES`, which the column refuses anyway, or a
 *   clock that moved backwards. The row keeps its start and no length — an
 *   incomplete record the tutor can fix, rather than an invented 24-hour walk
 *   or a deletion decided by a wrong clock.
 * - `close`: everything else.
 */
export function walkOutcome(startedAt: Date, now: Date): WalkOutcome {
  const elapsed = now.getTime() - startedAt.getTime();
  if (elapsed < 0) return { action: "abandon" };
  if (elapsed < 60_000) return { action: "discard" };
  const minutes = elapsedMinutes(startedAt, now);
  return minutes > MAX_WALK_MINUTES
    ? { action: "abandon" }
    : { action: "close", minutes };
}

/** Lo que `openWalkIn` necesita de una fila. `PetEventRow` lo cumple. */
type WalkLike = {
  kind: string;
  occurred_at: string;
  duration_minutes: number | null;
  /** `jsonb`, so it arrives as `Json`; only `ended` is read here. */
  details?: unknown;
};

/**
 * Whether the sheet wrote this walk as already over.
 *
 * **A walk typed in with only HASTA has the shape of one in progress**: the
 * hour it came back and no length. Without the mark it read as «De paseo» and
 * offered a stop nobody needed, and the shared-walk dialog would have offered
 * to close it. Walks saved before the mark existed stay ambiguous, and only
 * for their first 24 hours, after which `walkOutcome` abandons them anyway.
 */
export function walkEnded(details: unknown): boolean {
  return (
    typeof details === "object" &&
    details !== null &&
    (details as Record<string, unknown>).ended === true
  );
}

/**
 * El paseo que está pasando ahora mismo, según las filas del día.
 *
 * **Esto es lo que el dispositivo no podía contestar, y la pantalla llevaba
 * quince versiones preguntándoselo igualmente.** El id de arriba responde a
 * «cuál es el paseo que me toca cerrar a mí», que sí es un hecho sobre la app.
 * «¿Está el perro fuera?» es un hecho sobre el perro, lo escribe `startWalk`
 * en el servidor al pulsar, y lo ven los dos teléfonos de la casa. Medido: la
 * pareja sacó a Loki a las 10:02 y el otro móvil decía «aún no ha salido» con
 * la fila delante, en el registro, a cuatro centímetros del titular.
 *
 * **Llama a `walkOutcome` en vez de repetir su techo.** Una fila sin duración
 * es tres cosas —corriendo, abandonada pasado el techo de la columna, o una
 * que nadie cronometró— y solo la primera es el perro estando fuera. Esa
 * función ya decide cuál: dos reglas sobre cuándo un paseo deja de estar vivo
 * acabarían discrepando, y la discrepancia sería un botón de parar encima de
 * un paseo de ayer.
 *
 * **Con dos abiertos manda el más tardío**, que no es una hipótesis: los datos
 * de la casa ya pueden tener dos, porque el botón que no debía ofrecerse los
 * permitía. El tardío es el que alguien está paseando; el otro quedó huérfano.
 */
export function openWalkIn<T extends WalkLike>(
  events: readonly T[],
  now: Date,
): T | null {
  let open: T | null = null;
  for (const event of events) {
    if (event.kind !== "walk" || event.duration_minutes !== null) continue;
    if (walkEnded(event.details)) continue;
    if (walkOutcome(new Date(event.occurred_at), now).action === "abandon")
      continue;
    if (open === null || event.occurred_at > open.occurred_at) open = event;
  }
  return open;
}

/**
 * What the app says on the way out of the door.
 *
 * **From use, not from a spec:** more than once the household was three
 * streets away before anyone noticed the treats or the bags were still at
 * home. The app knows the exact moment that matters — the press on «Empezar
 * paseo» — and until now it said nothing at it.
 *
 * **A list, because one sentence stops being read within a week**, and
 * because this is where a reminder that depends on the day will go: a short
 * walk when it is hot, a raincoat when it rains. Each entry takes the animal's
 * name so the sentence is about him and not about "your pet".
 */
const WALK_REMINDERS: readonly ((name: string) => string)[] = [
  (name) => `No te olvides de las bolsas de kaka y los premios para ${name} 😏`,
  (name) => `¿Premios? ¿Bolsitas? Venga, que ${name} ya está en la puerta.`,
  (name) =>
    `Sin premios ${name} no negocia, y sin bolsitas no hay vecinos contentos.`,
];

/**
 * The reminder for one start. `turn` is any counter that moves between walks;
 * it wraps, so the caller never has to know how many sentences there are.
 */
export function walkReminder(name: string, turn: number): string {
  const count = WALK_REMINDERS.length;
  const index = ((Math.trunc(turn) % count) + count) % count;
  return WALK_REMINDERS[index](name);
}

/**
 * The counter `walkReminder` turns on: one step per half day.
 *
 * **Not the day plus the hour, which is what this first was.** With three
 * sentences, any two walks a multiple of three hours apart landed on the same
 * one — and 8:00 and 20:00 is exactly the routine of a dog walked twice a day.
 * Counting half days makes the morning and the evening neighbours, and the
 * evening and the next morning too, so no two walks in a row read alike
 * however many sentences there are. Whole days since the epoch rather than the
 * day of the month, so the count does not jump back on the 1st.
 */
export function walkTurn(now: Date): number {
  const days = Math.round(
    Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86_400_000,
  );
  return days * 2 + (now.getHours() < 15 ? 0 : 1);
}
