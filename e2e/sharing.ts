import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import { E2E_GUEST_ACCOUNTS } from "./accounts";
import { e2eOwner } from "./auth";
import { waitForToken } from "./token";

/**
 * The other person.
 *
 * Everything `compartir la ficha` describes happens between two accounts, so
 * proving that a sitter *cannot* do something needs a second signed-in user
 * rather than a second browser context: the rule lives in a policy, and a
 * policy only answers a request that carries somebody's token. This module is
 * that second token, plus the two RPCs that are the only way a `pet_owners`
 * row is ever written.
 *
 * **It mirrors `e2e/auth.ts` deliberately, line for line where it can.** Same
 * `TEST_PARALLEL_INDEX` lookup, same one-sign-in-per-worker cache, same exact
 * allow-list refusal before anything is written. The guests are a separate
 * list in `e2e/accounts.ts` and not two more worker accounts, because
 * `resetE2EPets()` deletes every pet its account owns: a guest that were also
 * somebody's worker account would have its seed deleted mid-test, and it
 * would surface as failures in specs that have nothing to do with sharing.
 *
 * **Nothing here throws on a refused call.** The wrappers hand back
 * PostgREST's `{ data, error }` untouched, because half of what this suite
 * asserts is that a call *fails* — a helper that threw would turn the
 * interesting half of the matrix into try/catch noise.
 */

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const anonKey = process.env.EXPO_PUBLIC_SUPABASE_KEY;

/**
 * Which guest this process invites.
 *
 * `TEST_PARALLEL_INDEX` and not `TEST_WORKER_INDEX`, for the reason
 * `e2e/auth.ts` records: the latter keeps counting when a worker is replaced
 * after a crash, so a long run walks off the end of the list — or lands on an
 * account another worker is still using.
 */
const workerIndex = Number(process.env.TEST_PARALLEL_INDEX ?? 0);
const guest = E2E_GUEST_ACCOUNTS.at(workerIndex);
const emailVar = guest?.emailVar ?? "E2E_GUEST_EMAIL";
const passwordVar = guest?.passwordVar ?? "E2E_GUEST_PASSWORD";
const { email, password } = guest?.values() ?? {};

/**
 * Whether this worker has a guest to invite.
 *
 * A checkout without guests runs the whole suite but the sharing specs, which
 * skip and say why — the `!ready` shape `eventsTableExists()` already uses.
 * Only names are read, never values, and nothing from `.env` is printed.
 */
export function guestConfigured(): boolean {
  return Boolean(url && anonKey && guest && email && password);
}

/** Why they skipped, named precisely enough to act on. */
export function guestSkipReason(): string {
  return (
    `Worker ${workerIndex} has no guest account: set ${emailVar} / ` +
    `${passwordVar} in .env (see docs/supabase-setup.md). The sharing specs ` +
    "need two signed-in people, so they cannot run with one."
  );
}

/**
 * Refuse to touch anything but this worker's own throwaway guest.
 *
 * The same exact allow-list as `e2e/auth.ts`, never a prefix or a pattern, and
 * for the same reason: a guest's account is written to — it is handed access
 * to a pet, it writes an entry, it has that access withdrawn — so a mistyped
 * `.env` here plants rows in a real person's records and then takes them away
 * again.
 */
function requireGuestAccount(what: string): void {
  if (guest === undefined) {
    throw new Error(
      `Refusing to ${what}: worker ${workerIndex} has no guest in the ` +
        `allow-list, which names ${E2E_GUEST_ACCOUNTS.length}. Lower ` +
        "E2E_WORKERS, or add the account in e2e/accounts.ts and in .env.",
    );
  }
  if (email !== guest.expected) {
    throw new Error(
      `Refusing to ${what}: ${emailVar} is not this worker's dedicated guest ` +
        `account (${guest.expected}). The sharing specs grant it access to a ` +
        "pet and write entries as it — check your .env.",
    );
  }
}

type Guest = { client: SupabaseClient; userId: string };

async function authenticateGuest(): Promise<Guest> {
  requireGuestAccount("sign a guest in");
  if (!url || !anonKey || !email || !password) {
    throw new Error(
      `Missing EXPO_PUBLIC_SUPABASE_URL, EXPO_PUBLIC_SUPABASE_KEY, ` +
        `${emailVar} or ${passwordVar} (worker ${workerIndex}'s guest). ` +
        "See docs/supabase-setup.md.",
    );
  }

  const client = createClient(url, anonKey);
  const { data, error } = await client.auth.signInWithPassword({
    email,
    password,
  });
  if (error || !data.session) {
    throw new Error(
      `E2E guest sign-in failed for ${guest?.expected ?? emailVar} ` +
        `(worker ${workerIndex}, ${emailVar} / ${passwordVar}): ` +
        `${error?.message ?? "no session returned"}. Supabase answers ` +
        '"Invalid login credentials" both for an account that does not exist ' +
        "and for a wrong password, so check both.",
    );
  }

  await waitForToken(() => client.from("pets").select("id").limit(1));
  return { client, userId: data.session.user.id };
}

/**
 * One guest sign-in per worker, reused by every test.
 *
 * Same cache and same reason as `e2e/auth.ts`: a worker is one process, and
 * authenticating per test is what trips Supabase's auth rate limit and fails
 * the suite for something that has nothing to do with the app. A rejected
 * promise is cleared rather than left in the cache, so one blip does not kill
 * the worker.
 */
let signedIn: Promise<Guest> | null = null;

export function signInGuest(): Promise<Guest> {
  signedIn ??= authenticateGuest().catch((cause: unknown) => {
    signedIn = null;
    throw cause;
  });
  return signedIn;
}

/**
 * A guest client that has never fetched anything.
 *
 * **Deliberately outside the cache above, which is the whole of its
 * purpose.** `signInGuest()` hands every test in a worker the same client,
 * and a client that has already downloaded an object can be served that
 * object again from an HTTP cache without the policy being consulted at all.
 * Supabase Storage sets `cache-control: max-age=3600` on an upload by
 * default, so **an assertion about what somebody *can* read is only
 * load-bearing when the client asking has not asked before.**
 *
 * Measured against the live project on 03-11-2026, with a relative's access
 * granted to expire in eight seconds: a live client downloaded the photo, the
 * **same** client downloaded it again after the access had lapsed, and a
 * fresh client was refused with "Object not found". The listing endpoint was
 * refused in both — `list()` is not served from that cache, which is why only
 * the download lied.
 *
 * One sign-in per call, with no cache of its own: a cached cold client is a
 * contradiction. That is a handful of extra sign-ins per worker per run,
 * which is nowhere near the rate limit the cache above exists to stay under —
 * the failure that introduced it was forty per run.
 */
export function coldGuestClient(): Promise<Guest> {
  return authenticateGuest();
}

/** The three levels that can be handed out, plus the one that cannot. */
export type PetRole = "owner" | "tutor" | "sitter" | "relative";

/**
 * Hand an account access to a pet, or change the access it already has.
 *
 * One function for all three, because §7 of the spec makes extending an
 * access, changing a role and correcting it the same operation: the RPC is an
 * upsert and there is no separate "edit".
 *
 * `owner` is in `PetRole` on purpose. It is not grantable, and a test has to
 * be able to say so.
 */
export function grantPetAccess(
  client: SupabaseClient,
  args: {
    petId: string;
    userId: string;
    role: PetRole;
    expiresAt?: string | null;
  },
) {
  return client.rpc("grant_pet_access", {
    p_pet_id: args.petId,
    p_user_id: args.userId,
    p_role: args.role,
    p_expires_at: args.expiresAt ?? null,
  });
}

/** Take the access away. The entries that account wrote stay (§9). */
export function revokePetAccess(
  client: SupabaseClient,
  args: { petId: string; userId: string },
) {
  return client.rpc("revoke_pet_access", {
    p_pet_id: args.petId,
    p_user_id: args.userId,
  });
}

// ---------------------------------------------------------------------------
// Whether the database has the sharing migrations yet
// ---------------------------------------------------------------------------

/**
 * `0008` creates both functions and grants them to nobody; `0009` issues the
 * two `grant execute` lines along with the role-aware policies. Between the
 * two, and before either, `e2e/sharing-policies.spec.ts` cannot run — so it
 * skips and says which half is missing, the way the day view's specs skip on
 * `eventsTableExists()`, and lights up by itself when `0009` lands without
 * anybody editing a spec.
 *
 * **The probe is a call that must be refused.** Every argument is null, so a
 * function that is present and callable reaches its `p_pet_id is null` guard
 * and answers `22023`. Nothing is written and nothing is read; the call is
 * side-effect-free by construction rather than by care.
 */
type Readiness = { ready: boolean; why: string };

/**
 * The only answer that means "applied, granted, and running its own body".
 *
 * **It couples to the order of the guards in `0008`**, and both functions
 * carry a comment saying so: no refusal that raises `42501` may be inserted
 * above the `p_pet_id is null` check, or a working function reads here as an
 * ungranted one and five specs skip in silence.
 */
const READY = "22023";

/**
 * The codes that mean "the migrations are not in this database yet", and
 * nothing else is on the list.
 *
 *   * `PGRST202` — PostgREST looked for the function in its schema cache and
 *     did not find it. This is what an unapplied `0008` answers, measured.
 *   * `42883` — Postgres's own `undefined_function`. PostgREST normally
 *     answers for itself before the statement reaches the database, so this
 *     arrives only when the cache is stale in the other direction: the
 *     function is listed and no longer exists. It means the same thing and it
 *     comes from the database rather than from the cache, which is exactly
 *     why `eventsTableExists` carries `42P01` beside `PGRST205`.
 *
 * `42501` is handled separately below and deliberately not here, because it
 * is the one code that can arrive for two opposite reasons.
 */
const NOT_APPLIED = new Set(["PGRST202", "42883"]);

/** One retry, far enough apart to outlast a blip and short enough to not stall. */
const PROBE_RETRY_PAUSE_MS = 750;

function pause(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function probeOne(
  client: SupabaseClient,
  name: string,
  args: Record<string, null>,
): Promise<Readiness> {
  const { error } = await client.rpc(name, args);

  if (!error) {
    throw new Error(
      `${name} accepted a call with every argument null instead of refusing ` +
        "it. The readiness probe depends on that refusal, and a function " +
        "that does not refuse it is a defect in 0008, not a reason to skip.",
    );
  }

  if (error.code === READY) return { ready: true, why: "" };

  if (NOT_APPLIED.has(error.code)) {
    return {
      ready: false,
      why: `supabase/migrations/0008_sharing_grants.sql is not applied (${name}: ${error.code})`,
    };
  }

  // **`42501` means two opposite things, so the message decides which.**
  // Postgres raises it for a missing EXECUTE privilege — which is precisely
  // the `0008`-applied-`0009`-pending state this probe exists to recognise —
  // and `0008`'s own guards raise it for "you may not". The wording matched
  // here is Postgres's and not this project's, and it is used only to make
  // the skip narrow: a `42501` that is not a privilege failure falls through
  // to the throw below rather than being read as a missing migration. If that
  // wording ever changes, this fails loudly, which is the right direction.
  if (
    error.code === "42501" &&
    /permission denied for function/i.test(error.message)
  ) {
    return {
      ready: false,
      why: `${name} exists but is not granted to authenticated yet; supabase/migrations/0009_role_aware_policies.sql issues that grant`,
    };
  }

  throw new Error(
    `${name} answered ${error.code}: ${error.message}. That is neither a ` +
      "refusal from its own body nor one of the codes that mean the " +
      "migration is missing, so this file's tests can be neither run nor " +
      "honestly skipped.",
  );
}

/**
 * Whether `e2e/sharing-policies.spec.ts` can run.
 *
 * **It does not swallow a real failure, and that is not a precaution but a
 * defect this repository has already paid for.** `eventsTableExists` used to
 * be `return !error`, so a network blip or an auth rate limit read as "the
 * migration is missing" and silently skipped every guarded test in its file —
 * measured the same day, eight skipped and then fifteen passed with no change
 * to the code in between. A green run with tests missing from it reads as a
 * green run. So only the codes listed above mean "not applied", anything else
 * retries once and then **throws**, and a half-applied pair — one function
 * callable and the other not — throws too rather than guessing.
 *
 * Returns the reason as well as the answer, which is where it departs from
 * `eventsTableExists`'s plain boolean: there are two ways to be not-ready
 * here, they are fixed by pasting two different files, and the skip line is
 * where the next person finds out which.
 */
export async function sharingReady(): Promise<Readiness> {
  let lastFailure = "no attempt completed";

  for (const attempt of [1, 2]) {
    try {
      const { client } = await e2eOwner();
      const grant = await probeOne(client, "grant_pet_access", {
        p_pet_id: null,
        p_user_id: null,
        p_role: null,
        p_expires_at: null,
      });
      const revoke = await probeOne(client, "revoke_pet_access", {
        p_pet_id: null,
        p_user_id: null,
      });

      // Both arrive in one migration and are granted by two adjacent lines,
      // so disagreement is somebody having applied half of something. Said
      // out loud rather than resolved by taking the pessimistic one, because
      // the pessimistic one is a skip and a skip is how this goes quiet.
      if (grant.ready !== revoke.ready) {
        throw new Error(
          "grant_pet_access and revoke_pet_access disagree about whether " +
            `they are callable (${grant.why || "ready"} / ` +
            `${revoke.why || "ready"}).`,
        );
      }

      return grant;
    } catch (cause) {
      lastFailure = cause instanceof Error ? cause.message : String(cause);
    }
    if (attempt === 1) {
      await pause(PROBE_RETRY_PAUSE_MS);
    }
  }

  throw new Error(
    "Could not tell whether the sharing migrations are applied, so this " +
      `file's tests can be neither run nor honestly skipped: ${lastFailure}`,
  );
}

/**
 * Whether `0012_private_orphan_check.sql` is applied.
 *
 * It is a consequence of `0009` rather than a fifth sharing migration, and it
 * lands separately, so the tests that assert what it does skip until it is
 * pasted — same shape as `sharingReady` above and `eventsTableExists` in
 * `auth.ts`, and lighting up on its own when the file lands.
 *
 * **The probe takes no argument, and that is the whole point of it.** It used
 * to call `pet_photo_is_orphaned` over RPC and ask it about a uuid, which
 * worked and was the exact door `0012` closes: a function in `public` granted
 * to `authenticated` is published by PostgREST, so that call was also
 * available to anybody holding a pet id as an existence oracle. The function
 * is in `private` now, where the policies reach it and the API does not, so
 * there is nothing left for a probe to call — hence
 * `orphaned_photos_installed()`, which answers the same thing to every caller
 * about the deployment rather than about anybody's dog.
 *
 * **`false` means not applied, and it is allowed to mean that** because
 * `0012`'s verification block refuses to finish unless the function answers
 * `true`. So a database where it answers `false` is one where that block
 * never ran. The function returns `false` rather than raising when the
 * private schema or function is missing, which is why the `PGRST202` branch
 * below only catches the case where `0012` was never pasted at all.
 *
 * **Checking the probe is enough to know about the policies.** They arrive in
 * one paste, and the SQL editor sends a paste as one implicit transaction, so
 * there is no half-applied file to reason about — `docs/supabase-setup.md`
 * says so and the migration headers rely on it.
 *
 * What none of this can see is the project's Exposed schemas setting, which
 * would undo `0012` without touching a single object in the catalog. That is
 * asserted from outside in `sharing-policies.spec.ts`, by calling the private
 * function over RPC and requiring the API to refuse.
 */
export async function orphanedPhotosReady(): Promise<Readiness> {
  const NOT_APPLIED_WHY =
    "supabase/migrations/0012_private_orphan_check.sql is not applied";
  let lastFailure = "no attempt completed";

  for (const attempt of [1, 2]) {
    try {
      const { client } = await e2eOwner();

      const installed = await client.rpc("orphaned_photos_installed");

      if (installed.error) {
        if (NOT_APPLIED.has(installed.error.code)) {
          return {
            ready: false,
            why: `${NOT_APPLIED_WHY} (orphaned_photos_installed: ${installed.error.code})`,
          };
        }
        if (
          installed.error.code === "42501" &&
          /permission denied for function/i.test(installed.error.message)
        ) {
          return {
            ready: false,
            why: `orphaned_photos_installed exists but is not granted to authenticated; ${NOT_APPLIED_WHY} in full`,
          };
        }
        throw new Error(
          `orphaned_photos_installed answered ${installed.error.code}: ` +
            `${installed.error.message}. That is not one of the codes that ` +
            "mean the migration is missing, so the tests it guards can be " +
            "neither run nor honestly skipped.",
        );
      }

      if (installed.data === false) {
        return {
          ready: false,
          why:
            `${NOT_APPLIED_WHY} (orphaned_photos_installed answered false, ` +
            "so private.pet_photo_is_orphaned is missing or not reachable)",
        };
      }

      if (installed.data !== true) {
        throw new Error(
          "orphaned_photos_installed is callable and returned " +
            `${JSON.stringify(installed.data)}, which is neither true nor ` +
            "false. It is declared `returns boolean` and has no path that " +
            "returns null, so this is a defect in " +
            "0012_private_orphan_check.sql, not a reason to skip.",
        );
      }

      return { ready: true, why: "" };
    } catch (cause) {
      lastFailure = cause instanceof Error ? cause.message : String(cause);
    }
    if (attempt === 1) {
      await pause(PROBE_RETRY_PAUSE_MS);
    }
  }

  throw new Error(
    "Could not tell whether 0012_private_orphan_check.sql is applied, so " +
      "the tests it guards can be neither run nor honestly skipped: " +
      lastFailure,
  );
}

/**
 * Whether `0013_photo_collectors.sql` is applied.
 *
 * **It reads the table rather than calling a probe function**, which is the
 * difference from `orphanedPhotosReady` above and is not a shortcut. `0012`
 * needed a function because what it had to establish — that
 * `private.pet_photo_is_orphaned` exists, is reachable, and answers
 * correctly at both ends — is not a thing a table read can see. Here the
 * table *is* the migration's subject: the two policies it rewrites consult
 * it, so a project where it exists and is readable is a project where those
 * policies can answer, and one where it does not is a project where the
 * tests have nothing to assert against.
 *
 * **What it deliberately does not check is the trigger**, because a missing
 * trigger is not a missing migration. It is a migration that half applied,
 * and the tests this gates are exactly what should go red for it rather
 * than quietly skip — the `do $$` block in `0013` raises on it too.
 *
 * `select` of one column with no rows wanted: side-effect-free, and it
 * returns the account's own claims only, which under the table's RLS is
 * almost always none.
 */
export async function photoCollectorsReady(): Promise<Readiness> {
  const NOT_APPLIED_WHY =
    "supabase/migrations/0013_photo_collectors.sql is not applied";
  let lastFailure = "no attempt completed";

  for (const attempt of [1, 2]) {
    try {
      const { client } = await e2eOwner();

      const { error } = await client
        .from("pet_photo_collectors")
        .select("pet_id")
        .limit(1);

      if (!error) {
        return { ready: true, why: "" };
      }

      if (error.code === "PGRST205" || error.code === "42P01") {
        return { ready: false, why: `${NOT_APPLIED_WHY} (${error.code})` };
      }

      if (error.code === "42501") {
        return {
          ready: false,
          why: `pet_photo_collectors exists but authenticated cannot select it; ${NOT_APPLIED_WHY} in full`,
        };
      }

      throw new Error(
        `Reading pet_photo_collectors answered ${error.code}: ` +
          `${error.message}. That is not one of the codes that mean the ` +
          "migration is missing, so the tests it guards can be neither run " +
          "nor honestly skipped.",
      );
    } catch (cause) {
      lastFailure = cause instanceof Error ? cause.message : String(cause);
    }
    if (attempt === 1) {
      await pause(PROBE_RETRY_PAUSE_MS);
    }
  }

  throw new Error(
    "Could not tell whether 0013_photo_collectors.sql is applied, so the " +
      "tests it guards can be neither run nor honestly skipped: " +
      lastFailure,
  );
}

// ---------------------------------------------------------------------------
// Who walked the dog (0015)
// ---------------------------------------------------------------------------

/**
 * Whether `walk_author_names` is in this database.
 *
 * **The probe asks about a ficha nobody has**, a fresh random id, so a working
 * function answers an empty list — the stranger's answer, by construction —
 * and nothing is read about anybody. The same codes as `NOT_APPLIED` mean the
 * migration is missing; anything else retries once and then throws, because a
 * skip is how a broken probe goes quiet.
 */
export async function walkAuthorNamesReady(): Promise<Readiness> {
  let lastFailure = "no attempt completed";

  for (const attempt of [1, 2]) {
    try {
      const { client } = await e2eOwner();
      const { error } = await client.rpc("walk_author_names", {
        p_pet_id: crypto.randomUUID(),
      });
      if (!error) return { ready: true, why: "" };
      if (NOT_APPLIED.has(error.code)) {
        return {
          ready: false,
          why:
            "walk_author_names is not in this database: apply " +
            `0015_walk_author_names.sql (${error.code}).`,
        };
      }
      throw new Error(
        `walk_author_names answered ${error.code}: ${error.message}.`,
      );
    } catch (cause) {
      lastFailure = cause instanceof Error ? cause.message : String(cause);
    }
    if (attempt === 1) {
      await pause(PROBE_RETRY_PAUSE_MS);
    }
  }

  throw new Error(
    "Could not tell whether 0015_walk_author_names.sql is applied, so the " +
      "tests it guards can be neither run nor honestly skipped: " +
      lastFailure,
  );
}

/**
 * Give a test account a name, and hand back the one it had.
 *
 * The e2e accounts sign in with a password, so Google never named them and
 * their `display_name` is whatever the last test left. **Every caller puts the
 * old value back in an `afterEach`**: a name left behind would turn every
 * other spec's «Paseo» into «Paseo con …». Only the account's own row, which
 * `profiles are self-writable` already allows.
 */
export async function nameAccount(
  client: SupabaseClient,
  userId: string,
  name: string | null,
): Promise<string | null> {
  const before = await client
    .from("profiles")
    .select("display_name")
    .eq("id", userId)
    .single();
  if (before.error)
    throw new Error(`Could not read a profile: ${before.error.message}`);
  const { error } = await client
    .from("profiles")
    .update({ display_name: name })
    .eq("id", userId);
  if (error) throw new Error(`Could not name an account: ${error.message}`);
  return (before.data as { display_name: string | null }).display_name;
}

/**
 * Whether `0016_meal_plans.sql` is applied: the plan, its slots and the marks.
 *
 * Asked of the table and not of the function, because the table is what every
 * guarded test reads first. `PGRST205` and `42P01` are «no such table»;
 * anything else retries once and then throws, for the reason every probe in
 * this file does — a skip is how a broken probe goes quiet.
 */
export async function mealsReady(): Promise<Readiness> {
  let lastFailure = "no attempt completed";

  for (const attempt of [1, 2]) {
    try {
      const { client } = await e2eOwner();
      const { error } = await client
        .from("pet_meal_marks")
        .select("id")
        .limit(1);
      if (!error) return { ready: true, why: "" };
      if (error.code === "PGRST205" || error.code === "42P01") {
        return {
          ready: false,
          why:
            "pet_meal_marks is not in this database: apply " +
            `0016_meal_plans.sql (${error.code}).`,
        };
      }
      throw new Error(
        `pet_meal_marks answered ${error.code}: ${error.message}`,
      );
    } catch (cause) {
      lastFailure = cause instanceof Error ? cause.message : String(cause);
    }
    if (attempt === 1) {
      await pause(PROBE_RETRY_PAUSE_MS);
    }
  }

  throw new Error(
    "Could not tell whether 0016_meal_plans.sql is applied, so the tests it " +
      `guards can be neither run nor honestly skipped: ${lastFailure}`,
  );
}

/**
 * Whether `0018_illnesses.sql` is applied. `mealsReady` on another table: the
 * same two codes mean «no such table», and anything else retries once and then
 * throws.
 */
export async function illnessesReady(): Promise<Readiness> {
  let lastFailure = "no attempt completed";

  for (const attempt of [1, 2]) {
    try {
      const { client } = await e2eOwner();
      const { error } = await client
        .from("pet_illnesses")
        .select("id")
        .limit(1);
      if (!error) return { ready: true, why: "" };
      if (error.code === "PGRST205" || error.code === "42P01") {
        return {
          ready: false,
          why:
            "pet_illnesses is not in this database: apply " +
            `0018_illnesses.sql (${error.code}).`,
        };
      }
      throw new Error(`pet_illnesses answered ${error.code}: ${error.message}`);
    } catch (cause) {
      lastFailure = cause instanceof Error ? cause.message : String(cause);
    }
    if (attempt === 1) {
      await pause(PROBE_RETRY_PAUSE_MS);
    }
  }

  throw new Error(
    "Could not tell whether 0018_illnesses.sql is applied, so the tests it " +
      `guards can be neither run nor honestly skipped: ${lastFailure}`,
  );
}

/**
 * Whether `0019_illness_doses.sql` is applied. `illnessesReady` on the table
 * that file creates; the three columns of `pet_events` arrive in the same
 * paste, so the table answers for them.
 */
export async function dosesReady(): Promise<Readiness> {
  let lastFailure = "no attempt completed";

  for (const attempt of [1, 2]) {
    try {
      const { client } = await e2eOwner();
      const { error } = await client
        .from("pet_illness_medicines")
        .select("id")
        .limit(1);
      if (!error) return { ready: true, why: "" };
      if (error.code === "PGRST205" || error.code === "42P01") {
        return {
          ready: false,
          why:
            "pet_illness_medicines is not in this database: apply " +
            `0019_illness_doses.sql (${error.code}).`,
        };
      }
      throw new Error(
        `pet_illness_medicines answered ${error.code}: ${error.message}`,
      );
    } catch (cause) {
      lastFailure = cause instanceof Error ? cause.message : String(cause);
    }
    if (attempt === 1) {
      await pause(PROBE_RETRY_PAUSE_MS);
    }
  }

  throw new Error(
    "Could not tell whether 0019_illness_doses.sql is applied, so the tests " +
      `it guards can be neither run nor honestly skipped: ${lastFailure}`,
  );
}
