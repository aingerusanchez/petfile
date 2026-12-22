import { walkAuthorNames } from "./authors";
import { medicinesFor } from "./doses";
import { allEventsFor } from "./events";
import { illnessesFor } from "./illnesses";
import { allMealMarksFor } from "./meals";
import { myPetRole } from "./pets";
import {
  cachedRead,
  readGeneration,
  rememberRead,
  type DiaryRead,
} from "./searchCache";
import { treatmentsFor } from "./treatments";

/**
 * Everything the search screen searches, for one ficha: the whole diary, the
 * treatments, the illnesses and their courses, the answered meals, the first names of whoever
 * walked the dog and this account's role (which decides whether a relative is
 * offered the «Tratamiento» and «Enfermedad» chips).
 *
 * **The session's read is served unless `fresh`**: reopening the screen shows
 * the search where it was left, and a pull to refresh is what brings in what
 * another phone wrote. A fresh read that succeeds replaces the cached one.
 *
 * **The seven reads run together and only a whole one is kept.** The first
 * error wins in a fixed order — diary, treatments, illnesses, courses, meals,
 * names, role — so the sentence does not depend on which request lost the
 * race; a partial read would give a wrong count, which is worse than none. A
 * read that a write from this phone overtook is returned but not kept
 * (`readGeneration`), so the next one asks the server and finds what was just
 * written.
 */
export async function readDiary(
  petId: string,
  options: { fresh?: boolean } = {},
): Promise<{ read: DiaryRead | null; error: string | null }> {
  if (!options.fresh) {
    const cached = cachedRead(petId);
    if (cached) return { read: cached, error: null };
  }

  const since = readGeneration();
  const [diary, treatments, illnesses, courses, meals, authors, role] =
    await Promise.all([
      allEventsFor(petId),
      treatmentsFor(petId),
      illnessesFor(petId),
      medicinesFor(petId),
      allMealMarksFor(petId),
      walkAuthorNames(petId),
      myPetRole(petId),
    ]);
  const error =
    diary.error ??
    treatments.error ??
    illnesses.error ??
    courses.error ??
    meals.error ??
    authors.error ??
    role.error;
  if (error) return { read: null, error };

  const read: DiaryRead = {
    petId,
    events: diary.events,
    treatments: treatments.treatments,
    illnesses: illnesses.illnesses,
    medicines: courses.medicines,
    marks: meals.marks,
    names: authors.names,
    role: role.role,
  };
  if (readGeneration() === since) rememberRead(read);
  return { read, error: null };
}
