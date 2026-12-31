import { useEffect, useState } from "react";

import type { PetEventRow } from "./events";
import { describeFailure, withTimeout } from "./failures";
import { supabase } from "./supabase";

/**
 * Who walked the dog, as the diary says it.
 *
 * `pet_events.created_by` has held the author of every entry since `0006`; the
 * name behind it comes from `walk_author_names` (`0015`), which hands out the
 * first name of each author of a walk on one ficha and nothing else. See
 * `docs/specs/2026-12-18-quien-pasea-design.md`.
 *
 * **The title says who is walking, not who is looking**: Mikel reads «Paseo con
 * Mikel» on his own walk, exactly as Ane does. And **whoever logged the walk is
 * who it names** — two people out together are not modelled.
 */

type Authored = Pick<PetEventRow, "kind" | "created_by">;

/**
 * The row's title for a walk, or `null` for any other kind.
 *
 * **No name, no «con»** — «Paseo» on its own is understood as Loki's walk, and
 * a placeholder like «Alguien de casa» would claim something nobody knows. That
 * covers a walk with no author, an author with no name, and the moment before
 * the names have arrived or after they failed to. A deleted account keeps its
 * name (`0022`).
 */
export function walkTitle(
  event: Authored,
  names: Readonly<Record<string, string>>,
  running: boolean,
): string | null {
  if (event.kind !== "walk") return null;
  const name = event.created_by ? names[event.created_by] : undefined;
  if (!name) return "Paseo";
  return running ? `De paseo con ${name}` : `Paseo con ${name}`;
}

/**
 * The walk authors on screen that nobody has asked the server about yet.
 *
 * **"Asked about", not "named"**: an author the server answered for and could
 * not name stays out of this list, or a password account would send a request
 * on every day change for an answer that cannot change. Sorted, so the list
 * can be an effect's key without reordering into a new request.
 */
export function unknownWalkAuthors(
  events: readonly Authored[],
  asked: ReadonlySet<string>,
): string[] {
  const ids = new Set<string>();
  for (const event of events) {
    if (event.kind !== "walk" || !event.created_by) continue;
    if (!asked.has(event.created_by)) ids.add(event.created_by);
  }
  return [...ids].sort();
}

/**
 * Every walk author's first name on one ficha.
 *
 * **The diary throws the error away; the search shows it.** On a day's rows a
 * title without a name is true, and that read may not fail because a name did
 * not arrive. In the search «No hay resultados para «mikel»» would be false,
 * so there it is a failed read like any other (`readDiary`).
 */
export async function walkAuthorNames(
  petId: string,
): Promise<{ names: Record<string, string>; error: string | null }> {
  try {
    const { data, error } = await withTimeout(
      supabase.rpc("walk_author_names", { p_pet_id: petId }),
      "walkAuthorNames",
    );
    if (error)
      return { names: {}, error: describeFailure(error, "walkAuthorNames") };
    const names: Record<string, string> = {};
    for (const row of data ?? []) names[row.user_id] = row.name;
    return { names, error: null };
  } catch (cause) {
    return { names: {}, error: describeFailure(cause, "walkAuthorNames") };
  }
}

type Known = {
  petId: string | null;
  /** Everyone the server has been asked about for this ficha. */
  asked: readonly string[];
  names: Record<string, string>;
};

const NOTHING_KNOWN: Known = { petId: null, asked: [], names: {} };

/**
 * The names for the walks on screen, read once per ficha.
 *
 * **Asked again only when an author appears that nobody has asked about** — the
 * other tutor's first walk on this ficha, say — rather than on every day read:
 * the household is two people and their names do not change from one day to
 * the next.
 *
 * **Kept with the ficha they belong to**, so switching pets never shows one
 * dog's walkers on another's diary for a frame. A failed read changes nothing,
 * and is tried again on the next day read that changes the pet the rows
 * belong to — every day change passes through «no rows yet» — or the set of
 * unknown authors; a pull on the same day does not retry it. The titles say
 * «Paseo» meanwhile, which is true.
 */
export function useWalkAuthorNames(
  petId: string | null,
  events: readonly Authored[],
): Readonly<Record<string, string>> {
  const [known, setKnown] = useState<Known>(NOTHING_KNOWN);
  const current = known.petId === petId ? known : NOTHING_KNOWN;
  const key = unknownWalkAuthors(events, new Set(current.asked)).join(",");

  useEffect(() => {
    if (!petId || key === "") return;
    let cancelled = false;
    const asking = key.split(",");
    void walkAuthorNames(petId).then(({ names, error }) => {
      if (cancelled || error !== null) return;
      setKnown((prev) => {
        const base = prev.petId === petId ? prev : NOTHING_KNOWN;
        return {
          petId,
          asked: [
            ...new Set([...base.asked, ...asking, ...Object.keys(names)]),
          ],
          names: { ...base.names, ...names },
        };
      });
    });
    return () => {
      cancelled = true;
    };
  }, [petId, key]);

  return current.names;
}
