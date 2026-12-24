import type { Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

import { E2E_ACCOUNTS } from "./accounts";
import { waitForToken } from "./token";

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const anonKey = process.env.EXPO_PUBLIC_SUPABASE_KEY;
/**
 * Which account this process owns.
 *
 * Every Playwright worker is a separate Node process, so this resolves once per
 * worker and the sign-in cache below is per-account with no further plumbing.
 * TEST_PARALLEL_INDEX rather than TEST_WORKER_INDEX: the latter keeps counting
 * when a worker is replaced after a crash, so a long run would walk off the end
 * of the list — or, worse, land on an account another worker is still using.
 */
const workerIndex = Number(process.env.TEST_PARALLEL_INDEX ?? 0);
const account = E2E_ACCOUNTS.at(workerIndex);
const emailVar = account?.emailVar ?? "E2E_EMAIL";
const passwordVar = account?.passwordVar ?? "E2E_PASSWORD";
const { email, password } = account?.values() ?? {};

function requireEnv(): {
  url: string;
  anonKey: string;
  email: string;
  password: string;
} {
  if (!url || !anonKey || !email || !password) {
    throw new Error(
      `Missing EXPO_PUBLIC_SUPABASE_URL, EXPO_PUBLIC_SUPABASE_KEY, ${emailVar} or ` +
        `${passwordVar} (worker ${workerIndex}'s account). See docs/supabase-setup.md.`,
    );
  }
  return { url, anonKey, email, password };
}

/**
 * Refuse to write to anything but this worker's own throwaway account.
 *
 * Guards the seeds as well as the delete: a seed into a real account is litter
 * in somebody's actual records, and one mistyped `.env` causes both.
 */
function requireTestAccount(what: string): void {
  if (account === undefined) {
    throw new Error(
      `Refusing to ${what}: worker ${workerIndex} has no account in the allow-list, ` +
        `which names ${E2E_ACCOUNTS.length}. Lower E2E_WORKERS, or add the account ` +
        "in e2e/accounts.ts and in .env (see docs/supabase-setup.md).",
    );
  }
  if (email !== account.expected) {
    throw new Error(
      `Refusing to ${what}: ${emailVar} is not this worker's dedicated test account ` +
        `(${account.expected}). resetE2EPets deletes every pet the credentialed ` +
        "account owns " +
        "— check your .env.",
    );
  }
}

type SignedIn = Awaited<ReturnType<typeof authenticate>>;

async function authenticate() {
  const env = requireEnv();
  const client = createClient(env.url, env.anonKey);
  const { data, error } = await client.auth.signInWithPassword({
    email: env.email,
    password: env.password,
  });
  if (error || !data.session) {
    // **Which account, and which pair of variables.** With one worker this
    // message had only one thing it could mean. With four it surfaced as
    // eleven failures scattered across specs that share nothing — the first
    // one read `weights › says nothing rather than drawing nothing`, and the
    // cause was the third account's password. The address here is the
    // allow-list's own, never the one in `.env`.
    throw new Error(
      `E2E sign-in failed for ${account?.expected ?? emailVar} ` +
        `(worker ${workerIndex}, ${emailVar} / ${passwordVar}): ` +
        `${error?.message ?? "no session returned"}. Supabase answers ` +
        '"Invalid login credentials" both for an account that does not exist ' +
        "and for a wrong password, so check both. See docs/supabase-setup.md.",
    );
  }

  await waitForToken(() => client.from("pets").select("id").limit(1));
  return { client, session: data.session, url: env.url };
}

/**
 * One sign-in per run, reused by every test.
 *
 * Each test used to authenticate twice — once for `resetE2EPets` and once for
 * `seedSession` — which at ~20 tests is ~40 sign-ins per run and trips
 * Supabase's auth rate limit ("Request rate limit reached"), failing the suite
 * for a reason that has nothing to do with the app. A worker is one process,
 * so this module-level cache covers everything that worker runs: a run signs in
 * once per worker rather than once per test, whatever the worker count. The
 * session cannot go stale inside a run either — Supabase's default access-token
 * lifetime is an hour and the whole suite is well under that.
 */
let signedIn: Promise<SignedIn> | null = null;

function signInE2EUser(): Promise<SignedIn> {
  signedIn ??= authenticate().catch((cause: unknown) => {
    // A rejected promise left in the cache turns one blip into a dead worker:
    // every later caller awaits the same failure, and no retry anywhere can
    // reach past it. Clearing it costs nothing on the happy path and lets the
    // next caller — the probe below among them — sign in again.
    signedIn = null;
    throw cause;
  });
  return signedIn;
}

/**
 * Throws the cached session away, so the next helper call signs in again.
 *
 * **There is exactly one spec that needs this, and it is the one that signs
 * out.** `seedSession` plants *this* session in the browser, so a sign-out
 * driven through the UI revokes the very session every other spec in the run
 * is about to reuse — and `supabase.auth.signOut()` defaults to `global`
 * scope, which revokes the account's refresh tokens outright. Nothing fails
 * immediately, because an access token keeps verifying until it expires;
 * what fails is whatever call happens to be the first one after `supabase-js`
 * decides to refresh, and it fails as an empty result rather than as an
 * error, in a spec that has nothing to do with signing out. That is almost
 * certainly why the sign-out case never existed.
 *
 * One extra sign-in per run is the whole cost, which is far from the rate
 * limit the single cache was introduced to stay under.
 */
export function forgetE2ESession(): void {
  signedIn = null;
}

/**
 * This worker's own account, signed in, for a helper that lives elsewhere.
 *
 * `e2e/sharing.ts` needs both halves: a client to call `grant_pet_access` with
 * — the pet's opener is the only account that may — and the opener's own
 * `user_id`, which is the one value the "nobody changes themselves" rule can
 * be tested against. It goes through the cache above rather than signing in
 * again, for the reason the cache exists: a second session per worker is a
 * second sign-in per worker, and the rate limit is what made this module stop
 * authenticating per test.
 */
export async function e2eOwner(): Promise<{
  client: SignedIn["client"];
  userId: string;
}> {
  const { client, session } = await signInE2EUser();
  return { client, userId: session.user.id };
}

export async function seedSession(page: Page): Promise<void> {
  const { session, url: supabaseUrl } = await signInE2EUser();

  const projectRef = new URL(supabaseUrl).hostname.split(".")[0];
  const storageKey = `sb-${projectRef}-auth-token`;

  await page.addInitScript(
    ([key, value]) => window.localStorage.setItem(key, value),
    [storageKey, JSON.stringify(session)] as const,
  );
}

/**
 * Deletes every pet this worker's account **opened**, so onboarding tests
 * start from a clean slate on every run instead of accumulating duplicate
 * rows.
 *
 * Uses the ordinary publishable key (never the privileged admin key).
 * `pet_owners` rows cascade from `pets` on delete, so no orphaned membership
 * rows are left behind. Storage does **not** cascade, so the pets' photo
 * objects are removed here first.
 *
 * **"Opened", not "can see", and that distinction arrives with
 * `0008_sharing_grants.sql`.** This used to delete every pet the account
 * could reach and call that "owned", which was the same set only because
 * nothing could create a membership on somebody else's pet. The sharing
 * functions are exactly the thing that can, and the delete policy on `pets`
 * still asks `is_pet_owner()` — row existence — until `0009` rewrites it. So
 * the day a spec grants this worker's account access to a guest's pet to
 * assert something about it, the unscoped version would delete that pet
 * between tests. It is the same hazard `E2E_GUEST_ACCOUNTS` was split out of
 * `E2E_ACCOUNTS` to avoid, reappearing from the other side, and it would
 * surface as a missing element in a spec with nothing to do with sharing.
 *
 * Scoped by reading this account's own `owner` memberships, which `0008`'s
 * widened read policy does not change: the filter names `user_id` explicitly
 * rather than relying on what the policy happens to hide.
 */
export async function resetE2EPets(): Promise<void> {
  // Defence in depth: this is an unconditional delete of every pet the
  // credentialed account opened. RLS scopes it to that account on top, so a
  // misconfigured `.env` pointing this worker's address at a real user would
  // silently destroy that user's real pet records.
  requireTestAccount("reset pets");

  const { client, session } = await signInE2EUser();

  const { data: memberships, error: membershipError } = await client
    .from("pet_owners")
    .select("pet_id")
    .eq("user_id", session.user.id)
    .eq("role", "owner");
  if (membershipError) {
    throw new Error(
      `Failed to list e2e pets to reset: ${membershipError.message}`,
    );
  }
  const petIds = (memberships ?? []).map((row) => row.pet_id as string);
  if (petIds.length === 0) return;

  // Storage first, because the paths are derived from the pet ids and those
  // are about to be gone. A photo the suite uploaded is data the suite
  // created, and deleting the row would leave the object behind as litter in
  // a bucket nothing else cleans. The folder is listed rather than read from
  // `photo_url`, so a half-finished upload is collected too.
  for (const petId of petIds) {
    const { data: files } = await client.storage.from("pet-photos").list(petId);
    const paths = (files ?? []).map((file) => `${petId}/${file.name}`);
    if (paths.length > 0) {
      const { error: storageError } = await client.storage
        .from("pet-photos")
        .remove(paths);
      // Not fatal: the rows are what the next test needs gone, and a storage
      // failure here must not fail a suite for an unrelated reason.
      if (storageError) {
        console.warn(`Could not remove e2e photos: ${storageError.message}`);
      }
    }
  }

  const { error } = await client.from("pets").delete().in("id", petIds);
  if (error) {
    throw new Error(`Failed to reset e2e pets: ${error.message}`);
  }
}

/**
 * Puts entries straight into `pet_events`, for a spec that needs a month of
 * them rather than a handful.
 *
 * Through the client rather than the UI: seeding thirty days of a realistic
 * pattern by driving the sheet would take minutes and prove nothing about the
 * sheet. Guarded by the same account check as everything else here, and the
 * rows cascade away with the pet on `resetE2EPets`. Returns the new rows' ids,
 * in the order given.
 */
export async function seedE2EEvents(
  petId: string,
  rows: {
    kind: "walk" | "meal" | "medication" | "incident";
    occurredAt: Date;
    durationMinutes?: number | null;
    note?: string | null;
    what?: string | null;
    /** The dose of a course this entry answers. Needs `0019`. */
    dose?: { medicineId: string; slot: number; day: string };
  }[],
): Promise<string[]> {
  requireTestAccount("seed events");

  const { client } = await signInE2EUser();
  const { data, error } = await client
    .from("pet_events")
    .insert(
      rows.map((row) => ({
        pet_id: petId,
        kind: row.kind,
        occurred_at: row.occurredAt.toISOString(),
        duration_minutes: row.durationMinutes ?? null,
        note: row.note ?? null,
        details: row.what ? { what: row.what } : {},
        // Absent rather than null, so every spec that seeds no dose still
        // runs on a database without `0019`.
        ...(row.dose
          ? {
              medicine_id: row.dose.medicineId,
              dose_slot: row.dose.slot,
              dose_day: row.dose.day,
            }
          : {}),
      })),
    )
    .select("id");
  if (error) throw new Error(`Failed to seed e2e events: ${error.message}`);
  // In insertion order, so a spec that needs one row's id can have it.
  return data.map((row) => row.id);
}

/** The local calendar day, as the `date` columns take it. */
export function localDayKey(at: Date = new Date()): string {
  return `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, "0")}-${String(at.getDate()).padStart(2, "0")}`;
}

/**
 * A meal plan starting today, through the RPC the profile uses.
 *
 * Loki's own by default: kibble and food, breakfast towards ten and dinner
 * towards ten at night. Pass `slots: []` for the plan that takes a plan away.
 */
export async function seedE2EMealPlan(
  petId: string,
  slots: { name: string; at: string }[] = [
    { name: "Desayuno", at: "10:00" },
    { name: "Cena", at: "22:00" },
  ],
): Promise<void> {
  requireTestAccount("seed a meal plan");

  const { client } = await signInE2EUser();
  const { error } = await client.rpc("save_meal_plan", {
    p_pet_id: petId,
    p_starts_on: localDayKey(),
    p_kind: "mixed",
    p_kibble_name: "SP salmón",
    p_kibble_grams: 140,
    p_fresh_name: "FfJ",
    p_fresh_grams: 400,
    p_slots: slots,
  });
  if (error) throw new Error(`Failed to seed a meal plan: ${error.message}`);
}

/** A weight line, for the specs that need a shape rather than one number. */
export async function seedE2EWeights(
  petId: string,
  rows: { measuredOn: string; grams: number; note?: string | null }[],
): Promise<void> {
  requireTestAccount("seed weights");

  const { client } = await signInE2EUser();
  const { error } = await client.from("pet_weights").insert(
    rows.map((row) => ({
      pet_id: petId,
      measured_on: row.measuredOn,
      grams: row.grams,
      note: row.note ?? null,
    })),
  );
  if (error) throw new Error(`Failed to seed e2e weights: ${error.message}`);
}

/** Treatments with their due dates already set, for the pending section. */
export async function seedE2ETreatments(
  petId: string,
  rows: {
    kind: "vaccine" | "deworming" | "antiparasitic";
    name?: string | null;
    administeredOn: string;
    nextDueOn?: string | null;
    note?: string | null;
  }[],
): Promise<void> {
  requireTestAccount("seed treatments");

  const { client } = await signInE2EUser();
  const { error } = await client.from("pet_treatments").insert(
    rows.map((row) => ({
      pet_id: petId,
      kind: row.kind,
      name: row.name ?? null,
      administered_on: row.administeredOn,
      next_due_on: row.nextDueOn ?? null,
      note: row.note ?? null,
    })),
  );
  if (error) throw new Error(`Failed to seed e2e treatments: ${error.message}`);
}

/** Illnesses written by the pet's opener. Returns their ids, in the order given. */
export async function seedE2EIllnesses(
  petId: string,
  rows: { startedOn: string; title: string; description?: string | null }[],
): Promise<string[]> {
  requireTestAccount("seed illnesses");

  const { client } = await signInE2EUser();
  const { data, error } = await client
    .from("pet_illnesses")
    .insert(
      rows.map((row) => ({
        pet_id: petId,
        started_on: row.startedOn,
        title: row.title,
        description: row.description ?? null,
      })),
    )
    .select("id");
  if (error) throw new Error(`Failed to seed e2e illnesses: ${error.message}`);
  return data.map((row) => row.id);
}

/**
 * The course of an illness, written by the pet's opener. A null in `times` is
 * the gap of a dose taken away. Returns their ids, in the order given.
 */
export async function seedE2EMedicines(
  petId: string,
  illnessId: string,
  rows: {
    name: string;
    amount?: string | null;
    times: (string | null)[];
    startsOn: string;
    endsOn?: string | null;
    /** These four need `0021`. */
    note?: string | null;
    totalDoses?: number | null;
    firstSlot?: number | null;
    lastSlot?: number | null;
  }[],
): Promise<string[]> {
  requireTestAccount("seed medicines");

  const { client } = await signInE2EUser();
  const { data, error } = await client
    .from("pet_illness_medicines")
    .insert(
      rows.map((row) => ({
        pet_id: petId,
        illness_id: illnessId,
        name: row.name,
        amount: row.amount ?? null,
        times: row.times,
        starts_on: row.startsOn,
        ends_on: row.endsOn ?? null,
        note: row.note ?? null,
        total_doses: row.totalDoses ?? null,
        first_slot: row.firstSlot ?? null,
        last_slot: row.lastSlot ?? null,
      })),
    )
    .select("id");
  if (error) throw new Error(`Failed to seed e2e medicines: ${error.message}`);
  return data.map((row) => row.id);
}

/**
 * Creates the pet the profile specs edit.
 *
 * Through the same RPC the app uses, so the row is shaped exactly as a
 * registration leaves it — a hand-written insert would drift from the real one
 * and hide the drift. Guarded by the same account check as `resetE2EPets`,
 * since it writes to whatever account the credentials name.
 */
export async function seedE2EPet(
  overrides: Record<string, unknown> = {},
): Promise<string> {
  requireTestAccount("seed a pet");

  const client = (await signInE2EUser()).client;

  // The RPC writes only what registration collects. An override outside that
  // set — the exercise goal, a photo path — is applied afterwards, exactly as
  // the profile screen would, rather than being passed to a function that
  // would silently drop it.
  const registration = new Set([
    "name",
    "sex",
    "breed_primary",
    "breed_secondary",
    "is_mixed",
    "birth_date",
    "birth_date_approximate",
    "spayed_neutered",
    "activity_level",
  ]);
  const atRegistration: Record<string, unknown> = {};
  const afterwards: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(overrides)) {
    (registration.has(key) ? atRegistration : afterwards)[key] = value;
  }

  const { data, error } = await client.rpc("create_pet_with_owner", {
    pet: {
      name: "Loki",
      sex: "male",
      breed_primary: "Husky Siberiano",
      breed_secondary: null,
      is_mixed: false,
      birth_date: "2025-09-14",
      birth_date_approximate: false,
      spayed_neutered: false,
      activity_level: "high",
      ...atRegistration,
    },
  });

  if (error) throw new Error(`Failed to seed an e2e pet: ${error.message}`);
  const id = (data as { id: string }).id;

  if (Object.keys(afterwards).length > 0) {
    const { error: updateError } = await client
      .from("pets")
      .update(afterwards)
      .eq("id", id);
    if (updateError) {
      throw new Error(`Failed to seed pet extras: ${updateError.message}`);
    }
  }

  return id;
}

/**
 * What a query says when the table is not there at all.
 *
 * `PGRST205` is what this project's Supabase answers — measured 2026-11-03
 * against a deliberately absent table: "Could not find the table
 * 'public.no_such_table_zzz' in the schema cache". `42P01` is Postgres's own
 * code for the same thing, and is kept because it is what arrives whenever the
 * error comes from the database rather than from PostgREST's schema cache.
 */
const MISSING_TABLE_CODES = new Set(["42P01", "PGRST205"]);

/** One retry, far enough apart to outlast a blip and short enough to not stall. */
const PROBE_RETRY_PAUSE_MS = 750;

function pause(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Whether `0006_events_weights_treatments.sql` has been applied.
 *
 * Probed rather than assumed, so the day-view specs skip with a message that
 * names the migration instead of failing for a reason that has nothing to do
 * with the app — and start running by themselves once it lands.
 *
 * **Only a table that is genuinely absent returns `false`.** This used to be
 * `return !error`, so *any* failure — a blip in the network, a rate limit on
 * the sign-in that precedes it — read as "the migration is missing" and
 * silently skipped every guarded test of that file in that worker. A green run
 * with forty tests skipped reads as a green run, and the skip message lied
 * about why. Measured 2026-11-03, with no change to the code between the two:
 * `e2e/home-return.spec.ts` gave 8 skipped / 7 passed — every one of its
 * guarded tests — and then, run again immediately, 15 passed / 0 skipped.
 *
 * So anything that is not an answer retries once and then throws, which fails
 * the file loudly instead of hiding it. `beforeAll` runs once per worker per
 * file, which is also why the old failure was so quiet: a probe that failed in
 * one worker took only that worker's share of one file with it.
 */
export async function eventsTableExists(): Promise<boolean> {
  let lastFailure = "no attempt completed";

  for (const attempt of [1, 2]) {
    try {
      const { client } = await signInE2EUser();
      const { error } = await client.from("pet_events").select("id").limit(1);
      if (!error) {
        return true;
      }
      if (MISSING_TABLE_CODES.has(error.code)) {
        return false;
      }
      lastFailure = `${error.code} ${error.message}`;
    } catch (cause) {
      lastFailure = cause instanceof Error ? cause.message : String(cause);
    }
    if (attempt === 1) {
      await pause(PROBE_RETRY_PAUSE_MS);
    }
  }

  throw new Error(
    "Could not tell whether pet_events exists, so this file's tests can be " +
      `neither run nor honestly skipped: ${lastFailure}. This is not the ` +
      "migration missing — an absent table answers with PGRST205 or 42P01.",
  );
}
