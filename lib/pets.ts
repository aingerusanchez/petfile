import { meansMixedBreed, MIXED_BREED_LABEL } from "./breeds";
import { parseISO, toApproximateISO } from "./dates";
import { DELETE_PET_REFUSED, describeFailure, withTimeout } from "./failures";
import { supabase } from "./supabase";
import type { Database } from "./database.types";

export type PetRow = Database["public"]["Tables"]["pets"]["Row"];

export type PetDraft = {
  name: string;
  sex: "male" | "female" | null;
  breedPrimary: string | null;
  /**
   * The second breed of a mixed dog. Only meaningful when `isMixed` is true —
   * the column existed from the initial migration but was hardcoded to null,
   * so a record could say "mixed" and still name only one breed.
   */
  breedSecondary: string | null;
  isMixed: boolean;
  /** Always ISO `YYYY-MM-DD`; build it with `lib/dates.ts`, never by hand. */
  birthDate: string | null;
  birthDateApproximate: boolean;
  spayedNeutered: boolean | null;
  /**
   * Null until the tutor chooses. It used to default to "moderate", which the
   * database then stored as if it had been answered — the same failure the
   * `spayedNeutered` tri-state exists to avoid. Requires
   * `0004_activity_level_optional.sql`: without it the column is
   * `not null default 'moderate'` and the RPC coalesces a missing value, so a
   * null here still lands as "moderate".
   */
  activityLevel: "low" | "moderate" | "high" | null;
};

/**
 * Everything the profile can change: the registration draft plus the fields
 * that were never worth asking for at signup.
 *
 * `exerciseGoalMinutes` lives here rather than in `PetDraft` because
 * registration does not ask for it — a tutor cannot set a daily target for a
 * dog they are still introducing — and the create RPC has no argument for it.
 * The column keeps its null until this screen sets one.
 */
export type PetEdit = PetDraft & {
  exerciseGoalMinutes: number | null;
};

/** The longest daily exercise target the form will accept, in minutes. */
export const MAX_EXERCISE_GOAL_MINUTES = 300;

/**
 * The shortest daily exercise target the form will accept, in minutes — or
 * there is no goal at all, which `null` still says.
 *
 * **Two reasons, and the second is the one the goal bar's tiers created.**
 * Thirty minutes is the floor of who this app is for: it is what a dog with
 * bad legs or a very old dog can still do, and below it somebody is not
 * keeping a walk diary. And with two tiers a low goal is a back door to the
 * top one — Tier 2 is double the goal, so 15 minutes would put it at 30,
 * reached before lunch every day, and the confetti that was moved to Tier 2
 * precisely because Tier 1 became the everyday would be the everyday again.
 * The top tier has to stay exceptional.
 *
 * **Not grandfathered, deliberately.** A stored goal under the floor fails
 * validation like any other, so the profile says so with the field to fix on
 * the same screen; a stricter rule that quietly tolerates its own old
 * violations is a rule nobody can reason about. No goal is Tier 0 — the storm,
 * the illness, the rest day — and the floor applies only to a goal that is set.
 */
export const MIN_EXERCISE_GOAL_MINUTES = 30;

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * One validator for both forms.
 *
 * Takes the union rather than the base type so a `PetEdit` literal is accepted
 * as itself: registration has no exercise goal to check, the profile does, and
 * two validators would be two places for the required fields to drift apart.
 */
export function validatePetDraft(
  draft: PetDraft | PetEdit,
  today: Date = new Date(),
): Record<string, string> {
  const errors: Record<string, string> = {};

  if (!draft.name.trim()) {
    // A question is friendlier than a regulation and says the same thing:
    // the field is empty and the form needs it filled.
    errors.name = "¿Cómo se llama?";
  }

  // Sex is deliberately not required, and neither is breed. Nothing in v0
  // reads either one: sex becomes useful later for adult-weight estimation in
  // nutrition and for tracking heat cycles in females, breed for the
  // percentile weight band. Blocking a registration on data the app cannot yet
  // use would be asking for it to satisfy a constraint rather than a need.
  //
  // Requires `0003_sex_optional.sql`: `pets.sex` was `not null` in the initial
  // schema, so without that migration this validation passes and the database
  // rejects the insert.

  // The birth date is required, unlike the fields that only matter once a
  // tutor cares about weight or nutrition: many later flows depend on it from
  // the start, and it anchors the vaccine and deworming due dates. An
  // approximate date is still a date — the picker collects month and year and
  // pins the day to the 1st, which `birthDateApproximate` marks as a
  // placeholder rather than a fact.
  if (!draft.birthDate) {
    errors.birthDate = "¿Cuándo nació?";
  } else {
    if (!ISO_DATE.test(draft.birthDate)) {
      errors.birthDate = "Esa fecha no existe";
    } else {
      const parsed = new Date(`${draft.birthDate}T00:00:00Z`);
      if (Number.isNaN(parsed.getTime())) {
        errors.birthDate = "Esa fecha no existe";
      } else if (parsed.getTime() > today.getTime()) {
        // A question treats a future date as the slip it almost always is,
        // rather than as a rule the tutor broke.
        errors.birthDate = "¿Aún no ha nacido?";
      }
    }
  }

  // A second breed only means something on a mixed dog. Rather than silently
  // dropping it, say so — the tutor typed it deliberately. "Mixed" counts the
  // typed form too, so this layer and the RPC boundary below agree on what
  // makes a dog mixed.
  if (draft.breedSecondary && !isMixedDraft(draft)) {
    errors.breedSecondary = 'Marca "Es mestizo" para poder añadir otra raza';
  }

  // A goal is a number of minutes, so the ways to get it wrong are a
  // non-number and a number nobody walks. Five hours is the ceiling: past it
  // the tutor has mistyped rather than trained an Iditarod team. Half an hour
  // is the floor, for a reason about the tiers (see the constant).
  const goal =
    "exerciseGoalMinutes" in draft ? draft.exerciseGoalMinutes : undefined;
  if (goal !== undefined && goal !== null) {
    if (!Number.isInteger(goal) || goal <= 0) {
      errors.exerciseGoalMinutes = "¿Cuántos minutos al día?";
    } else if (goal < MIN_EXERCISE_GOAL_MINUTES) {
      errors.exerciseGoalMinutes = `Al menos ${MIN_EXERCISE_GOAL_MINUTES} minutos`;
    } else if (goal > MAX_EXERCISE_GOAL_MINUTES) {
      errors.exerciseGoalMinutes = `Como mucho ${MAX_EXERCISE_GOAL_MINUTES} minutos`;
    }
  }

  return errors;
}

/**
 * Whether the form should show the dog as mixed.
 *
 * The checkbox and the breed field are two faces of one fact, and both the
 * onboarding form and the profile form have to agree on it — so the coupling
 * lives here, unit-tested, rather than being re-derived in each screen. That is
 * the part of a duplicated form that actually hurts when it drifts; the layout
 * around it is inert.
 */
export function isMixedShown(draft: PetDraft): boolean {
  return draft.isMixed || meansMixedBreed(draft.breedPrimary);
}

/**
 * The draft after ticking or unticking "Es mestizo".
 *
 * Ticking writes the word into the breed field; unticking takes it away again
 * rather than leaving a breed nobody typed. A breed the tutor did type is left
 * alone, because unticking is not a reason to lose it.
 */
export function withMixed<T extends PetDraft>(draft: T, next: boolean): T {
  return {
    ...draft,
    isMixed: next,
    breedPrimary: next
      ? MIXED_BREED_LABEL
      : meansMixedBreed(draft.breedPrimary)
        ? null
        : draft.breedPrimary,
    breedSecondary: null,
  };
}

/**
 * The draft after ticking or unticking "Aproximado".
 *
 * Ticking says "I know the month, not the day", so any day already chosen is
 * rewritten to the 1st — the stored value must never carry a day the tutor has
 * just said they do not know. Unticking leaves the date alone; the picker will
 * ask for a day next.
 *
 * **It lives here because it was written twice and one copy was wrong.** The
 * profile called `toApproximateISO(month, year)` against a `(year, month)`
 * signature, which TypeScript cannot catch when both are numbers: ticking the
 * box on a pet born on 14/09/2025 produced `0009-2025-01`, which fails to
 * parse, so the field fell back to its placeholder and the birth date was
 * gone. Same reasoning as `withMixed` above — the part of a duplicated form
 * that hurts when it drifts belongs in one place, and the layout around it is
 * inert.
 */
export function withApproximateBirthDate<
  T extends { birthDate: string | null; birthDateApproximate: boolean },
>(draft: T, next: boolean): T {
  if (!next) return { ...draft, birthDateApproximate: false };
  const parts = parseISO(draft.birthDate);
  return {
    ...draft,
    birthDateApproximate: true,
    birthDate: parts ? toApproximateISO(parts) : draft.birthDate,
  };
}

/** The editable shape of a stored pet, for the profile form's initial state. */
export function petEditFromRow(row: PetRow): PetEdit {
  return {
    name: row.name,
    sex: row.sex === "male" || row.sex === "female" ? row.sex : null,
    breedPrimary: row.breed_primary,
    breedSecondary: row.breed_secondary,
    isMixed: row.is_mixed,
    birthDate: row.birth_date,
    birthDateApproximate: row.birth_date_approximate,
    spayedNeutered: row.spayed_neutered,
    activityLevel:
      row.activity_level === "low" ||
      row.activity_level === "moderate" ||
      row.activity_level === "high"
        ? row.activity_level
        : null,
    exerciseGoalMinutes: row.exercise_goal_minutes,
  };
}

/**
 * Whether the draft describes a mixed dog, by the flag or by the breed field.
 *
 * Both readings have to agree: validation refuses a second breed on a dog that
 * is not marked mixed, and the payload builder drops one for the same reason.
 * If only one of them recognised a typed "Mestizo", a draft could pass
 * validation and lose data on the way out, or vice versa.
 */
function isMixedDraft(draft: PetDraft): boolean {
  return draft.isMixed || meansMixedBreed(draft.breedPrimary);
}

export async function createPet(
  draft: PetDraft,
): Promise<{ petId: string | null; error: string | null }> {
  const errors = validatePetDraft(draft);
  const firstError = Object.values(errors)[0];
  if (firstError) {
    return { petId: null, error: firstError };
  }

  // "Mestizo" is an answer to the breed question, not a breed, and the field
  // takes free text — so the tutor can reach here having typed it past the
  // offer to record it as the flag. Normalising at the boundary keeps the same
  // fact in one place: `is_mixed`, with no breed named. Nothing is lost, since
  // a mixed dog with no breeds reads back as "Mestizo" anyway.
  const typedMixed = meansMixedBreed(draft.breedPrimary);
  const isMixed = isMixedDraft(draft);
  const breedPrimary = typedMixed ? null : draft.breedPrimary;

  const call = supabase.rpc("create_pet_with_owner", {
    pet: {
      name: draft.name.trim(),
      sex: draft.sex,
      breed_primary: breedPrimary,
      breed_secondary: isMixed ? draft.breedSecondary : null,
      is_mixed: isMixed,
      birth_date: draft.birthDate,
      birth_date_approximate: draft.birthDateApproximate,
      spayed_neutered: draft.spayedNeutered,
      activity_level: draft.activityLevel,
    },
  });

  // Bounded, and the failure answers in the app's voice: a save that never
  // comes back is indistinguishable from a hang, and the transport's own
  // message names neither the problem nor the recovery.
  try {
    const { data, error } = await withTimeout(call, "create_pet_with_owner");
    if (error)
      return { petId: null, error: describeFailure(error, "createPet") };
    return { petId: (data as { id: string }).id, error: null };
  } catch (cause) {
    return { petId: null, error: describeFailure(cause, "createPet") };
  }
}

/**
 * Saves an edit to a pet that already exists.
 *
 * Deliberately not the create RPC's twin: creation is atomic across two tables
 * and needs a `security definer` function, while an update touches one row that
 * RLS already guards — `pets writable by their owners`, hardened in
 * `0002_harden_update_policies.sql` with the `WITH CHECK` that stops an owner
 * handing their pet to someone else. A plain `update` is the whole job.
 *
 * The mixed-breed normalisation is the same one `createPet` applies, so the
 * word "Mestizo" cannot enter `breed_primary` through this door either.
 */
export async function updatePet(
  petId: string,
  edit: PetEdit,
): Promise<{ error: string | null }> {
  const errors = validatePetDraft(edit);
  const firstError = Object.values(errors)[0];
  if (firstError) {
    return { error: firstError };
  }

  const typedMixed = meansMixedBreed(edit.breedPrimary);
  const isMixed = isMixedDraft(edit);

  const query = supabase
    .from("pets")
    .update({
      name: edit.name.trim(),
      sex: edit.sex,
      breed_primary: typedMixed ? null : edit.breedPrimary,
      breed_secondary: isMixed ? edit.breedSecondary : null,
      is_mixed: isMixed,
      birth_date: edit.birthDate,
      birth_date_approximate: edit.birthDateApproximate,
      spayed_neutered: edit.spayedNeutered,
      activity_level: edit.activityLevel,
      exercise_goal_minutes: edit.exerciseGoalMinutes,
      updated_at: new Date().toISOString(),
    })
    .eq("id", petId);

  try {
    const { error } = await withTimeout(query, "updatePet");
    return { error: error ? describeFailure(error, "updatePet") : null };
  } catch (cause) {
    return { error: describeFailure(cause, "updatePet") };
  }
}

/**
 * Deletes a pet, and with it every row that hangs off it.
 *
 * `pet_owners.pet_id` cascades, so the membership goes with the animal and no
 * orphan can outlive it. The photo in storage does not cascade — Postgres has
 * no foreign key into the object store.
 *
 * **The caller removes the photo after this answers yes, and that order used
 * to cost an object in the bucket.** The membership cascades with the pet and
 * the storage policies resolve access through it, so by then nobody could
 * delete the object either — the removal was refused as silently as this
 * delete would have been, and the file stayed in a private bucket that
 * nothing could read or sign. The order was still the right way round, the
 * alternative being to take a live dog's photo away because the row turned
 * out not to be the caller's to delete; `0011_orphaned_photos.sql` is what
 * paid for it. The SELECT *and* DELETE policies now permit an object whose
 * first path segment is no pet's id, so the removal after this line succeeds
 * and the file really goes. It takes both: the Storage API has to find an
 * object before it can delete it, and the first version of `0011` carried
 * the branch on DELETE alone and still came back empty. Read that file before moving either call: the removal
 * belongs to the Storage API, and the trigger it looks like it wants is the
 * one thing that cannot do this job.
 *
 * **A refused delete is silent, and reading only `error` called it a
 * success.** Since `0009_role_aware_policies.sql` the rule is
 * `pet_role(id) = 'owner'`: the household's second tutor deletes nothing.
 * RLS does not raise for that — it filters the row out of the statement,
 * nothing matches, and PostgREST answers 204 with `error: null`. So the
 * screen said «Borrada» over a ficha that was still there, and the photo it
 * had already taken out of the bucket was gone for good.
 *
 * `.select("id")` is what turns that silence into an answer: with a
 * representation asked for, a delete that moved nothing comes back as an
 * empty array, and an empty array is the refusal. It is the same shape
 * `e2e/sharing-policies.spec.ts` leans on for every negative in the matrix.
 */
export async function deletePet(
  petId: string,
): Promise<{ error: string | null }> {
  const query = supabase.from("pets").delete().eq("id", petId).select("id");

  try {
    const { data, error } = await withTimeout(query, "deletePet");
    if (error) return { error: describeFailure(error, "deletePet") };
    if (!data || data.length === 0) return { error: DELETE_PET_REFUSED };
    return { error: null };
  } catch (cause) {
    return { error: describeFailure(cause, "deletePet") };
  }
}

/**
 * Writes only the photo column.
 *
 * Separate from `updatePet` because the photo is not part of the form's draft:
 * it is stored the moment it is picked, so a tutor who changes the picture and
 * then walks away from the form still has the picture. Folding it into the
 * draft would make an unsaved form able to lose it — or, worse, make picking a
 * photo commit every other edit on screen.
 */
export async function updatePetPhoto(
  petId: string,
  path: string | null,
): Promise<{ error: string | null }> {
  const query = supabase
    .from("pets")
    .update({ photo_url: path, updated_at: new Date().toISOString() })
    .eq("id", petId);

  try {
    const { error } = await withTimeout(query, "updatePetPhoto");
    return { error: error ? describeFailure(error, "updatePetPhoto") : null };
  } catch (cause) {
    return { error: describeFailure(cause, "updatePetPhoto") };
  }
}

// Explicit ordering: without it the list comes back in whatever order Postgres
// finds the rows, so "the first pet" would differ between calls. With it, the
// oldest sheet is the one `pickActivePet` falls back to, and that is stable.
export async function listMyPets(): Promise<{
  pets: PetRow[];
  error: string | null;
}> {
  const query = supabase
    .from("pets")
    .select("*")
    .order("created_at", { ascending: true });

  try {
    const { data, error } = await withTimeout(query, "listMyPets");
    if (error) return { pets: [], error: describeFailure(error, "listMyPets") };
    return { pets: data ?? [], error: null };
  } catch (cause) {
    return { pets: [], error: describeFailure(cause, "listMyPets") };
  }
}

// Which of the account's pets is the active one. A stored id that no longer
// matches any sheet (it was deleted from the other phone) falls back to the
// oldest, rather than to nothing: the account still has a pet.
export function pickActivePet(
  pets: PetRow[],
  storedId: string | null,
): PetRow | null {
  if (pets.length === 0) return null;
  return pets.find((pet) => pet.id === storedId) ?? pets[0];
}

// Reads the list itself rather than delegating to `listMyPets`: the failure
// sentence is named by the operation, and the tutor looking at one dog's diary
// is reading their own pet's sheet, not "las fichas". Three repeated lines cost
// less than the wrong phrase on every screen that calls this.
//
// **And the ordering is one of the three, for the same reason it is there in
// `listMyPets`.** Without it Postgres answers in whatever order it finds the
// rows, so `pickActivePet`'s fallback — the oldest sheet — would be a
// different dog between calls, and every screen that has no stored choice
// yet would disagree with the next. Flipping it to `descending` is the
// mutation to fear: nothing throws, nothing looks broken, and the seven
// screens that call this quietly start showing the newest sheet.
// `lib/__tests__/pets.read.test.ts` asserts the arguments, because the
// behaviour here cannot.
export async function getMyPet(storedId: string | null = null): Promise<{
  pet: PetRow | null;
  error: string | null;
}> {
  const query = supabase
    .from("pets")
    .select("*")
    .order("created_at", { ascending: true });

  try {
    const { data, error } = await withTimeout(query, "getMyPet");
    if (error) return { pet: null, error: describeFailure(error, "getMyPet") };
    return { pet: pickActivePet(data ?? [], storedId), error: null };
  } catch (cause) {
    return { pet: null, error: describeFailure(cause, "getMyPet") };
  }
}

/**
 * This account's effective role on a ficha, as `pet_role` computes it — the
 * expiry already discounted, so nothing here compares `expires_at` to now.
 *
 * **Two readers.** The shared-walk dialog reads it to decide whether to offer
 * closing somebody else's walk; there a failure is a null role and its
 * sentence is thrown away, because the dialog then offers the button and
 * `closeSharedWalk`, which asks the database what actually happened, is the
 * authority. The search screen reads it with the diary (`readDiary`) to keep
 * the «Tratamiento» chip from a relative, and shows its failure like the
 * other two reads'.
 */
export async function myPetRole(
  petId: string,
): Promise<{ role: string | null; error: string | null }> {
  try {
    const { data, error } = await withTimeout(
      supabase.rpc("pet_role", { p_pet_id: petId }),
      "petRole",
    );
    if (error) return { role: null, error: describeFailure(error, "petRole") };
    return { role: data ?? null, error: null };
  } catch (cause) {
    return { role: null, error: describeFailure(cause, "petRole") };
  }
}
