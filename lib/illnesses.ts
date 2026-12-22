import type { Database } from "./database.types";
import { describeFailure, ILLNESS_NOT_SAVED, withTimeout } from "./failures";
import { forgetReads } from "./searchCache";
import { supabase } from "./supabase";
import { dateKey } from "./treatments";

/**
 * What the vet said is wrong with him, and since when (`0018`).
 *
 * No end date and no status: nobody knows how long it will last on the day it
 * starts. Dates stay `YYYY-MM-DD` text, which compares in calendar order.
 */

export type PetIllnessRow =
  Database["public"]["Tables"]["pet_illnesses"]["Row"];

export type IllnessDraft = {
  title: string;
  startedOn: string | null;
  description: string;
};

/** The word for one, where its kind is said: the search. */
export const ILLNESS_LABEL = "Enfermedad";

/** The lengths `0018` checks, for the form's fields to stop at. */
export const ILLNESS_TITLE_LIMIT = 80;
export const ILLNESS_DESCRIPTION_LIMIT = 2000;

export function draftFromIllness(
  row: PetIllnessRow | null,
  today: Date,
): IllnessDraft {
  return {
    title: row?.title ?? "",
    startedOn: row?.started_on ?? dateKey(today),
    description: row?.description ?? "",
  };
}

export function validateIllness(
  draft: IllnessDraft,
  today: Date,
): { title?: string; startedOn?: string } {
  const errors: { title?: string; startedOn?: string } = {};

  // `0018`'s `btrim` strips spaces alone: a title of newlines stops here.
  if (!draft.title.trim()) errors.title = "¿Qué tiene?";

  if (!draft.startedOn) errors.startedOn = "¿Qué día empezó?";
  else if (draft.startedOn > dateKey(today))
    errors.startedOn = "¿Todavía no ha pasado?";

  return errors;
}

/**
 * The illnesses that started on one local day, in the order they were written
 * down, ties by id, as `treatmentsOn` does.
 */
export function illnessesOn(rows: PetIllnessRow[], day: Date): PetIllnessRow[] {
  const key = dateKey(day);
  return rows
    .filter((row) => row.started_on === key)
    .sort(
      (a, b) =>
        a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id),
    );
}

/** From a day onward: the calendar's window, as `treatmentsSince`. */
export function illnessesSince(
  rows: PetIllnessRow[],
  since: string,
): PetIllnessRow[] {
  return rows.filter((row) => row.started_on >= since);
}

/** Every illness, the latest to start first. */
export async function illnessesFor(
  petId: string,
): Promise<{ illnesses: PetIllnessRow[]; error: string | null }> {
  const query = supabase
    .from("pet_illnesses")
    .select("*")
    .eq("pet_id", petId)
    .order("started_on", { ascending: false })
    .order("created_at", { ascending: false });

  try {
    const { data, error } = await withTimeout(query, "illnessesFor");
    if (error)
      return { illnesses: [], error: describeFailure(error, "illnessesFor") };
    return { illnesses: data ?? [], error: null };
  } catch (cause) {
    return { illnesses: [], error: describeFailure(cause, "illnessesFor") };
  }
}

/**
 * Writes a new illness, or corrects the one `id` names.
 *
 * The correction filters by `pet_id` too, for `updateTreatment`'s reason. And
 * it reads the row back: RLS refuses an `update` by matching nothing, which
 * PostgREST reports as success.
 */
export async function saveIllness(
  petId: string,
  draft: IllnessDraft,
  today: Date,
  id?: string,
): Promise<{ illness: PetIllnessRow | null; error: string | null }> {
  const firstError = Object.values(validateIllness(draft, today))[0];
  if (firstError) return { illness: null, error: firstError };

  const payload = {
    pet_id: petId,
    title: draft.title.trim(),
    // Not null: `validateIllness` has just asked for it.
    started_on: draft.startedOn as string,
    description: draft.description.trim() || null,
  };
  const table = supabase.from("pet_illnesses");
  const query = id
    ? table
        .update({ ...payload, updated_at: new Date().toISOString() })
        .eq("id", id)
        .eq("pet_id", petId)
        .select("*")
    : table.insert(payload).select("*");

  try {
    const { data, error } = await withTimeout(query, "saveIllness");
    if (error)
      return { illness: null, error: describeFailure(error, "saveIllness") };
    const illness = data?.[0];
    if (!illness) return { illness: null, error: ILLNESS_NOT_SAVED };
    forgetReads();
    return { illness, error: null };
  } catch (cause) {
    return { illness: null, error: describeFailure(cause, "saveIllness") };
  }
}

export async function deleteIllness(
  id: string,
): Promise<{ error: string | null }> {
  const query = supabase.from("pet_illnesses").delete().eq("id", id);

  try {
    const { error } = await withTimeout(query, "deleteIllness");
    if (error) return { error: describeFailure(error, "deleteIllness") };
    forgetReads();
    return { error: null };
  } catch (cause) {
    return { error: describeFailure(cause, "deleteIllness") };
  }
}
