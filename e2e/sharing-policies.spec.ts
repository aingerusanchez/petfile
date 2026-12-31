import { expect, test } from "@playwright/test";

import {
  e2eOwner,
  eventsTableExists,
  resetE2EPets,
  localDayKey,
  seedE2EEvents,
  seedE2EIllnesses,
  seedE2EMealPlan,
  seedE2EMedicines,
  seedE2EPet,
  seedE2ETreatments,
  seedE2EWeights,
} from "./auth";
import {
  coldGuestClient,
  dosesReady,
  grantPetAccess,
  guestConfigured,
  guestSkipReason,
  illnessesReady,
  mealsReady,
  nameAccount,
  orphanedPhotosReady,
  type PetRole,
  photoCollectorsReady,
  revokePetAccess,
  sharingReady,
  signInGuest,
  walkAuthorNamesReady,
} from "./sharing";

/**
 * **The permissions matrix, from both sides, and no page is ever opened.**
 *
 * Playwright is the runner here and nothing else: it owns the per-worker
 * accounts and the `.env` loading, which is the whole reason these live under
 * `e2e/`. The tests themselves talk to the API with two clients. Driving this
 * through the interface would assert that a button is absent, which is a
 * different claim about a different layer — and the phase that builds those
 * screens is not this one.
 *
 * **A permission that is calculated wrong does not throw.** It shows somebody
 * something they should not see, so every rule here is asserted from both
 * ends: that the account who may, can, and that the account who may not,
 * **cannot** — and in the negative cases the load-bearing assertion is that
 * the *data did not change*, not that an error came back. An error is the
 * polite half; a row that stayed put is the half that matters.
 *
 * **Nothing here needs a clock time**, so the rule at the top of
 * `e2e/home-helpers.ts` — never type a fixed morning hour onto today — does
 * not bite. The one timestamp these tests write is an expiry, derived from a
 * "now" the test owns.
 *
 * **They skip rather than fail on a database without the sharing
 * migrations.** There is no local database — each migration is pasted into
 * the Supabase SQL editor by hand — and `0008` deliberately grants its two
 * functions to nobody until `0009` arrives, so "not runnable yet" is a state
 * this branch ships in rather than an accident. `sharingReady()` tells the
 * two apart and names which file is missing; see its comment for why it
 * throws on anything it does not recognise instead of skipping.
 */

/**
 * **A refusal is asserted by its SQLSTATE, not by "something went wrong".**
 *
 * The first draft of this file checked only that an error came back, and two
 * of its four tests then passed against a database where the functions did
 * not exist at all — `PGRST202` is an error like any other. A green test that
 * is green because the thing it tests is missing is worse than no test. The
 * two codes are Postgres's own, raised deliberately by
 * `0008_sharing_grants.sql`:
 *
 *   * `42501` — insufficient_privilege. You are not allowed to do this. It is
 *     also what the table itself answers when somebody tries the `UPDATE`
 *     that has no grant, which is why the two halves of the same hole assert
 *     the same code.
 *   * `22023` — invalid_parameter_value. The call is yours to make and the
 *     value is not one this function accepts.
 *   * `P0002` — no_data_found, raised by `revoke_pet_access` alone when there
 *     was no access to withdraw. **It is a 404, and so is `PGRST202`**, which
 *     is what the whole file gets while the migration is unapplied: reading
 *     the status instead of the code cannot tell "that account never had
 *     access" from "the function does not exist".
 */
const REFUSED = "42501";
const NOT_A_VALUE = "22023";
const NOTHING_THERE = "P0002";

test.describe("compartir la ficha — quién reparte", () => {
  // Two signed-in people or nothing. A checkout without guests skips here and
  // says which pair of variables is missing, rather than failing in a helper.
  test.skip(!guestConfigured(), guestSkipReason());

  /** The §9 case writes an entry, so it needs `0006`. */
  let ready = false;

  /** Whether both RPCs exist and are callable; `0008` plus `0009`. */
  let sharing = { ready: false, why: "probe did not run" };

  test.beforeAll(async () => {
    ready = await eventsTableExists();
    sharing = await sharingReady();
  });

  // **The skip lives here and not in five test bodies**, so a database
  // without the migrations does not pay for a `resetE2EPets` per test to
  // reach a line that skips. `beforeAll` has already run by this point.
  test.beforeEach(async () => {
    test.skip(!sharing.ready, sharing.why);
    await resetE2EPets();
  });

  test.afterAll(async () => {
    await resetE2EPets();
  });

  test("solo quien abrió la ficha reparte", async () => {
    // **The `0006` gate guards the §9 tail and not the whole test.** It used
    // to skip the file's only successful grant, which is the single
    // assertion pinning that `grant_pet_access` refuses *some* callers rather
    // than every caller — so a project without that migration asserted the
    // rules below vacuously. The matrix needs no `pet_events`; only the entry
    // that has to survive a revoke does.
    const owner = await e2eOwner();
    const guest = await signInGuest();
    const petId = await seedE2EPet({ name: "Loki" });

    // Before anything is handed out. An assertion that the guest *sees* the
    // pet later proves nothing unless it could not see it before.
    const before = await guest.client.from("pets").select("id").eq("id", petId);
    expect(before.error).toBeNull();
    expect(before.data).toEqual([]);

    // The pet's opener hands out a sitter's access.
    const granted = await grantPetAccess(owner.client, {
      petId,
      userId: guest.userId,
      role: "sitter",
    });
    expect(granted.error).toBeNull();

    // And now the guest sees the dog.
    const seen = await guest.client
      .from("pets")
      .select("id, name")
      .eq("id", petId);
    expect(seen.error).toBeNull();
    expect(seen.data).toHaveLength(1);

    // Knowing is not a privilege, handing out is (§3): everyone with access
    // sees who else has access, which is what the widened `pet_owners` read
    // policy is for and what the accesses list of phase 3 has to draw.
    const household = await guest.client
      .from("pet_owners")
      .select("user_id, role")
      .eq("pet_id", petId);
    expect(household.error).toBeNull();
    expect(household.data).toHaveLength(2);
    expect(
      (household.data ?? []).find((row) => row.user_id === owner.userId)?.role,
    ).toBe("owner");

    // **The hole, in one call.** A sitter who can call the granting function
    // on their own membership is a sitter who is a tutor whenever they feel
    // like it.
    const selfGrant = await grantPetAccess(guest.client, {
      petId,
      userId: guest.userId,
      role: "tutor",
    });
    expect(selfGrant.error?.code).toBe(REFUSED);

    // **The same hole through the table.** The function is only a boundary if
    // the table is not a second way in, so there is no `update` grant and no
    // `UPDATE` policy on `pet_owners` — and there never will be.
    const selfUpdate = await guest.client
      .from("pet_owners")
      .update({ role: "tutor" })
      .eq("pet_id", petId)
      .eq("user_id", guest.userId);
    expect(selfUpdate.error?.code).toBe(REFUSED);

    // Neither attempt moved anything. This is the assertion the two above are
    // only the polite version of.
    const afterAttempts = await owner.client
      .from("pet_owners")
      .select("role")
      .eq("pet_id", petId)
      .eq("user_id", guest.userId)
      .single();
    expect(afterAttempts.error).toBeNull();
    expect(afterAttempts.data?.role).toBe("sitter");

    // The guest writes something down while the access lasts.
    let entryId: string | undefined;
    if (ready) {
      const entry = await guest.client
        .from("pet_events")
        .insert({
          pet_id: petId,
          kind: "walk",
          occurred_at: new Date().toISOString(),
          duration_minutes: 20,
          note: "Vuelta a la manzana",
        })
        .select("id")
        .single();
      expect(entry.error).toBeNull();
      entryId = (entry.data as { id: string } | null)?.id;
      expect(entryId).toBeTruthy();
    }

    // The access is withdrawn.
    const revoked = await revokePetAccess(owner.client, {
      petId,
      userId: guest.userId,
    });
    expect(revoked.error).toBeNull();

    // And the dog is gone from the guest's world — the row, and the entry it
    // wrote, and the household it could read a moment ago.
    const afterRevoke = await guest.client
      .from("pets")
      .select("id")
      .eq("id", petId);
    expect(afterRevoke.error).toBeNull();
    expect(afterRevoke.data).toEqual([]);

    if (!ready) {
      test.info().annotations.push({
        type: "partial",
        description:
          "§9 not asserted: needs 0006_events_weights_treatments.sql.",
      });
      return;
    }

    const theirEntry = await guest.client
      .from("pet_events")
      .select("id")
      .eq("id", entryId ?? "");
    expect(theirEntry.error).toBeNull();
    expect(theirEntry.data).toEqual([]);

    // **§9: the entry stays.** It is what happened to the dog, not property
    // of whoever typed it, and it still says who typed it. This holds today
    // by accident — `created_by` references `auth.users`, not `pet_owners` —
    // so this assertion is what would notice the day a migration adds a
    // cascade from the membership.
    const survivor = await owner.client
      .from("pet_events")
      .select("id, note, created_by")
      .eq("id", entryId ?? "")
      .single();
    expect(survivor.error).toBeNull();
    expect(survivor.data?.note).toBe("Vuelta a la manzana");
    expect(survivor.data?.created_by).toBe(guest.userId);
  });

  test("nadie se cambia ni se retira a sí mismo", async () => {
    const owner = await e2eOwner();
    const guest = await signInGuest();
    const petId = await seedE2EPet({ name: "Loki" });

    // **A grant that works, first, and it is not scene-setting.** Both
    // assertions below pin `42501`, which is also what guard 2 raises when
    // the caller is not this pet's owner — so a build where
    // `grant_pet_access` refused *everybody* would pass this test unchanged.
    // One successful call to a third party is what makes the two refusals
    // mean "not you, for this reason" instead of "not anyone".
    const toSomebodyElse = await grantPetAccess(owner.client, {
      petId,
      userId: guest.userId,
      role: "relative",
    });
    expect(toSomebodyElse.error).toBeNull();

    // One rule covering two failures: a sitter raising their own level, and
    // the pet's opener withdrawing themselves and leaving the household with
    // nobody who can hand anything out. The second is the one a single
    // account can prove.
    const selfGrant = await grantPetAccess(owner.client, {
      petId,
      userId: owner.userId,
      role: "tutor",
    });
    expect(selfGrant.error?.code).toBe(REFUSED);

    const selfRevoke = await revokePetAccess(owner.client, {
      petId,
      userId: owner.userId,
    });
    expect(selfRevoke.error?.code).toBe(REFUSED);

    // Still the opener, and still there.
    const mine = await owner.client
      .from("pet_owners")
      .select("role, expires_at")
      .eq("pet_id", petId)
      .eq("user_id", owner.userId)
      .single();
    expect(mine.error).toBeNull();
    expect(mine.data?.role).toBe("owner");
    expect(mine.data?.expires_at).toBeNull();
  });

  test("no se retira un acceso que no existe", async () => {
    const owner = await e2eOwner();
    const guest = await signInGuest();
    const petId = await seedE2EPet({ name: "Loki" });

    // Nothing has been granted. A revoke that answered "fine" here would be
    // indistinguishable from one that worked, and the two things it could
    // mean — "they no longer have access" and "you are looking at the wrong
    // row" — are not the same answer. The code is asserted rather than the
    // status, because PostgREST turns both this and a missing function into
    // a 404.
    const nobody = await revokePetAccess(owner.client, {
      petId,
      userId: guest.userId,
    });
    expect(nobody.error?.code).toBe(NOTHING_THERE);

    // And an id that names no account at all is refused by the grant as an
    // argument, rather than by the foreign key as `23503`.
    const nonexistent = await grantPetAccess(owner.client, {
      petId,
      userId: "00000000-0000-4000-8000-000000000000",
      role: "sitter",
    });
    expect(nonexistent.error?.code).toBe(NOT_A_VALUE);
  });

  test("owner no se reparte", async () => {
    const owner = await e2eOwner();
    const guest = await signInGuest();
    const petId = await seedE2EPet({ name: "Loki" });

    // Handing this one over is transferring the dog, which is a non-objective
    // of the spec. Three values are grantable and this is not one of them.
    const handover = await grantPetAccess(owner.client, {
      petId,
      userId: guest.userId,
      role: "owner",
    });
    expect(handover.error?.code).toBe(NOT_A_VALUE);

    const rows = await owner.client
      .from("pet_owners")
      .select("user_id")
      .eq("pet_id", petId);
    expect(rows.error).toBeNull();
    expect(rows.data).toHaveLength(1);
  });

  test("una caducidad ya pasada no es un acceso", async () => {
    const owner = await e2eOwner();
    const guest = await signInGuest();
    const petId = await seedE2EPet({ name: "Loki" });

    // An end that has already been reached produces a row `pet_role` reads as
    // `relative` the instant it is written — an access that is dead on
    // arrival, granted without a word. The timestamps come from a "now" the
    // test owns rather than from a fixed clock.
    const past = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const stillborn = await grantPetAccess(owner.client, {
      petId,
      userId: guest.userId,
      role: "sitter",
      expiresAt: past,
    });
    expect(stillborn.error?.code).toBe(NOT_A_VALUE);

    const nothing = await owner.client
      .from("pet_owners")
      .select("user_id")
      .eq("pet_id", petId)
      .eq("user_id", guest.userId);
    expect(nothing.error).toBeNull();
    expect(nothing.data).toEqual([]);

    // A weekend sitter, which is the case the column exists for, is accepted
    // and stored — and extending it is the same call again.
    const future = new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString();
    const weekend = await grantPetAccess(owner.client, {
      petId,
      userId: guest.userId,
      role: "sitter",
      expiresAt: future,
    });
    expect(weekend.error).toBeNull();

    const stored = await owner.client
      .from("pet_owners")
      .select("role, expires_at")
      .eq("pet_id", petId)
      .eq("user_id", guest.userId)
      .single();
    expect(stored.error).toBeNull();
    expect(stored.data?.role).toBe("sitter");
    expect(new Date(stored.data?.expires_at as string).toISOString()).toBe(
      future,
    );
  });
});

// ---------------------------------------------------------------------------
// La matriz
// ---------------------------------------------------------------------------

/**
 * **§1 of the spec, one assertion per cell that changed, from both sides.**
 *
 * Until `0009_role_aware_policies.sql` the fifteen policies asked
 * `is_pet_owner()` — does a membership row exist — so every one of these
 * tests **fails** on a database without it: a relative could read the
 * treatments, so `expect(treatments.data).toEqual([])` does not hold, and a
 * sitter could delete the pet. That is why they are here, and why they skip
 * rather than fail while the migration is pending — a red suite about a
 * migration nobody has applied yet says nothing about the code.
 *
 * **A refused UPDATE or DELETE does not raise, and that shapes every negative
 * test below.** RLS filters the row out, the statement matches nothing, and
 * PostgREST answers success. So the load-bearing assertion is always the
 * read-back through the owner's client — the row that stayed exactly as it
 * was — and never the error. An INSERT is the one that is loud: a `with
 * check` violation is `42501`.
 */
const NEEDS_0006 =
  "the matrix is about pet_events, pet_weights and pet_treatments: needs " +
  "supabase/migrations/0006_events_weights_treatments.sql.";

/**
 * The seeded weight's day and the guest's, kept apart.
 *
 * `pet_weights` is unique on `(pet_id, measured_on)` — weighing him twice in
 * a day is a correction — and whether Postgres reaches the unique index or
 * the policy's `with check` first is not something to depend on. A guest
 * writing on the seeded day could answer `23505` where the test is looking
 * for `42501`, and the refusal would read as a pass for the wrong reason.
 */
const SEEDED_WEIGHT_DAY = "2026-10-01";
const GUEST_WEIGHT_DAY = "2026-10-02";

/**
 * A pet with one of everything on it, written by its opener, and a guest
 * holding one level over it.
 *
 * The seeded rows are the owner's so that "a sitter corrects only their own"
 * has something that is not theirs to fail against, and `vet_primary` is
 * filled because the whole shape of §1 rests on the pet's row being read
 * whole by everybody — a relative included.
 */
async function stageFor(role: PetRole, options: { expiresInMs?: number } = {}) {
  const owner = await e2eOwner();
  const guest = await signInGuest();
  const petId = await seedE2EPet({
    name: "Loki",
    vet_primary: { name: "Clínica Aiete", phone: "943000000" },
  });

  const [ownerEventId] = await seedE2EEvents(petId, [
    {
      kind: "walk",
      occurredAt: new Date(),
      durationMinutes: 30,
      note: "Lo apuntó quien abrió la ficha",
    },
  ]);
  await seedE2EWeights(petId, [
    { measuredOn: SEEDED_WEIGHT_DAY, grams: 12400 },
  ]);
  await seedE2ETreatments(petId, [
    {
      kind: "vaccine",
      name: "Polivalente",
      administeredOn: "2026-09-01",
      nextDueOn: "2027-09-01",
    },
  ]);

  // **The expiry is computed here and not by the caller**, which is a
  // timing fix rather than a tidying. A test that works out "twelve seconds
  // from now" and then performs eight network round-trips of staging has
  // spent an unknown part of its own margin before the first assertion; on a
  // slow link the access lapses while the pet is still being seeded and the
  // test fails on a count. Loud, never a false green, and avoidable by
  // starting the clock on the statement that writes the timestamp.
  const granted = await grantPetAccess(owner.client, {
    petId,
    userId: guest.userId,
    role,
    expiresAt:
      options.expiresInMs === undefined
        ? null
        : new Date(Date.now() + options.expiresInMs).toISOString(),
  });
  // Asserted rather than assumed: a grant that quietly failed produces
  // exactly what every negative test below is looking for.
  expect(granted.error).toBeNull();

  const weight = await owner.client
    .from("pet_weights")
    .select("id")
    .eq("pet_id", petId)
    .single();
  expect(weight.error).toBeNull();
  const treatment = await owner.client
    .from("pet_treatments")
    .select("id")
    .eq("pet_id", petId)
    .single();
  expect(treatment.error).toBeNull();

  return {
    owner,
    guest,
    petId,
    ownerEventId,
    ownerWeightId: weight.data?.id as string,
    ownerTreatmentId: treatment.data?.id as string,
  };
}

type Client = Awaited<ReturnType<typeof e2eOwner>>["client"];

function addEvent(client: Client, petId: string, note: string) {
  return client
    .from("pet_events")
    .insert({
      pet_id: petId,
      kind: "walk",
      occurred_at: new Date().toISOString(),
      duration_minutes: 20,
      note,
    })
    .select("id")
    .single();
}

function addWeight(client: Client, petId: string) {
  return client
    .from("pet_weights")
    .insert({ pet_id: petId, measured_on: GUEST_WEIGHT_DAY, grams: 12500 })
    .select("id")
    .single();
}

function addTreatment(client: Client, petId: string) {
  return client
    .from("pet_treatments")
    .insert({
      pet_id: petId,
      kind: "deworming",
      name: "Milbemax",
      administered_on: "2026-10-15",
      next_due_on: "2027-01-15",
    })
    .select("id")
    .single();
}

/** What the pet's opener still sees, which is the only honest witness. */
async function petName(client: Client, petId: string): Promise<string> {
  const row = await client
    .from("pets")
    .select("name")
    .eq("id", petId)
    .maybeSingle();
  expect(row.error).toBeNull();
  return (row.data?.name as string | undefined) ?? "";
}

async function eventNote(
  client: Client,
  eventId: string,
): Promise<string | null> {
  const row = await client
    .from("pet_events")
    .select("note")
    .eq("id", eventId)
    .maybeSingle();
  expect(row.error).toBeNull();
  return (row.data?.note as string | null | undefined) ?? null;
}

async function rowCount(
  client: Client,
  table: string,
  id: string,
): Promise<number> {
  const rows = await client.from(table).select("id").eq("id", id);
  expect(rows.error).toBeNull();
  return (rows.data ?? []).length;
}

// -------------------------------------------------------------------------
// La foto
// -------------------------------------------------------------------------

/**
 * **The photo is the nineteenth, twentieth, twenty-first and twenty-second
 * policy, and it is the one that nearly shipped open.**
 *
 * `0005` wrote its four Storage policies with the membership test inlined
 * rather than through `is_pet_owner`, so a migration that rewrites every
 * caller of that function misses them entirely — and a granted relative
 * would have been able to replace or delete the dog's picture. `0009`
 * rewrites them against `pet_role` along with the other fifteen; these two
 * tests are what would notice if a later file put one of them back.
 *
 * The witness for every write is `list()`, which reads the
 * `storage.objects` row, rather than a download — no part of this then
 * depends on a cache the test does not control. The two payloads differ in
 * length so the row's own `size` answers "did it change".
 */
const BUCKET = "pet-photos";
const photoPath = (petId: string) => `${petId}/avatar.jpg`;
const FIRST_PHOTO = new Uint8Array([255, 216, 255, 224, 1]);
const SECOND_PHOTO = new Uint8Array([255, 216, 255, 224, 2, 2, 2, 2]);

function putPhoto(client: Client, petId: string, bytes: Uint8Array) {
  return client.storage.from(BUCKET).upload(photoPath(petId), bytes, {
    contentType: "image/jpeg",
    upsert: true,
  });
}

/**
 * What somebody at this level sees if they ask for the photo **now**, rather
 * than asking again.
 *
 * **Every "can read" assertion about Storage in this file goes through
 * here**, and the one that did not cost a false pass and a false failure on
 * the same day. Supabase Storage sets `cache-control: max-age=3600` on an
 * upload, so the shared per-worker guest client is served an object it has
 * already fetched without the policy being consulted — which made a lapsed
 * relative appear to still have the photo (a real failure against correct
 * SQL) and would have made a lapsed sitter appear to still have it whether
 * the policy allowed it or not (a green test proving nothing). A client that
 * has never asked is also the more honest model of the thing being tested:
 * somebody whose access just ended, fetching now.
 *
 * `photoSize` needs no such care — `list()` reads `storage.objects` and is
 * not served from that cache. Measured; see `coldGuestClient`.
 */
async function coldDownload(petId: string) {
  const { client } = await coldGuestClient();
  return client.storage.from(BUCKET).download(photoPath(petId));
}

async function photoSize(
  client: Client,
  petId: string,
): Promise<number | null> {
  const { data, error } = await client.storage.from(BUCKET).list(petId);
  expect(error).toBeNull();
  const file = (data ?? []).find((entry) => entry.name === "avatar.jpg");
  const size = (file?.metadata as { size?: number } | undefined)?.size;
  return typeof size === "number" ? size : null;
}

/**
 * A pet and a guest holding one level, and nothing else.
 *
 * Deliberately not `stageFor`: the photo lives in Storage and owes nothing
 * to `0006`, so the tests built on this run on a project that has never
 * applied it.
 */
async function stagePhoto(role: PetRole) {
  const owner = await e2eOwner();
  const guest = await signInGuest();
  const petId = await seedE2EPet({ name: "Loki" });
  const granted = await grantPetAccess(owner.client, {
    petId,
    userId: guest.userId,
    role,
    expiresAt: null,
  });
  expect(granted.error).toBeNull();
  return { owner, guest, petId };
}

async function weightGrams(
  client: Client,
  weightId: string,
): Promise<number | null> {
  const row = await client
    .from("pet_weights")
    .select("grams")
    .eq("id", weightId)
    .maybeSingle();
  expect(row.error).toBeNull();
  return (row.data?.grams as number | null | undefined) ?? null;
}

async function treatmentField(
  client: Client,
  treatmentId: string,
  column: "name" | "next_due_on",
): Promise<string | null> {
  const row = await client
    .from("pet_treatments")
    .select(column)
    .eq("id", treatmentId)
    .maybeSingle();
  expect(row.error).toBeNull();
  const value = (row.data as Record<string, unknown> | null)?.[column];
  return typeof value === "string" ? value : null;
}

const treatmentName = (client: Client, id: string) =>
  treatmentField(client, id, "name");
const treatmentDue = (client: Client, id: string) =>
  treatmentField(client, id, "next_due_on");

// -------------------------------------------------------------------------
// La autoría
// -------------------------------------------------------------------------

/**
 * Who the database says wrote a row, read by the pet's opener.
 *
 * **Through the owner's client and never the writer's**, for the reason the
 * header of this file gives for every negative assertion: the claim is about
 * what was stored, and the only account guaranteed to see every row of these
 * three tables is the one that opened the ficha. It also means the same helper
 * works for a row the guest can no longer read.
 */
async function authorOf(
  client: Client,
  table: string,
  id: string,
): Promise<string | null> {
  const row = await client
    .from(table)
    .select("created_by")
    .eq("id", id)
    .maybeSingle();
  expect(row.error).toBeNull();
  return (row.data?.created_by as string | null | undefined) ?? null;
}

/**
 * A day for the authorship tests' own weight, kept off the other two.
 *
 * `pet_weights` is unique on `(pet_id, measured_on)`, and a collision here
 * would answer `23505` where the test is asserting a stored author — a
 * failure that reads as the trigger being wrong.
 */
const AUTHOR_WEIGHT_DAY = "2026-10-03";

/**
 * One row on each of the three tables, each one naming an author the caller
 * is not.
 *
 * All three, because `0010_authorship.sql` is three triggers and a file that
 * only tested `pet_events` would ship two of them unexercised — which is the
 * shape of every migration bug this phase has had so far.
 */
async function addDeclaringAuthor(
  client: Client,
  petId: string,
  declared: string | null,
) {
  const event = await client
    .from("pet_events")
    .insert({
      pet_id: petId,
      kind: "walk",
      occurred_at: new Date().toISOString(),
      duration_minutes: 20,
      note: "Firmada a mano",
      created_by: declared,
    })
    .select("id")
    .single();
  expect(event.error).toBeNull();

  const weight = await client
    .from("pet_weights")
    .insert({
      pet_id: petId,
      measured_on: AUTHOR_WEIGHT_DAY,
      grams: 12600,
      created_by: declared,
    })
    .select("id")
    .single();
  expect(weight.error).toBeNull();

  const treatment = await client
    .from("pet_treatments")
    .insert({
      pet_id: petId,
      kind: "deworming",
      name: "Milbemax",
      administered_on: "2026-10-15",
      next_due_on: "2027-01-15",
      created_by: declared,
    })
    .select("id")
    .single();
  expect(treatment.error).toBeNull();

  return {
    eventId: event.data?.id as string,
    weightId: weight.data?.id as string,
    treatmentId: treatment.data?.id as string,
  };
}

/**
 * How far ahead a lapsing access is granted, and how long the lapse is
 * waited for.
 *
 * **The clock is real on purpose.** `pet_role` discounts the expiry against
 * Postgres's `now()`, so the only way to prove the policy honours it — and
 * not the screen, which is the plan's second review focus — is to let a real
 * timestamp pass. Playwright's clock cannot reach it: it patches the
 * browser, and these tests never open a page.
 *
 * The margin is generous against clock skew between this machine and the
 * database, and `stageFor` starts it at the grant rather than at the top of
 * the test so the staging's round-trips do not eat it. Skew the other way is
 * refused at the grant with `22023`, which names itself; skew this way costs
 * polling time and not a failure.
 */
const LAPSE_IN_MS = 12_000;
const LAPSE_DEADLINE_MS = 60_000;

/**
 * Waits for an access to run out, watched through a read.
 *
 * **Through a read and never a write**, so the loop leaves nothing behind
 * and costs exactly as long as the access had left. What is watched differs
 * by role, because the fall differs: a sitter drops to relative and loses
 * `pet_treatments`, while a relative drops to nothing and loses the pet's
 * own row.
 */
async function lapses(what: string, gone: () => Promise<boolean>) {
  const deadline = Date.now() + LAPSE_DEADLINE_MS;
  for (;;) {
    if (await gone()) return;
    if (Date.now() > deadline) {
      throw new Error(
        `${what} was still readable ${LAPSE_DEADLINE_MS}ms after an access ` +
          `granted to expire in ${LAPSE_IN_MS}ms. Either public.pet_role is ` +
          "not discounting expires_at, or the policy being read is not " +
          "asking public.pet_role.",
      );
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
}

const REFUSED_INSERT = "42501";

test.describe("compartir la ficha — qué puede cada nivel", () => {
  test.skip(!guestConfigured(), guestSkipReason());

  /** Every test here writes to the three log tables, so all need `0006`. */
  let ready = false;

  /** Whether both RPCs exist and are callable; `0008` plus `0009`. */
  let sharing = { ready: false, why: "probe did not run" };

  /**
   * Whether the orphan branch is in force, as `orphanedPhotosReady()` reads
   * it — which probes **`0012`**, the file that now carries both the branch
   * and the function, not `0011`. It gates the three tests below that
   * exercise the branch; the fourth, the trap, is deliberately ungated.
   */
  let orphans = { ready: false, why: "probe did not run" };

  /**
   * Whether the branch has been **narrowed** to the former household, as
   * `0013_photo_collectors.sql` narrows it. Separate from `orphans` rather
   * than folded into it, because the two gate opposite claims: with `0012`
   * alone a stranger can list and collect an abandoned photo, and with
   * `0013` they cannot. A project at `0012` should skip the test that
   * asserts the narrowing, not fail it.
   */
  let collectors = { ready: false, why: "probe did not run" };

  test.beforeAll(async () => {
    ready = await eventsTableExists();
    sharing = await sharingReady();
    orphans = await orphanedPhotosReady();
    collectors = await photoCollectorsReady();
  });

  test.beforeEach(async () => {
    test.skip(!sharing.ready, sharing.why);
    await resetE2EPets();
  });

  test.afterAll(async () => {
    await resetE2EPets();
  });

  test("un familiar lee la ficha entera y no ve los tratamientos", async () => {
    test.skip(!ready, NEEDS_0006);
    const { guest, petId } = await stageFor("relative");

    // **The pet's row is read whole, vets included.** §1 hid them from a
    // relative in its first draft and could not: `vet_primary` is a column of
    // the row the relative needs for the name, the photo and the birthday,
    // and Postgres protects rows rather than columns. Everything else in the
    // matrix is shaped by that concession, so it is asserted rather than
    // assumed.
    const pet = await guest.client
      .from("pets")
      .select("id, name, vet_primary")
      .eq("id", petId);
    expect(pet.error).toBeNull();
    expect(pet.data).toHaveLength(1);
    expect(pet.data?.[0]?.vet_primary).not.toBeNull();

    // How he is doing: the walks with their notes, and the weight curve.
    const events = await guest.client
      .from("pet_events")
      .select("id, note")
      .eq("pet_id", petId);
    expect(events.error).toBeNull();
    expect(events.data).toHaveLength(1);

    const weights = await guest.client
      .from("pet_weights")
      .select("id")
      .eq("pet_id", petId);
    expect(weights.error).toBeNull();
    expect(weights.data).toHaveLength(1);

    // **The cell.** The only table hidden from a relative outright, and the
    // thing that pays for the pet's row being readable by everybody. Not an
    // error: RLS answers a SELECT with the rows it allows, which is none.
    const treatments = await guest.client
      .from("pet_treatments")
      .select("id, name")
      .eq("pet_id", petId);
    expect(treatments.error).toBeNull();
    expect(treatments.data).toEqual([]);
  });

  test("un familiar no escribe nada", async () => {
    test.skip(!ready, NEEDS_0006);
    const {
      owner,
      guest,
      petId,
      ownerEventId,
      ownerWeightId,
      ownerTreatmentId,
    } = await stageFor("relative");

    // The three inserts, which are the loud half of the matrix.
    expect(
      (await addEvent(guest.client, petId, "No debería")).error?.code,
    ).toBe(REFUSED_INSERT);
    expect((await addWeight(guest.client, petId)).error?.code).toBe(
      REFUSED_INSERT,
    );
    expect((await addTreatment(guest.client, petId)).error?.code).toBe(
      REFUSED_INSERT,
    );

    // And the quiet half: an UPDATE or a DELETE that RLS refuses matches no
    // rows and answers success, so the assertion is the row, not the error.
    await guest.client.from("pets").update({ name: "Odin" }).eq("id", petId);
    expect(await petName(owner.client, petId)).toBe("Loki");

    await guest.client
      .from("pet_events")
      .update({ note: "No debería" })
      .eq("id", ownerEventId);
    expect(await eventNote(owner.client, ownerEventId)).toBe(
      "Lo apuntó quien abrió la ficha",
    );

    await guest.client.from("pet_events").delete().eq("id", ownerEventId);
    expect(await rowCount(owner.client, "pet_events", ownerEventId)).toBe(1);

    await guest.client
      .from("pet_weights")
      .update({ grams: 99000 })
      .eq("id", ownerWeightId);
    expect(await weightGrams(owner.client, ownerWeightId)).toBe(12400);

    await guest.client.from("pet_weights").delete().eq("id", ownerWeightId);
    expect(await rowCount(owner.client, "pet_weights", ownerWeightId)).toBe(1);

    // The table they cannot even see. Not seeing it and not being able to
    // write it are two policies, and the second is not implied by the first:
    // an UPDATE is gated by its own `using`, which has to refuse on its own.
    await guest.client
      .from("pet_treatments")
      .update({ name: "No debería" })
      .eq("id", ownerTreatmentId);
    expect(await treatmentName(owner.client, ownerTreatmentId)).toBe(
      "Polivalente",
    );

    await guest.client
      .from("pet_treatments")
      .delete()
      .eq("id", ownerTreatmentId);
    expect(
      await rowCount(owner.client, "pet_treatments", ownerTreatmentId),
    ).toBe(1);

    // The one with no way back. A relative deleting the ficha would take
    // every event, weight, treatment and membership with it by cascade.
    await guest.client.from("pets").delete().eq("id", petId);
    expect(await rowCount(owner.client, "pets", petId)).toBe(1);
  });

  test("un cuidador apunta el diario y la salud solo la lee", async () => {
    test.skip(!ready, NEEDS_0006);
    const { owner, guest, petId, ownerWeightId, ownerTreatmentId } =
      await stageFor("sitter");

    // **The feature, in one assertion.** The weekend the dog stays with the
    // brother, what lands in the diary is the real time and the real
    // duration, typed by the person holding the lead.
    const written = await addEvent(guest.client, petId, "Vuelta larga");
    expect(written.error).toBeNull();

    // The other side of the hidden cell: a sitter *does* read the schedule,
    // because §1 gives them the medication plan so they can follow it.
    const treatments = await guest.client
      .from("pet_treatments")
      .select("id, name")
      .eq("pet_id", petId);
    expect(treatments.error).toBeNull();
    expect(treatments.data).toHaveLength(1);

    // Reads the weight, does not write it: §4's line is that a sitter
    // records facts and consults plans.
    const weights = await guest.client
      .from("pet_weights")
      .select("id")
      .eq("pet_id", petId);
    expect(weights.error).toBeNull();
    expect(weights.data).toHaveLength(1);

    expect((await addWeight(guest.client, petId)).error?.code).toBe(
      REFUSED_INSERT,
    );
    expect((await addTreatment(guest.client, petId)).error?.code).toBe(
      REFUSED_INSERT,
    );

    await guest.client
      .from("pet_weights")
      .update({ grams: 99000 })
      .eq("id", ownerWeightId);
    expect(await weightGrams(owner.client, ownerWeightId)).toBe(12400);

    await guest.client.from("pet_weights").delete().eq("id", ownerWeightId);
    expect(await rowCount(owner.client, "pet_weights", ownerWeightId)).toBe(1);

    // **Reading the schedule is not editing it**, which is the half of §4
    // easiest to lose: a sitter who can see the treatment row is one `using`
    // clause away from being able to move the next due date, and choosing
    // when the next dose falls is precisely what §4 says they never do.
    await guest.client
      .from("pet_treatments")
      .update({ next_due_on: "2030-01-01" })
      .eq("id", ownerTreatmentId);
    expect(await treatmentDue(owner.client, ownerTreatmentId)).toBe(
      "2027-09-01",
    );

    await guest.client
      .from("pet_treatments")
      .delete()
      .eq("id", ownerTreatmentId);
    expect(
      await rowCount(owner.client, "pet_treatments", ownerTreatmentId),
    ).toBe(1);

    // The ficha is all plan: the goal, the vets, the breed.
    await guest.client.from("pets").update({ name: "Odin" }).eq("id", petId);
    expect(await petName(owner.client, petId)).toBe("Loki");

    await guest.client.from("pets").delete().eq("id", petId);
    expect(await rowCount(owner.client, "pets", petId)).toBe(1);
  });

  test("un cuidador corrige lo suyo y no lo ajeno", async () => {
    test.skip(!ready, NEEDS_0006);
    const { owner, guest, petId, ownerEventId } = await stageFor("sitter");

    // §10: every entry is a correction waiting to happen, and a sitter's
    // mis-tap that needed a WhatsApp to the tutor would rebuild the problem
    // this whole feature exists to remove.
    const mine = await addEvent(guest.client, petId, "Peseo");
    expect(mine.error).toBeNull();
    const mineId = mine.data?.id as string;

    await guest.client
      .from("pet_events")
      .update({ note: "Paseo" })
      .eq("id", mineId);
    expect(await eventNote(owner.client, mineId)).toBe("Paseo");

    await guest.client.from("pet_events").delete().eq("id", mineId);
    expect(await rowCount(owner.client, "pet_events", mineId)).toBe(0);

    // **And not the tutor's.** The other half of the same cell, and the one
    // that is easiest to write backwards: `created_by = auth.uid()` reads as
    // a formality until something is there that is not theirs.
    await guest.client
      .from("pet_events")
      .update({ note: "Tampoco esto" })
      .eq("id", ownerEventId);
    expect(await eventNote(owner.client, ownerEventId)).toBe(
      "Lo apuntó quien abrió la ficha",
    );

    await guest.client.from("pet_events").delete().eq("id", ownerEventId);
    expect(await rowCount(owner.client, "pet_events", ownerEventId)).toBe(1);
  });

  /**
   * **§8, which is the one rule in this phase that is not a policy.**
   *
   * `created_by` has had a default since `0006` and nothing else, so until
   * `0010_authorship.sql` an insert may name any author and an update may
   * rewrite one. The three tests below are written so that each of them fails
   * against a database without those triggers rather than passing vacuously —
   * which is the trap the matrix above walked into twice: an `update` that
   * does not name `created_by` leaves it alone whether a trigger exists or
   * not, so every one of these states the column **in the statement it is
   * asserting about**.
   */
  test("el autor es quien escribe, lo declare quien lo declare", async () => {
    test.skip(!ready, NEEDS_0006);
    const { owner, guest, petId } = await stageFor("sitter");

    // **The case the feature creates.** The weekend sitter writes the diary
    // and signs the entry with the tutor's name — and it is not refused, it
    // is rewritten: the column stops being something a request can set,
    // rather than something a request is checked against. (Which is also why
    // the error is asserted null: a `with check` would have answered 42501
    // here and broken §10 on the update side to do it.)
    const signed = await guest.client
      .from("pet_events")
      .insert({
        pet_id: petId,
        kind: "walk",
        occurred_at: new Date().toISOString(),
        duration_minutes: 35,
        note: "Firmada con el nombre del tutor",
        created_by: owner.userId,
      })
      .select("id")
      .single();
    expect(signed.error).toBeNull();
    expect(
      await authorOf(owner.client, "pet_events", signed.data?.id as string),
    ).toBe(guest.userId);

    // And from the other side, on all three tables: the account that opened
    // the ficha writing entries in the sitter's name.
    const declared = await addDeclaringAuthor(
      owner.client,
      petId,
      guest.userId,
    );
    expect(await authorOf(owner.client, "pet_events", declared.eventId)).toBe(
      owner.userId,
    );
    expect(await authorOf(owner.client, "pet_weights", declared.weightId)).toBe(
      owner.userId,
    );
    expect(
      await authorOf(owner.client, "pet_treatments", declared.treatmentId),
    ).toBe(owner.userId);

    // **Declaring nobody is also declaring.** An explicit null overrides the
    // column default, so "no author" was a writable value too — and an entry
    // with no author is one no sitter can ever edit, which is a quiet way to
    // make a row unfixable.
    const anonymous = await owner.client
      .from("pet_events")
      .insert({
        pet_id: petId,
        kind: "meal",
        occurred_at: new Date().toISOString(),
        note: "Sin firmar",
        created_by: null,
      })
      .select("id")
      .single();
    expect(anonymous.error).toBeNull();
    expect(
      await authorOf(owner.client, "pet_events", anonymous.data?.id as string),
    ).toBe(owner.userId);
  });

  test("un tutor corrige la entrada de un cuidador y la autoría no se mueve", async () => {
    test.skip(!ready, NEEDS_0006);
    const { owner, guest, petId, ownerWeightId, ownerTreatmentId } =
      await stageFor("sitter");

    const theirs = await addEvent(guest.client, petId, "Peseo");
    expect(theirs.error).toBeNull();
    const theirsId = theirs.data?.id as string;
    expect(await authorOf(owner.client, "pet_events", theirsId)).toBe(
      guest.userId,
    );

    // **Both halves of the same statement, which is the whole claim.** §10
    // lets the tutor fix the typo; §8 does not let the fix take the sitter's
    // name off the entry. The correction lands *and* the author stays.
    const corrected = await owner.client
      .from("pet_events")
      .update({ note: "Paseo", created_by: owner.userId })
      .eq("id", theirsId);
    expect(corrected.error).toBeNull();
    expect(await eventNote(owner.client, theirsId)).toBe("Paseo");
    expect(await authorOf(owner.client, "pet_events", theirsId)).toBe(
      guest.userId,
    );

    // The update branch of the other two triggers. A sitter never writes a
    // weight or a treatment, so the rows here are the opener's own and the
    // claim is the same one: an update cannot move the name, not even onto
    // somebody who really does have access to the pet.
    const reweighed = await owner.client
      .from("pet_weights")
      .update({ grams: 12700, created_by: guest.userId })
      .eq("id", ownerWeightId);
    expect(reweighed.error).toBeNull();
    expect(await weightGrams(owner.client, ownerWeightId)).toBe(12700);
    expect(await authorOf(owner.client, "pet_weights", ownerWeightId)).toBe(
      owner.userId,
    );

    const rescheduled = await owner.client
      .from("pet_treatments")
      .update({ next_due_on: "2027-10-01", created_by: guest.userId })
      .eq("id", ownerTreatmentId);
    expect(rescheduled.error).toBeNull();
    expect(await treatmentDue(owner.client, ownerTreatmentId)).toBe(
      "2027-10-01",
    );
    expect(
      await authorOf(owner.client, "pet_treatments", ownerTreatmentId),
    ).toBe(owner.userId);
  });

  test("un cuidador corrige lo suyo y la entrada sigue siendo suya", async () => {
    test.skip(!ready, NEEDS_0006);
    const { owner, guest, petId, ownerEventId } = await stageFor("sitter");

    const mine = await addEvent(guest.client, petId, "Peseo");
    expect(mine.error).toBeNull();
    const mineId = mine.data?.id as string;

    // §10 as the app performs it — the sheet sends the note and nothing else
    // — which the trigger must not have broken.
    await guest.client
      .from("pet_events")
      .update({ note: "Paseo" })
      .eq("id", mineId);
    expect(await eventNote(owner.client, mineId)).toBe("Paseo");
    expect(await authorOf(owner.client, "pet_events", mineId)).toBe(
      guest.userId,
    );

    // **And the correction that also tries to hand the authorship away**,
    // which is the half that fails without the triggers. Before them
    // `0009`'s `with check` refused the whole statement with 42501 and the
    // note stayed "Paseo"; now the author is pinned back to its old value
    // before the policy looks, so the correction lands and the name does not
    // move. Both are asserted, because the author alone would be green
    // either way.
    const away = await guest.client
      .from("pet_events")
      .update({ note: "Paseo largo", created_by: owner.userId })
      .eq("id", mineId);
    expect(away.error).toBeNull();
    expect(await eventNote(owner.client, mineId)).toBe("Paseo largo");
    expect(await authorOf(owner.client, "pet_events", mineId)).toBe(
      guest.userId,
    );

    // Which is what keeps §10 reachable a second time: an entry whose author
    // had moved is an entry its writer can no longer edit, and the sitter
    // would have done it to themselves.
    await guest.client
      .from("pet_events")
      .update({ note: "Paseo muy largo" })
      .eq("id", mineId);
    expect(await eventNote(owner.client, mineId)).toBe("Paseo muy largo");

    // **Not the trigger's doing, and said here so nobody reads it as such.**
    // A sitter claiming the tutor's entry is refused by `0009`'s `using`,
    // upstream of every trigger: the row is filtered out of the statement
    // and nothing fires. This assertion is therefore green with or without
    // `0010`, and it is here because it is the escalation the other two
    // tests would otherwise leave unsaid.
    await guest.client
      .from("pet_events")
      .update({ created_by: guest.userId, note: "Mía ahora" })
      .eq("id", ownerEventId);
    expect(await eventNote(owner.client, ownerEventId)).toBe(
      "Lo apuntó quien abrió la ficha",
    );
    expect(await authorOf(owner.client, "pet_events", ownerEventId)).toBe(
      owner.userId,
    );
  });

  /**
   * `0020` lets the author become null when that account is gone, and this is
   * the other half: while it exists, nobody empties it by hand. Without the
   * migration's `not exists` these go red.
   *
   * **The half it does not cover is the one it was written for.** Closing an
   * account takes `service_role`, which this suite does not hold; the
   * migration's header says where that was measured.
   */
  test("nadie deja sin autor una entrada cuyo autor existe", async () => {
    test.skip(!ready, NEEDS_0006);
    const { owner, guest, petId, ownerWeightId, ownerTreatmentId } =
      await stageFor("tutor");
    const theirs = await addEvent(guest.client, petId, "Paseo");
    expect(theirs.error).toBeNull();

    // The author's own entry and somebody else's, from both sides.
    for (const [client, table, id, author] of [
      [owner.client, "pet_events", theirs.data?.id as string, guest.userId],
      [guest.client, "pet_events", theirs.data?.id as string, guest.userId],
      [guest.client, "pet_weights", ownerWeightId, owner.userId],
      [guest.client, "pet_treatments", ownerTreatmentId, owner.userId],
    ] as const) {
      // `select` proves the update reached the row: one the policy filters
      // out would also leave the author alone. And no error: it is ignored,
      // not refused.
      const emptied = await client
        .from(table)
        .update({ created_by: null })
        .eq("id", id)
        .select("id");
      expect(emptied.error).toBeNull();
      expect(emptied.data).toHaveLength(1);
      expect(await authorOf(owner.client, table, id)).toBe(author);
    }
  });

  test("un tutor lo hace todo menos borrar la ficha", async () => {
    test.skip(!ready, NEEDS_0006);
    const {
      owner,
      guest,
      petId,
      ownerEventId,
      ownerWeightId,
      ownerTreatmentId,
    } = await stageFor("tutor");

    // The positive row of the matrix, which is what keeps the negatives
    // above from meaning "nobody can do anything".
    await guest.client.from("pets").update({ name: "Odin" }).eq("id", petId);
    expect(await petName(owner.client, petId)).toBe("Odin");

    expect((await addEvent(guest.client, petId, "Paseo")).error).toBeNull();
    expect((await addWeight(guest.client, petId)).error).toBeNull();
    expect((await addTreatment(guest.client, petId)).error).toBeNull();

    // A tutor corrects anybody's entry, which is where they differ from a
    // sitter rather than from a relative.
    await guest.client
      .from("pet_events")
      .update({ note: "Corregido por el otro tutor" })
      .eq("id", ownerEventId);
    expect(await eventNote(owner.client, ownerEventId)).toBe(
      "Corregido por el otro tutor",
    );

    // And deletes it, which a sitter cannot: §10's "only their own" is a
    // sitter's rule, not everybody's.
    await guest.client.from("pet_events").delete().eq("id", ownerEventId);
    expect(await rowCount(owner.client, "pet_events", ownerEventId)).toBe(0);

    await guest.client
      .from("pet_weights")
      .update({ grams: 12900 })
      .eq("id", ownerWeightId);
    expect(await weightGrams(owner.client, ownerWeightId)).toBe(12900);

    await guest.client
      .from("pet_treatments")
      .update({ next_due_on: "2027-10-01" })
      .eq("id", ownerTreatmentId);
    expect(await treatmentDue(owner.client, ownerTreatmentId)).toBe(
      "2027-10-01",
    );

    await guest.client
      .from("pet_treatments")
      .delete()
      .eq("id", ownerTreatmentId);
    expect(
      await rowCount(owner.client, "pet_treatments", ownerTreatmentId),
    ).toBe(0);

    // **The one cell a tutor does not have.** §1 gives deleting the ficha to
    // the account that opened it, for the same reason it gives them the
    // handing out of access: it cascades and there is no way back.
    //
    // **And the refusal is asked for the way the app now asks for it.** A
    // bare `delete()` answers 204 with `error: null`, which `lib/pets.ts`
    // read as "deleted" until v0.30.1 — the screen said «Borrada» and had
    // already taken the dog's photo out of the bucket, exercising the one
    // permission a tutor keeps before the one they lost. With a
    // representation requested, the empty array is the refusal, and that is
    // the fact the fix rests on.
    const refused = await guest.client
      .from("pets")
      .delete()
      .eq("id", petId)
      .select("id");
    expect(refused.error).toBeNull();
    expect(refused.data).toEqual([]);
    expect(await rowCount(owner.client, "pets", petId)).toBe(1);
  });

  test("una caducidad apaga el acceso sin que nadie mire la pantalla", async () => {
    test.skip(!ready, NEEDS_0006);
    test.setTimeout(90_000);

    const { owner, guest, petId } = await stageFor("sitter", {
      expiresInMs: LAPSE_IN_MS,
    });

    const readsTreatments = async (): Promise<number> => {
      const rows = await guest.client
        .from("pet_treatments")
        .select("id")
        .eq("pet_id", petId);
      expect(rows.error).toBeNull();
      return (rows.data ?? []).length;
    };

    // While it lasts, a sitter in every respect.
    expect(await readsTreatments()).toBe(1);

    // The lapse is observed through the one table the fall takes away.
    await lapses(
      "pet_treatments, to a sitter",
      async () => (await readsTreatments()) === 0,
    );

    // **§7: it falls to relative rather than disappearing.** That is the
    // tutor's brother — while he is minding the dog he writes, the rest of
    // the year he watches the walks.
    const pet = await guest.client.from("pets").select("id").eq("id", petId);
    expect(pet.error).toBeNull();
    expect(pet.data).toHaveLength(1);

    const events = await guest.client
      .from("pet_events")
      .select("id")
      .eq("pet_id", petId);
    expect(events.error).toBeNull();
    expect(events.data).toHaveLength(1);

    // And the writing is over.
    expect((await addEvent(guest.client, petId, "Ya no")).error?.code).toBe(
      REFUSED_INSERT,
    );

    // **The fall is calculated, not stored.** The row still says `sitter`
    // and still carries the timestamp; nothing rewrote it, and nothing has
    // to, which is why there is one place for this rule to be wrong instead
    // of two.
    const stored = await owner.client
      .from("pet_owners")
      .select("role, expires_at")
      .eq("pet_id", petId)
      .eq("user_id", guest.userId)
      .single();
    expect(stored.error).toBeNull();
    expect(stored.data?.role).toBe("sitter");
    expect(stored.data?.expires_at).not.toBeNull();
  });

  test("a un familiar caducado se le cierra todo, que es el suelo de la §7", async () => {
    test.skip(!ready, NEEDS_0006);
    test.setTimeout(90_000);

    const { owner, guest, petId } = await stageFor("relative", {
      expiresInMs: LAPSE_IN_MS,
    });
    expect((await putPhoto(owner.client, petId, FIRST_PHOTO)).error).toBeNull();

    // **This is the only path that makes `pet_role` return null for somebody
    // who is genuinely a member**, and that null is what all nineteen
    // predicates are trusted to deny on. §7 states the rule as a fall and
    // then a floor: an access that lapses drops to relative, and a relative
    // has nowhere left to drop to, so theirs ends. The sitter spec covers
    // the fall; this covers the floor, and nothing else in the suite reaches
    // it — a revoke deletes the row instead, which is a different shape.
    const reads = async (table: string, column = "pet_id") => {
      const rows = await guest.client
        .from(table)
        .select("id")
        .eq(column, petId);
      expect(rows.error).toBeNull();
      return (rows.data ?? []).length;
    };

    expect(await reads("pets", "id")).toBe(1);
    expect(await reads("pet_events")).toBe(1);
    expect(await reads("pet_weights")).toBe(1);

    expect((await coldDownload(petId)).error).toBeNull();

    await lapses(
      "the pet's own row",
      async () => (await reads("pets", "id")) === 0,
    );

    // Everything, and the word is literal: the dog's row, the diary, the
    // weight, the treatments they could never see anyway, and the photo.
    expect(await reads("pet_events")).toBe(0);
    expect(await reads("pet_weights")).toBe(0);
    expect(await reads("pet_treatments")).toBe(0);
    expect(await photoSize(guest.client, petId)).toBeNull();

    // **The Storage null path, which nothing else exercises.** The policy
    // resolves the folder through `pet_owners` and then asks the level; with
    // the access lapsed to nothing the membership row is invisible to this
    // account, the `exists` is false, and the object is gone from their
    // world rather than erroring.
    //
    // **Cold, because this exact line failed against correct SQL.** The same
    // client downloaded the object twenty seconds earlier and Storage's
    // `max-age=3600` handed it back a second time with no request reaching
    // the policy. See `coldDownload`.
    expect((await coldDownload(petId)).error).not.toBeNull();

    expect((await addEvent(guest.client, petId, "Ya no")).error?.code).toBe(
      REFUSED_INSERT,
    );

    // And nothing was deleted to achieve any of it. The row is still a
    // relative's with a timestamp on it, the pet is still the opener's, and
    // the photo is still in the bucket.
    const stored = await owner.client
      .from("pet_owners")
      .select("role, expires_at")
      .eq("pet_id", petId)
      .eq("user_id", guest.userId)
      .single();
    expect(stored.error).toBeNull();
    expect(stored.data?.role).toBe("relative");
    expect(stored.data?.expires_at).not.toBeNull();
    expect(await rowCount(owner.client, "pets", petId)).toBe(1);
    expect(await photoSize(owner.client, petId)).toBe(FIRST_PHOTO.byteLength);
  });

  test("un cuidador caducado sigue viendo la foto y sigue sin cambiarla", async () => {
    test.skip(!ready, NEEDS_0006);
    test.setTimeout(90_000);

    const { owner, guest, petId } = await stageFor("sitter", {
      expiresInMs: LAPSE_IN_MS,
    });
    expect((await putPhoto(owner.client, petId, FIRST_PHOTO)).error).toBeNull();

    // **The two-layer interaction, which until now had nothing behind it.**
    // The Storage policies resolve the folder through a subquery on
    // `pet_owners`, which carries RLS of its own, and then ask `pet_role`
    // the level — so there are two places an expiry could be read and they
    // must agree. A sitter who lapses becomes a relative: the membership row
    // stays visible, because `pet_role` is `relative` rather than null, and
    // the level is what refuses the write. Read through, write shut, by two
    // mechanisms that have to say the same thing.
    const readsTreatments = async () => {
      const rows = await guest.client
        .from("pet_treatments")
        .select("id")
        .eq("pet_id", petId);
      expect(rows.error).toBeNull();
      return (rows.data ?? []).length;
    };
    expect(await readsTreatments()).toBe(1);

    await lapses(
      "pet_treatments, to a sitter",
      async () => (await readsTreatments()) === 0,
    );

    // **Cold, or this test proves nothing at all.** Its whole claim is that
    // a lapsed sitter *keeps* the read — and a cached object satisfies that
    // claim whether the policy allows it or not, so a warm client would make
    // it green against a build that had shut the photo entirely.
    const seen = await coldDownload(petId);
    expect(seen.error).toBeNull();
    expect((await seen.data?.arrayBuffer())?.byteLength).toBe(
      FIRST_PHOTO.byteLength,
    );

    await putPhoto(guest.client, petId, SECOND_PHOTO);
    await guest.client.storage.from(BUCKET).remove([photoPath(petId)]);
    expect(await photoSize(owner.client, petId)).toBe(FIRST_PHOTO.byteLength);
  });

  test("un familiar y un cuidador ven la foto y no la tocan", async () => {
    const { owner, guest, petId } = await stagePhoto("relative");

    // Putting the first one is a tutor's too, not only replacing it: an
    // empty folder is not an invitation.
    //
    // **The one refusal in this file that pins nothing, and it is Storage's
    // doing rather than a lapse.** Everywhere else a refused INSERT is
    // asserted by its SQLSTATE, because an error is not an interface and a
    // message is. Storage answers over HTTP and hands back its own envelope
    // — a name, a message and a status — with the `42501` the policy raised
    // nowhere in it, so there is no code to pin that would still mean
    // "refused by RLS" rather than "refused". The load-bearing assertion is
    // therefore the line below it: the folder stayed empty.
    const firstAttempt = await putPhoto(guest.client, petId, FIRST_PHOTO);
    expect(firstAttempt.error).not.toBeNull();
    expect(await photoSize(owner.client, petId)).toBeNull();

    expect((await putPhoto(owner.client, petId, FIRST_PHOTO)).error).toBeNull();
    expect(await photoSize(owner.client, petId)).toBe(FIRST_PHOTO.byteLength);

    // **Reading is inherited by everyone with access.** §1 gives a relative
    // the photo in so many words, and the bucket is private, so this is a
    // real authenticated fetch and not a signed link lying around — and from
    // a client that has never fetched it, so the fetch is the policy's
    // answer rather than a cache's.
    const seen = await coldDownload(petId);
    expect(seen.error).toBeNull();
    expect((await seen.data?.arrayBuffer())?.byteLength).toBe(
      FIRST_PHOTO.byteLength,
    );

    // And neither replacing nor removing it. The assertion is the object
    // that stayed, not the answer: Storage refuses a hidden row by matching
    // nothing, so the shape of what comes back is not the claim.
    await putPhoto(guest.client, petId, SECOND_PHOTO);
    expect(await photoSize(owner.client, petId)).toBe(FIRST_PHOTO.byteLength);

    await guest.client.storage.from(BUCKET).remove([photoPath(petId)]);
    expect(await photoSize(owner.client, petId)).toBe(FIRST_PHOTO.byteLength);

    // The same guest raised to sitter — §7 makes changing a level the same
    // call as granting one — reads it and still cannot touch it. A sitter
    // writes the diary; the ficha and its picture are the tutors'.
    const raised = await grantPetAccess(owner.client, {
      petId,
      userId: guest.userId,
      role: "sitter",
    });
    expect(raised.error).toBeNull();

    expect((await coldDownload(petId)).error).toBeNull();

    await putPhoto(guest.client, petId, SECOND_PHOTO);
    await guest.client.storage.from(BUCKET).remove([photoPath(petId)]);
    expect(await photoSize(owner.client, petId)).toBe(FIRST_PHOTO.byteLength);
  });

  test("un tutor pone, reemplaza y quita la foto", async () => {
    const { owner, guest, petId } = await stagePhoto("tutor");

    // The positive row, which is what keeps the refusals above from meaning
    // "Storage is shut". Three policies in three calls: insert, update,
    // delete — the first upload, the upsert over it, and the removal.
    expect((await putPhoto(guest.client, petId, FIRST_PHOTO)).error).toBeNull();
    expect(await photoSize(owner.client, petId)).toBe(FIRST_PHOTO.byteLength);

    expect(
      (await putPhoto(guest.client, petId, SECOND_PHOTO)).error,
    ).toBeNull();
    expect(await photoSize(owner.client, petId)).toBe(SECOND_PHOTO.byteLength);

    const removed = await guest.client.storage
      .from(BUCKET)
      .remove([photoPath(petId)]);
    expect(removed.error).toBeNull();
    expect(await photoSize(owner.client, petId)).toBeNull();
  });

  /**
   * **The four tests the orphan branch leaves behind**: that it works, what
   * it costs, the trap inside it, and that `0012_private_orphan_check.sql`
   * took the function answering it off the API.
   *
   * **The witness here is `remove()`'s own `data`, not `photoSize`**, and the
   * reason given here used to be wrong. It said `photoSize` cannot see the
   * removal because it reads through `list()`, and once the ficha is deleted
   * the membership has cascaded and the SELECT policy answers empty whether
   * the object is there or not. That consults `0009`'s membership branch and
   * forgets that the same commit adds the orphan branch to SELECT too: a
   * deleted pet's folder lists `avatar.jpg` to anybody signed in, which is
   * what «un extraño lista y descarga la foto de una ficha borrada» below
   * asserts, so `photoSize` would witness it fine. The real argument for
   * `remove()`'s `data` is that it is the *direct* witness — the array of
   * what the call itself deleted — and it is the same shape `deletePet`
   * leans on for `pets`: RLS does not raise when it refuses, it filters the
   * row out and hands back an empty list with `error: null`. **Measured
   * against a database without `0011`**, which is the only run in which that
   * shape can be confirmed from the refusing side: `error` null, `data` `[]`.
   *
   * **This test is the only thing that found the defect in `0011`'s first
   * version**, and it is worth knowing why nothing else could. That version
   * put the orphan branch on the DELETE policy alone, the migration's own
   * `do $$` block confirmed the catalog said so, and the removal still came
   * back empty — because the Storage API has to *find* an object before it
   * can delete it, so SELECT was the binding constraint. That is a fact about
   * a service, not about the schema, and no query against `pg_policies` can
   * state it. Hence a test that drives the real Storage API.
   *
   * The first and the third are gated on `0012`, which is the migration that
   * now carries both the branch and the function. The second deliberately is
   * not — a stranger must fail to delete a live dog's photo before `0011`,
   * after it and after `0012` — so leaving it ungated is what makes it a
   * guard rather than a feature test.
   */
  test("borrada la ficha, su foto se puede sacar del bucket", async () => {
    test.skip(!orphans.ready, orphans.why);

    const { owner, petId } = await stagePhoto("tutor");
    expect((await putPhoto(owner.client, petId, FIRST_PHOTO)).error).toBeNull();
    expect(await photoSize(owner.client, petId)).toBe(FIRST_PHOTO.byteLength);

    const deleted = await owner.client
      .from("pets")
      .delete()
      .eq("id", petId)
      .select("id");
    expect(deleted.error).toBeNull();
    expect(deleted.data ?? []).toHaveLength(1);

    // Past here `pet_owners` has cascaded, so `0009`'s membership branch
    // denies everybody and this call is the orphan branch or nothing. Before
    // `0011` it came back empty, and the file stayed in a private bucket that
    // nothing could read, sign or remove.
    const removed = await owner.client.storage
      .from(BUCKET)
      .remove([photoPath(petId)]);
    expect(removed.error).toBeNull();
    expect(removed.data ?? []).toHaveLength(1);
  });

  /**
   * **What the orphan branch costs, said out loud by a test rather than only
   * by a comment.** This exists to make an admitted widening visible, not to
   * approve of it: `0011` buys a collectable orphan by letting any signed-in
   * account read an object whose first path segment is no pet's id, and
   * until this test nothing in the suite named that half. A property only a
   * migration header mentions is a property that goes quiet.
   *
   * **The control is half the test.** Without the live-pet assertions a
   * green run would be indistinguishable from a bucket that simply had
   * nothing in it, and the thing worth knowing is the *difference* the row's
   * deletion makes — the same guest, the same path, before and after.
   *
   * The id does not bound it, which is the part the header used to get
   * wrong. `list("")` hands over the deleted pet's id as a folder name, so a
   * stranger does not need to have held it: the bucket enumerates every
   * orphan there is. And the long window is precisely the failure case — an
   * uncollected orphan is what `0011` exists to make recoverable, so the
   * state in which this exposure lasts is the state the branch is for.
   *
   * **That narrowing landed, and this is the test it inverted.**
   * `0013_photo_collectors.sql` put the `before delete` trigger on `pets`,
   * so the branch now asks «was I in this household before the ficha was
   * deleted» rather than «does this ficha exist» — a question about the
   * caller, which is the shape `0012` had just spent a whole file
   * establishing. The second half flipped exactly as predicted and **the
   * control did not move a line**, which is the part worth noticing: the
   * live-pet case was never the problem and no migration since has touched
   * it.
   *
   * The test keeps its two halves rather than being deleted, because the
   * exposure it was written for is now a regression it can catch. A future
   * file that widens the branch back — or a trigger that stops firing, which
   * is silent — turns the second `strangerSees()` green again, and nothing
   * else in the suite is looking.
   */
  test("un extraño no ve la foto de una ficha borrada, y la casa sí", async () => {
    test.skip(!collectors.ready, collectors.why);

    const owner = await e2eOwner();
    const guest = await signInGuest();
    const petId = await seedE2EPet({ name: "Loki" });
    expect((await putPhoto(owner.client, petId, FIRST_PHOTO)).error).toBeNull();

    const strangerSees = async () => {
      // `list("")` takes no `search`, on purpose: filtering by the id would
      // assume the stranger already has it, which is the bound this test
      // exists to disprove. The explicit `limit` is only against the
      // default page of 100 — the id has to be *in* what comes back.
      const root = await guest.client.storage
        .from(BUCKET)
        .list("", { limit: 1000 });
      expect(root.error).toBeNull();
      const folder = (root.data ?? []).some((entry) => entry.name === petId);

      const inside = await guest.client.storage.from(BUCKET).list(petId);
      expect(inside.error).toBeNull();
      const file = (inside.data ?? []).some(
        (entry) => entry.name === "avatar.jpg",
      );

      return { folder, file };
    };

    // The control. The ficha is alive, so both branches of the SELECT policy
    // are false for an account holding no level — `0009`'s is false because
    // there is no membership row, and `0011`'s because a `pets` row with
    // this id exists. The bucket does not admit the pet is there at all.
    expect(await strangerSees()).toEqual({ folder: false, file: false });

    const deleted = await owner.client
      .from("pets")
      .delete()
      .eq("id", petId)
      .select("id");
    expect(deleted.error).toBeNull();
    expect(deleted.data ?? []).toHaveLength(1);

    // And the half that used to read `{ folder: true, file: true }`. The
    // object is there — the next block collects it — so this is the policy
    // answering, not an empty bucket.
    expect(await strangerSees()).toEqual({ folder: false, file: false });

    // The two routes that name the path directly rather than being handed
    // it. Both were open before `0013` and both are asked, because `SELECT`
    // on `storage.objects` is one permission covering finding and fetching:
    // if the listing ever reopens, these reopen with it.
    const downloaded = await guest.client.storage
      .from(BUCKET)
      .download(photoPath(petId));
    expect(downloaded.data).toBeNull();

    const signed = await guest.client.storage
      .from(BUCKET)
      .createSignedUrl(photoPath(petId), 60);
    expect(signed.data?.signedUrl).toBeFalsy();

    // **And the half that makes the narrowing a narrowing rather than a
    // wall.** The account that opened the ficha was in the household a
    // statement ago, so the trigger wrote its claim and the same orphan the
    // stranger cannot see is still collectable by the people it belonged to.
    // Without this assertion the test above would pass just as well against
    // a branch that had been removed outright, which would strand every
    // photo and is the failure `0011` exists to prevent.
    //
    // `resetE2EPets` collects fichas, not objects, and the row this one hung
    // off is already gone — so the orphan this test manufactures is cleaned
    // up here or not at all.
    const collected = await owner.client.storage
      .from(BUCKET)
      .remove([photoPath(petId)]);
    expect(collected.error).toBeNull();
    expect(collected.data ?? []).toHaveLength(1);
  });

  test("un extraño no puede quitar la foto de una ficha viva", async () => {
    const owner = await e2eOwner();
    const guest = await signInGuest();
    const petId = await seedE2EPet({ name: "Loki" });
    expect((await putPhoto(owner.client, petId, FIRST_PHOTO)).error).toBeNull();

    // **This is the test for the trap in `0011`'s header**, and nothing else
    // in this file covers it: every other guest here holds a level, and this
    // one holds none. Written the way it reads — a bare `not exists (select 1
    // from public.pets …)` inside the policy — the subquery would meet
    // `pets`'s own RLS, this account would see no row for a ficha that very
    // much exists, and «I cannot see it» would become «it is not there». The
    // orphan branch would turn true and the removal below would succeed
    // against a live dog's photo. The `security definer` function is what
    // makes these two assertions hold.
    const removed = await guest.client.storage
      .from(BUCKET)
      .remove([photoPath(petId)]);
    expect(removed.error).toBeNull();
    expect(removed.data ?? []).toHaveLength(0);
    expect(await photoSize(owner.client, petId)).toBe(FIRST_PHOTO.byteLength);
  });

  test("la función que decide no está publicada en la API", async () => {
    test.skip(!orphans.ready, orphans.why);

    const guest = await signInGuest();
    const petId = await seedE2EPet({ name: "Loki" });

    // **This is the only check that covers `0012` at all**, and the migration
    // says so: everything its `do $$` block can see is the catalog agreeing
    // with the file, and what closes the oracle is the project's Exposed
    // schemas setting, which lives in the dashboard and appears in no catalog.
    //
    // The two halves are asked separately because they fail separately. A
    // function left in `public` is published to every signed-in account, and
    // this guest holds no level on this ficha — so before `0012` the call
    // below answered `false` and that `false` is «that ficha exists», handed
    // to somebody with no relationship to it. And a `private` added to the
    // exposed schemas would publish the moved function just as thoroughly
    // while leaving the first half passing, which is why the second call
    // names the schema rather than trusting the default.
    const viaPublic = await guest.client.rpc("pet_photo_is_orphaned", {
      object_name: photoPath(petId),
    });
    expect(viaPublic.data).toBeNull();
    expect(viaPublic.error?.code).toBe("PGRST202");

    const viaPrivate = await guest.client
      .schema("private")
      .rpc("pet_photo_is_orphaned", { object_name: photoPath(petId) });
    expect(viaPrivate.data).toBeNull();
    expect(
      viaPrivate.error,
      "PostgREST served the private schema, so moving the function out of " +
        "public closed nothing. Dashboard → API Settings → Exposed schemas " +
        "must not list `private`.",
    ).not.toBeNull();
  });
});

/**
 * **Quién pasea: el nombre sale de la base de datos, y solo el de pila.**
 *
 * `walk_author_names` (`0015`) es lo único que convierte un `created_by` en un
 * nombre. Estas pruebas dicen lo que puede y no puede contestar, sin abrir
 * ninguna página: que la fila del diario lo enseñe es `home-author.spec.ts`.
 */
test.describe("quién pasea — los nombres", () => {
  test.skip(!guestConfigured(), guestSkipReason());

  let names = { ready: false, why: "" };
  let sharing = { ready: false, why: "" };
  /** El nombre que tenía cada cuenta al empezar, para devolvérselo. */
  const restore: (() => Promise<unknown>)[] = [];

  test.beforeAll(async () => {
    sharing = await sharingReady();
    names = await walkAuthorNamesReady();
  });

  test.beforeEach(async () => {
    test.skip(!sharing.ready, sharing.why);
    test.skip(!names.ready, names.why);
    await resetE2EPets();
  });

  test.afterEach(async () => {
    while (restore.length) await restore.pop()?.();
  });

  test.afterAll(async () => {
    await resetE2EPets();
  });

  /** Nombra la cuenta y deja apuntado cómo dejarla como estaba. */
  async function named(
    who: Awaited<ReturnType<typeof signInGuest>>,
    name: string | null,
  ) {
    const before = await nameAccount(who.client, who.userId, name);
    restore.push(() => nameAccount(who.client, who.userId, before));
  }

  test("un extraño no saca nombres de una ficha ajena", async () => {
    const owner = await e2eOwner();
    const guest = await signInGuest();
    await named(owner, "Mikel Prueba");
    const petId = await seedE2EPet({ name: "Loki" });
    await seedE2EEvents(petId, [
      { kind: "walk", occurredAt: new Date(), durationMinutes: 30 },
    ]);

    // Sin acceso, la misma respuesta que una ficha sin paseos: ni error ni
    // filas, así que tampoco dice si la ficha existe.
    const { data, error } = await guest.client.rpc("walk_author_names", {
      p_pet_id: petId,
    });
    expect(error).toBeNull();
    expect(data).toEqual([]);
  });

  test("devuelve el nombre de pila del autor de un paseo y de nadie más", async () => {
    const owner = await e2eOwner();
    const guest = await signInGuest();
    await named(owner, "Mikel Prueba");
    await named(guest, "Ane Prueba");
    const petId = await seedE2EPet({ name: "Loki" });
    expect(
      (
        await grantPetAccess(owner.client, {
          petId,
          userId: guest.userId,
          role: "tutor",
        })
      ).error,
    ).toBeNull();

    // El invitado da un paseo y una comida; el dueño, solo una comida. Solo
    // un paseo nombra a alguien.
    const at = new Date().toISOString();
    const written = await guest.client.from("pet_events").insert([
      { pet_id: petId, kind: "walk", occurred_at: at, duration_minutes: 20 },
      { pet_id: petId, kind: "meal", occurred_at: at },
    ]);
    expect(written.error).toBeNull();
    await seedE2EEvents(petId, [{ kind: "meal", occurredAt: new Date() }]);

    const { data, error } = await owner.client.rpc("walk_author_names", {
      p_pet_id: petId,
    });
    expect(error).toBeNull();
    expect(data).toEqual([{ user_id: guest.userId, name: "Ane" }]);
  });

  test("un nombre en blanco no es un nombre", async () => {
    const owner = await e2eOwner();
    // Una cuenta de contraseña no trae nombre de Google, así que en blanco
    // no queda nada a lo que caer.
    await named(owner, "   ");
    const petId = await seedE2EPet({ name: "Loki" });
    await seedE2EEvents(petId, [
      { kind: "walk", occurredAt: new Date(), durationMinutes: 30 },
    ]);

    const { data, error } = await owner.client.rpc("walk_author_names", {
      p_pet_id: petId,
    });
    expect(error).toBeNull();
    expect(data).toEqual([]);
  });
});

/**
 * Las comidas (`0016`): quién lee la pauta, quién la cambia y quién marca.
 *
 * La matriz es la del diario y no una nueva: la pauta es un plan, como los
 * tratamientos, y la marca es un hecho, como una entrada. Así que un cuidador
 * marca y no toca la pauta, un familiar lee las dos cosas y no escribe
 * ninguna, y a un extraño no le llega nada.
 */
test.describe("las comidas — quién lee y quién marca", () => {
  test.skip(!guestConfigured(), guestSkipReason());

  let sharing = { ready: false, why: "" };
  let meals = { ready: false, why: "" };

  test.beforeAll(async () => {
    sharing = await sharingReady();
    meals = await mealsReady();
  });

  test.beforeEach(async () => {
    test.skip(!sharing.ready, sharing.why);
    test.skip(!meals.ready, meals.why);
    await resetE2EPets();
  });

  test.afterAll(async () => {
    await resetE2EPets();
  });

  const UNIQUE = "23505";
  const CHECK = "23514";
  const today = localDayKey();

  /** Una ficha con pauta, el desayuno marcado por quien la abrió, y un invitado. */
  async function stage(role: PetRole | null) {
    const owner = await e2eOwner();
    const guest = await signInGuest();
    const petId = await seedE2EPet({ name: "Loki" });
    await seedE2EMealPlan(petId);
    const marked = await mark(owner.client, petId, 1);
    expect(marked.error).toBeNull();
    if (role) {
      const granted = await grantPetAccess(owner.client, {
        petId,
        userId: guest.userId,
        role,
        expiresAt: null,
      });
      expect(granted.error).toBeNull();
    }
    return { owner, guest, petId, ownerMarkId: marked.data?.id as string };
  }

  function mark(
    client: Client,
    petId: string,
    slot: number,
    extra: { status?: string; note?: string | null } = {},
  ) {
    return client
      .from("pet_meal_marks")
      .insert({
        pet_id: petId,
        day: today,
        slot,
        status: extra.status ?? "eaten",
        slot_name: slot === 1 ? "Desayuno" : "Cena",
        ration: "200 g FfJ + 70 g SP salmón",
        note: extra.note ?? null,
      })
      .select("id, created_by")
      .single();
  }

  function savePlan(client: Client, petId: string, startsOn: string) {
    return client.rpc("save_meal_plan", {
      p_pet_id: petId,
      p_starts_on: startsOn,
      p_kind: "kibble",
      p_kibble_name: "Otro pienso",
      p_kibble_grams: 300,
      p_fresh_name: null,
      p_fresh_grams: null,
      p_slots: [{ name: "Comida", at: "13:00" }],
    });
  }

  async function markStatus(client: Client, id: string) {
    const { data, error } = await client
      .from("pet_meal_marks")
      .select("status")
      .eq("id", id);
    if (error) throw new Error(error.message);
    return data[0]?.status ?? null;
  }

  async function kibbleGrams(client: Client, petId: string) {
    const { data, error } = await client
      .from("pet_meal_plans")
      .select("kibble_grams")
      .eq("pet_id", petId);
    if (error) throw new Error(error.message);
    return data.map((row) => row.kibble_grams);
  }

  test("un extraño no lee la pauta ni las marcas, y no marca", async () => {
    const { guest, petId } = await stage(null);

    for (const table of [
      "pet_meal_plans",
      "pet_meal_plan_slots",
      "pet_meal_marks",
    ] as const) {
      const { data, error } = await guest.client.from(table).select("*");
      expect(error).toBeNull();
      expect(data).toEqual([]);
    }

    expect((await mark(guest.client, petId, 2)).error?.code).toBe(REFUSED);
    expect((await savePlan(guest.client, petId, today)).error?.code).toBe(
      REFUSED,
    );
  });

  test("un familiar lee la pauta y las marcas y no escribe ninguna", async () => {
    const { owner, guest, petId, ownerMarkId } = await stage("relative");

    const plans = await guest.client
      .from("pet_meal_plans")
      .select("id, pet_meal_plan_slots(name)")
      .eq("pet_id", petId);
    expect(plans.error).toBeNull();
    expect(plans.data).toHaveLength(1);
    expect(plans.data?.[0].pet_meal_plan_slots).toHaveLength(2);
    expect(await markStatus(guest.client, ownerMarkId)).toBe("eaten");

    expect((await mark(guest.client, petId, 2)).error?.code).toBe(REFUSED);
    expect((await savePlan(guest.client, petId, today)).error?.code).toBe(
      REFUSED,
    );

    // Las dos escrituras calladas: sin fila que tocar no hay error, así que
    // lo que se mira es que la fila sigue como estaba.
    await guest.client
      .from("pet_meal_marks")
      .update({ status: "partial" })
      .eq("id", ownerMarkId);
    await guest.client.from("pet_meal_marks").delete().eq("id", ownerMarkId);
    expect(await markStatus(owner.client, ownerMarkId)).toBe("eaten");
  });

  test("un cuidador marca, corrige lo suyo y no toca ni lo ajeno ni la pauta", async () => {
    const { owner, guest, petId, ownerMarkId } = await stage("sitter");

    // Lo que hace falta el fin de semana que el perro está en otra casa.
    const mine = await mark(guest.client, petId, 2);
    expect(mine.error).toBeNull();
    // El autor es quien escribe, lo declare quien lo declare (`0010`).
    expect(mine.data?.created_by).toBe(guest.userId);
    const mineId = mine.data?.id as string;

    await guest.client
      .from("pet_meal_marks")
      .update({ status: "partial" })
      .eq("id", mineId);
    expect(await markStatus(owner.client, mineId)).toBe("partial");

    await guest.client
      .from("pet_meal_marks")
      .update({ status: "partial" })
      .eq("id", ownerMarkId);
    await guest.client.from("pet_meal_marks").delete().eq("id", ownerMarkId);
    expect(await markStatus(owner.client, ownerMarkId)).toBe("eaten");

    // Quien abrió la ficha sí corrige la del cuidador.
    await owner.client
      .from("pet_meal_marks")
      .update({ status: "eaten" })
      .eq("id", mineId);
    expect(await markStatus(owner.client, mineId)).toBe("eaten");

    // Y la pauta es un plan: se consulta, no se decide.
    expect((await savePlan(guest.client, petId, today)).error?.code).toBe(
      REFUSED,
    );
    expect(await kibbleGrams(owner.client, petId)).toEqual([140]);
  });

  // `0020`, on the two tables `0016` added. See «nadie deja sin autor una
  // entrada cuyo autor existe».
  test("nadie deja sin autor una dieta ni una toma", async () => {
    const { owner, guest, petId } = await stage("tutor");

    for (const table of ["pet_meal_plans", "pet_meal_marks"] as const) {
      const emptied = await guest.client
        .from(table)
        .update({ created_by: null })
        .eq("pet_id", petId)
        .select("created_by");
      expect(emptied.error).toBeNull();
      expect(emptied.data).toEqual([{ created_by: owner.userId }]);
    }
  });

  test("un tutor cambia la pauta, y sigue siendo una sola", async () => {
    const { owner, guest, petId } = await stage("tutor");

    expect((await savePlan(guest.client, petId, today)).error).toBeNull();
    // Guardar dos veces el mismo día corrige la pauta de ese día.
    expect(await kibbleGrams(owner.client, petId)).toEqual([300]);
    const slots = await owner.client
      .from("pet_meal_plan_slots")
      .select("name, pet_meal_plans!inner(pet_id)")
      .eq("pet_meal_plans.pet_id", petId);
    expect(slots.error).toBeNull();
    expect(slots.data?.map((slot) => slot.name)).toEqual(["Comida"]);
  });

  // `0017`. Until it, the rule «una dieta empieza hoy» lived in
  // `save_meal_plan` alone and the table took whatever date it was handed.
  // **Only the two refusals that can be staged are here:** a plan older than
  // the window cannot be created to try editing or deleting it — which is the
  // point — so those two policies, and the three on the slots, are asserted
  // by the migration's own block and not from outside.
  test("ni quien abrió la ficha fecha una dieta en el pasado, saltándose la función", async () => {
    const { owner, petId } = await stage(null);
    const monthAgo = localDayKey(new Date(Date.now() - 30 * 24 * 3600 * 1000));

    const backdated = await owner.client.from("pet_meal_plans").insert({
      pet_id: petId,
      starts_on: monthAgo,
      kind: "kibble",
      kibble_grams: 300,
    });
    expect(backdated.error?.code).toBe(REFUSED);

    // Ni llevándose al pasado la de hoy.
    const moved = await owner.client
      .from("pet_meal_plans")
      .update({ starts_on: monthAgo })
      .eq("pet_id", petId);
    expect(moved.error?.code).toBe(REFUSED);

    // El control: la de hoy sí se corrige en la tabla, así que lo rechazado
    // arriba es la fecha y no la escritura.
    const corrected = await owner.client
      .from("pet_meal_plans")
      .update({ kibble_grams: 150 })
      .eq("pet_id", petId);
    expect(corrected.error).toBeNull();

    const plans = await owner.client
      .from("pet_meal_plans")
      .select("starts_on, kibble_grams")
      .eq("pet_id", petId);
    expect(plans.error).toBeNull();
    expect(plans.data).toEqual([{ starts_on: today, kibble_grams: 150 }]);
  });

  test("una toma se marca una vez, y «no ha comido» dice por qué", async () => {
    const { owner, petId } = await stage(null);

    // El desayuno ya está marcado: el segundo se rechaza, no lo pisa.
    expect(
      (await mark(owner.client, petId, 1, { status: "partial" })).error?.code,
    ).toBe(UNIQUE);

    expect(
      (await mark(owner.client, petId, 2, { status: "skipped" })).error?.code,
    ).toBe(CHECK);
    expect(
      (await mark(owner.client, petId, 2, { status: "skipped", note: "   " }))
        .error?.code,
    ).toBe(CHECK);
    expect(
      (
        await mark(owner.client, petId, 2, {
          status: "skipped",
          note: "Ha vomitado",
        })
      ).error,
    ).toBeNull();
  });

  test("una pauta empieza hoy: ni se reescribe el pasado ni se agenda", async () => {
    const { owner, petId } = await stage(null);

    const shifted = (days: number) => {
      const at = new Date();
      at.setDate(at.getDate() + days);
      return localDayKey(at);
    };

    // Los dos días que la función rechaza por sí misma, antes de la RLS: una
    // pauta con fecha de hace un mes cambiaría lo que «tocaba» en días que ya
    // se leyeron.
    for (const day of [shifted(-30), shifted(30)]) {
      expect((await savePlan(owner.client, petId, day)).error?.code).toBe(
        NOT_A_VALUE,
      );
    }
    expect(await kibbleGrams(owner.client, petId)).toEqual([140]);
  });
});

/**
 * Las enfermedades (`0018`): quién las lee y quién las escribe.
 *
 * La matriz es la de los tratamientos: un cuidador lee la pauta porque es
 * quien da la medicación y no la decide, y un familiar no sabe ni que existe.
 */
test.describe("las enfermedades — quién lee y quién escribe", () => {
  test.skip(!guestConfigured(), guestSkipReason());

  let sharing = { ready: false, why: "" };
  let illnesses = { ready: false, why: "" };

  test.beforeAll(async () => {
    sharing = await sharingReady();
    illnesses = await illnessesReady();
  });

  test.beforeEach(async () => {
    test.skip(!sharing.ready, sharing.why);
    test.skip(!illnesses.ready, illnesses.why);
    await resetE2EPets();
  });

  test.afterAll(async () => {
    await resetE2EPets();
  });

  const CHECK = "23514";
  const TITLE = "Vómitos y diarrea";
  const today = localDayKey();

  /** Una ficha con una enfermedad de quien la abrió, y un invitado. */
  async function stage(role: PetRole | null) {
    const owner = await e2eOwner();
    const guest = await signInGuest();
    const petId = await seedE2EPet({ name: "Loki" });
    const [illnessId] = await seedE2EIllnesses(petId, [
      { startedOn: "2026-10-14", title: TITLE, description: "## Pauta" },
    ]);
    if (role) {
      const granted = await grantPetAccess(owner.client, {
        petId,
        userId: guest.userId,
        role,
        expiresAt: null,
      });
      expect(granted.error).toBeNull();
    }
    return { owner, guest, petId, illnessId };
  }

  function add(
    client: Client,
    petId: string,
    extra: {
      started_on?: string;
      title?: string;
      description?: string;
      created_by?: string;
    } = {},
  ) {
    return client
      .from("pet_illnesses")
      .insert({ pet_id: petId, started_on: today, title: "Otitis", ...extra })
      .select("id, created_by")
      .single();
  }

  /** Lo que lee quien abrió la ficha, que es el único testigo que vale. */
  async function illness(client: Client, id: string) {
    const { data, error } = await client
      .from("pet_illnesses")
      .select("title, started_on, created_by")
      .eq("id", id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data;
  }

  /** Ni crea, ni corrige, ni borra. */
  async function expectNoWrites({
    owner,
    guest,
    petId,
    illnessId,
  }: Awaited<ReturnType<typeof stage>>) {
    expect((await add(guest.client, petId)).error?.code).toBe(REFUSED);

    // Las dos escrituras calladas: sin fila que tocar no hay error, así que
    // lo que se mira es que la fila sigue como estaba.
    await guest.client
      .from("pet_illnesses")
      .update({ title: "Otra cosa" })
      .eq("id", illnessId);
    await guest.client.from("pet_illnesses").delete().eq("id", illnessId);
    expect((await illness(owner.client, illnessId))?.title).toBe(TITLE);
  }

  test("un extraño y un familiar no ven la enfermedad ni la escriben", async () => {
    for (const role of [null, "relative"] as const) {
      const staged = await stage(role);

      const { data, error } = await staged.guest.client
        .from("pet_illnesses")
        .select("*")
        .eq("pet_id", staged.petId);
      expect(error).toBeNull();
      expect(data).toEqual([]);

      await expectNoWrites(staged);
    }
  });

  test("un cuidador la lee y no la escribe", async () => {
    const staged = await stage("sitter");

    const { data, error } = await staged.guest.client
      .from("pet_illnesses")
      .select("title, description")
      .eq("pet_id", staged.petId);
    expect(error).toBeNull();
    expect(data).toEqual([{ title: TITLE, description: "## Pauta" }]);

    await expectNoWrites(staged);
  });

  test("un tutor la crea, la corrige y la borra", async () => {
    const { owner, guest, petId, illnessId } = await stage("tutor");

    // El autor es quien escribe, lo declare quien lo declare (`0010`).
    const mine = await add(guest.client, petId, { created_by: owner.userId });
    expect(mine.error).toBeNull();
    expect(mine.data?.created_by).toBe(guest.userId);

    // Y corrige la de quien abrió la ficha sin quedarse con la firma.
    const corrected = await guest.client
      .from("pet_illnesses")
      .update({ title: "Giardias", created_by: guest.userId })
      .eq("id", illnessId);
    expect(corrected.error).toBeNull();
    expect(await illness(owner.client, illnessId)).toEqual({
      title: "Giardias",
      started_on: "2026-10-14",
      created_by: owner.userId,
    });

    const removed = await guest.client
      .from("pet_illnesses")
      .delete()
      .eq("id", illnessId);
    expect(removed.error).toBeNull();
    expect(await illness(owner.client, illnessId)).toBeNull();
  });

  test("nadie fecha una enfermedad en el futuro", async () => {
    const { owner, guest, petId, illnessId } = await stage("tutor");
    // Tres días y no dos: el huso de la casa puede ir un día por detrás del
    // servidor, y la política ya deja uno de margen.
    const at = new Date();
    at.setDate(at.getDate() + 3);
    const ahead = localDayKey(at);

    for (const { client } of [owner, guest]) {
      expect(
        (await add(client, petId, { started_on: ahead })).error?.code,
      ).toBe(REFUSED);
      const moved = await client
        .from("pet_illnesses")
        .update({ started_on: ahead })
        .eq("id", illnessId);
      expect(moved.error?.code).toBe(REFUSED);

      // El control: con la fecha de hoy entra, así que lo rechazado arriba es
      // la fecha y no la escritura.
      expect((await add(client, petId)).error).toBeNull();
    }
    expect((await illness(owner.client, illnessId))?.started_on).toBe(
      "2026-10-14",
    );
  });

  test("un título en blanco o una descripción de 2001 caracteres no entran", async () => {
    const { owner, petId } = await stage(null);

    expect((await add(owner.client, petId, { title: "   " })).error?.code).toBe(
      CHECK,
    );
    expect(
      (await add(owner.client, petId, { description: "a".repeat(2001) })).error
        ?.code,
    ).toBe(CHECK);
    expect(
      (await add(owner.client, petId, { description: "a".repeat(2000) })).error,
    ).toBeNull();
  });
});

/**
 * Las tomas (`0019`): la pauta cuelga de la enfermedad y tiene su matriz; la
 * toma dada es una entrada del diario y tiene la del diario. Por eso un
 * familiar ve la segunda y no la primera, y un cuidador marca sin decidir.
 */
test.describe("las tomas — quién escribe la pauta y quién la marca", () => {
  test.skip(!guestConfigured(), guestSkipReason());

  let sharing = { ready: false, why: "" };
  let doses = { ready: false, why: "" };

  test.beforeAll(async () => {
    sharing = await sharingReady();
    doses = await dosesReady();
  });

  test.beforeEach(async () => {
    test.skip(!sharing.ready, sharing.why);
    test.skip(!doses.ready, doses.why);
    await resetE2EPets();
  });

  test.afterAll(async () => {
    await resetE2EPets();
  });

  const UNIQUE = "23505";
  const NO_PARENT = "23503";
  const CHECK = "23514";
  const WHAT = "Flora · 1 sobre";

  /** Una enfermedad con Flora a las 10:00 y a las 22:00, y un hueco en medio. */
  async function course(petId: string) {
    const [illnessId] = await seedE2EIllnesses(petId, [
      { startedOn: localDayKey(), title: "Vómitos y diarrea" },
    ]);
    const [medicineId] = await seedE2EMedicines(petId, illnessId, [
      {
        name: "Flora",
        amount: "1 sobre",
        times: ["10:00", null, "22:00"],
        startsOn: localDayKey(),
      },
    ]);
    return { illnessId, medicineId };
  }

  /** Una ficha con su pauta, la primera toma dada por quien la abrió, y un invitado. */
  async function stage(role: PetRole | null) {
    const owner = await e2eOwner();
    const guest = await signInGuest();
    const petId = await seedE2EPet({ name: "Loki" });
    const { illnessId, medicineId } = await course(petId);
    const [givenId] = await seedE2EEvents(petId, [
      {
        kind: "medication",
        occurredAt: new Date(),
        what: WHAT,
        dose: { medicineId, slot: 1, day: localDayKey() },
      },
    ]);
    if (role) {
      const granted = await grantPetAccess(owner.client, {
        petId,
        userId: guest.userId,
        role,
        expiresAt: null,
      });
      expect(granted.error).toBeNull();
    }
    return { owner, guest, petId, illnessId, medicineId, givenId };
  }

  /** Marca la tercera posición de hoy, salvo que se diga otra cosa. */
  function give(
    client: Client,
    petId: string,
    medicineId: string,
    extra: {
      kind?: string;
      dose_slot?: number | null;
      dose_day?: string | null;
    } = {},
  ) {
    return client
      .from("pet_events")
      .insert({
        pet_id: petId,
        kind: "medication",
        occurred_at: new Date().toISOString(),
        details: { what: WHAT },
        medicine_id: medicineId,
        dose_slot: 3,
        dose_day: localDayKey(),
        ...extra,
      })
      .select("id, created_by")
      .single();
  }

  /** Lo que lee quien abrió la ficha, que es el único testigo que vale. */
  async function entry(client: Client, id: string) {
    const { data, error } = await client
      .from("pet_events")
      .select("pet_id, medicine_id, dose_slot, dose_day, details, note")
      .eq("id", id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data;
  }

  async function medicines(client: Client, petId: string) {
    const { data, error } = await client
      .from("pet_illness_medicines")
      .select("name, amount, times")
      .eq("pet_id", petId);
    if (error) throw new Error(error.message);
    return data;
  }

  const FLORA = {
    name: "Flora",
    amount: "1 sobre",
    times: ["10:00:00", null, "22:00:00"],
  };

  /** Ni crea una medicación, ni la corrige, ni la borra. */
  async function expectCourseUntouched({
    owner,
    guest,
    petId,
    illnessId,
    medicineId,
  }: Awaited<ReturnType<typeof stage>>) {
    const added = await guest.client.from("pet_illness_medicines").insert({
      pet_id: petId,
      illness_id: illnessId,
      name: "Panicur",
      times: ["16:00"],
      starts_on: localDayKey(),
    });
    expect(added.error?.code).toBe(REFUSED);

    // Las dos escrituras calladas: sin fila que tocar no hay error, así que
    // lo que se mira es que la fila sigue como estaba.
    await guest.client
      .from("pet_illness_medicines")
      .update({ name: "Otra cosa", note: "Otra nota", total_doses: 1 })
      .eq("id", medicineId);
    await guest.client
      .from("pet_illness_medicines")
      .delete()
      .eq("id", medicineId);
    expect(await medicines(owner.client, petId)).toEqual([FLORA]);
  }

  test("un familiar no ve la pauta y sí la toma dada", async () => {
    const staged = await stage("relative");
    const { guest, petId, medicineId, givenId } = staged;

    expect(await medicines(guest.client, petId)).toEqual([]);
    expect((await entry(guest.client, givenId))?.details).toEqual({
      what: WHAT,
    });

    expect((await give(guest.client, petId, medicineId)).error?.code).toBe(
      REFUSED,
    );
    await expectCourseUntouched(staged);
  });

  test("un cuidador lee la pauta, marca una toma y corrige la suya, y no cambia la pauta", async () => {
    const staged = await stage("sitter");
    const { owner, guest, petId, medicineId, givenId } = staged;

    // El hueco llega como nulo y en su sitio: la posición es la toma.
    expect(await medicines(guest.client, petId)).toEqual([FLORA]);

    const mine = await give(guest.client, petId, medicineId);
    expect(mine.error).toBeNull();
    expect(mine.data?.created_by).toBe(guest.userId);
    const mineId = mine.data?.id as string;

    await guest.client
      .from("pet_events")
      .update({ note: "Con la cena" })
      .eq("id", mineId);
    expect((await entry(owner.client, mineId))?.note).toBe("Con la cena");

    // La de quien abrió la ficha no la toca.
    await guest.client
      .from("pet_events")
      .update({ note: "Mía" })
      .eq("id", givenId);
    await guest.client.from("pet_events").delete().eq("id", givenId);
    expect(await entry(owner.client, givenId)).toMatchObject({
      medicine_id: medicineId,
      note: null,
    });

    await expectCourseUntouched(staged);
  });

  // `0020`, on the tables `0018` and `0019` added. See «nadie deja sin autor
  // una entrada cuyo autor existe».
  test("nadie deja sin autor una enfermedad ni su pauta", async () => {
    const { owner, guest, petId } = await stage("tutor");

    for (const table of ["pet_illnesses", "pet_illness_medicines"] as const) {
      const emptied = await guest.client
        .from(table)
        .update({ created_by: null })
        .eq("pet_id", petId)
        .select("created_by");
      expect(emptied.error).toBeNull();
      expect(emptied.data).toEqual([{ created_by: owner.userId }]);
    }
  });

  test("dos personas marcan la misma toma y queda una", async () => {
    const { owner, guest, petId, medicineId } = await stage("sitter");

    // A la vez, que es el caso: dos móviles y ninguna pantalla al día.
    const answers = await Promise.all([
      give(owner.client, petId, medicineId),
      give(guest.client, petId, medicineId),
    ]);
    const kept = answers.filter((answer) => answer.error === null);
    const refused = answers.filter((answer) => answer.error !== null);
    expect(kept).toHaveLength(1);
    expect(refused.map((answer) => answer.error?.code)).toEqual([UNIQUE]);

    const rows = await owner.client
      .from("pet_events")
      .select("id")
      .eq("medicine_id", medicineId)
      .eq("dose_slot", 3);
    expect(rows.error).toBeNull();
    expect(rows.data).toEqual([{ id: kept[0].data?.id }]);
  });

  test("una toma no apunta a la pauta de otra ficha", async () => {
    const { owner, guest, petId, medicineId } = await stage("sitter");
    const otherPet = await seedE2EPet({ name: "Nala" });
    const other = await course(otherPet);

    for (const { client } of [owner, guest]) {
      expect((await give(client, petId, other.medicineId)).error?.code).toBe(
        NO_PARENT,
      );
      // El control: con la pauta de su ficha entra, así que lo rechazado
      // arriba es la pauta y no la escritura.
      const own = await give(client, petId, medicineId);
      expect(own.error).toBeNull();

      const moved = await client
        .from("pet_events")
        .update({ medicine_id: other.medicineId })
        .eq("id", own.data?.id as string);
      expect(moved.error?.code).toBe(NO_PARENT);
      const removed = await client
        .from("pet_events")
        .delete()
        .eq("id", own.data?.id as string);
      expect(removed.error).toBeNull();
    }
  });

  test("borrar la enfermedad borra su pauta y deja la toma en el diario", async () => {
    const { owner, petId, illnessId, givenId } = await stage(null);

    const removed = await owner.client
      .from("pet_illnesses")
      .delete()
      .eq("id", illnessId);
    expect(removed.error).toBeNull();

    expect(await medicines(owner.client, petId)).toEqual([]);
    expect(await entry(owner.client, givenId)).toEqual({
      pet_id: petId,
      medicine_id: null,
      dose_slot: 1,
      dose_day: localDayKey(),
      details: { what: WHAT },
      note: null,
    });

    // Suelta, su día ya no la ata: se puede llevar a otra fecha.
    const at = new Date();
    at.setDate(at.getDate() - 3);
    const moved = await owner.client
      .from("pet_events")
      .update({ occurred_at: at.toISOString() })
      .eq("id", givenId)
      .select("id");
    expect(moved.error).toBeNull();
    expect(moved.data).toEqual([{ id: givenId }]);
  });

  test("borrar la ficha con tomas dadas funciona", async () => {
    const { owner, petId, givenId } = await stage(null);

    const removed = await owner.client
      .from("pets")
      .delete()
      .eq("id", petId)
      .select("id");
    expect(removed.error).toBeNull();
    expect(removed.data).toEqual([{ id: petId }]);
    expect(await entry(owner.client, givenId)).toBeNull();
  });

  test("solo una medicación puede ser una toma, y con su día", async () => {
    const { owner, petId, medicineId } = await stage(null);
    // Tres días y no dos: el huso de la casa puede ir un día por detrás del
    // servidor, y la regla ya deja uno de margen.
    const at = new Date();
    at.setDate(at.getDate() - 3);

    for (const wrong of [
      { kind: "meal" },
      { dose_day: null },
      { dose_slot: null },
      { dose_day: localDayKey(at) },
    ]) {
      expect(
        (await give(owner.client, petId, medicineId, wrong)).error?.code,
      ).toBe(CHECK);
    }
    expect((await give(owner.client, petId, medicineId)).error).toBeNull();
  });
});
