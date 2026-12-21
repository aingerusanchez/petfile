/**
 * The shared-walk dialog's rules: who may close somebody else's walk, what
 * the dialog says, and how long the closed walk is written down as.
 *
 * In `lib/` for the reason the crop maths is: a wrong answer does not throw.
 * It offers a sitter a button the database silently ignores, or files the
 * other tutor's walk under a length nobody walked. The screen that asks is
 * `app/(tabs)/index.tsx`; the spec is
 * `docs/specs/2026-12-21-paseo-compartido-design.md`.
 */

import { formatTimeOfDay } from "./events";
import { walkOutcome } from "./walk";

/**
 * Whether this account may close a walk it may or may not have started.
 *
 * **`0009`'s table, said again on the client, and only so the dialog can be
 * honest.** A sitter's `update` on a row it did not write matches nothing
 * under RLS and returns no error, so offering the button would have closed
 * nothing and started a second walk. The server stays the authority:
 * `closeSharedWalk` checks what actually happened.
 */
export function canCloseWalk(
  role: string | null,
  createdBy: string | null,
  me: string | null,
): boolean {
  if (me !== null && createdBy === me) return true;
  return role === "owner" || role === "tutor";
}

/**
 * The dialog's sentence. `name` is the walker's first name from
 * `walk_author_names`, null when there is none; `mine` wins over it, because
 * «Mikel está paseando a Loki» read by Mikel is about somebody else.
 */
export function sharedWalkTitle(args: {
  name: string | null;
  mine: boolean;
  petName: string;
  since: Date;
  format?: "24h" | "12h";
}): string {
  const at = `desde las ${formatTimeOfDay(args.since, args.format)}`;
  if (args.mine) return `Ya tienes un paseo en marcha ${at}`;
  if (args.name) return `${args.name} está paseando a ${args.petName} ${at}`;
  return `${args.petName} ya está de paseo ${at}`;
}

/**
 * The length the open walk is closed with: all of it, as PRODUCT.md decided
 * on 16-12-2026 — the app cannot know when the other tutor came home, and
 * guessing is worse than an honest overcount the tutor can correct.
 *
 * **Never a delete.** Under a minute is `walkOutcome`'s mis-tap, and the
 * owner's own stop throws such a walk away; somebody else's walk is closed at
 * the column's smallest length instead, because it is not ours to erase.
 */
export function sharedWalkMinutes(startedAt: Date, pressedAt: Date): number {
  const outcome = walkOutcome(startedAt, pressedAt);
  return outcome.action === "close" ? outcome.minutes : 1;
}
