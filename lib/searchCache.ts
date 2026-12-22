import type { Medicine } from "./doses";
import type { PetEventRow } from "./events";
import type { PetIllnessRow } from "./illnesses";
import type { MealMarkRow } from "./meals";
import type { SearchQuery } from "./search";
import type { PetTreatmentRow } from "./treatments";

/**
 * What the search screen read for one ficha, held until the app closes.
 *
 * **No imports but types**, because every writer of `pet_events`,
 * `pet_treatments`, `pet_illnesses`, `pet_illness_medicines` and
 * `pet_meal_marks` calls `forgetReads()`, and a value import from any of them would close a cycle.
 * `import type` leaves nothing behind at runtime.
 *
 * **Any write from this phone to what is searched forgets every read**, not
 * just its ficha's: `deleteEvent(id)` does not know which ficha the row was
 * on, and reading again is one request a page, while a result that is not
 * found when it was just written is the anti-goal the spec names. What another
 * phone writes appears on a pull to refresh (`fresh`).
 */
export type DiaryRead = {
  petId: string;
  events: PetEventRow[];
  treatments: PetTreatmentRow[];
  illnesses: PetIllnessRow[];
  /** Their courses, which an illness is also found by. */
  medicines: Medicine[];
  /** The meals of the plan somebody answered for; an unanswered one has no row. */
  marks: MealMarkRow[];
  /** First names by author id, for the walks' titles: see `walkTitle`. */
  names: Record<string, string>;
  /** `pet_role`'s answer; null is a lapsed access, not a failure. */
  role: string | null;
};

const reads = new Map<string, DiaryRead>();

/**
 * Bumped by every `forgetReads()`. **A read in flight when a write lands must
 * not be cached**: it may have left the server before the write and would be
 * served, without the entry just written, until the next refresh — and the
 * replay queue can finish a write at any moment. `readDiary` notes this before
 * reading and keeps its result only if it has not moved.
 */
let generation = 0;

const EMPTY_SEARCH: SearchQuery = { text: "", kind: null };
let search: SearchQuery = EMPTY_SEARCH;

export function cachedRead(petId: string): DiaryRead | null {
  return reads.get(petId) ?? null;
}

export function rememberRead(read: DiaryRead): void {
  reads.set(read.petId, read);
}

export function forgetReads(): void {
  reads.clear();
  generation += 1;
}

export function readGeneration(): number {
  return generation;
}

/** The text and chip the screen was left with, so reopening it restores them. */
export function lastSearch(): SearchQuery {
  return search;
}

export function rememberSearch(query: SearchQuery): void {
  search = query;
}

/**
 * Everything this module holds, gone: for a session that ended or changed
 * hands, however that happened, so another account on the same phone never
 * sees the last one's diary or what it typed.
 */
export function forgetSearchSession(): void {
  forgetReads();
  search = EMPTY_SEARCH;
}
